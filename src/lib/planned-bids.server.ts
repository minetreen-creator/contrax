/**
 * Planned bids for one state, as this visitor may see them (src/lib/planned-bids.ts). A member
 * gets the list; anyone else gets the count alone. Fails closed: on any error the answer is an
 * empty, locked view, never a member's list.
 */
import { createServerFn } from "@tanstack/react-start";
import { plannedForViewer, type PlannedBid, type PlannedBidsView } from "~/lib/planned-bids";

export const getPlannedBids = createServerFn({ method: "GET" })
  .validator((d: unknown) => String((d as { state?: unknown })?.state ?? "").toUpperCase().slice(0, 2))
  .handler(async ({ data: state }): Promise<PlannedBidsView> => {
    const none: PlannedBidsView = { state, count: 0, locked: true, items: [] };
    if (!/^[A-Z]{2}$/.test(state)) return none;
    try {
      const { sql } = await import("~/db");
      const rows = (await sql()`
        SELECT external_id, state, title, agency, category, place, listed_date, description, posted_at, source_url
        FROM planned_bids
        WHERE state = ${state} AND active AND listed_date > NOW()
        ORDER BY posted_at DESC NULLS LAST, listed_date ASC
        LIMIT 60
      `) as Record<string, unknown>[];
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
      }));
      let member = false;
      try {
        const { getCurrentUser } = await import("~/lib/auth");
        const { hasPaidBidAccess } = await import("~/lib/head-start.server");
        member = await hasPaidBidAccess(await getCurrentUser());
      } catch {
        member = false;
      }
      return plannedForViewer(state, list, member);
    } catch {
      // The table does not exist until the first sync: that is an empty list, not an error to show.
      return none;
    }
  });
