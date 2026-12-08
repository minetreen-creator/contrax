/**
 * Ending-contract outreach test (owner 2026-12-08: "yes and send them now"). A short list of Richmond
 * companies, each told about one City of Richmond contract in its trade that is ending, from the
 * city's own open-data record. For each company it reads the company's own website for the address
 * it publishes and queues the note. Queues drafts only: the Outreach Send job sends what is waiting,
 * through the site, so the mailing address, the unsubscribe link and the do-not-contact list hold.
 * The company that holds the contract is never on the list. Dry run unless APPLY=true.
 *
 * Addresses are never printed: the Actions log is public. Names only.
 */
import { emailFitsSite } from "~/lib/outreach";
import { ensureOutreach, isNewAddress, queueRebid } from "~/lib/outreach.server";
import { extractEmails, siteHost } from "~/lib/prospect-finder";
import { CONTACT_PATHS, nameOnSite } from "./partner-leads";
import { fetchPage, siteEmails } from "./prospect-finder";

interface Contract { subject: string; sentence: string; path: string; endDate: string; tradeLabel: string }
const CONTRACTS: Record<string, Contract> = {
  electrical: {
    subject: "City of Richmond electrical services contract ends February 9",
    sentence: "The City of Richmond's citywide electrical services contract ends on February 9, 2027. Three companies hold it now, with a combined listed value of $10 million. The city can renew it or put the work back out for bids, so it is worth watching now.",
    path: "/contracts-in/virginia/electrical",
    endDate: "2027-02-09",
    tradeLabel: "electrical",
  },
  tree: {
    subject: "City of Richmond high-voltage tree trimming contract ends April 22",
    sentence: "The City of Richmond's high-voltage tree trimming contract, for its utilities department, ends on April 22, 2027. It is listed at $500,000. The city can renew it or put the work back out for bids, so it is worth watching now.",
    path: "/contracts-in/virginia/landscaping",
    endDate: "2027-04-22",
    tradeLabel: "landscaping and grounds",
  },
  utilities: {
    subject: "City of Richmond $43.3 million utilities maintenance contract ends April 25",
    sentence: "The City of Richmond Department of Public Utilities' annual maintenance and repair contract ends on April 25, 2027. One company holds it now, at a listed value of $43.3 million. The city's record shows a two-year term with four one-year renewals, so this looks like the last renewal year, and it is worth watching now.",
    path: "/contracts-in/virginia/construction",
    endDate: "2027-04-25",
    tradeLabel: "construction",
  },
};

/** [business, its own website, which contract]. None of these holds the contract it is told about. */
const LEADS: [string, string, keyof typeof CONTRACTS][] = [
  ["Beckstoffer-Welsh", "https://www.beckstoffer.com/commercial-services", "electrical"],
  ["Atkins Electric", "https://www.atkinselectricva.com/commercial-services/", "electrical"],
  ["Hazzard Electrical", "https://hazzardelectrical.com/", "electrical"],
  ["Family Electric", "https://www.familyelectric.net/contact-us", "electrical"],
  ["Conner Electrical Services", "https://www.connerelectricalservices.com/", "electrical"],
  ["Carter Electrical Power Solutions", "https://carterelectricalpowersolutions.com/", "electrical"],
  ["Bartlett Tree Experts", "https://www.bartlett.com/locations/richmond-va", "tree"],
  ["Bowler's Tree Service", "https://www.bowlerstreeservice.com/services/commercial-tree-service-in-richmond-va", "tree"],
  ["Trees Company", "https://treescompanyrva.com/", "tree"],
  ["McCormick Tree Care", "https://www.mccormicktree.net/contact-us", "tree"],
  ["Tree Care Inc", "https://www.treecareincrva.com/customer-service", "tree"],
  ["Lyttle Companies", "https://lyttleco.com/", "utilities"],
  ["Complete Underground", "https://www.completeunderground.com/", "utilities"],
  ["F. G. Pruitt", "https://www.fgpruitt.com/", "utilities"],
  ["Godsey & Son", "https://www.godseyandson.com/", "utilities"],
  ["Messer Contracting", "https://www.messercontracting.com/", "utilities"],
  ["Walter C. Via Enterprises", "https://www.waltercvia.com/", "utilities"],
  ["C.T. Purcell Excavating", "https://www.ctpurcell.com/", "utilities"],
  ["Enviroscape", "https://www.enviroscape.com/", "utilities"],
  ["J.E. Liesfeld Contractor", "https://www.liesfeld.com/", "utilities"],
  ["Shoosmith Bros", "https://www.shoosmith.com/", "utilities"],
  ["Colony Construction", "https://www.colonyconstruction.com/", "utilities"],
  ["Perkinson Construction", "https://www.perkinsonconstruction.com/", "utilities"],
];

/** The address a business publishes for itself. Never a guessed address. */
async function publishedEmail(website: string, host: string, name: string): Promise<{ email?: string; loaded: boolean }> {
  const fits = (e: string) => emailFitsSite(e, host, name);
  const first = (await siteEmails(website)).emails.find(fits);
  if (first) return { email: first, loaded: true };
  const base = new URL(website).origin;
  let loaded = false;
  for (const path of ["/", ...CONTACT_PATHS]) {
    const page = await fetchPage(base + path);
    if (!page) continue;
    loaded = true;
    const found = extractEmails(page, host).find(fits);
    if (found) return { email: found, loaded };
  }
  return { loaded };
}

async function main() {
  const apply = process.env.APPLY === "true";
  await ensureOutreach();
  console.log(`${LEADS.length} Richmond companies.${apply ? "" : " Dry run."}`);
  const tally: Record<string, number> = {};
  let queued = 0;
  for (const [name, website, key] of LEADS) {
    const c = CONTRACTS[key]!;
    const host = siteHost(website);
    const skip = (why: string) => {
      tally[why] = (tally[why] ?? 0) + 1;
      console.log(`   skip (${why}) → ${name}`);
    };
    if (!host) { skip("bad web address"); continue; }
    let found: { email?: string; loaded: boolean };
    try {
      found = await publishedEmail(website, host, name);
    } catch {
      found = { loaded: false };
    }
    if (!found.loaded) { skip("site did not load"); continue; }
    const page = ((await fetchPage(website)) || (await fetchPage(new URL(website).origin))).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, " ").slice(0, 60_000);
    if (!nameOnSite(name, page)) { skip("site does not carry the business's name"); continue; }
    if (!found.email) { skip("no address published on its site"); continue; }
    if (!(await isNewAddress(found.email))) { skip("already written to, or do not contact"); continue; }
    if (!apply) {
      queued++;
      console.log(`   would queue → ${name} [${key}]`);
      continue;
    }
    if (await queueRebid({ email: found.email, business: name, website, subject: c.subject, path: c.path, sentence: c.sentence, endDate: c.endDate, tradeLabel: c.tradeLabel, place: "Virginia" })) {
      queued++;
      console.log(`   ✉️ ${name} [${key}]`);
    }
  }
  for (const [why, n] of Object.entries(tally)) console.log(`Skipped, ${why}: ${n}`);
  console.log(apply ? `\nEnding-contract emails queued: ${queued}. The Outreach Send job sends them.` : `\nWould queue ${queued}. Re-run with apply = true.`);
}

if (import.meta.main) {
  main()
    .then(() => process.exit(0))
    .catch((e) => {
      console.error("💥 Ending-contract outreach crashed:", e);
      process.exit(1);
    });
}
