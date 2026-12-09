/**
 * The Subs Wanted board, one findable page per state. The board was a single address with the state
 * in a filter, so a search engine or an AI assistant had nothing to send "subcontractor jobs in
 * Kentucky" to. A state view with enough open listings now has its own title, description, canonical
 * address and plain questions and answers. PURE.
 */
import { STATE_NAMES } from "~/lib/contract-map";

/** A state view with fewer open listings than this stays out of search and out of the sitemap. */
export const SUBS_STATE_PAGE_MIN = 3;

export function subsBoardHref(state?: string | null): string {
  return state ? `/subs-wanted?state=${state}` : "/subs-wanted";
}

export interface SubsBoardSeo {
  title: string;
  description: string;
  canonicalPath: string;
  index: boolean;
}

const BASE_TITLE = "Subs Wanted: Public or Private Subcontractor Jobs by Trade and State | Contrax";
const BASE_DESC =
  "Contractors looking for subs right now, on public or private jobs: HVAC, electrical, plumbing, construction, janitorial and more, by state. Open the job and send your quote.";

const jobs = (n: number) => `${n} open subcontracting ${n === 1 ? "job" : "jobs"}`;

/** Head tags for the board. A trade filter is a view of the state page, so it points back to it. */
export function subsBoardSeo(q: { state: string; trade: string; total: number }): SubsBoardSeo {
  const name = q.state ? STATE_NAMES[q.state] : "";
  if (!name) return { title: BASE_TITLE, description: BASE_DESC, canonicalPath: "/subs-wanted", index: !q.trade };
  const enough = q.total >= SUBS_STATE_PAGE_MIN;
  return {
    title: enough ? `Subcontractor Jobs in ${name}: ${q.total} Open Now, Free to Read | Contrax` : `Subcontractor Jobs in ${name} | Contrax`,
    description: enough
      ? `${jobs(q.total)} in ${name} from prime contractors on government work. See the company, the scope and the quote deadline. Free to read, no plan needed.`
      : `Subcontracting jobs in ${name} from prime contractors on government work, as they are posted. Free to read.`,
    canonicalPath: subsBoardHref(q.state),
    index: enough && !q.trade,
  };
}

export interface Faq { q: string; a: string }

/** Plain questions a subcontractor asks, answered with what is on the page. */
export function subsBoardFaq(q: { state: string; total: number }): Faq[] {
  const name = q.state ? STATE_NAMES[q.state] ?? "" : "";
  const where = name ? ` in ${name}` : "";
  return [
    {
      q: `How many subcontracting jobs are open${where} right now?`,
      a: `${q.total} on the Contrax Subs Wanted board today. New listings are added through the day as prime contractors post them.`,
    },
    {
      q: `Does it cost anything to see subcontracting jobs${where}?`,
      a: "No. The Subs Wanted board is free to read and you do not need a plan. Each listing shows the company looking for subcontractors, the work and when quotes are due.",
    },
    {
      q: "Who posts these jobs?",
      a: "Prime contractors that hold a government contract, or are about to bid on one, and need subcontractors. Your quote goes to that company, not to a government agency.",
    },
    {
      q: `How do I get subcontract work${where}?`,
      a: "Open a listing, read the scope and the quote deadline, and send your price to the prime contractor named on it. Most primes want a written quote before their own bid is due.",
    },
    {
      q: "Can a prime contractor post a job here?",
      a: "Yes, and it is free. Describe the job once in Sub Finder and it appears on the board for subcontractors in that trade and state.",
    },
  ];
}

export function faqJsonLd(items: readonly Faq[]): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
}

/** States worth a link and a sitemap line, most listings first. */
export function subsStateLinks(counts: readonly { state: string | null; n: number }[]): { state: string; name: string; n: number; href: string }[] {
  return counts
    .filter((c): c is { state: string; n: number } => !!c.state && !!STATE_NAMES[c.state] && c.n >= SUBS_STATE_PAGE_MIN)
    .sort((a, b) => b.n - a.n || a.state.localeCompare(b.state))
    .map((c) => ({ state: c.state, name: STATE_NAMES[c.state], n: c.n, href: subsBoardHref(c.state) }));
}
