import { createFileRoute } from "@tanstack/react-router";
import { setCookie } from "@tanstack/react-start/server";
import { sql } from "~/db";
import { SESSION_COOKIE } from "~/lib/auth";
import { backfillVisitorIdentity, linkVisitorConversion } from "~/lib/identity-backfill";
import { hashPassword } from "~/lib/password";
import { isBlockedIp } from "~/lib/request-ip";
import {
  checkEmailLimit,
  checkIpLimit,
  rateLimitedResponse,
} from "~/lib/rate-limit";
import { isBot, ensureFunnelEventsTable } from "~/lib/tracking-intake";
import { normalizeSignupSource } from "~/lib/signup-source";
import { FREE_DOOR_CLOSED_HREF, FREE_DOOR_CLOSED_NOTE, signupDoorOpen } from "~/lib/signup-door";
import { newAccountPlan } from "~/lib/trial";
import {
  extractAttemptTokenFromBody,
  resolveDedupeSecret,
  resolveOneShotDedupe,
} from "~/lib/signup-telemetry";

const SESSION_TTL_DAYS = 30;
// Account-creation floods are blocked per-IP and per-email BEFORE any insert.
// Fail-open; both caps run on every POST so a registration bot burns quota fast.
const SIGNUP_IP_LIMIT = 10; // creations per IP per hour
const SIGNUP_IP_WINDOW = 60 * 60;
const SIGNUP_EMAIL_LIMIT = 5; // creations per email per hour
const SIGNUP_EMAIL_WINDOW = 60 * 60;

/**
 * Ties a visitor's entire pre-signup anonymous journey (funnel_events AND
 * page_views) to the newly created account, scoped to the exact triggering
 * visitor_id. Delegates to the shared helper (src/lib/identity-backfill.ts) so
 * signup / login / OAuth all backfill on both analytics tables consistently.
 *
 * FAIL-OPEN: this is genuinely best-effort. It runs AFTER the user + session
 * are created and must be called inside a try/catch (see the signup handler) so
 * a failure here can never flip a successful signup into an HTTP 500.
 */
async function backfillFunnelIdentity(userId: number, userEmail: string, visitorId: string) {
  await backfillVisitorIdentity(sql, userId, userEmail, visitorId);
}

/**
 * Server-side submit-failure diagnostics (owner 09-12 instrumentation).
 *
 * Fires `signup_submit_error` on every non-2xx signup path so a submit that
 * fails on the server becomes VISIBLE in the funnel_events table. Today the
 * only failure signal is client-side validation — server rejections (email
 * taken, server error) produce nothing, so "22 submits vs 21 successes" leaves
 * exactly 1 invisible failure with no way to tell a dup-email from a 500.
 *
 * PII SAFETY: `label` carries the reason code ONLY — one of
 * "email_taken" | "invalid_input" | "server_error". The submitted email,
 * password, company, and any other form value are NEVER recorded anywhere.
 *
 * Mechanism: the same server-side funnel-event pattern the repo already uses
 * (direct funnel_events INSERT, e.g. bid-alerts alert_created / radar-lead-
 * alerts radar_alert_sent) — NOT a self-fetch to /api/track-visitor, so this
 * event never touches the visitors-summary upsert, the signup-state machine
 * (SIGNUP_STARTED_EVENTS / SIGNUP_VIEWED_EVENTS), lead scoring, or any admin
 * board: none of them key on this event name (verified: tracking-intake
 * signup derivation, radar-conversion-funnel, unified-funnel, journeys,
 * visitor-intel, analytics-consistency all read explicit event-name sets).
 * It is additionally invisible to the 1s intake dedupe / attribution — an
 * honest raw diagnostic row per failed submit (a DOUBLE-fire of the SAME
 * page-session attempt is still collapsed atomically via
 * funnel_events.dedupe_key, owner REV 5: the key derives from the
 * SERVER-ISSUED signed attempt token the client attached to the POST body —
 * signature/expiry/event-scope/visitor-session-binding validated server-side,
 * never a client value, never a cookie).
 *
 * Never throws, never blocks the signup response (own try/catch; single
 * INSERT).
 */
