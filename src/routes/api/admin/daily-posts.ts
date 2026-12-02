import { createFileRoute } from "@tanstack/react-router";
import { sql } from "~/db";
import { getUserFromRequest } from "~/lib/api-auth";
import { boardDayKeys } from "~/lib/overview-board";
import {
  DAILY_POST_MAX_DAYS,
  DAILY_POST_MIN_DAYS,
  DAILY_POST_NOT,
  DAILY_POST_REST_DAYS,
  DAILY_POST_STATES,
  DAILY_POST_TRADES,
  isPostingDay,
  pickDailyPosts,
  postCloses,
  postText,
  postTitle,
  postTradeOf,
  type DailyPost,
  type PostCandidate,
} from "~/lib/daily-posts";

/**
 * GET /api/admin/daily-posts — today's five ready-to-paste posts. Admin only. The first request of
 * an Eastern weekday picks them and stores the pick (daily_post_picks), so the list is the same all
 * day and a bid rests for two weeks before it can be offered again. Open state and local bids only,
 * never an aggregator's copy, closing 10 to 35 days out. Nothing is posted anywhere by this.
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
    const stored = (await db`
      SELECT b.id, b.title, b.normalized_state AS state, b.location, b.due_date, b.closed_at
      FROM daily_post_picks p JOIN bids b ON b.id = p.bid_id WHERE p.day = ${today} ORDER BY p.created_at, b.id`) as (PostCandidate & { closed_at: string | null })[];
    if (stored.length > 0) {
      const posts: DailyPost[] = stored
        .filter((c) => !c.closed_at)
        .map((c) => {
          const trade = postTradeOf(c.title) ?? DAILY_POST_TRADES[0];
          return { bidId: Number(c.id), trade: trade.key, state: c.state, title: postTitle(c.title), closes: postCloses(c.due_date), text: postText({ ...c, id: Number(c.id) }, trade) };
        });
      return Response.json({ day: today, weekend: false, posts }, { headers: { "Cache-Control": "no-store" } });
    }
    const pattern = DAILY_POST_TRADES.map((t) => t.pattern).join("|");
    const candidates = (await db`
      SELECT id, title, normalized_state AS state, location, due_date FROM bids
      WHERE normalized_state = ANY(${[...DAILY_POST_STATES]}) AND closed_at IS NULL
        AND due_date BETWEEN CURRENT_DATE + ${DAILY_POST_MIN_DAYS}::int AND CURRENT_DATE + ${DAILY_POST_MAX_DAYS}::int
        AND source NOT LIKE 'sam%' AND source NOT LIKE '%bidnet%'
        AND title ~* ${pattern} AND title !~* ${DAILY_POST_NOT} AND length(title) BETWEEN 18 AND 110
      ORDER BY due_date ASC LIMIT 1500`) as PostCandidate[];
    const rested = (await db`SELECT bid_id FROM daily_post_picks WHERE day >= CURRENT_DATE - ${DAILY_POST_REST_DAYS}::int`) as { bid_id: number | string }[];
    const posts = pickDailyPosts(candidates.map((c) => ({ ...c, id: Number(c.id) })), new Set(rested.map((r) => Number(r.bid_id))));
    for (const p of posts) await db`INSERT INTO daily_post_picks (day, bid_id) VALUES (${today}, ${p.bidId}) ON CONFLICT DO NOTHING`;
    return Response.json({ day: today, weekend: false, posts }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[daily-posts] failed:", (err as Error).message);
    return Response.json({ error: "Could not load today's posts" }, { status: 500 });
  }
}

export const Route = createFileRoute("/api/admin/daily-posts")({
  server: { handlers: { GET: handler } },
});
