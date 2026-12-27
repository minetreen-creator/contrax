import { createFileRoute } from "@tanstack/react-router";
import { sql } from "~/db";
import { getUserFromRequest } from "~/lib/api-auth";
import { BOT_EXCLUSION_SQL } from "~/lib/bot-exclusion";
import { OLD_BID_REPLAY_SQL, ONE_PAGE_REPEAT_SQL } from "~/lib/blocked-user-agents";
import { MONEY_CLICKED_SQL, MONEY_OPENED_SQL, placeLabel } from "~/lib/live-console";
import { PRIVATE_CHECKOUT_EVENT } from "~/lib/private-board";

/** The pages that sell the private list (owner 2026-12-20: Mission Control counts these, not bid pages). */
const LIST_PAGE_SQL = "(path LIKE '/private-projects%' OR path LIKE '/pricing%')";
import { PAID_EVENT, PREP_CHECKOUT_EVENT, PREP_TAP_EVENTS, trailSource } from "~/lib/money-trail";
import { BOARD_DAYS, boardDayKeys, type BoardData, type BoardDay, type BoardSource } from "~/lib/overview-board";
import { adminFunnelExclusionSQL, qaFunnelExclusionSQL } from "~/lib/qa-exclusion";

const ET_DAY = "(created_at AT TIME ZONE 'America/New_York')::date::text";

/**
 * GET /api/admin/overview-board — thirty days of daily people, list readers, pay-button taps,
 * checkouts and sales; where the last seven days' people came from; and the newest list readers.
 * Admin only. Robots, test accounts and the owner's own visits are left out, as on the money trail.
 */
async function handler({ request }: { request: Request }) {
  const user = await getUserFromRequest(request);
  if (!user) return Response.json({ error: "Not authenticated" }, { status: 401 });
  if (!user.is_admin) return Response.json({ error: "Admin access required" }, { status: 403 });
  const now = Date.now();
  const keys = boardDayKeys(now, BOARD_DAYS);
  const since = new Date(now - (BOARD_DAYS + 1) * 86_400_000).toISOString();
  const since7 = keys.slice(-7);
  const db = sql();
  const clean = db.unsafe(`NOT ${BOT_EXCLUSION_SQL} AND ${qaFunnelExclusionSQL()} AND ${adminFunnelExclusionSQL()}`);
  // Page views only: the old-bid replay rule reads page_views, so it is kept out of the funnel_events filter above.
  const cleanViews = db.unsafe(`NOT ${BOT_EXCLUSION_SQL} AND NOT ${OLD_BID_REPLAY_SQL} AND NOT ${ONE_PAGE_REPEAT_SQL} AND ${qaFunnelExclusionSQL()} AND ${adminFunnelExclusionSQL()}`);
  const day = db.unsafe(ET_DAY);
  const tapSql = db.unsafe(`(event_name = '${PRIVATE_CHECKOUT_EVENT}' OR ${MONEY_CLICKED_SQL} OR event_name IN (${PREP_TAP_EVENTS.map((e) => `'${e}'`).join(", ")}))`);
  // Owner 2026-12-26 (console showed "0 of 47" beside 7 checkouts): the private checkout event is written by the
  // server with no visitor fields, so the crawler filter came out NULL and dropped every one. It is counted as is.
  const privateTap = db.unsafe(`event_name = '${PRIVATE_CHECKOUT_EVENT}'`);
  const checkoutSql = db.unsafe(`(event_name = '${PRIVATE_CHECKOUT_EVENT}' OR ${MONEY_OPENED_SQL} OR event_name = '${PREP_CHECKOUT_EVENT}')`);
  try {
    const views = (await db`
      SELECT ${day} AS d, COUNT(DISTINCT COALESCE(visitor_id, ip))::int AS people,
             COUNT(DISTINCT COALESCE(visitor_id, ip)) FILTER (WHERE ${db.unsafe(LIST_PAGE_SQL)})::int AS readers
      FROM page_views WHERE created_at >= ${since} AND ${cleanViews} GROUP BY 1`) as { d: string; people: number; readers: number }[];
    const events = (await db`
      SELECT ${day} AS d,
             COUNT(DISTINCT COALESCE(visitor_id, ip, id::text)) FILTER (WHERE ${tapSql} AND (${privateTap} OR (${clean})))::int AS taps,
             COUNT(DISTINCT COALESCE(visitor_id, ip, id::text)) FILTER (WHERE ${checkoutSql} AND (${privateTap} OR (${clean})))::int AS checkouts,
             COUNT(*) FILTER (WHERE event_name = ${PAID_EVENT})::int AS sales
      FROM funnel_events WHERE created_at >= ${since} GROUP BY 1`) as { d: string; taps: number; checkouts: number; sales: number }[];
    const bySource = (await db`
      SELECT ${day} AS d, COALESCE(source, '') AS source, COUNT(DISTINCT COALESCE(visitor_id, ip))::int AS people
      FROM page_views WHERE created_at >= ${since} AND ${day} >= ${since7[0]} AND ${cleanViews} GROUP BY 1, 2`) as { d: string; source: string; people: number }[];
    const latest = (await db`
      SELECT DISTINCT ON (COALESCE(visitor_id, ip)) created_at AS at, city, region, path, source, visitor_id
      FROM page_views WHERE created_at >= ${new Date(now - 2 * 86_400_000).toISOString()} AND ${db.unsafe(LIST_PAGE_SQL)} AND ${cleanViews}
      ORDER BY COALESCE(visitor_id, ip), created_at DESC`) as { at: string | Date; city: string | null; region: string | null; path: string | null; source: string | null; visitor_id: string | null }[];

    const v = new Map(views.map((r) => [r.d, r]));
    const e = new Map(events.map((r) => [r.d, r]));
    const days: BoardDay[] = keys.map((k) => ({
      day: k,
      people: v.get(k)?.people ?? 0,
      readers: v.get(k)?.readers ?? 0,
      taps: e.get(k)?.taps ?? 0,
      checkouts: e.get(k)?.checkouts ?? 0,
      sales: e.get(k)?.sales ?? 0,
    }));
    const src = new Map<string, BoardSource>();
    for (const r of bySource) {
      const i = since7.indexOf(r.d);
      if (i < 0) continue;
      const name = trailSource(r.source);
      const s = src.get(name) ?? { name, people: 0, trend: since7.map(() => 0) };
      s.people += r.people;
      s.trend[i] += r.people;
      src.set(name, s);
    }
    latest.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
    const data: BoardData = {
      days,
      sources: [...src.values()].sort((a, b) => b.people - a.people).slice(0, 6),
      readers: latest.slice(0, 6).map((r) => ({ at: new Date(r.at).toISOString(), place: placeLabel(r.city, r.region), path: (r.path ?? "").split("?")[0], source: trailSource(r.source), vid: r.visitor_id ?? null })),
    };
    return Response.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[overview-board] failed:", (err as Error).message);
    return Response.json({ error: "Could not load the overview" }, { status: 500 });
  }
}

export const Route = createFileRoute("/api/admin/overview-board")({
  server: { handlers: { GET: handler } },
});
