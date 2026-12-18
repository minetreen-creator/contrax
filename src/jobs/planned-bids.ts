/**
 * Planned bids sync (`bun run planned-bids`), from .github/workflows/planned-bids.yml once each
 * weekday (owner 2026-12-04). One polite request to the public eVA listing the site already reads,
 * for its "Future Procurement (FPR)" notices. They go in `planned_bids`, never in `bids`
 * (src/lib/planned-bids.ts). A failed or empty read changes nothing: yesterday's list stays.
 */
import { sql } from "~/db";
import { EVA_HEADERS, EVA_MIN_BODY_BYTES, EVA_SOLR_ENDPOINT, evaDetailUrl, fixMojibake, type EvaDoc } from "./sources/va-eva";
import { EVA_PLANNED_QUERY, PLANNED_SOURCE, mapEvaPlanned, type PlannedBid, type PlannedDoc } from "~/lib/planned-bids";
import { FORECAST_ENDPOINT, FORECAST_MIN_ROWS, FORECAST_PAGE_SIZE, FORECAST_SOURCE, forecastPageLimit, mapForecast, type ForecastRow } from "~/lib/federal-forecast";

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
  // Owner 2026-12-14: federal forecast plans carry a value range, timing words and a set-aside.
  await sql()`ALTER TABLE planned_bids ADD COLUMN IF NOT EXISTS est_value TEXT`;
  await sql()`ALTER TABLE planned_bids ADD COLUMN IF NOT EXISTS timing TEXT`;
  await sql()`ALTER TABLE planned_bids ADD COLUMN IF NOT EXISTS set_aside TEXT`;
  await sql()`CREATE INDEX IF NOT EXISTS planned_bids_state_live ON planned_bids (state, listed_date) WHERE active`;
}

const FORECAST_UA = "ContraxBot/1.0 (+https://www.contrax.company; public bid listings)";

type ForecastPage = { listing?: { total?: unknown; data?: { nid?: unknown; render?: ForecastRow }[] } };

/**
 * One page of the feed. A page is a few megabytes and the server is sometimes slow, so a timeout
 * or a 5xx is tried again, twice, after a pause. Any other answer is a refusal: no retry.
 */
async function forecastPage(page: number): Promise<ForecastPage> {
  let last = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 8000 * attempt));
    const started = Date.now();
    try {
      const resp = await fetch(`${FORECAST_ENDPOINT}?range=${FORECAST_PAGE_SIZE}&page=${page}`, {
        headers: { "user-agent": FORECAST_UA, accept: "application/json" },
        signal: AbortSignal.timeout(150000),
      });
      if (resp.status >= 500) { last = `answered ${resp.status}`; continue; }
      if (resp.status !== 200) throw new Error(`the forecast feed answered ${resp.status} on page ${page}`);
      const j = (await resp.json()) as ForecastPage;
      if (page % 20 === 0) console.log(`planned-bids: forecast page ${page} read in ${Math.round((Date.now() - started) / 1000)}s`);
      return j;
    } catch (e) {
      const msg = (e as Error).message;
      if (/answered \d+ on page/.test(msg)) throw e;
      last = `${msg} after ${Math.round((Date.now() - started) / 1000)}s`;
    }
  }
  throw new Error(`the forecast feed failed three times on page ${page}: ${last}`);
}

/**
 * Every page of the public federal forecast, one polite request at a time. The feed's paging
 * repeats a page now and then, so a page with nothing new is skipped, not treated as the end;
 * three in a row, an empty page, or the page limit ends the read. Throws on a refused request.
 */
async function readForecast(): Promise<{ rows: Map<string, ForecastRow>; feedTotal: number }> {
  const rows = new Map<string, ForecastRow>();
  let feedTotal = 0;
  let limit = 4;
  let stale = 0;
  for (let page = 0; page < limit; page++) {
    const j = await forecastPage(page);
    const data = j?.listing?.data;
    if (!Array.isArray(data)) throw new Error("the forecast feed's shape changed: no data array");
    if (page === 0) {
      feedTotal = Number(j?.listing?.total) || 0;
      limit = forecastPageLimit(feedTotal);
    }
    let fresh = 0;
    for (const d of data) {
      const id = String(d?.nid ?? "");
      if (id && d.render && !rows.has(id)) {
        rows.set(id, { ...d.render, nid: id });
        fresh++;
      }
    }
    stale = fresh === 0 ? stale + 1 : 0;
    if (data.length === 0 || stale >= 3) break;
    await new Promise((r) => setTimeout(r, 1200));
  }
  return { rows, feedTotal };
}

