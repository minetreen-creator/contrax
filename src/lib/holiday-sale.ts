/**
 * Holiday sale (owner 2026-12-13, "yes"): the yearly Starter plan is $69 for the first year
 * instead of $90, through January 2, 2027 (Eastern). The plan itself stays $90 a year: the sale is
 * a one-time $21 Stripe coupon on the first yearly invoice, so the renewal a year later is $90 and
 * the sale ends on its own. Monthly Starter, the Bid Desk and Get Registered are not discounted.
 * PURE and client-safe; the coupon is created in stripe.ts.
 */
import { STARTER_ANNUAL_PRICE, STARTER_FIRST_MONTH_PRICE } from "./starter-offer";

export const HOLIDAY_YEAR_PRICE = 69;
/** $90 less $69, in cents. */
export const HOLIDAY_AMOUNT_OFF = (STARTER_ANNUAL_PRICE - HOLIDAY_YEAR_PRICE) * 100;
export const HOLIDAY_COUPON = "contrax_holiday_year_69_2026";
/** The first moment of January 3, 2027 in Eastern time: the sale covers all of January 2. */
export const HOLIDAY_END_MS = Date.UTC(2027, 0, 3, 5, 0, 0);
export const HOLIDAY_END_LABEL = "January 2";

export function holidaySaleOn(nowMs: number = Date.now()): boolean {
  return nowMs < HOLIDAY_END_MS;
}

/** Yearly Starter subscriptions only. */
export function holidaySaleApplies(
  opts: { planTier: string; interval: "month" | "year"; mode: "subscription" | "payment" },
  nowMs: number = Date.now(),
): boolean {
  return holidaySaleOn(nowMs) && opts.planTier === "starter" && opts.interval === "year" && opts.mode === "subscription";
}

export const HOLIDAY_TAG = "Holiday sale";
export const HOLIDAY_HEADLINE = `A full year of Contrax for $${HOLIDAY_YEAR_PRICE}`;
/** What the sale year works out to per month ("$5.75"), from the sale price itself. */
export const HOLIDAY_PER_MONTH = `$${(HOLIDAY_YEAR_PRICE / 12).toFixed(2)}`;
export const HOLIDAY_WAS = `Regularly $${STARTER_ANNUAL_PRICE}. Ends ${HOLIDAY_END_LABEL}.`;
/** For a visitor who thinks in the monthly price: one payment for the year, compared with paying by the month. */
export const HOLIDAY_COMPARE = `One payment that works out to ${HOLIDAY_PER_MONTH} a month, compared to $${STARTER_FIRST_MONTH_PRICE} paid monthly.`;
export const HOLIDAY_WHAT = "Every open bid in every state and every trade, with the official notice and bid documents, and new bids in your inbox at 6 AM Eastern.";
export const HOLIDAY_TERMS = `$${HOLIDAY_YEAR_PRICE} today for the first year, then $${STARTER_ANNUAL_PRICE} a year until you cancel. Yearly plans are not refunded.`;
export const HOLIDAY_BUTTON = `Get the year for $${HOLIDAY_YEAR_PRICE}`;
/** One line for tight spots (the unlock box row, the bid page). */
export const HOLIDAY_YEAR_WORDS = `$${HOLIDAY_YEAR_PRICE} for the first year`;
export const HOLIDAY_SHORT = `Holiday sale: $${HOLIDAY_YEAR_PRICE} for the first year instead of $${STARTER_ANNUAL_PRICE}, through ${HOLIDAY_END_LABEL}.`;
export const HOLIDAY_ROW_DETAIL = `Holiday sale, through ${HOLIDAY_END_LABEL}. Regularly $${STARTER_ANNUAL_PRICE}. Renews at $${STARTER_ANNUAL_PRICE} a year until you cancel. Yearly plans are not refunded.`;
/** Under Stripe's pay button on a sale checkout. */
export const HOLIDAY_SUBMIT_MESSAGE = `Holiday sale: $${HOLIDAY_YEAR_PRICE} today for your first year. It renews at $${STARTER_ANNUAL_PRICE} a year until you cancel in Settings. Yearly plans are not refunded.`;

/**
 * The founder's holiday message on the homepage (owner 2026-12-14, "wider one"): his own choice of
 * wording, shown in the founder card in place of the usual quote until the sale's end date, then
 * the usual quote returns by itself.
 */
export const HOLIDAY_FOUNDER_NOTE =
  "To every contractor who used Contrax this year: thank you. I hope the season gives you time with the people you work so hard for. Happy holidays, and here's to more work won in 2027.";
