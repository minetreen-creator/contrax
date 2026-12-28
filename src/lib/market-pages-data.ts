/** Live numbers and described projects for one market page (market-pages.ts). The database is read inside the server function only. */
import { createServerFn } from "@tanstack/react-start";
import { marketCard, marketFromSlug, marketHasNames, shownName, SHOWN_NOT_NAMED, MARKET_SHOWN_COUNT, MARKET_SHOWN_MIN_AGE_DAYS, type MarketCard, type MarketCounts, type MarketPageData, type MarketShown } from "./market-pages";
import { standardStage } from "./project-stage";
import { aboutCost } from "./private-samples";
import type { LiveSampleRow } from "./private-samples";
import { projectKeyOk, projectPath, projectSlug } from "./project-pages";

export const getMarketPage = createServerFn({ method: "GET" })
  .validator((d: unknown) => String((d as { slug?: unknown })?.slug ?? "").toLowerCase().slice(0, 60))
  .handler(async ({ data }): Promise<MarketPageData> => {
    const page = marketFromSlug(data);
    if (!page || page.sources.length === 0) return null;
    const empty: MarketCounts = { total: 0, early: 0, filed: 0, contractor: 0, designer: 0, owner: 0, month: 0 };
    try {
      const { sql } = await import("~/db");
      const sources = [...page.sources];
      const c = (await sql()`
        SELECT COUNT(*)::int AS total,
               COUNT(*) FILTER (WHERE kind = 'plan')::int AS early,
               COUNT(*) FILTER (WHERE kind <> 'plan')::int AS filed,
               COUNT(*) FILTER (WHERE contractor IS NOT NULL AND contractor <> '')::int AS contractor,
               COUNT(*) FILTER (WHERE designer IS NOT NULL AND designer <> '')::int AS designer,
               COUNT(*) FILTER (WHERE owner IS NOT NULL AND owner <> '')::int AS owner,
               COUNT(*) FILTER (WHERE COALESCE(applied_at, issued_at, first_seen::date) >= CURRENT_DATE - 30)::int AS month
        FROM private_leads WHERE source = ANY(${sources}::text[])`) as MarketCounts[];
      const rows = (await sql()`
        SELECT source, kind, locality, title, value::text AS value, sqft::text AS sqft, status, applied_at::text AS applied, issued_at::text AS issued,
               substr(md5(source || ':' || ref), 1, 10) AS key
        FROM private_leads
        WHERE source = ANY(${sources}::text[]) AND (value BETWEEN 250000 AND 50000000 OR sqft > 2000 OR (value IS NULL AND sqft IS NULL))
          AND COALESCE(applied_at, issued_at) <= NOW() + INTERVAL '1 day'
        ORDER BY COALESCE(applied_at, issued_at) DESC NULLS LAST, value DESC NULLS LAST
        LIMIT 40`) as (LiveSampleRow & { key: string })[];
      const cards: MarketCard[] = [];
      for (const r of rows) {
        const card = marketCard(r);
        if (card && !cards.some((x) => x.what === card.what && x.when === card.when)) cards.push(projectKeyOk(r.key) ? { ...card, path: projectPath(page.market, projectSlug(card.what, r.key)) } : card);
        if (cards.length >= 5) break;
      }
      // Two full records, a few weeks old (owner 2026-12-28). New Jersey is left out: its owner names are not shown anywhere.
      const shown: MarketShown[] = [];
      try {
        const named = marketHasNames(page.market);
        const open = (await sql()`
          SELECT source, kind, locality, title, address, value::text AS value, sqft::text AS sqft, status, applied_at::text AS applied, issued_at::text AS issued, owner, contractor, designer
          FROM private_leads
          WHERE source = ANY(${sources}::text[]) AND source <> 'nj_dca_permits'
            AND address IS NOT NULL AND address <> '' AND value > 0
            AND (NOT ${named} OR (owner IS NOT NULL AND owner <> '') OR (contractor IS NOT NULL AND contractor <> ''))
            AND COALESCE(applied_at, issued_at) BETWEEN CURRENT_DATE - 120 AND CURRENT_DATE - ${MARKET_SHOWN_MIN_AGE_DAYS}::int
          ORDER BY (contractor IS NOT NULL AND contractor <> '') DESC, (sqft > 0) DESC NULLS LAST, md5(source || ':' || ref)
          LIMIT 12`) as (LiveSampleRow & { kind: string | null; address: string; owner: string | null; contractor: string | null; designer: string | null })[];
        for (const r of open) {
          const card = marketCard(r);
          if (!card) continue;
          const owner = shownName(r.owner), contractor = shownName(r.contractor);
          if (named && owner === SHOWN_NOT_NAMED && contractor === SHOWN_NOT_NAMED) continue;
          shown.push({ what: card.what, where: r.locality, when: card.when, stage: standardStage(r), address: r.address, cost: aboutCost(r.value) || "Not listed on the filing", size: Number(r.sqft) > 0 ? `${Math.round(Number(r.sqft)).toLocaleString("en-US")} sq ft` : "Not listed on the filing", owner, contractor, designer: shownName(r.designer) });
          if (shown.length >= MARKET_SHOWN_COUNT) break;
        }
      } catch (e) {
        console.error("[market-page] open records unavailable:", (e as Error).message);
      }
      return { market: page.market, slug: page.slug, counts: c[0] ?? empty, cards, shown };
    } catch (e) {
      console.error("[market-page] numbers unavailable:", (e as Error).message);
      return { market: page.market, slug: page.slug, counts: empty, cards: [] };
    }
  });
