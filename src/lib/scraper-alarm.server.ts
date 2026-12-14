import { sql } from "~/db";
import {
  ALARM_COOLDOWN_MINUTES,
  ALARM_WINDOW_MINUTES,
  SLOW_COOLDOWN_MINUTES,
  SLOW_WINDOW_MINUTES,
  isScraperBurst,
  isSlowScrape,
  scraperAlarmPush,
  slowScrapePush,
  type BurstStats,
  type SlowStats,
} from "~/lib/scraper-alarm";

/**
 * See src/lib/scraper-alarm.ts. Called after each stored bid-page view; checks
 * at most once a minute per function instance, saves a snapshot (counts,
 * countries, browsers — no addresses; the raw page_views rows stay as they are)
 * and pushes the owner at most once an hour. Never throws.
 */
let lastCheckAt = 0;
let ready = false;

async function ensureTable(): Promise<void> {
  if (ready) return;
  await sql()`CREATE TABLE IF NOT EXISTS scraper_alarms (
    id SERIAL PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    window_minutes INTEGER NOT NULL,
    bid_views INTEGER NOT NULL,
    bid_only_visitors INTEGER NOT NULL,
    single_page_visitors INTEGER NOT NULL,
    addresses INTEGER NOT NULL,
    countries TEXT,
    browsers TEXT
  )`;
  ready = true;
}

export async function checkScraperBurst(now = Date.now()): Promise<void> {
  if (now - lastCheckAt < 60_000) return;
  lastCheckAt = now;
  try {
    const since = new Date(now - ALARM_WINDOW_MINUTES * 60_000);
    const [row] = (await sql()`
      WITH v AS (
        SELECT visitor_id, COUNT(*) AS n, MIN(ip) AS ip
        FROM page_views
        WHERE created_at > ${since} AND visitor_id IS NOT NULL
        GROUP BY visitor_id
        HAVING bool_and(path LIKE '/bid/%')
      )
      SELECT COUNT(*)::int AS bid_only, COUNT(*) FILTER (WHERE n = 1)::int AS single,
             COUNT(DISTINCT ip)::int AS addresses, COALESCE(SUM(n), 0)::int AS bid_views
      FROM v`) as { bid_only: number; single: number; addresses: number; bid_views: number }[];
    const stats: BurstStats = {
      bidOnlyVisitors: Number(row?.bid_only ?? 0),
      singlePageVisitors: Number(row?.single ?? 0),
      addresses: Number(row?.addresses ?? 0),
      bidViews: Number(row?.bid_views ?? 0),
    };
    if (!isScraperBurst(stats)) return;
    await ensureTable();
    const recent = (await sql()`SELECT 1 FROM scraper_alarms WHERE created_at > ${new Date(now - ALARM_COOLDOWN_MINUTES * 60_000)} LIMIT 1`) as unknown[];
    if (recent.length) return;
    const countries = (await sql()`
      SELECT upper(coalesce(v.country, '?')) AS country, COUNT(*)::int AS n
      FROM page_views pv LEFT JOIN visitors v ON v.visitor_id = pv.visitor_id
      WHERE pv.created_at > ${since} AND pv.path LIKE '/bid/%'
      GROUP BY 1 ORDER BY 2 DESC LIMIT 8`) as { country: string; n: number }[];
    const browsers = (await sql()`
      SELECT left(coalesce(user_agent, ''), 160) AS browser, COUNT(*)::int AS n
      FROM page_views WHERE created_at > ${since} AND path LIKE '/bid/%'
      GROUP BY 1 ORDER BY 2 DESC LIMIT 8`) as { browser: string; n: number }[];
    await sql()`INSERT INTO scraper_alarms (window_minutes, bid_views, bid_only_visitors, single_page_visitors, addresses, countries, browsers)
      VALUES (${ALARM_WINDOW_MINUTES}, ${stats.bidViews}, ${stats.bidOnlyVisitors}, ${stats.singlePageVisitors}, ${stats.addresses},
              ${JSON.stringify(countries)}, ${JSON.stringify(browsers)})`;
    const { alertOwner } = await import("~/lib/live-push.server");
    await alertOwner(scraperAlarmPush(stats, countries, browsers));
  } catch (e) {
    console.error("[scraper-alarm] check failed (non-fatal):", (e as Error).message);
  }
}

