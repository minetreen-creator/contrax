import { createServerFn } from "@tanstack/react-start";
import { buildAreaMap, type AreaMap, type AreaRow } from "./area-map";

/** The public map's numbers. Counts by ZIP code only; no address or name leaves the server. */
export const getAreaMap = createServerFn({ method: "GET" }).handler(async (): Promise<AreaMap> => {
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
    const t = (await sql()`SELECT source, COUNT(DISTINCT COALESCE(NULLIF(LOWER(REGEXP_REPLACE(address, '[^a-zA-Z0-9]', '', 'g')), ''), ref))::int AS n FROM private_leads GROUP BY source`) as { source: string; n: number }[];
    const mod = await import("../data/zip-points.json");
    const points = (mod.default ?? mod) as unknown as Record<string, [number, number]>;
    return buildAreaMap(rows, Object.fromEntries(t.map((r) => [r.source, r.n])), points);
  } catch (e) {
    console.error("[area-map] unavailable:", (e as Error).message);
    return { spots: [], cities: [], projects: 0, markets: 0 };
  }
});
