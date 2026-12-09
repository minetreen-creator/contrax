/**
 * Subcontract work on the Subs Wanted board (owner 2026-12-08: "put the subs wanted board on the main
 * page", then "I don't think someone should have to pay for a starter plan for the subs board
 * section"). Listings where a company holding a federal contract wants a subcontractor are shown on
 * the board and on the homepage, not in the government bid lists, and they are free to read: the
 * company, the description and the link to the official listing, with no plan needed. PURE.
 */
import { resolveBidState, STATE_CODE_TO_NAME } from "./location-state";

export { BOARD_ONLY_SOURCES } from "./board-only-sources";
export const SUB_WORK_PREFIX = "Subcontract: ";
export const SUB_WORK_FREE_NOTE = "Free to read. No plan needed.";
export const SUB_WORK_HEADING = "Subcontract work on government contracts";
export const SUB_WORK_INTRO = "Companies that hold a government contract, or are about to bid on one, and need subcontractors. Your quote goes to the company, not to a government agency.";
export const HOME_SUBS_HEADING = "Subs wanted";
/** Owner 2026-12-08: subs also want to know which large primes must use small subcontractors; Prime Finder has that list. */
export const SUBS_PRIME_FINDER_LINE = "Want to call primes yourself? See the large companies in your state that are required to use small subcontractors.";
export const SUBS_PRIME_FINDER_BUTTON = "Open Prime Finder →";
/** The homepage shows jobs with at least this many days left to quote. */
export const HOME_SUBS_MIN_DAYS = 3;
/** Prime contractors post their own jobs through Sub Finder; a free account is all it takes. */
export const SUBS_POST_LINE = "Prime contractor? Post the job you need subs for. It is free.";
export const SUBS_POST_BUTTON = "Post a job free →";
/** Owner 2026-12-08 ("yes"): a busy estimator can email the scope instead of typing it; we post it. */
export const SUBS_POST_EMAIL = "contrax.companyllc@gmail.com";
export const SUBS_CONCIERGE_LEAD = "Too busy to type it in?";
export const SUBS_CONCIERGE_REST = "Email your scope sheet or invitation to bid and we will post it for you.";
export const SUBS_CONCIERGE_HREF = `mailto:${SUBS_POST_EMAIL}?subject=${encodeURIComponent("Post my job on the Subs Wanted board")}`;

export interface SubWork {
  id: number;
  title: string;
  trade: string;
  stateCode: string | null;
  place: string;
  due: string | null;
  summary: string;
  /** The company that posted the listing. */
  company: string;
  /** The official listing, where the contact person is. Null when the stored link is not an https link. */
  url: string | null;
  /** How many prime contractors the listing names (state highway bidder lists); 0 for a single company's listing. */
  primeCount: number;
}

/**
 * True for a listing built from a county plan holders list (its company line reads "13 plan holders"):
 * the companies named took the plans, and are not all primes (owner 2026-12-09). PURE.
 */
export function isPlanHoldersList(company: string | null | undefined): boolean {
  return /\bplan holders?$/i.test(String(company ?? "").trim());
}

/** A prime contractor named on a state bidder list. */
export interface ListedPrime { name: string; phone: string; email: string }
const PRIMES_LABEL = "Primes bidding:";
/** The primes written into a bidder-list description ("Primes bidding: NAME | phone | email; …"). PURE. */
export function primesFromDescription(description: string | null | undefined): ListedPrime[] {
  const text = String(description ?? "");
  const i = text.indexOf(PRIMES_LABEL);
  if (i < 0) return [];
  return text.slice(i + PRIMES_LABEL.length).split(";").map((part) => {
    const [name = "", phone = "", email = ""] = part.split("|").map((v) => v.trim());
    return { name, phone, email: /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email) ? email : "" };
  }).filter((p) => p.name);
}

export interface SubWorkRow {
  id: number | string;
  title?: string | null;
  agency?: string | null;
  description?: string | null;
  location?: string | null;
  category?: string | null;
  due_date?: string | Date | null;
  source_url?: string | null;
}

/** The reader's own opening sentences, which the board already says once for the whole section. */
const LEAD = /^Subcontracting work\.[^.]*\.\s*(Kind of work:[^.]*\.\s*)?/;

export function subWorkFromRow(r: SubWorkRow): SubWork {
  const agency = r.agency ? String(r.agency).trim() || null : null;
  const location = r.location ? String(r.location) : null;
  const raw = String(r.title ?? "").replace(SUB_WORK_PREFIX, "");
  const code = resolveBidState(location, null) ?? null;
  const primes = primesFromDescription(r.description);
  const body = String(r.description ?? "");
  let summary = (primes.length ? body.slice(0, body.indexOf(PRIMES_LABEL)) : body.replace(LEAD, "")).replace(/\s+/g, " ").trim();
  if (summary.length > 320) summary = `${summary.slice(0, 317).replace(/\s+\S*$/, "")}…`;
  const url = /^https:\/\//.test(String(r.source_url ?? "")) ? String(r.source_url) : null;
  const due = r.due_date ? new Date(r.due_date) : null;
  return {
    id: Number(r.id),
    title: raw.trim(),
    trade: r.category && r.category !== "Other" ? String(r.category) : "Subcontract work",
    stateCode: code,
    place: code ? (STATE_CODE_TO_NAME[code] ?? code) : (location ?? ""),
    due: due && !Number.isNaN(due.getTime()) ? due.toISOString() : null,
    summary,
    company: agency ?? "Prime contractor",
    url,
    primeCount: primes.length,
  };
}

/** Words that pick a board trade out of a listing's category and title. */
const TRADE_WORDS: Record<string, string[]> = {
  hvac: ["hvac", "plumbing", "heating", "air condition"],
  "security-guard": ["security"],
  trucking: ["trucking", "hauling", "freight"],
  "it-services": ["information technology", "software", "network"],
};
export function subWorkTradePatterns(slug: string, radarTerm: string): string[] {
  return (TRADE_WORDS[slug] ?? [radarTerm]).map((w) => `%${w.toLowerCase()}%`);
}

/** "Dec 22, 2026" in Eastern time, the day the reader stored as the closing day. */
export function subWorkDueText(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" });
}
