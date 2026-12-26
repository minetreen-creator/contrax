/** One trade in one market (trade-city.ts). The database is read inside the server functions only. */
import { createServerFn } from "@tanstack/react-start";
import { marketCard, marketFromSlug, type MarketCard } from "./market-pages";
import { projectKeyOk, projectPath, projectSlug, type ProjectRow } from "./project-pages";
import { TRADE_CITY_CARDS, TRADE_CITY_MIN, tradeCityPairs, tradeCityTrade, tradeNames, type TradeCityCount, type TradeCityData } from "./trade-city";

export const getTradeCity = createServerFn({ method: "GET" })
  .validator((d: unknown) => ({
    trade: String((d as { trade?: unknown })?.trade ?? "").toLowerCase().slice(0, 60),
    market: String((d as { market?: unknown })?.market ?? "").toLowerCase().slice(0, 60),
  }))
  .handler(async ({ data }): Promise<TradeCityData> => {
    const t = tradeCityTrade(data.trade);
    const page = marketFromSlug(data.market);
    if (!t || !page || page.sources.length === 0) return null;
    try {
      const { loadTradeCity } = await import("./trade-city.server");
      const { counts, totals } = await loadTradeCity();
      const matched = counts.find((c) => c.market === page.market && c.trade === t.slug)?.n ?? 0;
      if (matched < TRADE_CITY_MIN) return null;
      const { sql } = await import("~/db");
      const sources = [...page.sources];
      const rows = (await sql()`
        SELECT source, kind, locality, title, value::text AS value, sqft::text AS sqft, status, applied_at::text AS applied, issued_at::text AS issued,
               substr(md5(source || ':' || ref), 1, 10) AS key
        FROM private_leads
        WHERE source = ANY(${sources}::text[]) AND COALESCE(applied_at, issued_at) <= NOW() + INTERVAL '1 day'
        ORDER BY COALESCE(applied_at, issued_at) DESC NULLS LAST, value DESC NULLS LAST
        LIMIT 4000`) as ProjectRow[];
      const cards: MarketCard[] = [];
      for (const r of rows) {
        if (!tradeNames(r.title, t.tradeId)) continue;
        const card = marketCard(r);
        if (!card) continue;
        cards.push(projectKeyOk(r.key) ? { ...card, path: projectPath(page.market, projectSlug(card.what, r.key)) } : card);
        if (cards.length >= TRADE_CITY_CARDS) break;
      }
      const pairs = tradeCityPairs(counts);
      return {
        market: page.market, marketSlug: page.slug, trade: t.slug, total: totals[page.market] ?? 0, matched, cards,
        cities: pairs.filter((c) => c.trade === t.slug && c.market !== page.market).sort((a, b) => b.n - a.n).map((c) => ({ market: c.market, n: c.n })),
        trades: pairs.filter((c) => c.market === page.market && c.trade !== t.slug).sort((a, b) => b.n - a.n).map((c) => ({ slug: c.trade, n: c.n })),
      };
    } catch (e) {
      console.error("[trade-city] unavailable:", (e as Error).message);
      return null;
    }
  });

/** Every trade-and-market pair that has a page, with its count, for the trade pages' links. */
export const getTradeCityPairs = createServerFn({ method: "GET" }).handler(async (): Promise<TradeCityCount[]> => {
  try {
    const { loadTradeCity } = await import("./trade-city.server");
    return tradeCityPairs((await loadTradeCity()).counts);
  } catch (e) {
    console.error("[trade-city] pairs unavailable:", (e as Error).message);
    return [];
  }
});
