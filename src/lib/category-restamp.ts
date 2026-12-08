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

/**
 * The category a bid is saved under when it arrives (owner 2026-12-08: "yes"). Some readers label
 * a bid themselves, and each sync wrote that label back over the re-filed one, so a corrected bid
 * went back to its old place within four hours. Filing by the same rule on arrival makes the
 * correction stick and puts a new bid in the right place the first time. A source's own label
 * outside this site's categories is still left alone. PURE.
 */
export function filedCategory<T extends string | null | undefined>(category: T, title: string | null | undefined, description: string | null | undefined): T | string {
  return restampMove(category, title, description) ?? category;
}
