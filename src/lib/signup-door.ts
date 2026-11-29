import { paidPlanReturn } from "~/lib/purchase-intent";
import { SIGNUP_SOURCE_NONPROFIT_APPLY } from "~/lib/signup-source";

/**
 * The free door is closed (owner 2026-11-29: "close it"). Every Starter buyer so far paid in the
 * same visit the account was made, and none of the real free accounts had bought. A new account is
 * made only on the way to a paid plan: after the monthly Starter checkout (no account needed
 * first), or on /signup when the visitor is headed to a paid plan. The nonprofit application keeps
 * its own door, because the owner approves each one. Existing free accounts keep their login.
 * PURE.
 */
export const FREE_DOOR_CLOSED_HREF = "/upgrade?plan=starter&from=free";
/** Thrown by the Google and LinkedIn sign-in handlers when the visitor has no account and is not headed to a paid plan. */
export const FREE_DOOR_CLOSED_ERROR = "FREE_DOOR_CLOSED";
export const FREE_DOOR_CLOSED_NOTE = "Free accounts are closed to new signups. Starter opens every bid: $19 a month, or $90 a year.";

export function signupDoorOpen(search: { next?: string | null; plan?: string | null; source?: string | null }): boolean {
  if (search.source === SIGNUP_SOURCE_NONPROFIT_APPLY) return true;
  if (paidPlanReturn(search.next ?? null)) return true;
  // A supplier listing its company needs an account to own the listing (src/routes/suppliers/join.tsx).
  if (String(search.next ?? "").startsWith("/suppliers/join")) return true;
  return ["starter", "professional", "agency"].includes(String(search.plan ?? ""));
}

/** Where a closed signup link lands, keeping the bid it came from. PURE. */
export function closedDoorHref(search: { bid?: string | null }): string {
  const bid = search.bid && /^\d{1,10}$/.test(search.bid) ? `&bid=${search.bid}` : "";
  return `${FREE_DOOR_CLOSED_HREF}${bid}`;
}

/** The paid plan a signup is for: the one in the link, or the one the visitor is returning to. PURE. */
export function signupPaidPlan(search: { next?: string | null; plan?: string | null }): "starter" | "professional" | "agency" {
  if (search.plan === "starter" || search.plan === "professional" || search.plan === "agency") return search.plan;
  const back = paidPlanReturn(search.next ?? null);
  const m = back ? /plan=(starter|professional|agency)/.exec(back) : null;
  return (m?.[1] as "starter" | "professional" | "agency" | undefined) ?? "starter";
}
