/**
 * Daily money-path check (owner 2026-10-20, item 6): the pages a visitor
 * passes through on the way to paying, fetched once a day from outside. A
 * check passes when the page answers with the expected status and contains
 * text that only renders when the page works. The checkout check expects a
 * 401: a signed-out request must be refused cleanly, not crash.
 *
 * PURE and client-safe. The job is src/jobs/path-check.ts; results are stored
 * by path-checks.server.ts and shown on /admin.
 */

export interface PathCheck {
  name: string;
  path: string;
  method?: "GET" | "POST";
  body?: string;
  expectStatus: number;
  /** Text the response must contain. */
  mustContain: string;
}

export const PATH_CHECKS: readonly PathCheck[] = [
  { name: "Homepage", path: "/", expectStatus: 200, mustContain: "first-contract-title" },
  { name: "Search page", path: "/radar", expectStatus: 200, mustContain: "See my matches" },
  { name: "Signup", path: "/signup?plan=starter", expectStatus: 200, mustContain: "Continue with Google" },
  { name: "Sign in", path: "/login", expectStatus: 200, mustContain: "Password" },
  { name: "Pricing", path: "/pricing", expectStatus: 200, mustContain: "Start Starter for $" },
  // The free trial ended 2026-11-01 (#963); the signed-out headline is the check.
  { name: "Plan page", path: "/upgrade", expectStatus: 200, mustContain: "Get every new bid in your trade" },
  {
    name: "Checkout (signed out is refused)",
    path: "/api/stripe/create-checkout-session",
    method: "POST",
    body: JSON.stringify({ planTier: "professional", interval: "month" }),
    expectStatus: 401,
    mustContain: "Sign in",
  },
  // Pay first, account after (CEO 2026-10-22): the $5 Starter checkout opens a
  // real Stripe payment page for a signed-out visitor. The session is never
  // paid and expires on its own.
  {
    name: "Checkout opens ($19 Starter, signed out)",
    path: "/api/stripe/create-checkout-session",
    method: "POST",
    // Labeled and short-lived in Stripe (owner 2026-11-03), so the daily check
    // is easy to tell apart from a real buyer under Review sessions.
    body: JSON.stringify({ planTier: "starter", interval: "month", probe: "path-check" }),
    expectStatus: 200,
    mustContain: "checkout.stripe.com",
  },
  // Public Bid Paperwork Pack, $19 one time (owner 2026-11-27, "make sure it's set up with Stripe"):
  // the sales page loads and its buy button opens a real Stripe payment page.
  { name: "Paperwork pack page", path: "/bid-pack", expectStatus: 200, mustContain: "Public Bid Paperwork Pack" },
  {
    name: "Paperwork pack checkout opens ($19)",
    path: "/api/bid-pack/checkout",
    method: "POST",
    body: JSON.stringify({ probe: "path-check" }),
    expectStatus: 200,
    mustContain: "checkout.stripe.com",
  },
];

export interface PathCheckResult {
  name: string;
  path: string;
  ok: boolean;
  status: number | null;
  ms: number | null;
  detail: string | null;
}

/** Judge one response. `status` null = the request itself failed (`error`). */
export function judge(check: PathCheck, status: number | null, body: string, ms: number | null, error?: string): PathCheckResult {
  const base = { name: check.name, path: check.path, status, ms };
  if (status == null) return { ...base, ok: false, detail: error || "No response" };
  if (status !== check.expectStatus) return { ...base, ok: false, detail: `Expected ${check.expectStatus}, got ${status}` };
  if (!body.includes(check.mustContain)) return { ...base, ok: false, detail: `Page loaded but "${check.mustContain}" is missing` };
  return { ...base, ok: true, detail: null };
}

/** Hours after which the last run counts as missing (one daily run plus slack). */
export const STALE_AFTER_HOURS = 36;

export type SiteCheckState = "ok" | "failing" | "stale" | "never";

export function siteCheckState(lastRunAt: string | null, failed: number, now: number = Date.now()): SiteCheckState {
  if (!lastRunAt) return "never";
  if (failed > 0) return "failing";
  return now - new Date(lastRunAt).getTime() > STALE_AFTER_HOURS * 3_600_000 ? "stale" : "ok";
}
