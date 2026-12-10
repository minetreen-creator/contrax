/**
 * The after-payment step (owner 2026-12-09). It used to run as a server function called from the
 * browser, and its cookies were set through that call. Ten of the last twelve buyers landed on the
 * login or signup page within seconds of paying: the account and the session row were made, but the
 * browser did not end up signed in. Other browser-called server functions on this site were moved to
 * API routes for the same reason (dashboard-tracked.ts, score-bid.ts). This is the same work as an
 * ordinary function: /api/post-checkout calls it and sets the cookies on a plain HTTP response.
 *
 * The body below is the old handler, moved as it was. Only the two cookie writes changed: they go
 * through `setCookie`, which the caller supplies.
 */
import type Stripe from "stripe";
import { hashPassword } from "~/lib/password";

const SESSION_TTL_DAYS = 30;
const SESSION_COOKIE = "contrax_session";

export interface CookieOptions { httpOnly?: boolean; secure?: boolean; sameSite?: "lax" | "strict" | "none"; path?: string; maxAge?: number }
export type CookieSetter = (name: string, value: string, options: CookieOptions) => void;

/** One Set-Cookie header value. PURE. */
export function cookieHeader(name: string, value: string, o: CookieOptions): string {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  if (o.maxAge != null) parts.push(`Max-Age=${Math.floor(o.maxAge)}`);
  parts.push(`Path=${o.path ?? "/"}`);
  if (o.httpOnly) parts.push("HttpOnly");
  if (o.secure) parts.push("Secure");
  if (o.sameSite) parts.push(`SameSite=${o.sameSite[0].toUpperCase()}${o.sameSite.slice(1)}`);
  return parts.join("; ");
}

export interface ResolveResult {
  email: string;
  plan: string;
  /** The email already had an account before this checkout: the plan is on
   *  it, but the buyer must sign in the normal way (starter-offer.ts). */
  signInRequired?: boolean;
  /** The $5 pass's end date (ISO), so the confirmation can say when it ends. */
  passEndsAt?: string | null;
  /** A signed link that opens the monthly checkout for this pass buyer (owner 2026-11-22). */
  passContinueUrl?: string | null;
  /** Starter at $9 a month: the next charge date (ISO), so the confirmation can say it (owner 2026-11-22). */
  monthlyNextChargeAt?: string | null;
  /** A one-hour link to set a password, only for an account this checkout created (owner 2026-11-23). */
  setPasswordUrl?: string | null;
}


