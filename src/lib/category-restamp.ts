/**
 * Re-filing stored bids under today's rules (owner 2026-12-06, "yes to all"), with the safeguards
 * set that day: only a category this site's own rules wrote is ever replaced, a source's own label
 * ("Commodity", "Personal Services") is left alone, and the job that uses this touches the category
 * and nothing else. PURE.
 */
import { mapCategory } from "~/lib/trade-classification";

/** The categories mapCategory itself writes. A stored value outside this set came from the source. */
export const OWN_CATEGORIES: ReadonlySet<string> = new Set([
  "Other", "Construction", "IT Services", "Security", "Plumbing & Electrical", "HVAC", "Landscaping", "Transportation", "Janitorial",
  // Added 2026-12-06.
  "Pest Control", "Elevator", "Waste & Recycling", "Facilities Maintenance", "Security Systems",
]);

/** The category this bid should move to, or null when it stays where it is. */
export function restampMove(stored: string | null | undefined, title: string | null | undefined, description: string | null | undefined): string | null {
  const old = String(stored ?? "");
  if (!OWN_CATEGORIES.has(old)) return null;
  const next = mapCategory("", String(title ?? ""), String(description ?? ""));
  return next === old ? null : next;
}
