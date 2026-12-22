/** One stored project for its public page (project-pages.ts). The database is read inside the server function only. */
import { createServerFn } from "@tanstack/react-start";
import { marketFromSlug } from "./market-pages";
import { keyFromSlug, projectPage, type ProjectPageData, type ProjectRow } from "./project-pages";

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
      const total = (await sql()`SELECT COUNT(*)::int AS n FROM private_leads WHERE source = ANY(${sources}::text[])`) as { n: number }[];
      const others = (await sql()`
        SELECT source, kind, locality, title, value::text AS value, sqft::text AS sqft, status, applied_at::text AS applied, issued_at::text AS issued,
               substr(md5(source || ':' || ref), 1, 10) AS key
        FROM private_leads
        WHERE source = ANY(${sources}::text[]) AND (value BETWEEN 250000 AND 50000000 OR sqft > 2000 OR (value IS NULL AND sqft IS NULL))
          AND COALESCE(applied_at, issued_at) <= NOW() + INTERVAL '1 day'
        ORDER BY COALESCE(applied_at, issued_at) DESC NULLS LAST, value DESC NULLS LAST
        LIMIT 60`) as ProjectRow[];
      return projectPage(page.market, page.slug, total[0]?.n ?? 0, one[0], others);
    } catch (e) {
      console.error("[project-page] unavailable:", (e as Error).message);
      return null;
    }
  });