async function recordSignupSubmitError(
  request: Request,
  reason: "email_taken" | "invalid_input" | "server_error",
  visitorId: string | null,
  visitId: string | null,
  attemptTokenRaw: string | null,
): Promise<void> {
  try {
    // Mirror the intake bot filter: crawlers/scripts must not pollute the
    // diagnostic rows (the UA is stored for analysts either way).
    const ua = (request.headers.get("user-agent") ?? "").slice(0, 512) || null;
    if (ua && isBot(ua)) return;
    // Server-side idempotency (owner REV 5): the SAME four checks run for the
    // signup one-shot family (classifySignupAttemptToken inside
    // resolveOneShotDedupe — signature / expiry / scope / visitor-session
    // BINDING against the request's resolved visitor/visit). Missing/invalid/
    // expired/forged token → dedupe_key NULL + dedupe_status flag; the event
    // still records (fail-open, byte-identical to the no-key path).
    const outcome = await resolveOneShotDedupe({
      secret: resolveDedupeSecret(),
      rawToken: attemptTokenRaw,
      nowMs: Date.now(),
      visitorId,
      visitId,
      eventName: "signup_submit_error",
    });
    await ensureFunnelEventsTable();
    await sql()`
      INSERT INTO funnel_events (event_name, label, path, user_agent, visitor_id, dedupe_key, dedupe_status)
      VALUES ('signup_submit_error', ${reason}, '/api/signup', ${ua}, ${visitorId}, ${outcome.key}, ${outcome.status})
      ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING
    `;
  } catch (err) {
    console.error("[api/signup] signup_submit_error tracking failed (non-fatal):", (err as Error).message);
  }
}

