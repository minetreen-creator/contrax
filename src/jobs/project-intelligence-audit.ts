/**
 * Local/private export only. No DB, credentials, email, network or customer-facing changes.
 * bun src/jobs/project-intelligence-audit.ts /private/export.json supplier early_specification 2026-12-31
 * Input: { "records": [{source,ref,locality,title,kind,status,address,applied,issued,owner,contractor,designer,value,sqft,phone}], "snapshots": [] }
 * Dates: ISO; optional fields may be null. Export a single market and current rows.
 * Prints aggregate counts only. Do not commit the input export.
 */
import { readFileSync } from "node:fs";
import { auditIntelligence, type AuditInput } from "../lib/project-intelligence-audit";
import type { BuyerProfile } from "../lib/project-intelligence";

function main() {
  const [file,trade,profile,asOf,top] = process.argv.slice(2);
  if (!file || !trade || !profile || !asOf) {
    console.error("Usage: bun src/jobs/project-intelligence-audit.ts <private.json> <trade> <profile> <ISO as-of date> [top]");
    process.exitCode = 1; return;
  }
  try {
    const input = JSON.parse(readFileSync(file,"utf8")) as AuditInput;
    const summary = auditIntelligence(input,{trade,profile:profile as BuyerProfile,asOf,top:top===undefined?undefined:Number(top)});
    console.log(JSON.stringify(summary,null,2));
  } catch {
    // Never print parsing errors or raw input: the export may contain paid project data.
    console.error("Audit failed: check input format, unique record identities, snapshot dates and options.");
    process.exitCode = 1;
  }
}
main();
