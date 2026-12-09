import { createFileRoute } from "@tanstack/react-router";
import { sql } from "~/db";
import { getUserFromRequest } from "~/lib/api-auth";
import { boardDayKeys } from "~/lib/overview-board";
import {
  DAILY_POST_LIST_STATES,
  DAILY_POST_LIST_TRADES,
  DAILY_POST_REST_DAYS,
  fancyPostText,
  isPostingDay,
  pickPostsFromLists,
  postCloses,
  postPublicTitle,
  type DailyPost,
  type ListRow,
  type TradeList,
} from "~/lib/daily-posts";
import { SEO_TRADE_BY_SLUG } from "~/lib/seo-trades";

/**
 * GET /api/admin/daily-posts — today's five ready-to-paste posts. Admin only. The first request of
 * an Eastern weekday picks them and stores the pick (daily_post_picks), so the list is the same all
 * day and a bid rests for two weeks before it can be offered again. Each post is the spotlight of a
 * state and trade list with at least 20 open bids (owner 2026-12-03), a state or local bid, never an
 * aggregator's copy, closing 10 to 35 days out. Nothing is posted anywhere by this.
 */
async function handler({ request }: { request: Request }) {
  const user = await getUserFromRequest(request);
  if (!user) return Response.json({ error: "Not authenticated" }, { status: 401 });
  if (!user.is_admin) return Response.json({ error: "Admin access required" }, { status: 403 });
  const [today] = boardDayKeys(Date.now(), 1);
  if (!isPostingDay(today)) return Response.json({ day: today, weekend: true, posts: [] }, { headers: { "Cache-Control": "no-store" } });
  const db = sql();
  try {
    await db`CREATE TABLE IF NOT EXISTS daily_post_picks (day DATE NOT NULL, bid_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (day, bid_id))`;
    // Owner 2026-12-03: each post names its list and how many bids are on it, so the pick keeps both.
    await db`ALTER TABLE daily_post_picks ADD COLUMN IF NOT EXISTS trade_slug TEXT`;
    await db`ALTER TABLE daily_post_picks ADD COLUMN IF NOT EXISTS list_count INTEGER`;
    const stored = (await db`
      SELECT b.id, b.title, b.agency, b.normalized_state AS state, b.location, b.due_date, b.source, b.closed_at, p.trade_slug, p.list_count
      FROM daily_post_picks p JOIN bids b ON b.id = p.bid_id WHERE p.day = ${today} AND p.trade_slug IS NOT NULL ORDER BY p.created_at, b.id`) as (ListRow & { closed_at: string | null; trade_slug: string; list_count: number })[];
    if (stored.length > 0) {
      const posts: DailyPost[] = stored
        .filter((c) => !c.closed_at)
        .map((c) => {
          const row = { ...c, id: Number(c.id) };
          const list: TradeList = { state: c.state, tradeSlug: c.trade_slug, count: Number(c.list_count), rows: [] };
          return { bidId: row.id, trade: c.trade_slug, state: c.state, title: postPublicTitle(c), closes: postCloses(c.due_date), text: fancyPostText(row, list), listCount: list.count };
        });
      return Response.json({ day: today, weekend: false, posts }, { headers: { "Cache-Control": "no-store" } });
    }
    // The same matches each state and trade page lists, so a post's "1 of N" is the page's N.
    const { sql: sqlFn } = await import("~/db");
    const { stateRadarMatches } = await import("~/lib/radar-candidates");
    const { filterBidsToState, mapSeoBid } = await import("~/lib/seo-landing");
    const combos = DAILY_POST_LIST_STATES.flatMap((state) => DAILY_POST_LIST_TRADES.map((t) => ({ state, slug: t.slug })));
    // All at once: in batches of seven the 42 scans took 29 seconds, too long for one request.
    const scanned = await Promise.all(
      combos.map(async (c) => {
        const trade = SEO_TRADE_BY_SLUG[c.slug];
        if (!trade) return null;
        const split = await stateRadarMatches(sqlFn, { trade: trade.radarTerm, state: c.state }).catch(() => null);
        if (!split) return null;
        // The list page shows a job posted on two boards once (seo-landing.tsx filterBidsToState), and
        // its count is that list's length. The post must say the same number (owner rule; on
        // 2026-12-04 Ohio construction read 97 here and 86 on the page).
        const shown = new Set(filterBidsToState((split.local as Record<string, unknown>[]).map((r) => mapSeoBid(r)), c.state).map((b) => b.id));
        const rows = (split.local as Record<string, unknown>[]).filter((r) => shown.has(Number(r.id))).map((r) => ({ id: Number(r.id), title: String(r.title ?? ""), state: c.state, location: r.location ? String(r.location) : null, due_date: String(r.due_date ?? ""), source: "" }));
        return { state: c.state, tradeSlug: c.slug, count: rows.length, rows } as TradeList;
      }),
    );
    const lists: TradeList[] = scanned.filter((l): l is TradeList => !!l);
    // Radar rows carry no source; a spotlight must be the agency's own state or local listing.
    const ids = [...new Set(lists.flatMap((l) => l.rows.map((r) => r.id)))].filter((n) => Number.isFinite(n));
    const src = ids.length ? ((await db`SELECT id, source, agency FROM bids WHERE id = ANY(${ids})`) as { id: number | string; source: string; agency: string | null }[]) : [];
    const sourceOf = new Map(src.map((r) => [Number(r.id), String(r.source ?? "")]));
    for (const l of lists) for (const r of l.rows) r.source = sourceOf.get(r.id) ?? "sam_unknown";
    // The buyer, so a post can print the title without its name.
    const agencyOf = new Map(src.map((r) => [Number(r.id), r.agency ? String(r.agency) : null]));
    for (const l of lists) for (const r of l.rows) r.agency = agencyOf.get(r.id) ?? null;
    const rested = (await db`SELECT bid_id FROM daily_post_picks WHERE day >= CURRENT_DATE - ${DAILY_POST_REST_DAYS}::int AND day < ${today}`) as { bid_id: number | string }[];
    const posts = pickPostsFromLists(lists, new Set(rested.map((r) => Number(r.bid_id))), Date.now());
    if (posts.length > 0) {
      // Replaces any earlier pick for today made the old way (single bids from thin lists).
      await db`DELETE FROM daily_post_picks WHERE day = ${today}`;
      for (const p of posts) await db`INSERT INTO daily_post_picks (day, bid_id, trade_slug, list_count) VALUES (${today}, ${p.bidId}, ${p.trade}, ${p.listCount ?? 0}) ON CONFLICT DO NOTHING`;
    }
    return Response.json({ day: today, weekend: false, posts }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[daily-posts] failed:", (err as Error).message);
    return Response.json({ error: "Could not load today's posts" }, { status: 500 });
  }
}

export const Route = createFileRoute("/api/admin/daily-posts")({
  server: { handlers: { GET: handler } },
});
