/**
 * The simplified homepage (owner 2026-12-10, "yes" to the light blue mockup with navy cards): one
 * line on who it is for, the live count, one real bid shown large, one button, the founder's note,
 * and everything else in four tiles. Live since 2026-12-10 (owner: "make it live").
 * Set HOME_V2_LIVE to false to put the earlier homepage back; /?preview=v2 always shows this one. PURE.
 */
import type { EverydaySampleBid } from "./sample-bids";

export const HOME_V2_LIVE = true;
export const HOME_V2_PREVIEW_QUERY = "preview=v2";

export const HOME_V2_WHO = "For contractors who want city, county, school and state work";
export const HOME_V2_WHERE = "All 50 states · Based in Virginia";
export const HOME_V2_REST = ["government contracts", "open for bids right now"] as const;
export const HOME_V2_WHAT = "Every open bid from about 1,400 public sources in one list. Pick your trade and state, and new ones arrive in your inbox at 6 every morning.";
export const HOME_V2_BUTTON = "Find bids in my trade and state";
export const HOME_V2_FOUNDER = "Nathaniel Minetree, founder";
export const HOME_V2_FOUNDER_PLACE = "Colonial Heights, Virginia";

/** The $99 card (owner 2026-12-13). It says registering is free, as the product's own page does. */
export const HOME_V2_REGISTER_WHAT = "We write out your state and federal registrations, check your certifications and write your capability statement. You copy in the answers and submit.";
export const HOME_V2_REGISTER_FREE = "Back to you within 3 business days of your answers. Registering with the government is free; we do the legwork. Contrax is not a government agency.";

/** The Bid Desk card (owner 2026-12-13). */
export const HOME_V2_DESK_WHAT = "Every Monday we send the public jobs in your trade near you, already checked for set-asides and size. Pick one and we prepare the bid, then follow up on the result.";
export const HOME_V2_DESK_NOTE = "One state or local bid prepared each month; more are $199 each, federal bids from $495. You set your price and submit. We cannot promise you will win.";

/** True for the owner's preview address (/?preview=v2). */
export function homeV2Preview(search: string): boolean {
  return new URLSearchParams(search).get("preview") === "v2";
}

export interface HomeV2Featured {
  id: number;
  title: string;
  place: string;
  trade: string;
  /** "JAN 26", or "" when the bid has no readable due date. */
  due: string;
}

/** "JAN 26" from a stored due date (UTC day, as the bid pages print it); "" when unreadable. */
export function homeV2Due(due: string | null | undefined): string {
  if (!due) return "";
  const d = new Date(due);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).toUpperCase();
}

/**
 * The one bid shown large: the first of the page's own sample that closes ten or more days out
 * (the owner's rule for anything promoted), else the first with a due date. null when the sample
 * is empty, and the card is then simply not shown. The sample's titles are already the public,
 * buyer-free ones.
 */
export function homeV2Featured(sample: readonly EverydaySampleBid[], now: number = Date.now()): HomeV2Featured | null {
  const dated = sample.filter((b) => b.due_date && !Number.isNaN(new Date(b.due_date).getTime()));
  const pick = dated.find((b) => new Date(b.due_date as string).getTime() - now >= 10 * 86_400_000) ?? dated[0] ?? null;
  if (!pick) return null;
  return { id: pick.id, title: pick.title, place: (pick.location ?? "").trim(), trade: pick.trade, due: homeV2Due(pick.due_date) };
}
