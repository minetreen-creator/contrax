import { createFileRoute } from "@tanstack/react-router";
import { sql } from "~/db";
import { getUserFromRequest } from "~/lib/api-auth";
import { OLD_BID_REPLAY_SQL, ONE_PAGE_REPEAT_SQL } from "~/lib/blocked-user-agents";
import { BOT_EXCLUSION_SQL } from "~/lib/bot-exclusion";
import { etDayStartMs } from "~/lib/live-console";
import { adminFunnelExclusionSQL, qaFunnelExclusionSQL } from "~/lib/qa-exclusion";
import { loadLiveCounts } from "~/lib/private-samples.server";
import { ALL_ACCESS_EXTRA } from "~/lib/private-delivery";
import { BOARD_STEPS, PRIVATE_CHECKOUT_EVENT, checkoutPicks, boardMarkets, boardSources, boardSubscribers, type BoardSourceCount, type BoardSourceRun, type BoardSubscriber, type PrivateBoardData } from "~/lib/private-board";

/**
 * GET /api/admin/private-board — the numbers for the private list board on Mission Control
 * (src/lib/private-board.ts). Admin only. Counts only: no subscriber's email, no project name.
 */
async function handler({ request }: { request: Request }) {
  const user = await getUserFromRequest(request);
  if (!user) return Response.json({ error: "Not authenticated" }, { status: 401 });
  if (!user.is_admin) return Response.json({ error: "Admin access required" }, { status: 403 });
  const db = sql();
  const now = Date.now();
  const today = new Date(etDayStartMs(now)).toISOString();
  const week = new Date(now - 7 * 86_400_000).toISOString();
  try {
    // A table that no job has created yet reads as empty, not as an error.
    const safe = async <T,>(q: Promise<unknown>): Promise<T[]> => { try { return (await q) as T[]; } catch { return []; } };
    const subs = await safe<BoardSubscriber & { started_at: string; last_sent_at: string | null }>(db`SELECT CASE WHEN billing = 'pass' THEN 'pass' ELSE plan END AS plan, markets, status, to_char(started_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS started_at, to_char(last_sent_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS last_sent_at FROM private_subscribers`);
    const counts = await safe<BoardSourceCount>(db`
      SELECT source, COUNT(*)::int AS n, COUNT(contractor)::int AS contractor, COUNT(*) FILTER (WHERE first_seen >= ${week})::int AS week
      FROM private_leads GROUP BY source`);
    const runs = await safe<BoardSourceRun>(db`
      SELECT DISTINCT ON (source) source, COALESCE(fetched, 0)::int AS fetched, COALESCE(new, 0)::int AS added, NULLIF(NULLIF(TRIM(COALESCE(errors, '')), ''), '0') AS errors, to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS at
      FROM sync_logs WHERE created_at >= ${new Date(now - 30 * 86_400_000).toISOString()} AND source = ANY(${counts.map((c) => c.source)}::text[])
      ORDER BY source, created_at DESC`);
    const good = await safe<{ source: string; at: string }>(db`
      SELECT source, to_char(MAX(created_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS at
      FROM sync_logs WHERE created_at >= ${new Date(now - 30 * 86_400_000).toISOString()} AND source = ANY(${counts.map((c) => c.source)}::text[])
        AND NULLIF(NULLIF(TRIM(COALESCE(errors, '')), ''), '0') IS NULL
      GROUP BY source`);
    const goodAt = new Map(good.map((g) => [g.source, g.at]));
    for (const r of runs) r.goodAt = goodAt.get(r.source) ?? null;
    const clean = db.unsafe(`NOT ${BOT_EXCLUSION_SQL} AND ${qaFunnelExclusionSQL()} AND ${adminFunnelExclusionSQL()}`);
    const people = async (since: string, where: string): Promise<number> => {
      const r = await safe<{ n: number }>(db`SELECT COUNT(DISTINCT COALESCE(visitor_id, ip))::int AS n FROM page_views WHERE created_at >= ${since} AND ${db.unsafe(where)} AND ${clean} AND NOT ${db.unsafe(OLD_BID_REPLAY_SQL)} AND NOT ${db.unsafe(ONE_PAGE_REPEAT_SQL)}`);
      return r[0]?.n ?? 0;
    };
    const starts = async (since: string): Promise<number> => {
      const r = await safe<{ n: number }>(db`SELECT COUNT(*)::int AS n FROM funnel_events WHERE created_at >= ${since} AND event_name = ${PRIVATE_CHECKOUT_EVENT}`);
      return r[0]?.n ?? 0;
    };
    const picked = await safe<{ label: string | null; n: number }>(db`SELECT label, COUNT(*)::int AS n FROM funnel_events WHERE created_at >= ${week} AND event_name = ${PRIVATE_CHECKOUT_EVENT} GROUP BY label`);
    const picks = checkoutPicks(picked);
    const PAGE = "(path = '/' OR path LIKE '/private-projects%')";
    const PRICING = "path LIKE '/pricing%'";
    const paidSince = (since: string) => subs.filter((s) => s.started_at >= since).length;
    const numbers: Record<"page" | "pricing" | "checkout" | "paid", [number, number]> = {
      page: [await people(today, PAGE), await people(week, PAGE)],
      pricing: [await people(today, PRICING), await people(week, PRICING)],
      checkout: [await starts(today), await starts(week)],
      paid: [paidSince(today), paidSince(week)],
    };
    const live = subs.filter((s) => s.status === "active");
    const sent = live.map((s) => s.last_sent_at).filter((x): x is string => Boolean(x)).sort();
    const sites = await loadLiveCounts().then((c) => c.total).catch(() => 0);
    const data: PrivateBoardData = {
      subscribers: boardSubscribers(subs),
      projects: { total: counts.reduce((n, c) => n + c.n, 0), addedThisWeek: counts.reduce((n, c) => n + c.week, 0), ...(sites ? { sites } : {}) },
      markets: boardMarkets(counts, subs),
      extras: { projects: counts.filter((c) => ALL_ACCESS_EXTRA.includes(c.source)).reduce((n, c) => n + c.n, 0) },
      mondayList: { lastSentAt: sent.length ? sent[sent.length - 1] : null, sentLast7Days: sent.filter((x) => x >= week).length, neverSent: live.length - sent.length },
      sources: boardSources(counts, runs, now),
      steps: BOARD_STEPS.map((s) => ({ ...s, ...(s.key === "checkout" && picks ? { note: `Last 7 days: ${picks}` } : {}), today: numbers[s.key][0], week: numbers[s.key][1] })),
    };
    return Response.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[admin/private-board] failed", error);
    return Response.json({ error: "The private list numbers could not be read." }, { status: 500 });
  }
}

export const Route = createFileRoute("/api/admin/private-board")({ server: { handlers: { GET: handler } } });
