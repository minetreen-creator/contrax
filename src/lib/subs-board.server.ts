import { sql } from "~/db";
import { BOARD_ONLY_SOURCES, subWorkFromRow, type SubWork, type SubWorkRow } from "./subs-board";

/** Open subcontract listings for the Subs Wanted board, soonest closing first. Empty on any failure. */
export async function subWorkJobs(q: { patterns?: string[] | null; state?: string | null; limit?: number; minDays?: number }): Promise<{ jobs: SubWork[]; total: number }> {
  try {
    const s = sql();
    const sources = [...BOARD_ONLY_SOURCES];
    const tradePred = q.patterns?.length ? s`AND (LOWER(COALESCE(category, '')) LIKE ANY(${q.patterns}) OR LOWER(title) LIKE ANY(${q.patterns}))` : s``;
    const statePred = q.state ? s`AND normalized_state = ${q.state}` : s``;
    const [rows, count] = await Promise.all([
      s`SELECT id, title, agency, description, location, category, due_date, source_url FROM bids
        WHERE source = ANY(${sources}) AND due_date > NOW() + make_interval(days => ${Math.max(0, Math.floor(q.minDays ?? 0))}) ${tradePred} ${statePred}
        ORDER BY due_date ASC LIMIT ${Math.min(q.limit ?? 150, 200)}`,
      s`SELECT COUNT(*)::int AS n FROM bids WHERE source = ANY(${sources}) AND due_date > NOW() ${tradePred} ${statePred}`,
    ]);
    return { jobs: (rows as SubWorkRow[]).map(subWorkFromRow), total: Number((count as { n: number }[])[0]?.n ?? 0) };
  } catch (e) {
    console.error("[subs-board] subcontract work failed (none shown):", (e as Error).message);
    return { jobs: [], total: 0 };
  }
}

/** Open board listings per state, for the "by state" links and the sitemap. Empty on any failure. */
export async function subWorkStateCounts(): Promise<{ state: string | null; n: number }[]> {
  try {
    const s = sql();
    const rows = (await s`SELECT normalized_state AS state, COUNT(*)::int AS n FROM bids WHERE source = ANY(${[...BOARD_ONLY_SOURCES]}) AND due_date > NOW() GROUP BY 1`) as { state: string | null; n: number }[];
    return rows.map((r) => ({ state: r.state, n: Number(r.n) }));
  } catch (e) {
    console.error("[subs-board] state counts failed (none shown):", (e as Error).message);
    return [];
  }
}