let lastSlowCheckAt = 0;

/**
 * The slow tripwire in src/lib/scraper-alarm.ts. Called after any stored page view; checks at most
 * once every ten minutes per function instance, saves a snapshot (counts, site sections, browsers;
 * no addresses) in the same table and pushes the owner at most once per window. Alerts only. Never throws.
 */
export async function checkSlowScrape(now = Date.now()): Promise<void> {
  if (now - lastSlowCheckAt < 600_000) return;
  lastSlowCheckAt = now;
  try {
    const since = new Date(now - SLOW_WINDOW_MINUTES * 60_000);
    const [row] = (await sql()`
      WITH v AS (
        SELECT visitor_id, COUNT(*) AS n, MIN(ip) AS ip
        FROM page_views
        WHERE created_at > ${since} AND visitor_id IS NOT NULL
        GROUP BY visitor_id
        HAVING COUNT(*) = 1 AND NOT bool_or(user_id IS NOT NULL)
      )
      SELECT COUNT(*)::int AS single, COUNT(DISTINCT ip)::int AS addresses FROM v`) as { single: number; addresses: number }[];
    const stats: SlowStats = { singlePageVisitors: Number(row?.single ?? 0), addresses: Number(row?.addresses ?? 0) };
    if (!isSlowScrape(stats)) return;
    await ensureTable();
    const recent = (await sql()`SELECT 1 FROM scraper_alarms
      WHERE window_minutes = ${SLOW_WINDOW_MINUTES} AND created_at > ${new Date(now - SLOW_COOLDOWN_MINUTES * 60_000)} LIMIT 1`) as unknown[];
    if (recent.length) return;
    const sections = (await sql()`
      WITH v AS (
        SELECT visitor_id, MIN(path) AS path FROM page_views
        WHERE created_at > ${since} AND visitor_id IS NOT NULL
        GROUP BY visitor_id HAVING COUNT(*) = 1 AND NOT bool_or(user_id IS NOT NULL)
      )
      SELECT '/' || split_part(path, '/', 2) AS section, COUNT(*)::int AS n FROM v GROUP BY 1 ORDER BY 2 DESC LIMIT 8`) as { section: string; n: number }[];
    const browsers = (await sql()`
      WITH v AS (
        SELECT visitor_id, MIN(user_agent) AS ua FROM page_views
        WHERE created_at > ${since} AND visitor_id IS NOT NULL
        GROUP BY visitor_id HAVING COUNT(*) = 1 AND NOT bool_or(user_id IS NOT NULL)
      )
      SELECT left(coalesce(ua, ''), 160) AS browser, COUNT(*)::int AS n FROM v GROUP BY 1 ORDER BY 2 DESC LIMIT 8`) as { browser: string; n: number }[];
    await sql()`INSERT INTO scraper_alarms (window_minutes, bid_views, bid_only_visitors, single_page_visitors, addresses, countries, browsers)
      VALUES (${SLOW_WINDOW_MINUTES}, ${stats.singlePageVisitors}, ${stats.singlePageVisitors}, ${stats.singlePageVisitors}, ${stats.addresses},
              ${JSON.stringify(sections)}, ${JSON.stringify(browsers)})`;
    const { alertOwner } = await import("~/lib/live-push.server");
    await alertOwner(slowScrapePush(stats, sections, browsers));
  } catch (e) {
    console.error("[scraper-alarm] slow check failed (non-fatal):", (e as Error).message);
  }
}
