/**
 * A buyer who already has a plan subscription and pays for another one (owner 2026-12-04: the $90
 * year offered to people paying by the month). The checkout starts the new subscription; until now
 * nothing ended the old one, so the buyer would have been charged for both. The old one is ended the
 * moment the new payment is recorded.
 *
 * Safe against the "subscription deleted" event that follows: tier-subscription.server.ts only
 * attributes an event to an account whose stored subscription IS that subscription (or is empty),
 * and by then the account stores the new one, so ending the old plan never removes access.
 *
 * PURE decision here; the Stripe calls are in stripe.ts.
 */

/** Statuses of a subscription that still bills (or will try to). */
export const STILL_BILLING_STATUSES: readonly string[] = ["active", "trialing", "past_due", "unpaid", "incomplete", "paused"];

/** Subscription metadata `product` values of the other product lines, which this never touches. */
const OTHER_PRODUCTS: readonly string[] = ["grants", "bid_scout", "operations"];

export function shouldEndReplacedSubscription(a: {
  priorSubscriptionId: string | null | undefined;
  newSubscriptionId: string | null | undefined;
  priorStatus?: string | null;
  priorProduct?: string | null;
}): boolean {
  const prior = String(a.priorSubscriptionId ?? "").trim();
  const next = String(a.newSubscriptionId ?? "").trim();
  // A one-time payment (no new subscription) replaces nothing, and a replayed event names the same one.
  if (!prior || !next || prior === next) return false;
  if (a.priorProduct && OTHER_PRODUCTS.includes(String(a.priorProduct))) return false;
  return STILL_BILLING_STATUSES.includes(String(a.priorStatus ?? ""));
}
