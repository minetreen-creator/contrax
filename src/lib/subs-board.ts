/**
 * Subcontract work on the Subs Wanted board (owner 2026-12-08: "put the subs wanted board on the main
 * page"). Listings where a company holding a federal contract wants a subcontractor are shown on the
 * board and on the homepage, not in the government bid lists. The company and its contact stay
 * members-only like every other bid: the board shows the work, the place and the closing date. PURE.
 */
import { publicTitle } from "./public-bid";
import { resolveBidState, STATE_CODE_TO_NAME } from "./location-state";

export { BOARD_ONLY_SOURCES } from "./board-only-sources";
export const SUB_WORK_PREFIX = "Subcontract: ";
export const SUB_WORK_BUYER = "A prime contractor on a federal contract";
export const SUB_WORK_HEADING = "Subcontract work on federal contracts";
export const SUB_WORK_INTRO = "Companies that already hold a federal contract and want a subcontractor for part of it. Your quote goes to the company, not to a government agency.";
export const HOME_SUBS_HEADING = "Subs wanted";

export interface SubWork {
  id: number;
  title: string;
  trade: string;
  stateCode: string | null;
  place: string;
  due: string | null;
  summary: string;
}

export interface SubWorkRow {
  id: number | string;
  title?: string | null;
  agency?: string | null;
  description?: string | null;
  location?: string | null;
  category?: string | null;
  due_date?: string | Date | null;
}

/** The reader's own opening sentences: what the listing is, and the kind of work. */
const LEAD = /^Subcontracting work\.[^.]*\.\s*(?:Kind of work:\s*([^.]*)\.\s*)?/;

/**
 * The part of a subcontract listing's description a non-member may read: the reader's own opening
 * sentences only. The company's own wording often names the company, so it is members-only.
 */
export function subWorkPublicText(description: string | null | undefined): string | null {
  const m = LEAD.exec(String(description ?? ""));
  return m ? m[0].trim() : null;
}

export function subWorkFromRow(r: SubWorkRow): SubWork {
  const agency = r.agency ? String(r.agency) : null;
  const location = r.location ? String(r.location) : null;
  const raw = String(r.title ?? "").replace(SUB_WORK_PREFIX, "");
  const code = resolveBidState(location, null) ?? null;
  // Only the kind of work shows on the free board: the company's own wording can name the company.
  const kind = LEAD.exec(String(r.description ?? ""))?.[1]?.trim();
  const summary = kind ? `Kind of work: ${kind}.` : "";
  const due = r.due_date ? new Date(r.due_date) : null;
  return {
    id: Number(r.id),
    title: publicTitle(raw, agency, null, location),
    trade: r.category && r.category !== "Other" ? String(r.category) : "Subcontract work",
    stateCode: code,
    place: code ? (STATE_CODE_TO_NAME[code] ?? code) : (location ?? ""),
    due: due && !Number.isNaN(due.getTime()) ? due.toISOString() : null,
    summary,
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
