/**
 * Daily: read private building work from city and county public data feeds into private_leads, for
 * the Private Projects List (owner 2026-12-17: "we need readers for all over the state").
 *   bun src/jobs/private-leads-sync.ts
 *
 * Sources so far: Norfolk's "Permits" open dataset (data.norfolk.gov, a feed published for programs
 * to read; it answered our reader cleanly on 2026-12-17). Prince William's pending-cases file
 * answered 403 and Fairfax's tracker asks for a login, so neither is read here (owner rule: a 403
 * is a block we respect; never work around one).
 *
 * THE LOG IS PUBLIC. It prints counts and category names only: never an address, a permit number,
 * an owner or a contractor. A source that cannot be read is skipped and keeps its stored rows.
 */
import { sql } from "~/db";
import { NORFOLK_SOURCE, PRIVATE_LEAD_MIN_VALUE, mapNorfolkPermit, type NorfolkPermitRow, type PrivateLead } from "~/lib/private-leads";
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
  const [t] = (await sql()`SELECT COUNT(*)::int AS n FROM private_leads`) as { n: number }[];
  console.log(`private_leads now holds ${t.n} rows`);
}

main().then(() => process.exit(0)).catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
