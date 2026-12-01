import { STARTER_ANNUAL_PRICE, STARTER_FIRST_MONTH_PRICE } from "~/lib/starter-offer";

/**
 * The two ways to pay in the bid page's unlock box (owner 2026-11-28, "1,2"): the first yearly
 * buyer had to find the yearly plan on the pricing page; the box where most people decide only
 * offered the month. Monthly stays the default. PURE wording, shared with the test. Both lines
 * say the plan renews, because both do.
 */
/** What the year works out to per month ("$7.50"), from the yearly price itself. PURE. */
/** Owner 2026-11-30 ("no money back on yearly plans"). Shown wherever a yearly plan is chosen, and in the terms. */
export const YEARLY_NO_REFUND = "Yearly plans are not refunded.";
/** Owner 2026-12-01 ("eliminate all refunds ... the $19/month"). Shown wherever the monthly plan is chosen, and in the terms. */
export const MONTHLY_NO_REFUND = "Monthly payments are not refunded.";
export const YEARLY_PER_MONTH_PRICE = `$${(STARTER_ANNUAL_PRICE / 12).toFixed(2)}`;
export const YEARLY_PER_MONTH = `That is ${YEARLY_PER_MONTH_PRICE} a month`;
export const YEARLY_PER_MONTH_LOWER = `that is ${YEARLY_PER_MONTH_PRICE} a month`;

export type UnlockInterval = "month" | "year";

export const UNLOCK_PLANS: readonly { interval: UnlockInterval; label: string; price: string; detail: string }[] = [
  { interval: "month", label: "Monthly", price: `$${STARTER_FIRST_MONTH_PRICE} a month`, detail: `Renews each month until you cancel. Cancel anytime in Settings. ${MONTHLY_NO_REFUND}` },
  { interval: "year", label: "Yearly", price: `$${STARTER_ANNUAL_PRICE} a year`, detail: `${YEARLY_PER_MONTH}. Renews each year until you cancel. ${YEARLY_NO_REFUND}` },
];

export function unlockButtonLabel(interval: UnlockInterval): string {
  return interval === "year"
    ? `Continue to secure checkout: $${STARTER_ANNUAL_PRICE} for the year`
    : `Continue to secure checkout: $${STARTER_FIRST_MONTH_PRICE} a month`;
}

/**
 * The yearly price beside the $9 buttons (owner 2026-11-28, "2"): yearly was only named inside the
 * unlock box. Where a button opens that box the line is text; where a button goes straight to
 * checkout it is a link to the yearly checkout.
 */
export const YEARLY_ALSO_TEXT = `Or $${STARTER_ANNUAL_PRICE} a year: ${YEARLY_PER_MONTH_LOWER}.`;
export const YEARLY_ALSO_PICK = `Or $${STARTER_ANNUAL_PRICE} a year, ${YEARLY_PER_MONTH_LOWER}. You pick at the next step.`;
export const YEARLY_ALSO_LINK = `Or pay $${STARTER_ANNUAL_PRICE} for the year: ${YEARLY_PER_MONTH_LOWER}`;

/**
 * The year for one trade in one state (owner 2026-11-29, "1,3"): the first yearly buyer came in on
 * the Illinois security guard page and paid within the hour. The button names what that visitor
 * came for; the note says plainly that the plan is not limited to it.
 */
export function tradeYearLabel(trade: string, stateName: string): string {
  return `Every ${trade} bid in ${stateName} for a year: $${STARTER_ANNUAL_PRICE}`;
}
export const TRADE_YEAR_NOTE = "One payment for the year. It is Starter, so every other trade and state is included too. Renews each year until you cancel. Yearly plans are not refunded.";
