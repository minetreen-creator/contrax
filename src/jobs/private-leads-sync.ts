/**
 * Daily: read private building work from city and county public data feeds into private_leads, for
 * the Private Projects List (owner 2026-12-17: "we need readers for all over the state").
 *   bun src/jobs/private-leads-sync.ts
 *
 * Sources so far: Norfolk's "Permits" open dataset (data.norfolk.gov) and Virginia Beach's "Building
 * Permits Applications" feed (data.virginiabeach.gov; its robots file asks for a 60-second crawl
 * delay on the site, and this reads its data service three times a day at most), and Charlottesville's
 * "Building Permits" open-data layer (gisweb.charlottesville.org; no robots file), which also carries
 * site plans and planning cases. All are feeds published for programs to read and answered our reader
 * cleanly on 2026-12-17. Prince William's pending-cases file
 * answered 403 and Fairfax's tracker asks for a login, so neither is read here (owner rule: a 403
 * is a block we respect; never work around one).
 *
 * THE LOG IS PUBLIC. It prints counts and category names only: never an address, a permit number,
 * an owner or a contractor. A source that cannot be read is skipped and keeps its stored rows.
 */
import { sql } from "~/db";
import {
  CVILLE_SOURCE, CVILLE_TYPES, NORFOLK_SOURCE, PRIVATE_LEAD_MIN_VALUE, VB_SOURCE, mapCvillePermit, mapNorfolkPermit, mapVbPermit,
  type CvillePermitRow, type NorfolkPermitRow, type PrivateLead, type VbPermitRow,
} from "~/lib/private-leads";
import { ensurePrivateLeadsTable, upsertPrivateLeads } from "~/lib/private-leads.server";

const UA = "Mozilla/5.0 (compatible; ContraxBot/1.0; +https://www.contrax.company)";
const LOOKBACK_DAYS = 120;

async function readNorfolk(): Promise<{ rows: PrivateLead[]; fetched: number; classes: Record<string, number> }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = `application_date >= '${since}T00:00:00' AND project_cost >= ${PRIVATE_LEAD_MIN_VALUE}`;
  const all: NorfolkPermitRow[] = [];
  for (let offset = 0; offset < 20000; offset += 1000) {
    const url = `https://data.norfolk.gov/resource/fahm-yuh4.json?$where=${encodeURIComponent(where)}&$order=permit_number&$limit=1000&$offset=${offset}`;
    const r = await fetch(url, { headers: { "User-Agent": UA } });
    if (!r.ok) throw new Error(`Norfolk answered ${r.status}`);
    const page = (await r.json()) as NorfolkPermitRow[];
    all.push(...page);
    if (page.length < 1000) break;
    await new Promise((res) => setTimeout(res, 2000));
  }
  const classes: Record<string, number> = {};
  for (const r of all) classes[(r.use_class ?? "").trim() || "(blank)"] = (classes[(r.use_class ?? "").trim() || "(blank)"] ?? 0) + 1;
  // Homes are not what the list is for: keep everything the city does not class as residential.
  const kept = all.filter((r) => !/resid|dwelling|family/i.test(r.use_class ?? ""));
  return { rows: kept.map(mapNorfolkPermit).filter((x): x is PrivateLead => x != null), fetched: all.length, classes };
}

const VB_FEED = "https://services2.arcgis.com/CyVvlIiUfRBmMQuu/arcgis/rest/services/Building_Permits_Applications_view/FeatureServer/0/query";

/** Virginia Beach: the newest commercial building permits for new work, additions and alterations. Its dates are text (2026/12/10). */
async function readVirginiaBeach(): Promise<{ rows: PrivateLead[]; fetched: number; undated: number }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  // The feed writes dates as text, 2026/12/10, which sorts as text, so the feed can apply the cut-off itself.
  const where = `PermitType='Building' AND ConstructionType='Commercial' AND WorkType IN ('New','Addition and or Alteration') AND ApplicationDate >= '${since.replace(/-/g, "/")}'`;
  const all: VbPermitRow[] = [];
  for (let offset = 0; offset < 3000; offset += 1000) {
    const url = `${VB_FEED}?where=${encodeURIComponent(where)}&outFields=PermitNumber,WorkType,WorkDesc,ApplicationDate,IssueDate,Status,StreetAddress,AddressUnit&orderByFields=${encodeURIComponent("OBJECTID DESC")}&returnGeometry=false&resultRecordCount=1000&resultOffset=${offset}&f=json`;
    const r = await fetch(url, { headers: { "User-Agent": UA } });
    if (!r.ok) throw new Error(`Virginia Beach answered ${r.status}`);
    const j = (await r.json()) as { error?: { code: number; message: string }; features?: { attributes: VbPermitRow }[] };
    if (j.error) throw new Error(`Virginia Beach answered ${j.error.code} ${j.error.message}`);
    const page = (j.features ?? []).map((f) => f.attributes);
    all.push(...page);
    if (page.length < 1000) break;
    await new Promise((res) => setTimeout(res, 2000));
  }
  const mapped = all.map(mapVbPermit).filter((x): x is PrivateLead => x != null);
  const undated = mapped.filter((x) => !x.appliedAt).length;
  return { rows: mapped.filter((x) => x.appliedAt != null && x.appliedAt >= since), fetched: all.length, undated };
}

