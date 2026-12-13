import { STARTER_ANNUAL_PRICE, STARTER_FIRST_MONTH_PRICE } from "~/lib/starter-offer";
import { HOLIDAY_ROW_DETAIL, HOLIDAY_SHORT, HOLIDAY_YEAR_PRICE, HOLIDAY_YEAR_WORDS } from "~/lib/holiday-sale";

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
  { interval: "month", label: "Monthly", price: `$${STARTER_FIRST_MONTH_PRICE} a month`, detail: `Renews each month until you cancel. Cancel in Settings. ${MONTHLY_NO_REFUND}` },
  { interval: "year", label: "Yearly", price: `$${STARTER_ANNUAL_PRICE} a year`, detail: `${YEARLY_PER_MONTH}. Renews each year until you cancel. ${YEARLY_NO_REFUND}` },
];

/** The two rows during the holiday sale (holiday-sale.ts): the yearly row shows the sale price and what it renews at. */
export function unlockPlans(sale: boolean): typeof UNLOCK_PLANS {
  if (!sale) return UNLOCK_PLANS;
  return UNLOCK_PLANS.map((p) => (p.interval === "year" ? { ...p, price: HOLIDAY_YEAR_WORDS, detail: HOLIDAY_ROW_DETAIL } : p));
}

export function unlockButtonLabel(interval: UnlockInterval, sale = false): string {
  if (sale && interval === "year") return `Continue to secure checkout: ${HOLIDAY_YEAR_WORDS}`;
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
export function tradeYearLabel(trade: string, stateName: string, sale = false): string {
  return `Every ${trade} bid in ${stateName} for a year: $${sale ? HOLIDAY_YEAR_PRICE : STARTER_ANNUAL_PRICE}`;
}
export const TRADE_YEAR_NOTE = "One payment for the year. It is Starter, so every other trade and state is included too. Renews each year until you cancel. Yearly plans are not refunded.";

/** The same lines while the holiday sale runs (holiday-sale.ts); unchanged once it ends. */
export function yearlyAlsoText(sale: boolean): string {
  return sale ? HOLIDAY_SHORT : YEARLY_ALSO_TEXT;
}
export function yearlyAlsoPick(sale: boolean): string {
  return sale ? `${HOLIDAY_SHORT} You pick at the next step.` : YEARLY_ALSO_PICK;
}
export function yearlyAlsoLink(sale: boolean): string {
  return sale ? `Holiday sale: pay $${HOLIDAY_YEAR_PRICE} for the first year instead of $${STARTER_ANNUAL_PRICE}` : YEARLY_ALSO_LINK;
}
export function tradeYearNote(sale: boolean): string {
  return sale
    ? `Holiday sale, through January 2: $${HOLIDAY_YEAR_PRICE} for the first year, and it renews at $${STARTER_ANNUAL_PRICE} a year until you cancel. It is Starter, so every other trade and state is included too. Yearly plans are not refunded.`
    : TRADE_YEAR_NOTE;
}
