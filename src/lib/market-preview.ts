/**
 * The market picker and the freshness line (owner 2026-12-21, two review notes he passed along: "a
 * plumber in Seattle doesn't care about the national count", and a bold "new this week" figure beside
 * the total). Counts only, straight from the stored projects: no address, name or phone (no freebies).
 * "This week" counts the date on the record itself (filed or issued in the last 7 days), never the day
 * Contrax first read it, so a newly added city cannot inflate the figure. Pure and client-safe.
 */
import { MARKET_PAGES } from "./market-pages";

export type SourceCount = { source: string; total: number; early: number; week: number; named: number };
export type MarketBreakdown = { market: string; slug: string; total: number; early: number; week: number; named: number };
export type MarketPreviewData = { markets: MarketBreakdown[]; week: number };

/** One row per market that has stored projects, in the order the site lists the markets. */
export function marketBreakdowns(rows: SourceCount[]): MarketPreviewData {
  const sum = (sources: readonly string[], key: "total" | "early" | "week" | "named") =>
    rows.filter((r) => sources.includes(r.source)).reduce((n, r) => n + (Number(r[key]) || 0), 0);
  const markets = MARKET_PAGES.map((p) => ({
    market: p.market, slug: p.slug,
    total: sum(p.sources, "total"), early: sum(p.sources, "early"), week: sum(p.sources, "week"), named: sum(p.sources, "named"),
  })).filter((m) => m.total > 0);
  return { markets, week: markets.reduce((n, m) => n + m.week, 0) };
}

/** "412 projects filed in the last 7 days across 29 markets", or nothing when the figure is not known. */
export function freshnessLine(data: MarketPreviewData | null): string {
  if (!data || data.week <= 0) return "";
  return `${data.week.toLocaleString("en-US")} projects filed in the last 7 days across ${data.markets.length} markets`;
}

export const MARKET_PREVIEW_HEADING = "How many jobs are in your city right now?";
export const MARKET_PREVIEW_TILES: readonly { key: "early" | "week" | "named"; label: string }[] = [
  { key: "early", label: "before a builder is picked (rezonings and site plans)" },
  { key: "week", label: "filed in the last 7 days" },
  { key: "named", label: "name the contractor or owner" },
];
