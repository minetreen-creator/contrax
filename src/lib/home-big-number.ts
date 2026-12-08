/**
 * The band at the very top of the homepage (owner 2026-11-27: "at the top of the homepage"): one big
 * live number, and under it a search that looks like the product, filled with real open bids.
 * PURE. The number is the same count the bid search prints (contractMap.totals.totalOpen); when it
 * is missing the headline simply has no number. Never a made-up figure.
 */
// Owner 2026-11-30 ("yes"): "contracts", not "jobs". "Jobs" read as employment to a job seeker.
export const BIG_NUMBER_REST = "government contracts open for bids.";
export const BIG_NUMBER_NO_COUNT = "Government contracts open for bids, in every state.";
export const BIG_NUMBER_SUB = "City, county, school, state and federal work. Search it by your trade and state.";
/**
 * Owner 2026-11-30 ("yes"): a person looking for a guard job paid for a year, reading "government
 * jobs" as employment. Shown under the homepage headline and wherever a buyer chooses a plan.
 */
export const NOT_A_JOB_BOARD = "Contrax Government Bids lists government contracts for businesses to bid on. It is not a job board.";
export const BIG_NUMBER_CTA = "Search open bids";
export const BIG_NUMBER_PRICE_NOTE = "Starter is $19 a month.";
/** Owner 2026-11-28: true as of that day (monthly members, and the first yearly one). No count is shown. */
export const BIG_NUMBER_PROOF = "Bids from all 50 states, updated every weekday.";
export const BIG_NUMBER_SEARCH_TEXT = "Open bids by trade and state";
export const BIG_NUMBER_ROWS = 3;

/** "12,345" for a real count; null when there is nothing honest to print. */
export function bigNumber(totalOpen: unknown): string | null {
  const n = Number(totalOpen);
  if (!Number.isFinite(n) || n < 100) return null;
  return Math.floor(n).toLocaleString("en-US");
}

/** "Due Dec 9" from a stored due date; "" when there is none or it cannot be read. */
export function dueShort(due: string | null | undefined): string {
  if (!due) return "";
  const d = new Date(due);
  if (Number.isNaN(d.getTime())) return "";
  return `Due ${d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}`;
}

/**
 * "Closes in 14d" for a bid card (owner 2026-11-30). `soon` is true with a week or less left.
 * null when there is no readable due date or it has passed. PURE.
 */
export function closesIn(due: string | null | undefined, now: number = Date.now()): { label: string; soon: boolean } | null {
  if (!due) return null;
  const t = new Date(due).getTime();
  if (Number.isNaN(t) || t <= now) return null;
  const days = Math.floor((t - now) / 86_400_000);
  if (days < 1) return { label: "Closes today", soon: true };
  return { label: `Closes in ${days}d`, soon: days <= 7 };
}
