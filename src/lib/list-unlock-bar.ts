/**
 * The bar pinned to the bottom of a trade-and-state bid list (owner 2026-12-11): 47 of 104 visitors
 * sent by ChatGPT in a week landed on one of these lists, most left from it, and the bar there
 * offered a daily email and only showed after a long scroll. It now says what the $19 opens for the
 * list on the page, with the list's own count, and shows after a short scroll or a few seconds.
 * PURE wording, shared with the test.
 */

/** "Open the documents for all 272 Virginia construction bids"; null for an empty list. */
export function listUnlockText(count: number | null | undefined, what: string | null | undefined): string | null {
  const n = Number(count);
  const w = String(what ?? "").replace(/\s+/g, " ").trim();
  if (!Number.isInteger(n) || n < 1 || !w) return null;
  return n === 1 ? `Open the documents for the 1 ${w} bid` : `Open the documents for all ${n.toLocaleString("en-US")} ${w} bids`;
}

/** The bar's button names the action and keeps the price monthly: "Open all 274 bids: $19 a month". */
export function listUnlockButton(count: number | null | undefined, price: number | string): string | null {
  const n = Number(count);
  if (!Number.isInteger(n) || n < 1) return null;
  return n === 1 ? `Open this bid: $${price} a month` : `Open all ${n.toLocaleString("en-US")} bids: $${price} a month`;
}

/** How soon the bar may show on a list: a short scroll, or this long on the page. */
export const LIST_BAR_SCROLL_PX = 150;
export const LIST_BAR_DELAY_MS = 5000;
