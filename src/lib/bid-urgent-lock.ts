/**
 * The lock at the top of a bid page, with the pressure the bid itself carries (owner 2026-12-11,
 * "do 1 through 6", "just go live with it"): 65 visitors sent by ChatGPT read a bid in a week, all
 * of them saw the lock, and 4 tapped it. Every line here is true of the bid on the page: its own
 * deadline, its own published value, its own posting date, a real count. Nothing is invented, and a
 * fact the bid does not have prints nothing. PURE wording, shared with the test.
 */

/** Whole days until the deadline; null when there is none or it has passed. */
export function daysUntil(due: string | null | undefined, now: number = Date.now()): number | null {
  if (!due) return null;
  const t = new Date(due).getTime();
  if (Number.isNaN(t)) return null;
  const days = Math.ceil((t - now) / 86_400_000);
  return days < 0 ? null : days;
}

/** 1. The countdown, in large type: "CLOSES IN 11 DAYS", "CLOSES WITHIN 24 HOURS". `soon` (a week or less) turns it red. */
export function urgentCountdown(due: string | null | undefined, now: number = Date.now()): { text: string; soon: boolean } | null {
  const d = daysUntil(due, now);
  if (d == null) return null;
  // Days are rounded up, the same as the "N days left" label on the page, so the last day is
  // worded as hours: "tomorrow" would be wrong for a bid that closes this evening.
  const text = d <= 1 ? "CLOSES WITHIN 24 HOURS" : `CLOSES IN ${d} DAYS`;
  return { text, soon: d <= 7 };
}

/** 2. The size of the job beside the price, only when the agency published a figure. */
export function urgentValueLine(value: string | null | undefined, price: number | string): string | null {
  const v = String(value ?? "").trim();
  return /\d/.test(v) ? `${v} contract. $${price} to open the documents.` : null;
}

/** 3. What is lost by waiting: "After Dec 22 this bid is gone." `dueDay` is the page's own date text. */
export function urgentLossLine(dueDay: string | null | undefined): string | null {
  const d = String(dueDay ?? "").trim();
  return d ? `After ${d} this bid is gone. The plans and bid form are one tap away.` : null;
}

/** 4. Why it is needed. */
export const URGENT_NEED_LINE = "You can't bid this job without the official notice and forms. Members open them here.";

/** 5a. "Posted today", "Posted yesterday", "Posted 5 days ago"; nothing once it is more than two weeks old. */
export function urgentPostedLine(postedAt: string | null | undefined, now: number = Date.now()): string | null {
  if (!postedAt) return null;
  const t = new Date(postedAt).getTime();
  if (Number.isNaN(t) || t > now) return null;
  const days = Math.floor((now - t) / 86_400_000);
  if (days > 14) return null;
  return days === 0 ? "Posted today" : days === 1 ? "Posted yesterday" : `Posted ${days} days ago`;
}

/** 5b. "14 new bids in Virginia this week"; nothing for a count under two or an unknown state. */
export function urgentNewInStateLine(count: number | null | undefined, stateName: string | null | undefined): string | null {
  const n = Number(count);
  const st = String(stateName ?? "").trim();
  return Number.isInteger(n) && n >= 2 && st ? `${n.toLocaleString("en-US")} new bids in ${st} this week` : null;
}

/** 6. The button names the thing bought and its price. */
export const URGENT_BUTTON_LEAD = "Open this bid's documents";
export function urgentButton(price: number | string): string {
  return `${URGENT_BUTTON_LEAD}: $${price}`;
}
