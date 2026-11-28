import { STARTER_ANNUAL_PRICE, STARTER_FIRST_MONTH_PRICE } from "~/lib/starter-offer";

/**
 * The two ways to pay in the bid page's unlock box (owner 2026-11-28, "1,2"): the first yearly
 * buyer had to find the yearly plan on the pricing page; the box where most people decide only
 * offered the month. Monthly stays the default. PURE wording, shared with the test. Both lines
 * say the plan renews, because both do.
 */
export type UnlockInterval = "month" | "year";

export const UNLOCK_PLANS: readonly { interval: UnlockInterval; label: string; price: string; detail: string }[] = [
  { interval: "month", label: "Monthly", price: `$${STARTER_FIRST_MONTH_PRICE} a month`, detail: "Renews each month until you cancel. Cancel anytime in Settings." },
  { interval: "year", label: "Yearly", price: `$${STARTER_ANNUAL_PRICE} a year`, detail: "Two months free. Renews each year until you cancel." },
];

export function unlockButtonLabel(interval: UnlockInterval): string {
  return interval === "year"
    ? `Continue to secure checkout: $${STARTER_ANNUAL_PRICE} for the year`
    : `Continue to secure checkout: $${STARTER_FIRST_MONTH_PRICE} a month`;
}
