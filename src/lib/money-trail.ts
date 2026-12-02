/**
 * Mission Control's money trail (owner 2026-12-01: "I need a more interactive admin dashboard").
 * Five steps from reading a bid to paying, each a number the owner can tap to see who is behind it.
 * Pure definitions here; the queries are in src/routes/api/admin/money-trail.ts.
 */
export type TrailRange = "today" | "7d";
export type TrailStepKey = "read" | "unlock" | "prep" | "checkout" | "paid";

export interface TrailRow {
  at: string;
  place: string | null;
  what: string;
  source: string;
  /** Where tapping the row goes, when it is a page on the site. */
  href: string | null;
}
export interface TrailStep {
  key: TrailStepKey;
  label: string;
  hint: string;
  count: number;
  rows: TrailRow[];
}

export const TRAIL_STEPS: readonly { key: TrailStepKey; label: string; hint: string }[] = [
  { key: "read", label: "Read a bid", hint: "People who opened a bid page" },
  { key: "unlock", label: "Tapped $19", hint: "People who tapped a Starter button" },
  { key: "prep", label: "Tapped $199", hint: "People who tapped the Bid Prep offer" },
  { key: "checkout", label: "Reached checkout", hint: "People who opened the Stripe page" },
  { key: "paid", label: "Paid", hint: "Completed purchases" },
];

/** Taps on the done-for-you offer: the first-screen line, and the full offer's button. */
export const PREP_TAP_EVENTS = ["bid_prep_top_click", "bid_prep_open"] as const;
/** A Bid Prep checkout is opened by its own button, not by the plan checkout. */
export const PREP_CHECKOUT_EVENT = "bid_prep_checkout";
export const PAID_EVENT = "purchase_completed";

export function trailRange(v: unknown): TrailRange {
  return v === "7d" ? "7d" : "today";
}

/** "Facebook", "ChatGPT", "Email", "Google", or "Direct" from the stored first-touch source. PURE. */
export function trailSource(source: string | null | undefined): string {
  const s = (source ?? "").trim().toLowerCase();
  if (!s || s === "direct") return "Direct";
  if (s.includes("facebook") || s === "fb") return "Facebook";
  if (s.includes("chatgpt") || s.includes("openai")) return "ChatGPT";
  if (s.includes("google")) return "Google";
  if (s.includes("email") || s.includes("bid_email")) return "Email";
  return s.slice(0, 24);
}

/** The share of the step before that reached this one, as "12%"; null for the first step or an empty one. PURE. */
export function trailRate(prev: number | null, count: number): string | null {
  if (prev == null || prev <= 0) return null;
  const pct = (count / prev) * 100;
  return `${pct >= 10 || pct === 0 ? Math.round(pct) : pct.toFixed(1)}%`;
}

/** A site path the owner can open, or null (never an outside address). PURE. */
export function trailHref(path: string | null | undefined): string | null {
  const p = (path ?? "").split("?")[0];
  return /^\/[a-z0-9/_\-.$]*$/i.test(p) && !p.startsWith("/api/") ? p : null;
}
