/**
 * Picking up a $5 checkout someone started (owner 2026-11-08: "when someone signed up after starting
 * checkout, offer them the $5 checkout again right away").
 *
 * When a checkout opens, this browser remembers the plan and the time. If the person comes back on a
 * free Basic account within 48 hours without having paid, the upgrade bar says so and one tap opens
 * the checkout again. Stored only in this browser; cleared once a checkout succeeds.
 */
const KEY = "contrax_checkout_started";
export const RESUME_WINDOW_MS = 48 * 3_600_000;

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const store = (): Store | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

export function rememberCheckoutStarted(plan: string, now: number = Date.now(), s: Store | null = store()): void {
  try {
    s?.setItem(KEY, JSON.stringify({ plan, at: now }));
  } catch {
    /* storage blocked */
  }
}

/** The plan of a checkout started in the last 48 hours, else null. */
export function startedCheckoutPlan(now: number = Date.now(), s: Store | null = store()): string | null {
  try {
    const v = JSON.parse(s?.getItem(KEY) ?? "null") as { plan?: unknown; at?: unknown } | null;
    if (!v || typeof v.plan !== "string" || typeof v.at !== "number") return null;
    return now - v.at >= 0 && now - v.at <= RESUME_WINDOW_MS ? v.plan : null;
  } catch {
    return null;
  }
}

export function clearCheckoutStarted(s: Store | null = store()): void {
  try {
    s?.removeItem(KEY);
  } catch {
    /* storage blocked */
  }
}

// ── The bid a $5 checkout was started from (owner 2026-11-08) ────────────────────────────────────
// "Open this bid: $5" should end on that bid, unlocked, not on a generic page. Same browser-only,
// 48-hour, cleared-on-use rules as above.
const BID_KEY = "contrax_checkout_bid";

export function rememberCheckoutBid(bidId: number, now: number = Date.now(), s: Store | null = store()): void {
  if (!Number.isInteger(bidId) || bidId <= 0) return;
  try {
    s?.setItem(BID_KEY, JSON.stringify({ bidId, at: now }));
  } catch {
    /* storage blocked */
  }
}

/** The bid to open after a successful checkout (started in the last 48 hours), else null. */
export function checkoutBidToOpen(now: number = Date.now(), s: Store | null = store()): number | null {
  try {
    const v = JSON.parse(s?.getItem(BID_KEY) ?? "null") as { bidId?: unknown; at?: unknown } | null;
    if (!v || typeof v.bidId !== "number" || !Number.isInteger(v.bidId) || v.bidId <= 0 || typeof v.at !== "number") return null;
    return now - v.at >= 0 && now - v.at <= RESUME_WINDOW_MS ? v.bidId : null;
  } catch {
    return null;
  }
}

export function clearCheckoutBid(s: Store | null = store()): void {
  try {
    s?.removeItem(BID_KEY);
  } catch {
    /* storage blocked */
  }
}

/**
 * Back to the list (owner 2026-12-03). A buyer came from Facebook to a state and trade list, paid in
 * four minutes without opening a bid, and then spent 25 minutes in the dashboard, awards and
 * compliance pages without opening one notice: only a checkout begun on a bid page sent the buyer
 * back to where they were. A list page now leaves its own address here, and a paid checkout with no
 * bid to open returns to it, unlocked. Only our own /contracts-in/ pages are ever stored or opened.
 */
const LIST_KEY = "contrax.checkoutList";
const LIST_WINDOW_MS = 6 * 60 * 60 * 1000;
const LIST_PATH = /^\/contracts-in\/[a-z-]{2,40}(\/[a-z0-9-]{2,60})?$/;

export function rememberListPage(path: string, now: number = Date.now(), s: Store | null = store()): void {
  if (!LIST_PATH.test(path)) return;
  try {
    s?.setItem(LIST_KEY, JSON.stringify({ path, at: now }));
  } catch {
    /* storage blocked */
  }
}

/** The list to reopen after a successful checkout (seen in the last six hours), else null. */
export function checkoutListToOpen(now: number = Date.now(), s: Store | null = store()): string | null {
  try {
    const v = JSON.parse(s?.getItem(LIST_KEY) ?? "null") as { path?: unknown; at?: unknown } | null;
    if (!v || typeof v.path !== "string" || !LIST_PATH.test(v.path) || typeof v.at !== "number") return null;
    return now - v.at >= 0 && now - v.at <= LIST_WINDOW_MS ? v.path : null;
  } catch {
    return null;
  }
}

export function clearCheckoutList(s: Store | null = store()): void {
  try {
    s?.removeItem(LIST_KEY);
  } catch {
    /* storage blocked */
  }
}
