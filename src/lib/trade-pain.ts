/**
 * A first line for a trade page that names the contractor's own problem before the count
 * (owner 2026-12-14, "sure"), on three trades first so taps can be compared with the others for a
 * week: janitorial, landscaping, HVAC.
 *
 * Each line is a general fact about how public work is bought in that trade, true in any month and
 * any state: no numbers, no promise of work, nothing about a particular bid. PURE.
 */
export const TRADE_PAIN_LINES: Readonly<Record<string, string>> = {
  janitorial: "Private clients can cancel on short notice. Public cleaning contracts usually run a year, with renewals.",
  landscaping: "Public mowing and grounds contracts are bid months ahead and run the whole season.",
  hvac: "A county or school maintenance contract is scheduled service work for the length of the contract, not one-off calls.",
};

/** The line for a trade page, or null for a trade that has none yet. */
export function tradePainLine(tradeSlug: string | null | undefined): string | null {
  return TRADE_PAIN_LINES[String(tradeSlug ?? "").toLowerCase()] ?? null;
}
