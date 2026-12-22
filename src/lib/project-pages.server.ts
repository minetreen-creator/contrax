/** The address of every project page, for /sitemap-projects.xml. Server only. */
import { sql } from "~/db";
import { MARKET_PAGES } from "./market-pages";
import { projectLink, type ProjectRow } from "./project-pages";

export async function projectSitemapPaths(): Promise<string[]> {
  const sources = [...new Set(MARKET_PAGES.flatMap((p) => [...p.sources]))];
  const rows = (await sql()`
    SELECT source, kind, locality, title, value::text AS value, sqft::text AS sqft, status, applied_at::text AS applied, issued_at::text AS issued,
           substr(md5(source || ':' || ref), 1, 10) AS key
    FROM private_leads
    WHERE source = ANY(${sources}::text[]) AND COALESCE(applied_at, issued_at) <= NOW() + INTERVAL '1 day'
    ORDER BY COALESCE(applied_at, issued_at) DESC NULLS LAST
    LIMIT 45000`) as ProjectRow[];
  const out: string[] = [];
  for (const r of rows) {
    const page = MARKET_PAGES.find((p) => p.sources.includes(r.source));
    const link = page ? projectLink(page.market, r) : null;
    if (link) out.push(link.path);
  }
  return out;
}
