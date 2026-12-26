/** Reads one recent mid-sized stored project per market for the homepage cards (private-samples.ts). Server only. */
import { sql } from "~/db";
import { SAMPLE_HOUSE_PATTERN, SAMPLE_SOURCES, sampleCards, type LiveCounts, type LiveSampleRow, type SampleCard } from "./private-samples";

export async function loadLiveSamples(count = 4): Promise<SampleCard[]> {
  const sources = SAMPLE_SOURCES.map((s) => s.source);
  const rows = (await sql()`
    SELECT DISTINCT ON (source) source, kind, locality, title, value::text AS value, sqft::text AS sqft, status,
           applied_at::text AS applied, issued_at::text AS issued,
           (contractor IS NOT NULL AND contractor <> '') AS has_contractor, (owner IS NOT NULL AND owner <> '') AS has_owner,
           (designer IS NOT NULL AND designer <> '') AS has_designer
    FROM private_leads
    WHERE source = ANY(${sources}::text[])
      AND title !~* ${SAMPLE_HOUSE_PATTERN}
      AND (value BETWEEN 500000 AND 25000000 OR (value IS NULL AND source = 'philly_permits'))
    ORDER BY source, COALESCE(applied_at, issued_at) DESC NULLS LAST, value DESC NULLS LAST
  `) as LiveSampleRow[];
  return sampleCards(rows, count);
}

let countsMemo: { at: number; counts: LiveCounts } | null = null;
const COUNTS_TTL_MS = 30 * 60 * 1000;
/** Every stored project, split the way the homepage shows it. Kept in memory for half an hour so the homepage does not count the table on every visit. */
export async function loadLiveCounts(now = Date.now()): Promise<LiveCounts> {
  if (countsMemo && now - countsMemo.at < COUNTS_TTL_MS) return countsMemo.counts;
  const rows = (await sql()`
    SELECT COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE kind = 'plan')::int AS early,
           COUNT(*) FILTER (WHERE kind <> 'plan')::int AS starting,
           -- Owner 2026-12-23 ("yes"): a project counts as named when its record gives a contractor, an owner or an architect or engineer, since each is someone a sub can call.
           COUNT(*) FILTER (WHERE (contractor IS NOT NULL AND contractor <> '') OR (owner IS NOT NULL AND owner <> '') OR (designer IS NOT NULL AND designer <> ''))::int AS named
    FROM private_leads
  `) as LiveCounts[];
  const counts = rows[0] ?? { total: 0, early: 0, starting: 0, named: 0 };
  countsMemo = { at: now, counts };
  return counts;
}
