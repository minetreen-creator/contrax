/**
 * "Similar open bids near you" on /bid/$id (owner 2026-10-26): visitors who
 * reach a bid page from Radar's "Open now" box left from it. The box shows a
 * few real open bids in the same state, matched on the NAICS code (exact
 * first, then its 4-digit industry group), and opens Radar on that search.
 */

/** Owner 2026-11-11: 3 → 8, so each bid page links to more open bids (for visitors and search engines). */
export const SIMILAR_BIDS_LIMIT = 8;

/** NAICS prefixes to try, most specific first. Empty when the code is unusable. */
export function similarNaicsPrefixes(naics: string | null | undefined): string[] {
  const code = (naics ?? "").trim();
  if (!/^\d{6}$/.test(code)) return [];
  return [code, code.slice(0, 4)];
}

/** The Radar search for "all of these" — runs on arrival (deep link with a trade). */
export function similarRadarHref(naics: string | null | undefined, state: string | null | undefined): string | null {
  const code = (naics ?? "").trim();
  if (!/^\d{6}$/.test(code)) return null;
  const p = new URLSearchParams({ trade: code });
  if (state) p.set("state", state);
  return `/radar?${p.toString()}`;
}

/**
 * Owner 2026-12-08: a job listed twice (the agency's own posting and a copy on another board) showed
 * its copy in the page's own "similar bids" box, with the buyer's name the page hides
 * ("Hampton Regional Medical Center Roof Replacement" under a page titled "Roof Replacement").
 * Two listings are the same job when they close on the same day and one title holds the other. PURE.
 */
const squash = (t: string | null | undefined) => String(t ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const dayOf = (d: string | Date | null | undefined) => { const t = d ? new Date(d).getTime() : NaN; return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null; };
export function isSameJob(a: { title: string | null; due: string | Date | null }, b: { title: string | null; due: string | Date | null }): boolean {
  const ta = squash(a.title), tb = squash(b.title);
  if (ta.length < 8 || tb.length < 8) return false;
  const da = dayOf(a.due), db = dayOf(b.due);
  if (!da || da !== db) return false;
  return ta.includes(tb) || tb.includes(ta);
}
