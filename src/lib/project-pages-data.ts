/** One stored project for its public page (project-pages.ts). The database is read inside the server function only. */
import { createServerFn } from "@tanstack/react-start";
import { marketFromSlug } from "./market-pages";
import { MARKET_LIST_SIZE, keyFromSlug, projectLink, projectPage, type MarketProjectList, type ProjectLink, type ProjectPageData, type ProjectRow } from "./project-pages";

export const getProjectPage = createServerFn({ method: "GET" })
  .validator((d: unknown) => ({
    market: String((d as { market?: unknown })?.market ?? "").toLowerCase().slice(0, 60),
    project: String((d as { project?: unknown })?.project ?? "").toLowerCase().slice(0, 120),
  }))
  .handler(async ({ data }): Promise<ProjectPageData> => {
    const page = marketFromSlug(data.market);
    const key = keyFromSlug(data.project);
    if (!page || page.sources.length === 0 || !key) return null;
    try {
      const { sql } = await import("~/db");
      const sources = [...page.sources];
      const one = (await sql()`
        SELECT source, kind, locality, title, value::text AS value, sqft::text AS sqft, status, applied_at::text AS applied, issued_at::text AS issued,
               substr(md5(source || ':' || ref), 1, 10) AS key
        FROM private_leads
        WHERE source = ANY(${sources}::text[]) AND substr(md5(source || ':' || ref), 1, 10) = ${key}
        LIMIT 1`) as ProjectRow[];
      if (one.length === 0) return null;
      const total = (await sql()`SELECT COUNT(*)::int AS n, COUNT(*) FILTER (WHERE COALESCE(applied_at, issued_at, first_seen::date) >= CURRENT_DATE - 30)::int AS month FROM private_leads WHERE source = ANY(${sources}::text[])`) as { n: number; month: number }[];
      const others = (await sql()`
        SELECT source, kind, locality, title, value::text AS value, sqft::text AS sqft, status, applied_at::text AS applied, issued_at::text AS issued,
               substr(md5(source || ':' || ref), 1, 10) AS key
        FROM private_leads
        WHERE source = ANY(${sources}::text[]) AND (value BETWEEN 250000 AND 50000000 OR sqft > 2000 OR (value IS NULL AND sqft IS NULL))
          AND COALESCE(applied_at, issued_at) <= NOW() + INTERVAL '1 day'
        ORDER BY COALESCE(applied_at, issued_at) DESC NULLS LAST, value DESC NULLS LAST
        LIMIT 60`) as ProjectRow[];
      const out = projectPage(page.market, page.slug, total[0]?.n ?? 0, one[0], others, total[0]?.month ?? 0);
      if (!out) return null;
      // What changed (2026-12-28): the dates this project moved, read in the watch module; no name comes back.
      let history: { what: string; when: string }[] = [];
      try {
        const { loadProjectHistory } = await import("./project-watch.server");
        history = await loadProjectHistory(one[0].source, key);
      } catch (e) {
        console.error("[project-page] history unavailable:", (e as Error).message);
      }
      return { ...out, history, key };
    } catch (e) {
      console.error("[project-page] unavailable:", (e as Error).message);
      return null;
    }
  });

/** One page of a market's full list of project links, newest first, so every project page is linked from its market. */
export const getMarketProjectList = createServerFn({ method: "GET" })
  .validator((d: unknown) => ({
    slug: String((d as { slug?: unknown })?.slug ?? "").toLowerCase().slice(0, 60),
    page: Math.min(500, Math.max(1, Math.floor(Number((d as { page?: unknown })?.page) || 1))),
  }))
  .handler(async ({ data }): Promise<MarketProjectList> => {
    const market = marketFromSlug(data.slug);
    const none: MarketProjectList = { links: [], page: 1, pages: 1 };
    if (!market || market.sources.length === 0) return none;
    try {
      const { sql } = await import("~/db");
      const sources = [...market.sources];
      const total = (await sql()`SELECT COUNT(*)::int AS n FROM private_leads WHERE source = ANY(${sources}::text[]) AND COALESCE(applied_at, issued_at) <= NOW() + INTERVAL '1 day'`) as { n: number }[];
      const pages = Math.max(1, Math.ceil((total[0]?.n ?? 0) / MARKET_LIST_SIZE));
      const page = Math.min(data.page, pages);
      const rows = (await sql()`
        SELECT source, kind, locality, title, value::text AS value, sqft::text AS sqft, status, applied_at::text AS applied, issued_at::text AS issued,
               substr(md5(source || ':' || ref), 1, 10) AS key
        FROM private_leads
        WHERE source = ANY(${sources}::text[]) AND COALESCE(applied_at, issued_at) <= NOW() + INTERVAL '1 day'
        ORDER BY COALESCE(applied_at, issued_at) DESC NULLS LAST, source, ref
        LIMIT ${MARKET_LIST_SIZE} OFFSET ${(page - 1) * MARKET_LIST_SIZE}`) as ProjectRow[];
      return { links: rows.map((r) => projectLink(market.market, r)).filter((x): x is ProjectLink => x != null), page, pages };
    } catch (e) {
      console.error("[market-list] unavailable:", (e as Error).message);
      return none;
    }
  });
