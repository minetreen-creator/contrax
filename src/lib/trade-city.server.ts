/** Counts of projects that name each trade, by market (trade-city.ts). Server only; one read of the titles, kept for six hours. */
import { sql } from "~/db";
import { MARKET_PAGES } from "./market-pages";
import { TRADE_CITY_TRADES, tradeMatches, type TradeCityCount } from "./trade-city";

const SIX_HOURS = 6 * 3600 * 1000;
let memo: { at: number; counts: TradeCityCount[]; totals: Record<string, number> } | null = null;

export async function loadTradeCity(now = Date.now()): Promise<{ counts: TradeCityCount[]; totals: Record<string, number> }> {
  if (memo && now - memo.at < SIX_HOURS) return memo;
  const sources = [...new Set(MARKET_PAGES.flatMap((p) => [...p.sources]))];
  const rows = (await sql()`
    SELECT source, title FROM private_leads
    WHERE source = ANY(${sources}::text[]) AND COALESCE(applied_at, issued_at) <= NOW() + INTERVAL '1 day'`) as { source: string; title: string | null }[];
  const bySource = new Map<string, string[]>();
  for (const r of rows) { const a = bySource.get(r.source) ?? []; a.push(r.title ?? ""); bySource.set(r.source, a); }
  const counts: TradeCityCount[] = [];
  const totals: Record<string, number> = {};
  for (const p of MARKET_PAGES) {
    const titles = p.sources.flatMap((s) => bySource.get(s) ?? []);
    totals[p.market] = titles.length;
    for (const t of TRADE_CITY_TRADES) counts.push({ market: p.market, trade: t.slug, n: tradeMatches(titles, t.tradeId) });
  }
  memo = { at: now, counts, totals };
  return memo;
}