async function handler({ request }: { request: Request }) {
  // Throttle a known hostile IP from account creation. Exact-match only; generic
  // 403 that does not reveal why. Runs before parsing the body / any DB write.
  if (isBlockedIp(request)) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  // visitorId is hoisted so the error-path diagnostics below can attach the
  // persistent per-visitor id even when the body failed to parse (→ null).
  // visitId + attemptTokenRaw are hoisted the same way (REV 5 binding + token
  // inputs for signup_submit_error's dedupe on the server_error path).
  let visitorId: string | null = null;
  let signupVisitId: string | null = null;
  let attemptTokenRaw: string | null = null;
  // NOTE (owner REV 5): there is NO client-minted attempt id. The
  // error-path diagnostics validate the SERVER-ISSUED attempt token from the
  // POST body (field `attempt_token`; tab-scoped sessionStorage on the client)
  // against the request's resolved visitor/visit — the SAME token the client's
  // trackEvent beacons carry, so signup_submit_error keys on the same
  // page-session attempt as signup_submit/signup_success.
  try {
    const body = (await request.json()) as {
      email?: string;
      password?: string;
      confirmPassword?: string;
      plan?: string;
      visitor_id?: string;
      visit_id?: string;
      company?: string;
      trade?: unknown;
      state?: unknown;
      attempt_token?: unknown;
      signup_source?: unknown;
    };

    const email = (body.email || "").trim().toLowerCase();
    const password = body.password || "";
    const confirmPassword = body.confirmPassword || "";
    // Optional company name, trimmed, capped at 120 chars; empty → NULL (kept
    // nullable on the account. Never required — adds zero signup friction).
    const company = (body.company || "").trim().slice(0, 120) || null;
    // Signup-source marker (owner-directed tracking fix 2026-09-28): the
    // allowlisted ?source= value the signup arrived through, recorded ON the
    // account (users.signup_source, migration 053). The SERVER is the authority:
    // the value is normalised through the shared allowlist in
    // src/lib/signup-source.ts, so an unknown, hand-typed or forged value is
    // stored as NULL — never echoed back — and a NONPROFIT-FREE application can
    // never be forged by posting this field.
    //
    // ATTRIBUTION ONLY: `signupSource` is written to one nullable column and is
    // read by the admin signups list and nothing else. It grants no tier, opens
    // no gate, and no billing/checkout/trial/nonprofit-approval path reads it —
    // the Nonprofit Free entitlement still comes ONLY from
    // nonprofit_applications.status.
    const signupSource = normalizeSignupSource(body.signup_source);
    // Owner 2026-11-29 ("close it"): no new free accounts. The form only posts a paid plan now
    // (or the nonprofit application); anything else is refused here too, so the page and the
    // write path agree (src/lib/signup-door.ts).
    if (!signupDoorOpen({ plan: typeof body.plan === "string" ? body.plan : null, source: signupSource })) {
      return Response.json({ error: FREE_DOOR_CLOSED_NOTE, redirect: FREE_DOOR_CLOSED_HREF }, { status: 403 });
    }
    // Persistent per-visitor id (contrax_vid) rides in the body so the identity
    // backfill can tie this visitor's ENTIRE anonymous funnel to the new account.
    visitorId = (body.visitor_id || "").trim().slice(0, 64) || null;
    // REV 5 binding input: the request's resolved session (visit) id.
    signupVisitId = (body.visit_id || "").trim().slice(0, 64) || null;
    // REV 5 transport: the server-issued attempt token rides the POST body.
    attemptTokenRaw = extractAttemptTokenFromBody(body);
    // No-bifurcation rule: the standard /signup flow provisions every NON-PAYING
    // signup on the free Basic Package. A cold signup (no explicit paid plan)
    // defaults to plan_tier='basic'; only a user who explicitly opted into a
    // paid plan on the pricing page / signup selector (starter/professional/
    // agency) gets that plan_tier. The single form, single DB flow stays intact.
    // The submitted `plan` is intentionally not applied here: every signup lands
    // on free Basic (plan_tier='basic', trial_started_at=NULL) and the 14-day
    // Professional trial starts when the user upgrades (the hard Pro gate in
    // /api/bids/{id}/analyze returns GATE_REQUIRED on gated attempts, so they
    // no longer start the trial lazily).

    // ── Rate limiting (before any insert). IP + account caps; fail-open.
    const ipLimit = await checkIpLimit(request, "signup_ip", SIGNUP_IP_LIMIT, SIGNUP_IP_WINDOW);
    if (!ipLimit.allowed) return rateLimitedResponse(ipLimit);
    const acctLimit = await checkEmailLimit(email, "signup_email", SIGNUP_EMAIL_LIMIT, SIGNUP_EMAIL_WINDOW);
    if (!acctLimit.allowed) return rateLimitedResponse(acctLimit);

    // Validation
    const errors: string[] = [];
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.push("Please enter a valid email address.");
    }
    if (!password || password.length < 8) {
      errors.push("Password must be at least 8 characters.");
    }
    if (password !== confirmPassword) {
      errors.push("Passwords do not match.");
    }
    if (errors.length > 0) {
      await recordSignupSubmitError(request, "invalid_input", visitorId, signupVisitId, attemptTokenRaw);
      return Response.json({ error: errors.join(" ") }, { status: 400 });
    }

    // Check for duplicate
    const existing = await sql()`SELECT id FROM users WHERE email = ${email}`;
    if (existing.length > 0) {
      await recordSignupSubmitError(request, "email_taken", visitorId, signupVisitId, attemptTokenRaw);
      return Response.json({ error: "An account with this email already exists." }, { status: 409 });
    }

    // Owner 2026-10-12: EVERY signup starts a 7-day Professional trial at once
    // (plan_tier='professional', trial_started_at=NOW(); no card). When it ends
    // unpaid, computeTrialStatus drops the account to free Basic (search only).
    // The notes below describe the previous lazy-trial behavior.
    // Create user. Paid plans enter a 7-day trial (trial_started_at = now) and
    // expire into a subscribe prompt; the free Basic package never enters a
    // trial (trial_started_at = NULL), so it stays free forever and is never
    // locked by TrialGate.
    const passwordHash = await hashPassword(password);
    // LAZY TRIAL START (owner): every signup provisions on free Basic — no plan
    // tier is granted and trial_started_at stays NULL, so no user is "in trial"
    // at signup and the 14-day PROFESSIONAL trial clock is NOT running. The
    // trial begins when the user upgrades to a paid plan — the hard Pro gate
    // returns GATE_REQUIRED on gated attempts, so they no longer start the
    // trial (see /api/bids/{id}/analyze). No card is collected at signup.
    // Owner 2026-11-01: with NEW_ACCOUNT_TRIAL off, a new account starts on
    // free Basic with no trial; the $5 Starter pass is the way in.
    const plan = newAccountPlan();
    const inserted = await sql()`
      INSERT INTO users (email, password_hash, plan_tier, trial_started_at, company_name, signup_source)
      VALUES (${email}, ${passwordHash}, ${plan.planTier}, ${plan.trialStartedAt}, ${company}, ${signupSource})
      RETURNING id, email, created_at
    `;
    const user = inserted[0] as { id: number; email: string; created_at: Date };

    // Create session
    const token = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
    await sql()`
      INSERT INTO sessions (user_id, token, expires_at)
      VALUES (${user.id}, ${token}, ${expiresAt.toISOString()})
    `;

    setCookie(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_TTL_DAYS * 24 * 60 * 60,
    });

    // Owner 2026-11-04: this browser just paid for a $5 pass as a guest with a
    // different email; move the pass onto the account they are creating now
    // (src/lib/pass-claim.ts). Fail-open: never affects the signup response.
    let passMoved = false;
    try {
      const { readClaimToken, PASS_CLAIM_COOKIE } = await import("~/lib/pass-claim");
      const claimToken = readClaimToken(request.headers.get("cookie"));
      if (claimToken) {
        const { movePassOnSignup } = await import("~/lib/pass-claim.server");
        passMoved = await movePassOnSignup(claimToken, user.id);
        setCookie(PASS_CLAIM_COOKIE, "", { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 0 });
      }
    } catch (claimErr) {
      console.error("[api/signup] pass claim failed (non-fatal):", claimErr);
    }

    // Owner 2026-11-14: the signup form asks for trade and state. Save them as
    // the account's profile BEFORE the backfill below, so what the person typed
    // wins over a trade guessed from an earlier search. Optional here (Google
    // sign-up and older clients send neither); fail-open, never affects signup.
    try {
      const signupTrade = typeof body.trade === "string" ? body.trade.slice(0, 120) : "";
      const signupState = typeof body.state === "string" ? body.state.slice(0, 2) : "";
      if (signupTrade.trim()) {
        const { seedProfileFromAnswer } = await import("~/lib/profile-seed.server");
        await seedProfileFromAnswer(sql, user.id, signupTrade, signupState);
      }
    } catch (seedErr) {
      console.error("[api/signup] trade from signup form failed (non-fatal):", seedErr);
    }

    // ── Identity backfill (fail-open, MUST NOT affect the response) ─────────
    // Once the user is known, tie their ENTIRE pre-signup anonymous funnel journey
    // (radar_scan → signup_view → signup_success) to this account, scoped to the
    // exact triggering visitor. Uses the fast idx_funnel_events_vid index on
    // visitor_id. Never blocks signup/redirect — any failure is logged and the
    // user proceeds normally (their post-login tracking still carries identity).
    //
    // Also links the per-visitor SUMMARY row (`visitors` table) to the new
    // account (converted_user_id + converted_at, signup → 'Success') so the
    // anonymous→user conversion survives in the summary cache too — creating the
    // row when it doesn't exist yet, so no conversion is ever lost.
    //
    // ROOT CAUSE of a past bug: this backfill (schema-guard DDL + a funnel
    // UPDATE) runs AFTER the account and session are already created. An
    // un-wrapped throw here flipped an otherwise-successful signup into a
    // spurious HTTP 500 (client saw "Something went wrong." even though the
    // account+session were created and authenticated). It is intentionally
    // FAIL-OPEN: the whole step sits inside its own try/catch so no failure in
    // it can propagate. Keep it isolated — a successful signup must always
    // return the success response below, regardless of what the backfill does.
    if (visitorId) {
      try {
        await backfillFunnelIdentity(user.id, user.email, visitorId);
        // NEW (Admin Tracker Enrichment): summary-row conversion, idempotent.
        await linkVisitorConversion(sql, user.id, visitorId);
      } catch (backfillErr) {
        // Identity backfill is best-effort — a failure must never fail signup.
        console.error("[api/signup] identity backfill failed (non-fatal):", backfillErr);
      }
    }

    return Response.json({
      success: true,
      user: { id: user.id, email: user.email, created_at: String(user.created_at) },
      ...(passMoved ? { passMoved: true } : {}),
    });
  } catch (err) {
    console.error("[api/signup] error:", err);
    await recordSignupSubmitError(request, "server_error", visitorId, signupVisitId, attemptTokenRaw);
    return Response.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}

export const Route = createFileRoute("/api/signup")({
  server: { handlers: { POST: handler } },
});