const CVILLE_FEED = "https://gisweb.charlottesville.org/cvgisweb/rest/services/OpenData_2/MapServer/33/query";

/** Charlottesville: commercial building permits, site plans and planning cases applied for in the look-back window. */
async function readCharlottesville(): Promise<{ rows: PrivateLead[]; fetched: number; plans: number }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = `PermitType IN (${CVILLE_TYPES.map((t) => `'${t}'`).join(",")}) AND AppliedDate >= DATE '${since}'`;
  const url = `${CVILLE_FEED}?where=${encodeURIComponent(where)}&outFields=PermitNumber,PermitType,WorkDescription,BuildingUseCode,PropertyAddress,Status,Valuation,AppliedDate,IssuedDate&returnGeometry=false&f=json`;
  const r = await fetch(url, { headers: { "User-Agent": UA } });
  if (!r.ok) throw new Error(`Charlottesville answered ${r.status}`);
  const j = (await r.json()) as { error?: { code: number; message: string }; features?: { attributes: CvillePermitRow }[] };
  if (j.error) throw new Error(`Charlottesville answered ${j.error.code} ${j.error.message}`);
  const all = (j.features ?? []).map((f) => f.attributes);
  const rows = all.map(mapCvillePermit).filter((x): x is PrivateLead => x != null);
  return { rows, fetched: all.length, plans: rows.filter((x) => x.kind === "plan").length };
}

async function main() {
  await ensurePrivateLeadsTable();
  let fetched = 0;
  let added = 0;
  let errors = 0;
  try {
    const n = await readNorfolk();
    fetched = n.fetched;
    const r = await upsertPrivateLeads(n.rows);
    added = r.added;
    console.log(`norfolk: ${n.fetched} permits of $${PRIVATE_LEAD_MIN_VALUE}+ applied for in ${LOOKBACK_DAYS} days; ${n.rows.length} kept (not residential); ${r.added} new, ${r.changed} changed status`);
    console.log(`norfolk use classes: ${Object.entries(n.classes).map(([k, v]) => `${k}=${v}`).join("; ")}`);
  } catch (e) {
    errors = 1;
    console.warn(`  ! norfolk not read this run; stored rows kept: ${(e as Error).message}`);
  }
  await sql()`INSERT INTO sync_logs (source, fetched, new, errors, created_at) VALUES (${NORFOLK_SOURCE}, ${fetched}, ${added}, ${errors}, NOW())`;

  let vbFetched = 0;
  let vbAdded = 0;
  let vbErrors = 0;
  try {
    const v = await readVirginiaBeach();
    vbFetched = v.fetched;
    const r = await upsertPrivateLeads(v.rows);
    vbAdded = r.added;
    console.log(`virginia beach: ${v.fetched} newest commercial building permits read; ${v.rows.length} applied for in ${LOOKBACK_DAYS} days (${v.undated} had no readable date); ${r.added} new, ${r.changed} changed status`);
  } catch (e) {
    vbErrors = 1;
    console.warn(`  ! virginia beach not read this run; stored rows kept: ${(e as Error).message}`);
  }
  await sql()`INSERT INTO sync_logs (source, fetched, new, errors, created_at) VALUES (${VB_SOURCE}, ${vbFetched}, ${vbAdded}, ${vbErrors}, NOW())`;
  let cvFetched = 0;
  let cvAdded = 0;
  let cvErrors = 0;
  try {
    const c = await readCharlottesville();
    cvFetched = c.fetched;
    const r = await upsertPrivateLeads(c.rows);
    cvAdded = r.added;
    console.log(`charlottesville: ${c.fetched} commercial permits, site plans and planning cases applied for in ${LOOKBACK_DAYS} days; ${c.rows.length} kept (${c.plans} site plans or planning cases); ${r.added} new, ${r.changed} changed status`);
  } catch (e) {
    cvErrors = 1;
    console.warn(`  ! charlottesville not read this run; stored rows kept: ${(e as Error).message}`);
  }
  await sql()`INSERT INTO sync_logs (source, fetched, new, errors, created_at) VALUES (${CVILLE_SOURCE}, ${cvFetched}, ${cvAdded}, ${cvErrors}, NOW())`;

  const [t] = (await sql()`SELECT COUNT(*)::int AS n FROM private_leads`) as { n: number }[];
  console.log(`private_leads now holds ${t.n} rows`);
  const by = (await sql()`SELECT source, COUNT(*)::int AS n FROM private_leads GROUP BY source ORDER BY source`) as { source: string; n: number }[];
  console.log(by.map((b) => `${b.source}=${b.n}`).join("; "));
}

main().then(() => process.exit(0)).catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
