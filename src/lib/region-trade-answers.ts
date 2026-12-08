/**
 * Plain questions and answers at the top of /contracts-in/{state}/{trade} (owner 2026-12-04, "1,2").
 * In the 14 days before, ChatGPT sent 167 visitors, as many as two weeks of Facebook posts, and
 * Google sent 11. An assistant quotes a page that answers the question it was asked in a sentence,
 * with a number and a date. Every answer here is the page's own data: the in-state count, the first
 * bid in the list and the buyers on the bids shown. Nothing is estimated.
 * The same pairs are printed as FAQPage structured data. PURE.
 */
import { STARTER_ANNUAL_PRICE, STARTER_FIRST_MONTH_PRICE } from "~/lib/starter-offer";

export interface RegionTradeAnswerInput {
  label: string;
  name: string;
  count: number;
  nationwideCount: number;
  /** "December 4, 2026" in Eastern time; "" when unknown. */
  asOf: string;
  /** The first bid in the list, already formatted for display. */
  soonest?: { title: string; agency: string | null; due: string | null } | null;
  /** Buying agencies on the bids shown, in list order. */
  agencies: readonly string[];
}

export interface QA { q: string; a: string }

/** A bid service's own label is not the buyer; it is never named in an answer. */
const NOT_A_BUYER = /bidnet|purchasing group|periscope|demandstar|bonfire|opengov|federal agency/i;

