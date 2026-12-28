import { PRIVATE_TRADES } from "./private-list";
import { tradeFit } from "./trade-fit";

/**
 * The trade finder (owner 2026-12-28, "yes"): pick a market and a trade, press one button, see how many
 * projects on that market's list may fit the trade, with three masked real projects and the reason each
 * fits. Two kinds of match are counted and shown apart, never blended into one claim:
 *  - direct: the filing's own words name the trade's work;
 *  - possible: the filing names a kind of project that usually includes that work.
 * A project that fits neither is not counted. Addresses, names and phones are never part of the answer.
 */
export type FinderRow = { title: string; recent: boolean; hasContractor: boolean };
export type FinderCard = { what: string; where: string; when: string; why: string; direct: boolean; path?: string };
export type FinderCounts = { total: number; direct: number; possible: number; month: number; contractor: number };
export type FinderResult = FinderCounts & { market: string; trade: string; tradeName: string; listed: number; cards: FinderCard[] };

export const FINDER_CARDS = 3;
/** Below this many matches the result says so plainly instead of selling it. */
export const FINDER_THIN = 10;

/** PURE: count the rows that fit a trade. Every counted row passed tradeFit; nothing is estimated. */
export function finderCounts(rows: FinderRow[], trade: string): FinderCounts {
  const out: FinderCounts = { total: 0, direct: 0, possible: 0, month: 0, contractor: 0 };
  for (const r of rows) {
    const fit = tradeFit(trade, r.title);
    if (!fit) continue;
    out.total++;
    if (fit.level === "named") out.direct++; else out.possible++;
    if (r.recent) out.month++;
    if (r.hasContractor) out.contractor++;
  }
  return out;
}

export const finderTradeName = (trade: string): string => PRIVATE_TRADES.find((t) => t.id === trade)?.name ?? "";
/**
 * The headline leads with the direct matches only (seen on the first live run, 2026-12-28: Raleigh plumbing came back
 * "356 of 499", and 324 of those were possible matches; one blended number oversold it). Possible matches are a
 * second, separate sentence.
 */
export const finderHeadline = (r: FinderResult): string =>
  r.total === 0
    ? `No projects on the ${r.market} list fit ${r.tradeName} right now.`
    : r.direct === 0
      ? `No ${r.market} filing names ${r.tradeName} work by name right now`
      : `${r.direct.toLocaleString("en-US")} ${r.direct === 1 ? "project" : "projects"} on the ${r.market} list ${r.direct === 1 ? "names" : "name"} ${r.tradeName} work in the filing`;
export const finderSplit = (r: FinderCounts & { market?: string; listed?: number }): string =>
  `${r.direct > 0 ? "Another " : ""}${r.possible.toLocaleString("en-US")} ${r.possible === 1 ? "is" : "are"} the kind of project that usually includes it, such as a new building, a build-out, a restaurant or medical space.${r.listed ? ` ${r.listed.toLocaleString("en-US")} projects are on the ${r.market} list in all.` : ""}`;
export const finderThinLine = (r: FinderResult): string =>
  r.total === 0
    ? "That is the honest answer today. The readers run every day, and other trades or a nearby market may show more."
    : r.total < FINDER_THIN
      ? `Only ${r.total} ${r.total === 1 ? "project fits" : "projects fit"} this trade here right now. Look at them before you decide.`
      : "";
export const FINDER_TILES: readonly { key: "possible" | "month" | "contractor"; label: string }[] = [
  { key: "possible", label: "possible matches, by kind of project" },
  { key: "month", label: "of all matches were filed in the last 30 days" },
  { key: "contractor", label: "of all matches name a contractor, owner or architect to call" },
];
export const FINDER_HEAD = "How many jobs fit your trade in your city?";
export const FINDER_BUTTON = "Show me";
export const FINDER_EVENT = "trade_finder";

/**
 * Not live for visitors until the owner has looked at it (2026-12-28: "no deployment until you've reviewed
 * and approved"). Until this is true, only an address ending in ?preview=finder shows the finder; everyone
 * else sees the market picker as before.
 */
export const TRADE_FINDER_LIVE = false;
export const TRADE_FINDER_PREVIEW = "finder";
