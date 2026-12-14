/**
 * Planned bids for one state, as this visitor may see them (src/lib/planned-bids.ts). A member
 * gets the list; anyone else gets the count alone. Fails closed: on any error the answer is an
 * empty, locked view, never a member's list.
 */
import { createServerFn } from "@tanstack/react-start";
import { PLANNED_LIST_LIMIT, plannedForViewer, plannedTotals, type PlannedBid, type PlannedBidsView, type PlannedTotals } from "~/lib/planned-bids";

export const getPlannedBids = createServerFn({ method: "GET" })
  .validator((d: unknown) => String((d as { state?: unknown })?.state ?? "").toUpperCase().slice(0, 2))
  .handler(async ({ data: state }): Promise<PlannedBidsView> => {
    const none: PlannedBidsView = { state, count: 0, locked: true, items: [] };
    if (!/^[A-Z]{2}$/.test(state)) return none;
    try {
      const { sql } = await import("~/db");
      const rows = (await sql()`
        SELECT to_jsonb(p) AS row
        FROM planned_bids p
        WHERE state = ${state} AND active AND listed_date > NOW()
        ORDER BY posted_at DESC NULLS LAST, listed_date ASC
        LIMIT ${PLANNED_LIST_LIMIT}
      `).map((x) => (x as { row: Record<string, unknown> }).row) as Record<string, unknown>[];
      const total = Number(((await sql()`SELECT COUNT(*)::int AS n FROM planned_bids WHERE state = ${state} AND active AND listed_date > NOW()`) as { n: number }[])[0]?.n ?? 0);
      const list: PlannedBid[] = rows.map((r) => ({
        externalId: String(r.external_id),
        state: String(r.state),
        title: String(r.title),
        agency: String(r.agency),
        category: r.category ? String(r.category) : null,
        place: r.place ? String(r.place) : null,
        listedDate: new Date(String(r.listed_date)).toISOString(),
        description: r.description ? String(r.description) : null,
        postedAt: r.posted_at ? new Date(String(r.posted_at)).toISOString() : null,
        sourceUrl: r.source_url ? String(r.source_url) : null,
        // Read from the whole row, so a table made before these columns existed still answers.
        value: r.est_value ? String(r.est_value) : null,
        timing: r.timing ? String(r.timing) : null,
        setAside: r.set_aside ? String(r.set_aside) : null,
      }));
      let member = false;
      try {
        const { getCurrentUser } = await import("~/lib/auth");
        const { hasPaidBidAccess } = await import("~/lib/head-start.server");
        member = await hasPaidBidAccess(await getCurrentUser());
      } catch {
        member = false;
      }
      return plannedForViewer(state, list, member, total);
    } catch {
      // The table does not exist until the first sync: that is an empty list, not an error to show.
      return none;
    }
  });

let totalsCache: { at: number; value: PlannedTotals } | null = null;

/**
 * How many planned bids there are, in all and by state (owner 2026-12-14: the homepage card and
 * /coming-soon). Counts only, the same for every visitor, kept for ten minutes. On any error the
 * answer is zero, and the card does not show.
 */
export const getPlannedTotals = createServerFn({ method: "GET" }).handler(async (): Promise<PlannedTotals> => {
  if (totalsCache && Date.now() - totalsCache.at < 10 * 60 * 1000) return totalsCache.value;
  try {
    const { sql } = await import("~/db");
    const rows = (await sql()`SELECT state, COUNT(*)::int AS n FROM planned_bids WHERE active AND listed_date > NOW() GROUP BY state`) as { state: string; n: number }[];
    const value = plannedTotals(rows);
    totalsCache = { at: Date.now(), value };
    return value;
  } catch {
    return { total: 0, states: [] };
  }
});