/** Distinct real buyers, in order, at most `max`. PURE. */
export function answerAgencies(agencies: readonly (string | null | undefined)[], max = 4): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of agencies) {
    const a = String(raw ?? "").replace(/\s+/g, " ").trim();
    if (!a || a.length > 70 || NOT_A_BUYER.test(a)) continue;
    const key = a.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(a);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * A free visitor sees the kind of buyer, not its name ("An Ohio county government", public-bid.ts).
 * Inside a sentence that label starts with a small letter; a real name is left as written. PURE.
 */
export function inSentence(agency: string): string {
  return /^An? [A-Z]/.test(agency) ? agency[0].toLowerCase() + agency.slice(1) : agency;
}

function list(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

export function regionTradeAnswers(d: RegionTradeAnswerInput): QA[] {
  const trade = /^(HVAC|IT)\b/.test(d.label) ? d.label : d.label.toLowerCase();
  const on = d.asOf ? ` as of ${d.asOf}` : "";
  const n = d.count.toLocaleString("en-US");
  const out: QA[] = [];
  if (d.count > 0) {
    out.push({
      q: `How many ${trade} bids are open in ${d.name} right now?`,
      a: `${n} ${trade} ${d.count === 1 ? "bid is" : "bids are"} open in ${d.name}${on}. The count covers cities, counties, school districts, the state and federal agencies, and it is updated through the day.`,
    });
    // The list leads with bids that still leave a week to prepare (biddable-first.ts), so its first
    // bid is an example, not necessarily the very next deadline. It is never called "the soonest".
    const s = d.soonest;
    const buyer = s?.agency && !NOT_A_BUYER.test(s.agency) ? ` from ${inSentence(s.agency.trim())}` : "";
    if (s?.title && s.due) {
      out.push({
        q: `What is an example of a ${trade} bid open in ${d.name}?`,
        a: `"${s.title.trim().slice(0, 140)}"${buyer}, due ${s.due}, is one of the ${n} open now.`,
      });
    }
    const buyers = answerAgencies(d.agencies);
    if (buyers.length >= 2) {
      out.push({
        q: `Who is buying ${trade} work in ${d.name}?`,
        a: `Buyers with open ${trade} bids in ${d.name} include ${list(buyers.map(inSentence))}.`,
      });
    }
  } else if (d.nationwideCount > 0) {
    out.push({
      q: `Are any ${trade} bids open in ${d.name} right now?`,
      a: `None are posted in ${d.name}${on}. ${d.nationwideCount.toLocaleString("en-US")} nationwide ${trade} ${d.nationwideCount === 1 ? "bid names" : "bids name"} no single state, so a business in ${d.name} can bid on ${d.nationwideCount === 1 ? "it" : "them"}.`,
    });
  }
  if (out.length === 0) return out;
  out.push({
    q: `How do I bid on ${trade} work in ${d.name}?`,
    a: `Each bid is sent to the agency that posted it, by the deadline and in the form its official notice sets. Contrax lists the open bids; Starter ($${STARTER_FIRST_MONTH_PRICE} a month or $${STARTER_ANNUAL_PRICE} a year) opens the official notice, the documents and the contact for every one.`,
  });
  return out;
}

export interface StateAnswerInput {
  name: string;
  count: number;
  federalCount: number;
  stateLocalCount: number;
  /** Open bids due within the next 7 days. */
  closingSoon: number;
  /** Categories with their open counts, largest first. */
  industries: readonly { name: string; count: number }[];
  asOf: string;
}

/**
 * The same kind of answers for /contracts-in/{state} (owner 2026-12-06, "yes"). Every number is the
 * page's own aggregate; "Other" is never named as a trade. PURE.
 */
export function stateAnswers(d: StateAnswerInput): QA[] {
  if (!d.name || d.count <= 0) return [];
  const on = d.asOf ? ` as of ${d.asOf}` : "";
  const n = (x: number) => x.toLocaleString("en-US");
  const out: QA[] = [
    {
      q: `How many government bids are open in ${d.name} right now?`,
      a: `${n(d.count)} government ${d.count === 1 ? "bid is" : "bids are"} open in ${d.name}${on}: ${n(d.stateLocalCount)} from state and local agencies and ${n(d.federalCount)} from federal agencies.`,
    },
  ];
  const trades = d.industries.filter((i) => i.count > 0 && !/^(other|none|unknown)$/i.test(i.name.trim())).slice(0, 3);
  if (trades.length >= 2) {
    out.push({
      q: `Which trades have the most open government bids in ${d.name}?`,
      a: `${list(trades.map((t) => `${t.name} (${n(t.count)})`))} have the most open bids in ${d.name}${on}.`,
    });
  }
  if (d.closingSoon > 0) {
    out.push({
      q: `How many government bids in ${d.name} are due this week?`,
      a: `${n(d.closingSoon)} of the open bids in ${d.name} ${d.closingSoon === 1 ? "is" : "are"} due within the next 7 days${on}.`,
    });
  }
  out.push({
    q: `How do I bid on government contracts in ${d.name}?`,
    a: `Each bid is sent to the agency that posted it, by the deadline and in the form its official notice sets. Contrax lists the open bids; Starter ($${STARTER_FIRST_MONTH_PRICE} a month or $${STARTER_ANNUAL_PRICE} a year) opens each official notice and its documents.`,
  });
  return out;
}

export interface LocalAnswerInput {
  /** "Brazoria County, Texas" or "Henry County Schools, Georgia": the buyer or the place, as the page names it. */
  name: string;
  count: number;
  asOf: string;
  /** The first bid in the list. These pages list by due date, so it is the next deadline. */
  next?: { title: string; due: string | null } | null;
  /** Place pages only: the buyers read in this place with their open counts. */
  agencies?: readonly { name: string; count: number }[];
}

const howToBid = (where: string): QA => ({
  q: `How do I bid on ${where}?`,
  a: `Each bid is sent to the agency that posted it, by the deadline and in the form its official notice sets. Contrax lists the open bids; Starter ($${STARTER_FIRST_MONTH_PRICE} a month or $${STARTER_ANNUAL_PRICE} a year) opens each official notice and its documents.`,
});

/**
 * Quick answers on /agency/{slug}: one buyer's open bids. Every figure is the page's own count and
 * its own first listing. Prints nothing when the buyer has nothing open. PURE.
 */
export function agencyAnswers(d: LocalAnswerInput): QA[] {
  if (!d.name || d.count <= 0) return [];
  const on = d.asOf ? ` as of ${d.asOf}` : "";
  const n = d.count.toLocaleString("en-US");
  const out: QA[] = [
    { q: `How many bids does ${d.name} have open right now?`, a: `${d.name} has ${n} open ${d.count === 1 ? "bid" : "bids"}${on}. The list is read from the agency's own postings and updated through the day.` },
  ];
  if (d.next?.title && d.next.due) {
    out.push({ q: `What is the next bid due from ${d.name}?`, a: `"${d.next.title.trim().slice(0, 140)}" is the next one due, on ${d.next.due}.` });
  }
  out.push(howToBid(`${d.name} contracts`));
  return out;
}

/**
 * Quick answers on /bids-in/{state}/{place}: every buyer read in one city or county. PURE.
 */
export function placeAnswers(d: LocalAnswerInput): QA[] {
  if (!d.name || d.count <= 0) return [];
  const on = d.asOf ? ` as of ${d.asOf}` : "";
  const n = d.count.toLocaleString("en-US");
  const out: QA[] = [
    { q: `How many government bids are open in ${d.name} right now?`, a: `${n} government ${d.count === 1 ? "bid is" : "bids are"} open in ${d.name}${on}, from local buyers such as the city, the county and the school district.` },
  ];
  const buyers = (d.agencies ?? []).filter((a) => a.count > 0 && a.name && !NOT_A_BUYER.test(a.name)).sort((a, b) => b.count - a.count).slice(0, 4);
  if (buyers.length >= 2) {
    out.push({ q: `Which agencies in ${d.name} have open bids?`, a: `${list(buyers.map((b) => `${b.name} (${b.count.toLocaleString("en-US")})`))} have open bids in ${d.name}${on}.` });
  }
  if (d.next?.title && d.next.due) {
    out.push({ q: `What is the next government bid due in ${d.name}?`, a: `"${d.next.title.trim().slice(0, 140)}" is the next one due, on ${d.next.due}.` });
  }
  out.push(howToBid(`government contracts in ${d.name}`));
  return out;
}

/** schema.org FAQPage for the same pairs. PURE. */
export function faqLd(pairs: readonly QA[]): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: pairs.map((p) => ({ "@type": "Question", name: p.q, acceptedAnswer: { "@type": "Answer", text: p.a } })),
  };
}

/** "December 4, 2026" in Eastern time; "" when the time is missing or unreadable. PURE. */
export function answerDay(iso: string | null | undefined): string {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/New_York" });
}
