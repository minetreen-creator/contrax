/**
 * Owner 2026-12-20: "we will no longer do government bids from this day forward"; "you can archive
 * all the old prices and plans". The Stripe catalog holds no products (every price is sent inline at
 * checkout), so the sale is closed here: every checkout for a government-side product answers with
 * this message and opens nothing. Members who already paid are not touched; their logins, pages and
 * emails keep working until what they paid for runs out. The Private Projects List checkout is the
 * one that stays open. Set to false to reopen. PURE.
 */
export const GOVERNMENT_SALES_CLOSED: boolean = true;
export const GOVERNMENT_SALES_CLOSED_MESSAGE =
  "Contrax no longer sells this. We now cover private building projects: see contrax.company/private-projects. If you are a current member, your access is unchanged.";

/** The answer a closed checkout gives: 410 Gone, with the message the page shows the visitor. */
export function governmentSaleClosed(): Response {
  return Response.json({ error: GOVERNMENT_SALES_CLOSED_MESSAGE }, { status: 410, headers: { "Cache-Control": "no-store" } });
}
