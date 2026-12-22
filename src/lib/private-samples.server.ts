/** Reads one recent mid-sized stored project per market for the homepage cards (private-samples.ts). Server only. */
import { sql } from "~/db";
import { SAMPLE_HOUSE_PATTERN, SAMPLE_SOURCES, sampleCards, type LiveSampleRow, type SampleCard } from "./private-samples";

export async function loadLiveSamples(count = 4): Promise<SampleCard[]> {
  const sources = SAMPLE_SOURCES.map((s) => s.source);
  const rows = (await sql()`
    SELECT DISTINCT ON (source) source, locality, title, value::text AS value, sqft::text AS sqft, status,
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
