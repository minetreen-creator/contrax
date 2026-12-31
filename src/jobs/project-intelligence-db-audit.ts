/**
 * Manual, aggregate-only shadow audit for one market. SELECT only, no migrations or delivery.
 * Requires separately authorized database access via the existing DATABASE_URL environment.
 * bun src/jobs/project-intelligence-db-audit.ts Dallas supplier early_specification 2026-12-31
 * Does not log connection details or private project records; no scheduled workflow.
 */
import { sql } from "../db";
import { sourcesFor } from "../lib/private-delivery";
import { PRIVATE_MARKETS, privateTrade } from "../lib/private-list";
import { auditIntelligence, type AuditRecord } from "../lib/project-intelligence-audit";
import type { BuyerProfile } from "../lib/project-intelligence";

async function main() {
  const [market,trade,profile,asOf,limitArg] = process.argv.slice(2);
  const limit = limitArg === undefined ? 2000 : Number(limitArg);
  if (!PRIVATE_MARKETS.some(m=>m===market) || !privateTrade(trade) || !["early_specification","trade_contractor","site_services"].includes(profile)
    || !/^\d{4}-\d{2}-\d{2}$/.test(asOf ?? "") || !Number.isInteger(limit) || limit < 1 || limit > 10000) {
    console.error("Usage: bun src/jobs/project-intelligence-db-audit.ts <market> <trade> <profile> <YYYY-MM-DD> [limit 1–10000]");
    process.exitCode = 1; return;
  }
  const t = Date.parse(asOf);
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0,10)!==asOf) {
    console.error("Invalid as-of date"); process.exitCode = 1; return;
  }
  const sources = sourcesFor([market],false);
  if (!sources.length) { console.error("Market has no configured sources"); process.exitCode = 1; return; }
  // Current stored facts, not point-in-time history. Follow the first-list 120-day window.
  // Project ranking uses an exclusive next-day boundary so all dates on asOf are considered.
  const end = new Date(t+86400000-1).toISOString();
  const rows = await sql()`
    SELECT source, ref, locality, title, kind, status, address,
      applied_at::text AS applied, issued_at::text AS issued, first_seen::date::text AS "firstSeen",
      status_changed_at::text AS "statusChangedAt", contractor_named_at::text AS "contractorNamedAt",
      owner, contractor, designer, contractor_phone AS phone, value::text AS value, sqft::text AS sqft
    FROM private_leads
    WHERE source = ANY(${sources}::text[])
      AND COALESCE(applied_at,issued_at,first_seen::date) BETWEEN (${asOf}::date - 120) AND ${asOf}::date
    ORDER BY COALESCE(applied_at,issued_at,first_seen::date) DESC, value DESC NULLS LAST, source,ref
    LIMIT ${limit+1}
  ` as AuditRecord[];
  const limited=rows.length>limit;
  const records=rows.slice(0,limit).map(r=>({
    ...r,
    statusChangedAt:r.statusChangedAt ? new Date(r.statusChangedAt).toISOString() : null,
    contractorNamedAt:r.contractorNamedAt ? new Date(r.contractorNamedAt).toISOString() : null,
  }));
  const summary=auditIntelligence({records},{trade,profile:profile as BuyerProfile,asOf:end});
  console.log(JSON.stringify({market,limit,limited,snapshotHistory:"Unavailable in current row export; no historic transitions invented",...summary},null,2));
}
main().catch(()=>{console.error("Read-only audit failed; verify authorized database connection, schema and arguments.");process.exitCode=1;});
