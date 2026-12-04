/**
 * Planned bids sync (`bun run planned-bids`), from .github/workflows/planned-bids.yml once each
 * weekday (owner 2026-12-04). One polite request to the public eVA listing the site already reads,
 * for its "Future Procurement (FPR)" notices. They go in `planned_bids`, never in `bids`
 * (src/lib/planned-bids.ts). A failed or empty read changes nothing: yesterday's list stays.
 */
import { sql } from "~/db";
import { EVA_HEADERS, EVA_MIN_BODY_BYTES, EVA_SOLR_ENDPOINT, evaDetailUrl, fixMojibake, type EvaDoc } from "./sources/va-eva";
import { EVA_PLANNED_QUERY, PLANNED_SOURCE, mapEvaPlanned, type PlannedBid, type PlannedDoc } from "~/lib/planned-bids";

export async function ensurePlannedBidsTable(): Promise<void> {
  await sql()`
    CREATE TABLE IF NOT EXISTS planned_bids (
      source TEXT NOT NULL,
      external_id TEXT NOT NULL,
      state TEXT NOT NULL,
      title TEXT NOT NULL,
      agency TEXT NOT NULL,
      category TEXT,
      place TEXT,
      listed_date TIMESTAMPTZ NOT NULL,
      description TEXT,
      posted_at TIMESTAMPTZ,
      source_url TEXT,
      active BOOLEAN NOT NULL DEFAULT TRUE,
      first_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (source, external_id)
    )
  `;
}

async function readPlanned(): Promise<PlannedDoc[]> {
  const url = `${EVA_SOLR_ENDPOINT}?q=${encodeURIComponent(EVA_PLANNED_QUERY)}&sort=${encodeURIComponent("closedate asc,id asc")}&rows=300&wt=json`;
  const resp = await fetch(url, { headers: EVA_HEADERS, signal: AbortSignal.timeout(30000) });
  if (resp.status !== 200) throw new Error(`eVA answered ${resp.status}`);
  const text = await resp.text();
  if (text.length < EVA_MIN_BODY_BYTES) throw new Error(`eVA body too small (${text.length} bytes)`);
  const docs = (JSON.parse(text) as { response?: { docs?: PlannedDoc[] } })?.response?.docs;
  if (!Array.isArray(docs)) throw new Error("eVA response shape changed: no docs array");
  return docs;
}

export async function syncPlannedBids(now: number = Date.now()): Promise<{ read: number; kept: number }> {
  const docs = await readPlanned();
  const rows: PlannedBid[] = [];
  for (const d of docs) {
    const fixed = { ...d, shortdesc: fixMojibake(String(d.shortdesc ?? "")), longdesc: fixMojibake(String(d.longdesc ?? "")), agencyname: fixMojibake(String(d.agencyname ?? "")) };
    const p = mapEvaPlanned(fixed, now, (x) => evaDetailUrl(x as EvaDoc));
    if (p) rows.push(p);
  }
  console.log(`planned-bids: read ${docs.length} notice(s), ${rows.length} live`);
  // An empty result is far more likely a bad read than every agency withdrawing its plans at once.
  if (rows.length === 0) {
    console.log("planned-bids: nothing live in this read; the stored list is left as it is");
    return { read: docs.length, kept: 0 };
  }
  await ensurePlannedBidsTable();
  const s = sql();
  for (const p of rows) {
    await s`
      INSERT INTO planned_bids (source, external_id, state, title, agency, category, place, listed_date, description, posted_at, source_url, active, last_seen)
      VALUES (${PLANNED_SOURCE}, ${p.externalId}, ${p.state}, ${p.title}, ${p.agency}, ${p.category}, ${p.place}, ${p.listedDate}, ${p.description}, ${p.postedAt}, ${p.sourceUrl}, TRUE, NOW())
      ON CONFLICT (source, external_id) DO UPDATE SET
        title = EXCLUDED.title, agency = EXCLUDED.agency, category = EXCLUDED.category, place = EXCLUDED.place,
        listed_date = EXCLUDED.listed_date, description = EXCLUDED.description, posted_at = EXCLUDED.posted_at,
        source_url = EXCLUDED.source_url, active = TRUE, last_seen = NOW()
    `;
  }
  const ids = rows.map((r) => r.externalId);
  await s`UPDATE planned_bids SET active = FALSE WHERE source = ${PLANNED_SOURCE} AND active AND NOT (external_id = ANY(${ids}::text[]))`;
  return { read: docs.length, kept: rows.length };
}

if (import.meta.main) {
  syncPlannedBids()
    .then((r) => { console.log(`planned-bids: stored ${r.kept}`); process.exit(0); })
    .catch((e) => { console.error("planned-bids: failed; the stored list is left as it is:", (e as Error).message); process.exit(1); });
}