/**
 * Federal planned contracts into `planned_bids` (src/lib/federal-forecast.ts). A short or failed
 * read changes nothing. A plan the agency has since posted, awarded or let lapse is switched off
 * at once; one that simply was not in today's read is kept for three days, because the feed's
 * paging can miss a record on a given day.
 */
export async function syncFederalForecast(now: number = Date.now()): Promise<{ read: number; kept: number }> {
  const { rows, feedTotal } = await readForecast();
  console.log(`planned-bids: federal forecast read ${rows.size} of ${feedTotal} record(s)`);
  if (rows.size < FORECAST_MIN_ROWS || (feedTotal > 0 && rows.size < feedTotal * 0.5)) {
    console.log("planned-bids: federal forecast read looks short; the stored list is left as it is");
    return { read: rows.size, kept: 0 };
  }
  const keep: PlannedBid[] = [];
  const drop: string[] = [];
  for (const [nid, row] of rows) {
    const p = mapForecast(row, now);
    if (p) keep.push(p);
    else drop.push(`AG${nid}`);
  }
  if (keep.length === 0) {
    console.log("planned-bids: no federal plan passed the checks; the stored list is left as it is");
    return { read: rows.size, kept: 0 };
  }
  await ensurePlannedBidsTable();
  const s = sql();
  for (let i = 0; i < keep.length; i += 400) {
    const batch = JSON.stringify(keep.slice(i, i + 400));
    await s`
      INSERT INTO planned_bids (source, external_id, state, title, agency, category, place, listed_date, description, posted_at, source_url, est_value, timing, set_aside, active, last_seen)
      SELECT ${FORECAST_SOURCE}, x."externalId", x.state, x.title, x.agency, x.category, x.place, x."listedDate"::timestamptz, x.description, x."postedAt"::timestamptz, x."sourceUrl", x.value, x.timing, x."setAside", TRUE, NOW()
      FROM jsonb_to_recordset(${batch}::jsonb) AS x("externalId" text, state text, title text, agency text, category text, place text, "listedDate" text, description text, "postedAt" text, "sourceUrl" text, value text, timing text, "setAside" text)
      ON CONFLICT (source, external_id) DO UPDATE SET
        state = EXCLUDED.state, title = EXCLUDED.title, agency = EXCLUDED.agency, category = EXCLUDED.category,
        listed_date = EXCLUDED.listed_date, description = EXCLUDED.description, posted_at = EXCLUDED.posted_at,
        source_url = EXCLUDED.source_url, est_value = EXCLUDED.est_value, timing = EXCLUDED.timing, set_aside = EXCLUDED.set_aside,
        active = TRUE, last_seen = NOW()
    `;
  }
  for (let i = 0; i < drop.length; i += 2000) {
    await s`UPDATE planned_bids SET active = FALSE WHERE source = ${FORECAST_SOURCE} AND active AND external_id = ANY(${drop.slice(i, i + 2000)}::text[])`;
  }
  await s`UPDATE planned_bids SET active = FALSE WHERE source = ${FORECAST_SOURCE} AND active AND last_seen < NOW() - INTERVAL '3 days'`;
  return { read: rows.size, kept: keep.length };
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
  // The two lists are independent: one failing must not stop the other.
  (async () => {
    let failed = false;
    // Virginia's planned list is NOT read any more (2026-12-18). The state purchasing system's
    // customer care desk refused automated reading of its listings on 2026-12-17 (issue 840063), the
    // bid reader was paused that day (ROBOTS_PAUSED_SOURCES in src/jobs/runner.ts), and this job was
    // still asking once each weekday and failing on the site's browser check (HTTP 202), which we do
    // not work around. syncPlannedBids stays in the file, uncalled, in case the state ever offers an
    // approved feed. The stored Virginia rows are left exactly as they are; removing them is the
    // owner's decision.
    console.log("planned-bids: Virginia not read (the state refused automated reading on 2026-12-17)");
    try {
      const r = await syncFederalForecast();
      console.log(`planned-bids: federal forecast stored ${r.kept}`);
    } catch (e) {
      failed = true;
      console.error("planned-bids: federal forecast failed; its stored list is left as it is:", (e as Error).message);
    }
    process.exit(failed ? 1 : 0);
  })();
}
