/**
 * The line a visitor sees when they come back to the same bid list again without buying (owner
 * 2026-12-01, "sales line, yes": one visitor loaded the North Carolina janitorial list ten times in
 * three hours and the page said the same thing on the tenth visit as on the first).
 *
 * Counted on the visitor's own device, per list. A reload a moment later is the same visit.
 */
export const RETURN_VISIT_SHOW_AT = 3;
/** Loads closer together than this are one visit. */
export const RETURN_VISIT_GAP_MS = 10 * 60_000;
export const returnVisitKey = (path: string): string => `contrax_list_visits:${path.split("?")[0].toLowerCase().slice(0, 120)}`;

export interface ReturnVisits {
  n: number;
  at: number;
}

/** The count after this load. PURE. */
export function nextReturnVisits(prev: ReturnVisits | null, now: number): ReturnVisits {
  if (!prev || !Number.isFinite(prev.n) || !Number.isFinite(prev.at) || prev.n < 1) return { n: 1, at: now };
  return now - prev.at >= RETURN_VISIT_GAP_MS ? { n: Math.min(prev.n + 1, 999), at: now } : prev;
}

export function parseReturnVisits(raw: string | null): ReturnVisits | null {
  try {
    const v = JSON.parse(raw ?? "") as ReturnVisits;
    return v && typeof v.n === "number" && typeof v.at === "number" ? v : null;
  } catch {
    return null;
  }
}

export const RETURN_VISIT_HEAD = "Back again?";
/** "$19 a month opens every official notice on this list, and emails you each new one at 6 AM." PURE. */
export function returnVisitLine(price: number | string): string {
  return `$${price} a month opens every official notice on this list, and emails you each new one at 6 AM.`;
}