export async function resolvePaidCheckout(sessionId: string, setCookie: CookieSetter): Promise<ResolveResult> {
  const stripeKey = process.env.STRIPE_SECRET_KEY;
  if (!stripeKey) throw new Error("Stripe is not configured");

  // Dynamic import so Stripe stays out of the client bundle
  const StripeModule = await import("stripe");
  const Stripe = StripeModule.default;
  const stripe = new Stripe(stripeKey, {
    apiVersion: "2025-06-16.acacia" as Stripe.LatestApiVersion,
  }) as {
    checkout: {
      sessions: {
        retrieve(
          id: string,
        ): Promise<{
          status?: string | null;
          created: number;
          customer_details?: { email?: string | null } | null;
          metadata?: Record<string, string> | null;
        }>;
      };
    };
  };

  // Retrieve the Stripe Checkout Session
  const session = await stripe.checkout.sessions.retrieve(sessionId);

  // Only a finished checkout signs anyone in.
  if (session.status !== "complete") throw new Error("This checkout is not complete yet.");

  const email = session.customer_details?.email?.trim().toLowerCase();
  if (!email) throw new Error("No customer email found in checkout session");

  const planTier = session.metadata?.plan_tier ?? null;

  // Look up or create user (idempotent — webhook may have already fired)
  const dbModule = await import("~/db");
  const db = dbModule.sql();
  const { postCheckoutAccess } = await import("~/lib/starter-offer");

  const metaId = Number(session.metadata?.user_id);
  const metadataUserId = Number.isInteger(metaId) && metaId > 0 ? metaId : null;
  const existing = (await db`
    SELECT id, plan_tier, created_at FROM users WHERE email = ${email}
  `) as { id: number; plan_tier: string | null; created_at: Date | string }[];
  const byId = metadataUserId
    ? ((await db`SELECT id FROM users WHERE id = ${metadataUserId}`) as { id: number }[])
    : [];

  // Who may be signed in (starter-offer.ts): the account that started the
  // checkout, or an account this pay-first checkout created — never an older
  // account that merely shares the email typed on Stripe's page.
  const access = postCheckoutAccess({
    metadataUserId,
    sessionCreatedMs: session.created * 1000,
    account: existing[0] ? { id: existing[0].id, createdAtMs: new Date(existing[0].created_at).getTime() } : null,
    metadataAccount: byId[0] ?? null,
  });

  if (access.kind === "sign_in_required") {
    return { email, plan: planTier ?? "starter", signInRequired: true };
  }

  let userId: number;
  if (access.kind === "login") {
    userId = access.userId;
    // Update plan_tier if the webhook didn't set it yet
    const row = access.userId === existing[0]?.id ? existing[0] : null;
    if (planTier && row && !row.plan_tier) {
      await db`
        UPDATE users SET plan_tier = ${planTier}, subscription_status = 'active', trial_started_at = NULL
        WHERE id = ${userId}
      `;
    }
  } else {
    // Webhook hasn't fired yet — create user now
    const passwordHash = await hashPassword(
      crypto.randomUUID() + crypto.randomUUID(),
    );
    const inserted = (await db`
      INSERT INTO users (email, password_hash, subscription_status, plan_tier, trial_started_at)
      VALUES (${email}, ${passwordHash}, 'active', ${planTier}, NULL)
      ON CONFLICT (email) DO NOTHING
      RETURNING id
    `) as { id: number }[];
    // The webhook created it a moment ago (same checkout): use that row.
    const row = inserted[0] ?? ((await db`SELECT id FROM users WHERE email = ${email}`) as { id: number }[])[0];
    if (!row) throw new Error("Could not set up your account. Please contact support.");
    userId = row.id;
  }

  // Starter 30-day pass dates (idempotent; the webhook records the same).
  if (userId != null) {
    const { recordCheckoutPass } = await import("~/lib/starter-pass.server");
    await recordCheckoutPass(userId, session);
  }

  // Owner 2026-11-04: a guest who paid with one email and then signs up with
  // another in this browser keeps the pass (src/lib/pass-claim.ts).
  if (userId != null && metadataUserId == null && session.metadata?.starter_pass === "true") {
    try {
      const { createPassClaim } = await import("~/lib/pass-claim.server");
      const { PASS_CLAIM_COOKIE, PASS_CLAIM_TTL_SECONDS } = await import("~/lib/pass-claim");
      const claim = await createPassClaim(userId);
      setCookie(PASS_CLAIM_COOKIE, claim, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: PASS_CLAIM_TTL_SECONDS });
    } catch (e) {
      console.error("[post-checkout] pass claim not set:", (e as Error).message);
    }
  }

  // Create session token
  const token = crypto.randomUUID();
  const expiresAt = new Date(
    Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000,
  );

  await db`
    INSERT INTO sessions (user_id, token, expires_at)
    VALUES (${userId}, ${token}, ${expiresAt.toISOString()})
  `;

  // Set the session cookie
  setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_DAYS * 24 * 60 * 60,
  });

  // The $5 pass: its end date, shown on the confirmation (owner 2026-11-09).
  const passEndsAt = session.metadata?.starter_pass === "true" ? new Date(session.created * 1000 + 30 * 24 * 60 * 60 * 1000).toISOString() : null;
  // Owner 2026-11-22: a pass buyer can switch on Starter at $9 a month here; the signed link names this account.
  let passContinueUrl: string | null = null;
  if (passEndsAt && userId != null) {
    try {
      const { passRenewUrl } = await import("~/lib/starter-pass.server");
      passContinueUrl = passRenewUrl(Number(userId), new Date(passEndsAt));
    } catch (e) {
      console.error("[post-checkout] continue link unavailable:", (e as Error).message);
    }
  }
  let monthlyNextChargeAt: string | null = null;
  if (session.metadata?.starter_monthly === "true") {
    const { starterNextChargeAt } = await import("~/lib/starter-pass");
    monthlyNextChargeAt = starterNextChargeAt(session.created).toISOString();
  }
  // Owner 2026-11-23 ("add it"): the first monthly buyer paid, then went signup, login, forgot
  // password and reset before he could set a password. An account this checkout made (bought
  // signed out; an older account sharing the email was turned away above) gets the button here.
  // The emailed link still works; this one lasts an hour.
  let setPasswordUrl: string | null = null;
  if (metadataUserId == null) {
    try {
      const { issuePasswordResetToken } = await import("~/lib/password-reset-tokens");
      const resetToken = await issuePasswordResetToken(email, 60 * 60 * 1000);
      setPasswordUrl = `/reset-password?token=${encodeURIComponent(resetToken)}`;
    } catch (e) {
      console.error("[post-checkout] set-password link unavailable:", (e as Error).message);
    }
  }
  return {
    email,
    plan: planTier ?? "starter",
    passEndsAt,
    passContinueUrl,
    monthlyNextChargeAt,
    setPasswordUrl,
  };
}
