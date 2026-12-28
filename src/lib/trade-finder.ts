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
export const finderHeadline = (r: FinderResult): string =>
  r.total === 0
    ? `No projects on the ${r.market} list fit ${r.tradeName} right now.`
    : `${r.total.toLocaleString("en-US")} of the ${r.listed.toLocaleString("en-US")} projects on the ${r.market} list may fit ${r.tradeName}`;
export const finderSplit = (r: FinderCounts): string =>
  `${r.direct.toLocaleString("en-US")} direct: the filing names the work. ${r.possible.toLocaleString("en-US")} possible: the kind of project usually includes it.`;
export const finderThinLine = (r: FinderResult): string =>
  r.total === 0
    ? "That is the honest answer today. The readers run every day, and other trades or a nearby market may show more."
    : r.total < FINDER_THIN
      ? `Only ${r.total} ${r.total === 1 ? "project fits" : "projects fit"} this trade here right now. Look at them before you decide.`
      : "";
export const FINDER_TILES: readonly { key: "direct" | "month" | "contractor"; label: string }[] = [
  { key: "direct", label: "name this work in the filing itself" },
  { key: "month", label: "filed in the last 30 days" },
  { key: "contractor", label: "name a contractor to call" },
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
