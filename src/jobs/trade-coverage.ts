import { neon } from "@neondatabase/serverless";
import { BOT_EXCLUSION_SQL } from "~/lib/bot-exclusion";
const s = neon(process.env.DATABASE_URL!);
const DAY = `(created_at AT TIME ZONE 'America/New_York')::date`;
async function q(label: string, text: string, params: any[] = []) {
  try { const r = await s.query(text, params); console.log(label, JSON.stringify(r)); return r; } catch (e: any) { console.log(label, "ERR", String(e?.message ?? e).slice(0, 200)); return []; }
}
async function main() {
  console.log("===SCRATCH-START===");
  await q("visitors_by_day", `SELECT ${DAY}::text AS d, COUNT(DISTINCT visitor_id) AS n FROM page_views WHERE created_at > NOW() - INTERVAL '4 days' AND NOT ${BOT_EXCLUSION_SQL} GROUP BY 1 ORDER BY 1`);
  await q("yday_by_source", `WITH f AS (SELECT DISTINCT ON (visitor_id) visitor_id, COALESCE(NULLIF(source,''),'direct') AS src FROM page_views WHERE ${DAY} = DATE '2026-12-18' AND NOT ${BOT_EXCLUSION_SQL} ORDER BY visitor_id, created_at) SELECT src, COUNT(*) AS n FROM f GROUP BY 1 ORDER BY 2 DESC`);
  await q("private_page", `SELECT ${DAY}::text AS d, COUNT(DISTINCT visitor_id) AS n, COUNT(DISTINCT visitor_id) FILTER (WHERE source = 'radar_zero' OR referrer ILIKE '%/radar%') AS from_radar FROM page_views WHERE path = '/private-projects' AND created_at > NOW() - INTERVAL '3 days' AND NOT ${BOT_EXCLUSION_SQL} GROUP BY 1 ORDER BY 1`);
  await q("events_2d", `SELECT ${DAY}::text AS d, event_name, COUNT(*) AS n FROM funnel_events WHERE created_at > NOW() - INTERVAL '2 days' AND (event_name ILIKE '%private%' OR event_name ILIKE 'checkout%' OR event_name ILIKE 'purchase%' OR event_name = 'radar_zero_private_click') GROUP BY 1,2 ORDER BY 1,2`);
  await q("checkouts_since_12", `SELECT event_name, label, source, (created_at AT TIME ZONE 'America/New_York')::text AS at FROM funnel_events WHERE event_name IN ('checkout_session_created','purchase_completed') AND created_at > TIMESTAMPTZ '2026-12-18 16:30:00-05' ORDER BY created_at`);
  await q("trade_landings", `WITH f AS (SELECT DISTINCT ON (visitor_id) visitor_id, path FROM page_views WHERE created_at > NOW() - INTERVAL '2 days' AND NOT ${BOT_EXCLUSION_SQL} ORDER BY visitor_id, created_at) SELECT path, COUNT(*) AS n FROM f WHERE path ~ '^/(for|trades?)/' GROUP BY 1`);
  await q("buffalo_customer", `SELECT path, COUNT(*) AS n, MAX((created_at AT TIME ZONE 'America/New_York'))::text AS last FROM page_views WHERE visitor_id = (SELECT visitor_id FROM funnel_events WHERE event_name='purchase_completed' ORDER BY created_at DESC LIMIT 1) GROUP BY 1 ORDER BY 3`);
  await q("radar_zero_va_md_dc", `SELECT COUNT(DISTINCT visitor_id) AS n FROM page_views WHERE path='/radar' AND created_at > TIMESTAMPTZ '2026-12-18 17:10:00-05' AND region IN ('VA','MD','DC') AND NOT ${BOT_EXCLUSION_SQL}`);
  console.log("===SCRATCH-END===");
}
main().then(() => process.exit(0));
