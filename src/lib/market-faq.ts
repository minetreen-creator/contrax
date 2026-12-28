/**
 * The questions contractors actually ask about a market's list, answered with that market's own
 * numbers (2026-12-25, after reading how PlanHub's state pages win searches with a written
 * question block and no projects at all). Three of these came straight from Facebook comments:
 * which entries are still taking bids, how this differs from the public record, and who is named.
 * Every answer is built from the live counts and the market's own rules, so a market whose records
 * name no companies never promises names. No names, addresses or phone numbers appear. PURE.
 */
import { marketHasNames, marketOwnerOnly, marketContractorOnly, type MarketCounts } from "./market-pages";
import { marketLabel, PRIVATE_PASS_DAYS } from "./private-list";

export type Faq = { q: string; a: string };
const n = (x: number) => x.toLocaleString("en-US");

export function marketFaq(market: string, c: MarketCounts): Faq[] {
  const place = marketLabel(market);
  if (!c || c.total <= 0) return [];
  // One stage only reads "618 right now, all filed or issued permits", not "618 right now: 618 are ...".
  const stages = c.early && c.filed
    ? `: ${n(c.early)} are early plans or rezonings, before a builder is picked, and ${n(c.filed)} are filed or issued permits`
    : c.filed ? ", all filed or issued permits" : c.early ? ", all early plans or rezonings, before a builder is picked" : "";
  const named = [c.contractor ? `${n(c.contractor)} name the contractor` : "", c.owner ? `${n(c.owner)} name the owner` : "", c.designer ? `${n(c.designer)} name the architect or engineer` : ""].filter(Boolean);
  const who = !marketHasNames(market)
    ? `No. The public filings in ${place} do not name the companies involved, so the list gives you the address, the work, the size and the status of each project, and you find the company from there.`
    : named.length
      ? `Where the public record names them, yes. Of the ${n(c.total)} projects, ${named.join(", ")}. ${marketOwnerOnly(market) ? "These records name owners, not contractors." : marketContractorOnly(market) ? "These records name contractors, not owners." : ""} A project whose record names nobody is still listed, with its address and details. The name on a filing is not always the company that hires subcontractors, so confirm who is awarding the work when you call.`.replace(/\s+/g, " ").trim()
      : `Only where the public record names them. Right now the ${place} records on the list do not name a contractor, owner or designer, so each entry gives the address, the work, the size and the status.`;
  return [
    {
      q: `How many private construction projects are on the ${place} list?`,
      a: `${n(c.total)} right now${stages}.${c.month ? ` ${n(c.month)} were filed in the last 30 days.` : ""} Projects come off once they are more than four months old, so the count moves every day.`,
    },
    {
      q: `Where does the ${place} project information come from?`,
      a: `From public permit and planning records for ${place}, read every day. These are private commercial jobs: offices, retail, restaurants, apartments, warehouses and medical buildings. Houses, small repairs and government work are left out.`,
    },
    { q: `Does the ${place} list name the contractor or the owner?`, a: who },
    {
      q: "How do I tell which projects are still taking bids?",
      a: "The record does not say, and no permit list can: nobody files that with the city. Each entry shows when it was filed, what stage it is at and how big it is, so you start with the newest filings and call. An early plan usually has no builder yet. An issued permit usually does, and the question for a subcontractor is whether your trade has been bought out.",
    },
    {
      q: "Isn't this public information?",
      a: `Yes. Every project comes from a public record, and you can look each one up yourself at the permit office. What you pay for is the reading: every filing in ${place}, every day, with houses and small jobs taken out, sorted and sent to you each Monday.`,
    },
    {
      q: `What does the ${place} list cost?`,
      a: `$19 gets you the full ${place} list for ${PRIVATE_PASS_DAYS} days, one payment, and it does not renew. $49 a month sends it every Monday. Up to four markets are $129 a month, every market is $249 a month, and a one-time report of every market is $149.`,
    },
  ];
}

/** schema.org FAQPage for a list of questions. */
export function faqJsonLd(items: readonly Faq[]): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
}
