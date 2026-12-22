/** Live counts per market for the market picker (market-preview.ts). The database is read inside the server function only. */
import { createServerFn } from "@tanstack/react-start";
import { marketBreakdowns, type MarketPreviewData, type SourceCount } from "./market-preview";

export const getMarketPreview = createServerFn({ method: "GET" }).handler(async (): Promise<MarketPreviewData> => {
  try {
    const { sql } = await import("~/db");
    const rows = (await sql()`
      SELECT source, COUNT(*)::int AS total,
             COUNT(*) FILTER (WHERE kind = 'plan')::int AS early,
             COUNT(*) FILTER (WHERE COALESCE(applied_at, issued_at) >= CURRENT_DATE - 7 AND COALESCE(applied_at, issued_at) <= CURRENT_DATE + 1)::int AS week,
             COUNT(*) FILTER (WHERE (contractor IS NOT NULL AND contractor <> '') OR (owner IS NOT NULL AND owner <> ''))::int AS named
      FROM private_leads GROUP BY source`) as SourceCount[];
    return marketBreakdowns(rows);
  } catch (e) {
    console.error("[market-preview] numbers unavailable:", (e as Error).message);
    return { markets: [], week: 0 };
  }
});
