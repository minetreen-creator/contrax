import { createServerFn } from "@tanstack/react-start";
import { AREA_CARDS_MAX, AREA_MIN, buildAreaMap, type AreaCard, type AreaMap, type AreaRow } from "./area-map";
import { marketCard, MARKET_PAGES } from "./market-pages";
import type { LiveSampleRow } from "./private-samples";
import { projectKeyOk, projectPath, projectSlug } from "./project-pages";

/** The public map's numbers. Counts by ZIP code only; no address or name leaves the server. */
// The homepage asks for this too, so one answer is kept for 30 minutes and the database is not asked per visitor.
let memo: { at: number; map: AreaMap } | null = null;
export const getAreaMap = createServerFn({ method: "GET" }).handler(async (): Promise<AreaMap> => {
  if (memo && Date.now() - memo.at < 30 * 60_000) return memo.map;
  try {
    const { sql } = await import("~/db");
    const rows = (await sql()`
      WITH z AS (
        SELECT source, kind, SUBSTRING(address FROM '([0-9]{5})(-[0-9]{4})?[^0-9]*$') AS zip,
               LOWER(REGEXP_REPLACE(address, '[^a-zA-Z0-9]', '', 'g')) AS site,
               COALESCE(applied_at, issued_at, first_seen::date) AS d
        FROM private_leads
        WHERE address ~ '(^|[^0-9])[0-9]{5}(-[0-9]{4})?[^0-9]*$'
      )
      SELECT source, zip, COUNT(DISTINCT site)::int AS n,
             COUNT(DISTINCT site) FILTER (WHERE d >= CURRENT_DATE - 30)::int AS month,
             COUNT(DISTINCT site) FILTER (WHERE kind = 'plan')::int AS early
      FROM z WHERE zip IS NOT NULL GROUP BY source, zip`) as AreaRow[];
    const t = (await sql()`
      WITH k AS (SELECT source, kind, COALESCE(NULLIF(LOWER(REGEXP_REPLACE(address, '[^a-zA-Z0-9]', '', 'g')), ''), ref) AS site, COALESCE(applied_at, issued_at, first_seen::date) AS d FROM private_leads)
      SELECT source, COUNT(DISTINCT site)::int AS n, COUNT(DISTINCT site) FILTER (WHERE d >= CURRENT_DATE - 30)::int AS month, COUNT(DISTINCT site) FILTER (WHERE kind = 'plan')::int AS early
      FROM k GROUP BY source`) as { source: string; n: number; month: number; early: number }[];
    const mod = await import("../data/zip-points.json");
    const points = (mod.default ?? mod) as unknown as Record<string, [number, number]>;
    const map = buildAreaMap(rows, Object.fromEntries(t.map((r) => [r.source, r.n])), points, undefined, Object.fromEntries(t.map((r) => [r.source, { month: r.month, early: r.early }])));
    if (map.spots.length) memo = { at: Date.now(), map };
    return map;
  } catch (e) {
    console.error("[area-map] unavailable:", (e as Error).message);
    return { spots: [], cities: [], projects: 0, markets: 0 };
  }
});

/**
 * Masked cards for the circle a visitor tapped (2026-12-28, at the founder's request). The same cards the market pages show:
 * what the project is, its place and month, and a link to its page. A ZIP code with fewer than AREA_MIN
 * projects answers with nothing, the same as its circle.
 */
export const getAreaCards = createServerFn({ method: "GET" })
  .validator((d: unknown) => {
    const o = (d ?? {}) as { market?: unknown; zip?: unknown };
    const zip = String(o.zip ?? "");
    return { market: String(o.market ?? "").slice(0, 60), zip: /^[0-9]{5}$/.test(zip) ? zip : "" };
  })
  .handler(async ({ data }): Promise<AreaCard[]> => {
    const page = MARKET_PAGES.find((p) => p.market === data.market);
    if (!page || page.sources.length === 0) return [];
    try {
      const { sql } = await import("~/db");
      const sources = [...page.sources];
      const tail = data.zip ? `(^|[^0-9])${data.zip}(-[0-9]{4})?[^0-9]*$` : "";
      if (data.zip) {
        const c = (await sql()`SELECT COUNT(DISTINCT LOWER(REGEXP_REPLACE(address, '[^a-zA-Z0-9]', '', 'g')))::int AS n FROM private_leads WHERE source = ANY(${sources}::text[]) AND address ~ ${tail}`) as { n: number }[];
        if ((c[0]?.n ?? 0) < AREA_MIN) return [];
      }
      const rows = (await sql()`
        SELECT source, kind, locality, title, value::text AS value, sqft::text AS sqft, status, applied_at::text AS applied, issued_at::text AS issued,
               substr(md5(source || ':' || ref), 1, 10) AS key
        FROM private_leads
        WHERE source = ANY(${sources}::text[]) AND (${tail} = '' OR address ~ ${tail})
          AND COALESCE(applied_at, issued_at) <= NOW() + INTERVAL '1 day'
        ORDER BY COALESCE(applied_at, issued_at) DESC NULLS LAST, value DESC NULLS LAST
        LIMIT 60`) as (LiveSampleRow & { key: string; kind: string | null })[];
      const cards: AreaCard[] = [];
      for (const r of rows) {
        const card = marketCard(r);
        if (!card || cards.some((x) => x.what === card.what && x.when === card.when)) continue;
        cards.push(projectKeyOk(r.key) ? { ...card, path: projectPath(page.market, projectSlug(card.what, r.key)) } : card);
        if (cards.length >= AREA_CARDS_MAX) break;
      }
      return cards;
    } catch (e) {
      console.error("[area-map] cards unavailable:", (e as Error).message);
      return [];
    }
  });
