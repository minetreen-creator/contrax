import { createFileRoute } from "@tanstack/react-router";
import { sql } from "~/db";
import { getUserFromRequest } from "~/lib/api-auth";
import { BOT_EXCLUSION_SQL } from "~/lib/bot-exclusion";
import { BID_PAGE_SQL, MONEY_CLICKED_SQL, MONEY_OPENED_SQL, etDayStartMs, placeLabel } from "~/lib/live-console";
import { PAID_EVENT, PREP_CHECKOUT_EVENT, PREP_TAP_EVENTS, TRAIL_STEPS, trailHref, trailRange, trailSource, type TrailRow, type TrailStep, type TrailStepKey } from "~/lib/money-trail";
import { adminFunnelExclusionSQL, qaFunnelExclusionSQL } from "~/lib/qa-exclusion";

const ROWS = 40;
type Raw = { at: string | Date; city: string | null; region: string | null; path: string | null; label: string | null; source: string | null; event_name?: string };

function row(r: Raw, what: string): TrailRow {
  return { at: new Date(r.at).toISOString(), place: placeLabel(r.city, r.region), what, source: trailSource(r.source), href: trailHref(r.path) };
}

/**
 * GET /api/admin/money-trail?range=today|7d — the five steps from reading a bid to paying, each
 * with its count and its newest rows. Admin only. Robots, test accounts and the owner's own visits
 * are left out by the same rules the rest of Mission Control uses. No address or visitor id is returned.
 */
async function handler({ request }: { request: Request }) {
  const user = await getUserFromRequest(request);
  if (!user) return Response.json({ error: "Not authenticated" }, { status: 401 });
  if (!user.is_admin) return Response.json({ error: "Admin access required" }, { status: 403 });
  const range = trailRange(new URL(request.url).searchParams.get("range"));
  const since = new Date(range === "7d" ? Date.now() - 7 * 86_400_000 : etDayStartMs(Date.now())).toISOString();
  const db = sql();
  const clean = db.unsafe(`NOT ${BOT_EXCLUSION_SQL} AND ${qaFunnelExclusionSQL()} AND ${adminFunnelExclusionSQL()}`);
  const prepTaps = PREP_TAP_EVENTS.map((e) => `'${e}'`).join(", ");
  const events: Record<Exclude<TrailStepKey, "read">, string> = {
    unlock: MONEY_CLICKED_SQL,
    prep: `event_name IN (${prepTaps})`,
    checkout: `(${MONEY_OPENED_SQL} OR event_name = '${PREP_CHECKOUT_EVENT}')`,
    paid: `event_name = '${PAID_EVENT}'`,
  };
  const steps: TrailStep[] = [];
  try {
    for (const def of TRAIL_STEPS) {
      if (def.key === "read") {
        const [c] = (await db`SELECT COUNT(DISTINCT COALESCE(visitor_id, ip))::int AS n FROM page_views WHERE created_at >= ${since} AND ${db.unsafe(BID_PAGE_SQL)} AND ${clean}`) as { n: number }[];
        const rows = (await db`
          SELECT DISTINCT ON (COALESCE(visitor_id, ip)) created_at AS at, city, region, path, NULL AS label, source
          FROM page_views WHERE created_at >= ${since} AND ${db.unsafe(BID_PAGE_SQL)} AND ${clean}
          ORDER BY COALESCE(visitor_id, ip), created_at DESC`) as Raw[];
        rows.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
        steps.push({ ...def, count: c?.n ?? 0, rows: rows.slice(0, ROWS).map((r) => row(r, (r.path ?? "").split("?")[0] || "a bid")) });
        continue;
      }
      const where = db.unsafe(events[def.key]);
      // A purchase is written by the Stripe webhook, which has no browser to judge: no robot filter there.
      const filter = def.key === "paid" ? db.unsafe("TRUE") : clean;
      // People, not events: one visitor who taps twice, or whose checkout writes two rows, is one
      // (owner's screen 2026-12-01 showed "3 reached checkout" for a single visitor). Purchases are counted each.
      const [c] = (def.key === "paid"
        ? await db`SELECT COUNT(*)::int AS n FROM funnel_events WHERE created_at >= ${since} AND ${where} AND ${filter}`
        : await db`SELECT COUNT(DISTINCT COALESCE(visitor_id, ip, id::text))::int AS n FROM funnel_events WHERE created_at >= ${since} AND ${where} AND ${filter}`) as { n: number }[];
      const rows = (await db`
        SELECT created_at AS at, city, region, path, label, source, event_name
        FROM funnel_events WHERE created_at >= ${since} AND ${where} AND ${filter}
        ORDER BY created_at DESC LIMIT ${ROWS}`) as Raw[];
      steps.push({
        ...def,
        count: c?.n ?? 0,
        rows: rows.map((r) => row(r, def.key === "paid" ? `Bought ${r.label || "a plan"}` : def.key === "prep" && r.label ? `/bid/${r.label}` : (r.path ?? "").split("?")[0] || r.event_name || def.label)).map((r) =>
          def.key === "prep" && /^\/bid\/\d+$/.test(r.what) ? { ...r, href: r.what } : r),
      });
    }
  } catch (e) {
    console.error("[money-trail] failed:", (e as Error).message);
    return Response.json({ error: "Could not load the money trail" }, { status: 500 });
  }
  return Response.json({ range, since, steps }, { headers: { "Cache-Control": "no-store" } });
}

export const Route = createFileRoute("/api/admin/money-trail")({
  server: { handlers: { GET: handler } },
});
