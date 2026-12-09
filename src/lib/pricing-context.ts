/**
 * The list a visitor was reading, carried to the pricing page (owner 2026-12-09, "1,2"). A visitor
 * opened the Virginia construction list, went to pricing within a minute and left: the pricing page
 * had forgotten the state and the trade. A state-and-trade list now leaves its own name, count and a
 * few titles in this tab's storage, and pricing shows them above the button. Only what the list page
 * already shows publicly is kept (title, place, due date), and only for six hours.
 */
type Store = Pick<Storage, "getItem" | "setItem">;
const KEY = "contrax.pricingList";
const WINDOW_MS = 6 * 60 * 60 * 1000;
const PATH = /^\/contracts-in\/[a-z-]{2,40}\/[a-z0-9-]{2,60}$/;
export const PRICING_CONTEXT_ROWS = 5;
/** A title shown on pricing should still be open when the buyer gets to it. */
const SOON_MS = 10 * 86_400_000;

export interface PricingListRow { title: string; place: string; due: string | null }
export interface PricingListContext { path: string; name: string; label: string; count: number; rows: PricingListRow[] }

function store(): Store | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}
const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** The rows to show: ones with ten or more days left first, in the order the list had them. */
export function pricingRows(bids: readonly { title?: unknown; location?: unknown; due_date?: unknown }[], now: number = Date.now()): PricingListRow[] {
  const rows = bids
    .map((b) => {
      const due = typeof b.due_date === "string" && Number.isFinite(new Date(b.due_date).getTime()) ? b.due_date : null;
      return { title: clean(b.title, 110), place: clean(b.location, 60), due };
    })
    .filter((r) => r.title.length > 3);
  const roomy = rows.filter((r) => r.due && new Date(r.due).getTime() - now >= SOON_MS);
  const rest = rows.filter((r) => !roomy.includes(r));
  return [...roomy, ...rest].slice(0, PRICING_CONTEXT_ROWS);
}

export function rememberListContext(
  a: { path: string; name: string | null | undefined; label: string | null | undefined; count: number; bids: readonly { title?: unknown; location?: unknown; due_date?: unknown }[] },
  now: number = Date.now(),
  s: Store | null = store(),
): void {
  const name = clean(a.name, 40);
  const label = clean(a.label, 60);
  if (!PATH.test(a.path) || !name || !label || !(a.count > 0)) return;
  try {
    s?.setItem(KEY, JSON.stringify({ path: a.path, name, label, count: Math.floor(a.count), rows: pricingRows(a.bids, now), at: now }));
  } catch {
    /* storage blocked */
  }
}

/** The list seen in this tab in the last six hours, else null. Everything read back is checked again. */
export function pricingListContext(now: number = Date.now(), s: Store | null = store()): PricingListContext | null {
  try {
    const v = JSON.parse(s?.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!v || typeof v.path !== "string" || !PATH.test(v.path) || typeof v.at !== "number") return null;
    if (now - v.at < 0 || now - v.at > WINDOW_MS) return null;
    const name = clean(v.name, 40);
    const label = clean(v.label, 60);
    const count = typeof v.count === "number" && v.count > 0 ? Math.floor(v.count) : 0;
    if (!name || !label || !count) return null;
    // Stored rows carry place and due under their own names.
    const stored = Array.isArray(v.rows)
      ? (v.rows as Record<string, unknown>[])
          .map((r) => ({ title: clean(r?.title, 110), place: clean(r?.place, 60), due: typeof r?.due === "string" ? r.due : null }))
          .filter((r) => r.title.length > 3)
          .slice(0, PRICING_CONTEXT_ROWS)
      : [];
    return { path: v.path, name, label, count, rows: stored };
  } catch {
    return null;
  }
}

/** "Dec 21", for a row's due date. */
export function pricingDue(due: string | null): string {
  if (!due) return "";
  const d = new Date(due);
  return Number.isFinite(d.getTime()) ? d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" }) : "";
}
