/**
 * SAM renewal outreach — CLI entrypoint (`bun run sam-renewal-outreach`), run by hand from
 * .github/workflows/sam-renewal-outreach.yml (owner 2026-12-15: "yes" to the $99 SAM renewal offer
 * and a first 50 to Virginia businesses).
 *
 * Who: businesses in the contractor registry (sam_registrants, the public SAM file) whose
 * registration ends in SAM_RENEWAL_MIN_DAYS to SAM_RENEWAL_MAX_DAYS and that list a website. The
 * email is one that site publishes; a business whose site shows none is skipped. The file is a
 * monthly snapshot, so the email names its month and says to ignore it if already renewed.
 * Queues drafts only. Dry run unless APPLY=true. STATE is optional (blank = every state).
 * Logs business names only.
 */
import { sql } from "~/db";
import { STATE_NAMES } from "~/lib/contract-map";
import { SAM_RENEWAL_MAX_DAYS, SAM_RENEWAL_MIN_DAYS, emailFitsSite } from "~/lib/outreach";
import { ensureOutreach, isNewAddress, queueSamRenewal } from "~/lib/outreach.server";
import { siteHost } from "~/lib/prospect-finder";
import { siteEmails } from "./prospect-finder";

/** Businesses looked at per run; most sites publish no address, so this is several times WANTED. */
const MAX_LOOKED_AT = 600;

interface Row { name: string; url: string; expires: string; record_month: string }

async function main() {
  const apply = process.env.APPLY === "true";
  const state = (process.env.STATE ?? "").trim().toUpperCase();
  const wanted = Math.min(Math.max(Number(process.env.WANTED) || 50, 1), 100);
  if (state && !STATE_NAMES[state]) throw new Error(`Unknown STATE "${state}"`);
  await ensureOutreach();
  const s = sql();
  const statePred = state ? s`AND r.state = ${state}` : s``;
  const rows = (await s`
    SELECT r.name, r.url, to_char(r.expires, 'YYYY-MM-DD') AS expires, trim(to_char(r.extract_date, 'Month')) AS record_month
    FROM sam_registrants r
    WHERE r.expires BETWEEN CURRENT_DATE + ${SAM_RENEWAL_MIN_DAYS}::int AND CURRENT_DATE + ${SAM_RENEWAL_MAX_DAYS}::int
      AND r.url IS NOT NULL AND r.url <> '' ${statePred}
      AND NOT EXISTS (SELECT 1 FROM outreach_contacts o WHERE lower(o.business) = lower(r.name))
    ORDER BY r.expires ASC, md5(r.uei) LIMIT ${MAX_LOOKED_AT}`) as Row[];
  console.log(`${rows.length} businesses${state ? ` in ${STATE_NAMES[state]}` : ""} with a website and a registration ending in ${SAM_RENEWAL_MIN_DAYS} to ${SAM_RENEWAL_MAX_DAYS} days.${apply ? "" : " Dry run."}`);

  const seenHosts = new Set<string>();
  let queued = 0;
  let noAddress = 0;
  for (const r of rows) {
    if (queued >= wanted) break;
    const host = siteHost(r.url);
    if (!host || seenHosts.has(host)) continue;
    seenHosts.add(host);
    const { emails } = await siteEmails(r.url);
    const email = emails.find((e) => emailFitsSite(e, host, r.name));
    if (!email || !(await isNewAddress(email))) {
      noAddress++;
      continue;
    }
    if (!apply) {
      queued++;
      console.log(`   would queue → ${r.name} · ends ${r.expires}`);
      continue;
    }
    if (await queueSamRenewal({ email, business: r.name, website: r.url, expires: r.expires, recordMonth: r.record_month })) {
      queued++;
      console.log(`   queued → ${r.name} · ends ${r.expires}`);
    }
  }
  console.log(`${apply ? "Queued" : "Would queue"}: ${queued}. Skipped (no address on the site, or already written to): ${noAddress}.`);
}

if (import.meta.main) {
  main()
    .then(() => process.exit(0))
    .catch((e) => {
      console.error("💥 SAM renewal outreach crashed:", e instanceof Error ? e.message : e);
      process.exit(1);
    });
}
