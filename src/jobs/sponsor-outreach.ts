/**
 * Sponsor outreach — CLI entrypoint (`bun run sponsor-outreach`), run by hand from
 * .github/workflows/sponsor-outreach.yml (owner 2026-11-30: "I want at least 25 emails sent out
 * tomorrow locally here in Central VA for sponsor spots pitch"). For each business in
 * ./sponsor-leads.ts it reads the business's own website for the address it publishes and queues
 * the sponsor-spot email (src/lib/sponsor.ts). Queues drafts only: the weekday Outreach Send job
 * sends what is waiting, through the site, so the do-not-contact list and unsubscribe links hold.
 * Dry run unless APPLY=true.
 *
 * Addresses are never printed: the Actions log is public. Names only.
 */
import { emailFitsSite } from "~/lib/outreach";
import { ensureOutreach, isNewAddress, queueSponsor } from "~/lib/outreach.server";
import { extractEmails, siteHost } from "~/lib/prospect-finder";
import { CURRENT_SPONSOR, SPONSOR_SPOT_OFFERED } from "~/lib/sponsor";
import { CONTACT_PATHS, nameOnSite } from "./partner-leads";
import { fetchPage, siteEmails } from "./prospect-finder";
import { SPONSOR_LEADS as CENTRAL_LEADS } from "./sponsor-leads";
import { HAMPTON_ROADS_SPONSOR_LEADS } from "./sponsor-leads-hampton-roads";

const WANTED = Math.min(Math.max(Number(process.env.WANTED) || 25, 1), 60);
// LIST picks the list. The email says where the sender is: only the Central Virginia list may say
// "here in Central Virginia"; any other Virginia list says "here in Virginia", which is true of both.
const HAMPTON_ROADS = process.env.LIST === "hampton-roads";
const SPONSOR_LEADS = HAMPTON_ROADS ? HAMPTON_ROADS_SPONSOR_LEADS : CENTRAL_LEADS;
const REGION = HAMPTON_ROADS ? "Virginia" : "Central Virginia";

/** The address a business publishes for itself, at its own domain. Never a guessed address. */
async function publishedEmail(website: string, host: string, name: string): Promise<{ email?: string; loaded: boolean }> {
  const fits = (e: string) => emailFitsSite(e, host, name);
  const first = (await siteEmails(website)).emails.find(fits);
  if (first) return { email: first, loaded: true };
  const base = new URL(website).origin;
  let loaded = false;
  for (const path of CONTACT_PATHS) {
    const page = await fetchPage(base + path);
    if (!page) continue;
    loaded = true;
    const found = extractEmails(page, host).find(fits);
    if (found) return { email: found, loaded };
  }
  return { loaded: loaded || !!(await fetchPage(website)) };
}

async function main() {
  const apply = process.env.APPLY === "true";
  if (!SPONSOR_SPOT_OFFERED) {
    console.log("The sponsor spot is not offered any more: nothing queued.");
    return;
  }
  if (CURRENT_SPONSOR) {
    console.log("The sponsor spot is taken: nothing queued.");
    return;
  }
  await ensureOutreach();
  console.log(`${SPONSOR_LEADS.length} candidate businesses in ${REGION}.${apply ? "" : " Dry run."}`);
  const seenHosts = new Set<string>();
  const tally: Record<string, number> = {};
  let queued = 0;
  for (const [name, site, label] of SPONSOR_LEADS) {
    if (queued >= WANTED) break;
    const website = /^https?:\/\//i.test(site) ? site : `https://${site}`;
    const host = siteHost(website);
    if (!host || seenHosts.has(host)) continue;
    seenHosts.add(host);
    const skip = (why: string) => {
      tally[why] = (tally[why] ?? 0) + 1;
      console.log(`   skip (${why}) → ${name}`);
    };
    let found: { email?: string; loaded: boolean };
    try {
      found = await publishedEmail(website, host, name);
    } catch {
      found = { loaded: false };
    }
    if (!found.loaded) {
      skip("site did not load");
      continue;
    }
    const home = (await fetchPage(website)).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, " ").slice(0, 40_000);
    // The web address was collected, not checked by hand: the page must carry the business's name.
    if (!nameOnSite(name, home)) {
      skip("site does not carry the business's name");
      continue;
    }
    const email = found.email;
    if (!email) {
      skip("no address published on its site");
      continue;
    }
    if (!(await isNewAddress(email))) {
      skip("already written to, or do not contact");
      continue;
    }
    if (!apply) {
      queued++;
      console.log(`   would queue → ${name} [${label}]`);
      continue;
    }
    if (await queueSponsor({ email, business: name, website, typeLabel: label, place: REGION })) {
      queued++;
      console.log(`   ✉️ ${name} [${label}]`);
    }
  }
  for (const [why, n] of Object.entries(tally)) console.log(`Skipped, ${why}: ${n}`);
  console.log(apply ? `\nSponsor emails queued: ${queued}. The weekday Outreach Send job sends them.` : `\nWould queue ${queued}. Re-run with apply = true.`);
}

if (import.meta.main) {
  main()
    .then(() => process.exit(0))
    .catch((e) => {
      console.error("💥 Sponsor outreach crashed:", e);
      process.exit(1);
    });
}
