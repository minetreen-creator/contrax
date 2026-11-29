import { createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { FREE_DOOR_CLOSED_ERROR, FREE_DOOR_CLOSED_HREF, signupDoorOpen } from "~/lib/signup-door";
import { setCookie, getRequest } from "@tanstack/react-start/server";
import { SESSION_COOKIE } from "~/lib/auth";
import { GOOGLE_REDIRECT_URI } from "~/lib/google-oauth";
import { safeNext, saveMatch } from "~/lib/saved-matches";
import { resolveGoogleCallbackDestination } from "~/lib/funnel-ux";
import { isBlockedIp } from "~/lib/request-ip";

/**
 * OAuth callback for "Continue with Google" signup/login.
 *
 * Google redirects here (full page load) with `?code=...` after the user
 * consents. The loader runs all of the server-side work:
 *
 *   1. Exchange the authorization code for tokens (Google token endpoint)
 *   2. Verify the ID token (RS256 signature via Google's JWKS, aud === client ID)
 *   3. Extract email / name / google_id (sub) from the ID token
 *   4. Find the user by google_id (google_accounts) or by email (users)
 *   5. Create the user (plan_tier 'basic' by default, trial started now) if new
 *   6. Link/create the google_accounts row
 *   7. Create a session (same pattern as signup) and set the session cookie
 *   8. 302 → /dashboard
 *
 * Env vars (Vercel project settings):
 *   GOOGLE_CLIENT_ID       — OAuth 2.0 Client ID
 *   GOOGLE_CLIENT_SECRET   — OAuth 2.0 Client Secret
 *
 * Redirect URI registered in Google Cloud Console:
 *   https://www.contrax.company/auth/google/callback
 */

const SESSION_TTL_DAYS = 30;
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const JWKS_ENDPOINT = "https://www.googleapis.com/oauth2/v3/certs";

// ── ID token helpers ──────────────────────────────────────────────────────────

interface GoogleJwk {
  kid?: string;
  alg?: string;
  n?: string;
  e?: string;
}

interface GoogleIdTokenPayload {
  iss?: string;
  sub?: string;
  aud?: string;
  exp?: number;
  iat?: number;
  email?: string;
  email_verified?: boolean;
  name?: string;
  given_name?: string;
  picture?: string;
  azp?: string;
}

/** Cache Google's signing keys (JWKS) for an hour to avoid a cert fetch per login. */
let jwksCache: { fetchedAt: number; keys: GoogleJwk[] } | null = null;

function base64UrlToBase64(s: string): string {
  return s.replace(/-/g, "+").replace(/_/g, "/");
}

function decodeBase64Url(part: string): string {
  const b64 = base64UrlToBase64(part);
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

async function getGoogleSigningKey(kid?: string): Promise<{ n: string; e: string }> {
  if (!jwksCache || Date.now() - jwksCache.fetchedAt > 60 * 60 * 1000) {
    const res = await fetch(JWKS_ENDPOINT);
    if (!res.ok) throw new Error(`Failed to fetch Google signing keys (${res.status})`);
    const data = (await res.json()) as { keys?: GoogleJwk[] };
    jwksCache = { fetchedAt: Date.now(), keys: data.keys ?? [] };
  }
  const jwk = jwksCache.keys.find((k) => k.kid === kid && k.alg === "RS256");
  if (!jwk?.n || !jwk.e) throw new Error("Google signing key not found");
  return { n: jwk.n, e: jwk.e };
}

/**
 * Decodes a Google ID token and verifies it: RS256 signature against Google's
 * public keys, `aud` matches our client ID, issuer is accounts.google.com,
 * not expired. Returns the claims (email, name, sub, picture).
 */
async function verifyGoogleIdToken(idToken: string, clientId: string): Promise<GoogleIdTokenPayload> {
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new Error("Malformed ID token");
  const [headerPart, payloadPart, signaturePart] = parts;

  const header = JSON.parse(decodeBase64Url(headerPart)) as { alg?: string; kid?: string };
  const payload = JSON.parse(decodeBase64Url(payloadPart)) as GoogleIdTokenPayload;

  if (header.alg !== "RS256") throw new Error("Unexpected ID token algorithm");
  if (payload.iss !== "accounts.google.com" && payload.iss !== "https://accounts.google.com") {
    throw new Error("Invalid ID token issuer");
  }
  if (payload.aud !== clientId) throw new Error("ID token audience mismatch");
  if (payload.azp && payload.azp !== clientId) throw new Error("ID token authorized-party mismatch");
  if (typeof payload.exp !== "number" || payload.exp * 1000 < Date.now()) {
    throw new Error("ID token expired");
  }
  if (!payload.sub || !payload.email) throw new Error("ID token missing claims");
  // Google only returns a verified email for the account's own address.
  if (payload.email_verified === false) throw new Error("Google email not verified");

  // Signature verification — Web Crypto (Node 22 / Bun), no JWT dependency.
  const { n, e } = await getGoogleSigningKey(header.kid);
  const publicKey = await crypto.subtle.importKey(
    "jwk",
    { kty: "RSA", n, e, alg: "RS256", ext: true },
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const data = new TextEncoder().encode(`${headerPart}.${payloadPart}`);
  const signature = Uint8Array.from(atob(base64UrlToBase64(signaturePart)), (c) => c.charCodeAt(0));
  const valid = await crypto.subtle.verify(
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    publicKey,
    signature,
    data,
  );
  if (!valid) throw new Error("ID token signature verification failed");

  return payload;
}

// ── Server function: all OAuth + DB + session work (server-only) ─────────────


/** True when the current request's client IP is on the exact-match blocklist.
 * This is a server fn (not inlined in the loader) because the loader itself is
 * client-reachable code and the import-protection plugin denies BOTH static and
 * dynamic imports of @tanstack/react-start/server at that scope. Inside a
 * createServerFn handler `getRequest()` runs in a proper server scope (in-process
 * during SSR, or via the RPC bridge on client navigation), so the threat IP is
 * still denied before any code exchange / account / session creation. */
const authCallbackIpBlocked = createServerFn({ method: "GET" }).handler(async () => {
  try {
    return isBlockedIp(getRequest());
  } catch {
    return false; // Fail open: never lock out real users over IP resolution.
  }
});

/**
 * Ties this request's anonymous visitor journey (contrax_vid cookie) to the
 * authenticated account. Runs inside a server fn so `getRequest()` (the only
 * way to read the request cookie in this route) is in a proper server scope.
 * Best-effort / fail-open — never affects the OAuth result.
 */
const linkOAuthVisitor = createServerFn({ method: "POST" })
  .validator((data: unknown) => data as { userId: number; email: string; isNewUser?: boolean })
  .handler(async ({ data }) => {
    try {
      const { sql } = await import("~/db");
      const { backfillVisitorIdentity, linkVisitorConversion, recordOAuthSignup } = await import("~/lib/identity-backfill");
      const cookie = getRequest().headers.get("cookie") ?? "";
      const vid =
        cookie
          .split(";")
          .map((c) => c.trim())
          .find((c) => c.startsWith("contrax_vid="))
          ?.split("=")[1] ?? "";
      if (!vid) return { linked: false, reason: "no_visitor" };
      await backfillVisitorIdentity(sql, data.userId, data.email, vid);
      // A NEW account made here is a signup (owner 2026-10-19: OAuth signups
      // never reached the visitor record, so admin showed them as "not signed
      // up"). Same summary-row link as /api/signup, plus the signup_success
      // event the funnels count. Returning users only get the backfill above.
      if (data.isNewUser) {
        await linkVisitorConversion(sql, data.userId, vid);
        await recordOAuthSignup(sql, { userId: data.userId, email: data.email, visitorId: vid, provider: "google" });
      }
      return { linked: true };
    } catch {
      return { linked: false, reason: "error" };
    }
  });
const handleGoogleAuth = createServerFn({ method: "POST" })
  .validator((data: unknown) => {
    const d = data as { code?: unknown; plan?: unknown; allowNew?: unknown };
    if (typeof d.code !== "string" || d.code.length === 0) {
      throw new Error("Missing authorization code");
    }
    // Optional plan from the save-to-pipeline OAuth state (only used when a
    // brand-new user is created; existing users keep their current tier).
    // New users default to the free Basic package (no-bifurcation rule) unless
    // an explicit paid plan was carried through OAuth state.
    const plan =
      typeof d.plan === "string" && ["basic", "starter", "professional", "agency"].includes(d.plan)
        ? d.plan
        : undefined;
    // Owner 2026-11-29 ("close it"): a brand-new account is made only on the way to a paid plan.
    return { code: d.code, plan, allowNew: d.allowNew === true };
  })
  .handler(async ({ data: { code, plan: _plan, allowNew } }) => {
    const { sql } = await import("~/db");
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      throw new Error("GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are not configured");
    }

    // 1. Exchange the authorization code for tokens.
    const tokenRes = await fetch(TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: GOOGLE_REDIRECT_URI,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenRes.ok) {
      throw new Error(`Token exchange failed (${tokenRes.status})`);
    }
    const tokens = (await tokenRes.json()) as { id_token?: string };
    if (!tokens.id_token) throw new Error("Token response missing id_token");

    // 2–3. Verify the ID token and extract claims.
    const claims = await verifyGoogleIdToken(tokens.id_token, clientId);
    const googleId = claims.sub!;
    const email = claims.email!.trim().toLowerCase();
    const name = claims.name ?? claims.given_name ?? null;
    const avatarUrl = claims.picture ?? null;

    // 4. Ensure the google_accounts table exists (idempotent migration).
    await sql()`
      CREATE TABLE IF NOT EXISTS google_accounts (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id),
        google_id TEXT NOT NULL UNIQUE,
        email TEXT NOT NULL,
        name TEXT,
        avatar_url TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `;

    // 5. Find the user: first by google_id, then by email.
    let userId: number | null = null;
    const byGoogle = await sql()`SELECT user_id FROM google_accounts WHERE google_id = ${googleId}`;
    if (byGoogle.length > 0) {
      userId = (byGoogle[0] as { user_id: number }).user_id;
    } else {
      const byEmail = await sql()`SELECT id FROM users WHERE email = ${email}`;
      if (byEmail.length > 0) {
        userId = (byEmail[0] as { id: number }).id;
      }
    }

    // 6. Create the user if this is a brand-new account.
    //    password_hash stays NULL for Google-only users. If the database has a
    //    NOT NULL constraint on password_hash, fall back to an unusable
    //    placeholder that can never pass PBKDF2 verification.
    let isNewUser = false;
    if (userId === null && !allowNew) throw new Error(FREE_DOOR_CLOSED_ERROR);
    if (userId === null) {
      isNewUser = true;
      // Owner 2026-10-12: every OAuth signup starts the 7-day Professional trial
      // now (plan_tier='professional', trial_started_at=now; no card). When it
      // ends unpaid, computeTrialStatus drops the account to free Basic.
      // Owner 2026-11-01: NEW_ACCOUNT_TRIAL off → free Basic, no trial.
      const { newAccountPlan } = await import("~/lib/trial");
      const { planTier, trialStartedAt } = newAccountPlan();
      const inserted = await sql()`
        INSERT INTO users (email, password_hash, plan_tier, trial_started_at)
        VALUES (${email}, NULL, ${planTier}, ${trialStartedAt})
        RETURNING id
      `.catch(async () => {
        const retry = await sql()`
          INSERT INTO users (email, password_hash, plan_tier, trial_started_at)
          VALUES (${email}, ${`oauth:${crypto.randomUUID()}`}, ${planTier}, ${trialStartedAt})
          RETURNING id
        `;
        return retry;
      });
      userId = (inserted[0] as { id: number }).id;
    }

    // 7. Link the Google account (for existing users with no row yet).
    await sql()`
      INSERT INTO google_accounts (user_id, google_id, email, name, avatar_url)
      VALUES (${userId}, ${googleId}, ${email}, ${name}, ${avatarUrl})
      ON CONFLICT (google_id) DO NOTHING
    `;

    // 8. Create a session — same pattern as signup.tsx.
    const token = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

    await sql()`
      INSERT INTO sessions (user_id, token, expires_at)
      VALUES (${userId}, ${token}, ${expiresAt.toISOString()})
    `;

    setCookie(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_TTL_DAYS * 24 * 60 * 60,
    });

    return { success: true, userId, isNewUser, email };
  });

// ── Route ─────────────────────────────────────────────────────────────────────

/**
 * Idempotent DDL guard for the funnel-events table (mirrors event.ts) — used
 * only when a save-to-pipeline intent is completed here, so the `save_success`
 * row can be recorded without a client round-trip.
 */
async function ensureFunnelEventsTable(): Promise<void> {
  const { sql } = await import("~/db");
  await sql()`CREATE TABLE IF NOT EXISTS funnel_events (
    id SERIAL PRIMARY KEY,
    event_name TEXT NOT NULL,
    label TEXT,
    path TEXT,
    user_agent TEXT,
    ip TEXT,
    referrer TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
  )`;
  await sql()`CREATE INDEX IF NOT EXISTS idx_funnel_events_created_at ON funnel_events (created_at)`;
  await sql()`CREATE INDEX IF NOT EXISTS idx_funnel_events_event_name ON funnel_events (event_name)`;
}

export const Route = createFileRoute("/auth/google/callback")({
  loader: async ({ location }) => {
    // Throttle a known hostile IP out of the OAuth signup/login callback before
    // any code exchange or account/session creation. Exact-match only. A loader
    // cannot return a JSON body, so short-circuit with a generic redirect that
    // does not reveal why (same pattern as the other callback error branches).
    let blocked = false;
    try {
      // getRequest() must run inside a server fn handler — this route file is
      // reachable from the client bundle, and the import-protection plugin
      // denies both static and dynamic imports of @tanstack/react-start/server
      // in loader (client-loaded) code. Calling it from a createServerFn is the
      // build-safe server scope; the await resolves in-process during SSR or
      // over the RPC bridge on client navigation, either way with the request's
      // proxy headers present.
      blocked = await authCallbackIpBlocked();
    } catch {
      blocked = false; // Fail open: never crash the callback over IP resolution.
    }
    if (blocked) {
      throw redirect({ href: "/login?error=account_unavailable" });
    }
    const search = new URLSearchParams(location.search);

    // User declined consent on Google's screen.
    if (search.get("error")) {
      throw redirect({ href: "/login?error=google_denied" });
    }

    const code = search.get("code");
    if (!code) {
      throw redirect({ href: "/login?error=google_missing_code" });
    }

    // Save-to-pipeline intent rides through OAuth `state` (returned verbatim
    // by Google): { save_bid?: string, next?: string, plan?: string }.
    let saveBid: number | null = null;
    let next: string | null = null;
    let plan: string | undefined;
    const stateRaw = search.get("state");
    if (stateRaw) {
      try {
        const state = JSON.parse(stateRaw) as {
          save_bid?: unknown;
          next?: unknown;
          plan?: unknown;
        };
        const sb = Number(state.save_bid);
        if (Number.isInteger(sb) && sb > 0) saveBid = sb;
        if (typeof state.next === "string") next = state.next;
        if (typeof state.plan === "string") plan = state.plan;
      } catch {
        // Malformed state — ignore the intent; the login still succeeds.
      }
    }

    let userId: number | null = null;
    let isNewUser = false;
    let userEmail: string | null = null;
    try {
      const result = await handleGoogleAuth({ data: { code, plan, allowNew: signupDoorOpen({ next, plan }) } });
      userId = result.userId;
      isNewUser = result.isNewUser;
      userEmail = result.email ?? null;
    } catch (err) {
      console.error("[google-auth] callback failed:", err);
      if (String((err as Error)?.message ?? "").includes(FREE_DOOR_CLOSED_ERROR)) throw redirect({ href: FREE_DOOR_CLOSED_HREF });
      throw redirect({ href: "/login?error=google_auth_failed" });
    }

    // Tie this request's anonymous visitor journey (contrax_vid cookie) to the
    // authenticated account. Fail-open — never affects the redirect below.
    if (userId !== null && userEmail) {
      linkOAuthVisitor({ data: { userId, email: userEmail, isNewUser } }).catch(() => {
        /* best-effort */
      });
    }

    // Complete the save-to-pipeline intent server-side. Never blocks the
    // redirect, and never fails the login — the save is best-effort.
    if (saveBid !== null && userId !== null) {
      try {
        const { sql } = await import("~/db");
        await saveMatch(userId, saveBid);
        await ensureFunnelEventsTable();
        await sql()`
          INSERT INTO funnel_events (event_name, label, path, user_agent)
          VALUES ('save_success', ${String(saveBid)}, ${safeNext(next)}, 'google-oauth-callback')
        `;
      } catch (err) {
        console.error("[google-auth] save-to-pipeline failed:", err);
      }
    }

    // OWNER REWORK 2026-09-26 (PR-A, item 1) — the SAME new default as the
    // email/password signup flow: a NEW user with NO intent lands on
    // /radar?first_run=1 (where value starts: run your first real search) instead
    // of /onboarding. Every other destination is unchanged — save-to-pipeline
    // intents and returning users keep `next` ?? /dashboard, and a new user who
    // carries an explicit `next` keeps /onboarding. Single source of truth:
    // resolveGoogleCallbackDestination (src/lib/funnel-ux.ts), unit-tested.
    const dest = resolveGoogleCallbackDestination({ isNewUser, saveBid, next }, safeNext);
    throw redirect({ href: dest });
  },
  component: () => null, // Never rendered — the loader always redirects.
  head: () => ({
    meta: [
      { title: "Signing you in… | Contrax" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
});
