/**
 * Re-filing a federal notice that was stored as "United States" (owner 2026-12-11, "yes"): the
 * choice of its real location, kept apart from the job so it can be tested. PURE.
 */
import { titlePlace } from "./title-place";

export const VAGUE_LOCATION = "United States";

/** The notice id the detail page is keyed by, from a stored `sam-<id>` external id; null for any other row. */
export function samNoticeId(externalId: string | null | undefined): string | null {
  const m = /^sam-([0-9a-f]{32})$/i.exec(String(externalId ?? "").trim());
  return m ? m[1] : null;
}

/**
 * The location to store instead: the notice's own place of performance, else the place its title
 * names (the same order the federal reader uses). null when neither names a US state, and the row
 * is then left as it is.
 */
export function refiledLocation(title: string | null | undefined, placeOfPerformance: string | null | undefined): string | null {
  const place = String(placeOfPerformance ?? "").trim();
  if (place && place !== VAGUE_LOCATION) return place;
  const fromTitle = titlePlace(String(title ?? ""));
  return fromTitle && fromTitle !== VAGUE_LOCATION ? fromTitle : null;
}
