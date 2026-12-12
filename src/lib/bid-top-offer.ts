/**
 * The top of a locked bid page (owner 2026-11-27, "1,3"): about two in three visitors who land on a
 * single bid leave from it, and the offer in the first screen was one thin line. It is now a short
 * sentence saying what is locked, a full-width button with the price, and what else comes with it.
 * PURE wording, shared with the test.
 */
/**
 * Owner 2026-12-02 (wording test): the purchase is tied to the contract on the page. A headline, what
 * unlocking shows, the button, and the terms under it. Contact is named only when the bid has one.
 * Compare taps per bid reader before and after this date (it was about 1 in 25).
 */
/**
 * Owner 2026-12-06 ("1 through 3"): the box says what the buyer ends up able to do (send this bid),
 * not what we hold. The step-by-step guide is real: src/lib/first-bid-steps.ts, shown to members.
 * Compare taps per bid reader before and after this date.
 */
export const BID_TOP_HEADLINE = "Get What You Need to Bid on This Contract";
export function bidTopLockLine(hasContact: boolean): string {
  return hasContact
    ? "The official solicitation, the bid documents, the agency contact information, and a step-by-step guide to submitting your bid."
    : "The official solicitation, the bid documents, and a step-by-step guide to submitting your bid.";
}
export const BID_TOP_BUTTON_LEAD = "Unlock This Government Contract";
/** "Closes in 15 days" beside the unlock button (owner 2026-12-08). Empty when there is no countdown to show. PURE. */
export function bidTopClosing(daysLeft: string | null | undefined): string {
  const d = String(daysLeft ?? "").trim();
  if (!d) return "";
  const m = /^(\d+) days? left$/i.exec(d);
  return m ? `Closes in ${m[1]} ${m[1] === "1" ? "day" : "days"}` : d.charAt(0).toUpperCase() + d.slice(1);
}
/**
 * What the monthly price opens (owner 2026-12-12). It names bids only: the larger plans and Bid
 * Prep hold more, so it never says "everything". PURE.
 */
export function bidTopTerms(monthlyPrice: number | string): string {
  return `$${monthlyPrice} a month opens every bid in every state and every trade. One price, no extra fees.`;
}
export const BID_TOP_ALSO = "You also get every new bid in your trade by email at 6 AM.";

/** The paperwork pack on a bid page: the visitor reading one bid is the one who needs the forms. */
export const BID_PAGE_PACK_LEAD = "Bidding this yourself? Get your paperwork ready";
export const BID_PAGE_PACK_DETAIL = "Capability statement, bid cover letter, bid day checklist and three more Word files. One payment, nothing renews.";

/**
 * Owner 2026-12-06 ("Yes"): five visitors reached the payment page in a week and none paid; they
 * compare $19 with free because nobody tells them what the others charge. Prices read that day:
 * Periscope S2G from $109 a month (national $274), BidPrime $99 to $199, BidSparq $249,
 * ConstructionBids.ai $59, Bid Banana $49.99. "Most", never "all": two of them have a limited $0 plan.
 */
export const PRICE_AGAINST_OTHERS = "Most bid services charge $50 to $275.";
