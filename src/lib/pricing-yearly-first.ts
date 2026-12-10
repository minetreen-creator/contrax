/**
 * Pricing page that leads with the yearly plan (owner 2026-12-10, "2,3"): the main Starter button
 * sells the year, and the monthly price is the second choice. Built switched OFF: it is turned on
 * at the 2026-12-13 price read by setting PRICING_YEARLY_FIRST to true. The prices themselves do
 * not change: $90 a year and $19 a month, as sold today. PURE.
 */
import { STARTER_ANNUAL_PRICE, STARTER_FIRST_MONTH_PRICE } from "./starter-offer";
import { YEARLY_NO_REFUND, YEARLY_PER_MONTH_PRICE } from "./unlock-plan-choice";

export const PRICING_YEARLY_FIRST = false;

export const YEARLY_FIRST_HREF = "/upgrade?plan=starter&interval=year";
/** "$7.50" beside "/month, billed $90 a year". */
export const YEARLY_FIRST_PRICE = YEARLY_PER_MONTH_PRICE;
export const YEARLY_FIRST_PRICE_TAIL = `/month, billed $${STARTER_ANNUAL_PRICE} a year`;
export const YEARLY_FIRST_BADGE = `$${STARTER_ANNUAL_PRICE} a year`;
export const YEARLY_FIRST_NOTE = `One payment of $${STARTER_ANNUAL_PRICE} covers the year. Renews each year until you cancel. ${YEARLY_NO_REFUND}`;
export const YEARLY_FIRST_MONTHLY_LINK = `Or pay $${STARTER_FIRST_MONTH_PRICE} month to month`;
export const YEARLY_FIRST_HERO = `Most businesses start with Starter: every new bid in your trade and states, in your inbox at 6 AM. It is $${STARTER_ANNUAL_PRICE} a year, which is ${YEARLY_PER_MONTH_PRICE} a month.`;
export const YEARLY_FIRST_LIST_LINE = `$${STARTER_ANNUAL_PRICE} a year (${YEARLY_PER_MONTH_PRICE} a month) unlocks every one, with the official notice and bid documents.`;

/** The words after the count on a Starter button: "$90 a year" when the year leads, "$19 a month" otherwise. */
export function starterPriceWords(yearlyFirst: boolean): string {
  return yearlyFirst ? `$${STARTER_ANNUAL_PRICE} a year` : `$${STARTER_FIRST_MONTH_PRICE} a month`;
}

/** The main Starter button on the pricing page, for a visitor from a list, one with a known state, or neither. */
export function starterButtonLabel(
  yearlyFirst: boolean,
  ctx: { list?: { count: number; what: string } | null; near?: { open: number; stateName: string } | null },
): string {
  const price = starterPriceWords(yearlyFirst);
  if (ctx.list) return `Unlock all ${ctx.list.count.toLocaleString("en-US")} ${ctx.list.what} bids for ${price}`;
  if (ctx.near) return `See all ${ctx.near.open.toLocaleString("en-US")} ${ctx.near.stateName} bids for ${price}`;
  return `Start Starter for ${price}`;
}
