/**
 * City of Baltimore, Maryland: the city's own public "Bid Opportunities" page (owner 2026-12-13,
 * "yes"). The city's FAQ says anyone may view open bid opportunities without an account, and the
 * page is plain server-rendered HTML with no robots file, login or bot check. One GET per sync.
 *
 * Only the "Open Bids" panel is read. Each card carries a title, an optional description, a
 * commodity, an RFQ number, a date-only deadline and a link to the city's own detail page.
 *
 * DEADLINE: the page gives a date and no time. A date alone parses as the START of that day, which
 * would close a bid the evening before it is due, so the deadline is stored as the last minute of
 * that day in Eastern time. The site prints a stored time in Eastern, so the bid shows its own due
 * day. (It is deliberately NOT in the countdown-suppressed set: those sources print the stored
 * value's UTC day, which here would be the day after.) Parse or NULL: an unreadable date is stored
 * as NULL, never guessed.
 */
import type { FetchResult } from "../runner";
import { httpFailureDetail, requestFailureDetail, SourceUnreachableError } from "../fetch-failure";
import { civicEngageCategory, civicEngageSetAside } from "./civicengage-bids";
import { stripHtml, type RawBid } from "./sam-gov";

export const MD_BALTIMORE_SOURCE = "md_baltimore";
export const MD_BALTIMORE_ENDPOINT = "https://cityservices.baltimorecity.gov/suppliers/bid-opportunities";
export const MD_BALTIMORE_DETAIL_BASE = "https://cityservices.baltimorecity.gov/suppliers/bid-details/";
export const MD_BALTIMORE_AGENCY = "City of Baltimore";
export const MD_BALTIMORE_LOCATION = "Baltimore, MD";
export const MD_BALTIMORE_MIN_BODY_BYTES = 5_000;

const OPEN_PANEL = 'id="panel-current"';
const NEXT_PANEL = /id="panel-(?:closed|all)"/;
const CARD = '<div class="card rounded-3';
const NO_DESCRIPTION = /^No description is available/i;
const FALLBACK_DESCRIPTION = "Open solicitation posted by the City of Baltimore. The official notice and documents are on the city's bid page.";
const HEADERS = {
  "user-agent": "ContraxBot/1.0 (+https://www.contrax.company; public bid listings)",
  accept: "text/html",
};

const clean = (s: string) => stripHtml(s).replace(/\s+/g, " ").trim();

/** "12/16/2026" → the last minute of that day in Eastern standard time, as ISO. NULL when unreadable. */
export function baltimoreDueDate(text: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim());
  if (!m) return null;
  const month = Number(m[1]);
  const day = Number(m[2]);
  const year = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const t = Date.UTC(year, month - 1, day + 1, 4, 59, 0);
  // Reject a day the month does not have (02/31 would roll into March).
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCMonth() !== month - 1) return null;
  return new Date(t).toISOString();
}

function field(card: string, label: string): string {
  const m = new RegExp(`<strong>${label}:</strong>([^<]*)`).exec(card);
  return m ? clean(m[1]) : "";
}

export interface BaltimoreParse {
  rows: RawBid[];
  /** The "(12)" beside "Open Bids", or null when the tab is missing. */
  statedOpen: number | null;
  cards: number;
  skipped: Record<string, number>;
  skippedRows: { id: string; reason: string }[];
  shapeChange: boolean;
}

/** Pure: the page's HTML → rows. Never throws. */
export function parseBaltimoreBids(html: string, now: number = Date.now()): BaltimoreParse {
  const skipped: Record<string, number> = {};
  const skippedRows: { id: string; reason: string }[] = [];
  const skip = (id: string, reason: string) => {
    skipped[reason] = (skipped[reason] ?? 0) + 1;
    skippedRows.push({ id, reason });
  };
  const stated = /id="tab-current"[\s\S]{0,400}?\((\d+)\)/.exec(html);
  const statedOpen = stated ? Number(stated[1]) : null;
  const start = html.indexOf(OPEN_PANEL);
  if (start < 0) return { rows: [], statedOpen, cards: 0, skipped, skippedRows, shapeChange: true };
  const rest = html.slice(start);
  const endMatch = NEXT_PANEL.exec(rest);
  const region = endMatch ? rest.slice(0, endMatch.index) : rest;
  const cards = region.split(CARD).slice(1);
  const rows: RawBid[] = [];
  const seen = new Set<string>();
  for (const card of cards) {
    const number = field(card, "RFQ Number");
    const href = /href="bid-details\/([^"]+)"/.exec(card)?.[1] ?? "";
    const id = number || href;
    if (!id) {
      skip("(no number)", "no_id");
      continue;
    }
    if (seen.has(id)) {
      skip(id, "duplicate_listing");
      continue;
    }
    seen.add(id);
    const title = clean(/<h2[^>]*>([\s\S]*?)<\/h2>/.exec(card)?.[1] ?? "");
    if (!title) {
      skip(id, "no_title");
      continue;
    }
    // Only cards the page itself marks Open.
    if (!/<span class="fw-normal">\s*Open\s*<\/span>/.test(card)) {
      skip(id, "not_open");
      continue;
    }
    const due = baltimoreDueDate(field(card, "Deadline"));
    if (due && Date.parse(due) < now) {
      skip(id, "closed");
      continue;
    }
    const rawDescription = clean(/class="bid-description[^"]*"[^>]*>([\s\S]*?)<\/div>/.exec(card)?.[1] ?? "");
    const commodity = field(card, "Commodity");
    const stated = rawDescription && !NO_DESCRIPTION.test(rawDescription) ? rawDescription : "";
    const description = [stated || FALLBACK_DESCRIPTION, commodity ? `Commodity: ${commodity}.` : ""].filter(Boolean).join(" ");
    rows.push({
      external_id: `baltimore-${id}`,
      title,
      agency: MD_BALTIMORE_AGENCY,
      description,
      location: MD_BALTIMORE_LOCATION,
      category: civicEngageCategory(title, `${stated} ${commodity}`),
      due_date: due,
      estimated_value: "Not specified",
      source_url: `${MD_BALTIMORE_DETAIL_BASE}${encodeURIComponent(href || id)}`,
      set_aside: civicEngageSetAside(`${title} ${stated}`),
      naics_code: null,
      psc: null,
      notice_type: null,
      solicitation_number: number || null,
    });
  }
  // The page says bids are open but none could be read: the page changed.
  const shapeChange = (statedOpen ?? 0) > 0 && cards.length === 0;
  return { rows, statedOpen, cards: cards.length, skipped, skippedRows, shapeChange };
}

export async function fetchMdBaltimoreBids(now: number = Date.now()): Promise<FetchResult> {
  let resp: Response;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    resp = await fetch(MD_BALTIMORE_ENDPOINT, { headers: HEADERS, signal: controller.signal });
  } catch (e) {
    const detail = requestFailureDetail(e);
    console.error(`  ${MD_BALTIMORE_SOURCE}: ${detail}`);
    throw new SourceUnreachableError(MD_BALTIMORE_SOURCE, [detail]);
  } finally {
    clearTimeout(timer);
  }
  if (!resp.ok) {
    const detail = httpFailureDetail(resp.status, MD_BALTIMORE_ENDPOINT);
    console.error(`  ${MD_BALTIMORE_SOURCE}: ${detail}`);
    throw new SourceUnreachableError(MD_BALTIMORE_SOURCE, [detail]);
  }
  const html = await resp.text();
  if (html.trim().length < MD_BALTIMORE_MIN_BODY_BYTES) {
    const detail = `${MD_BALTIMORE_SOURCE}: body is ${html.length} bytes at ${MD_BALTIMORE_ENDPOINT}; refusing to read it as an empty page`;
    console.error(`  ${detail}`);
    throw new SourceUnreachableError(MD_BALTIMORE_SOURCE, [detail]);
  }
  const parsed = parseBaltimoreBids(html, now);
  if (parsed.statedOpen === null || parsed.shapeChange) {
    throw new SourceUnreachableError(MD_BALTIMORE_SOURCE, [
      `${MD_BALTIMORE_SOURCE}: the Open Bids panel could not be read at ${MD_BALTIMORE_ENDPOINT}; the page changed`,
    ]);
  }
  if (parsed.statedOpen > parsed.cards) {
    console.warn(`  ${MD_BALTIMORE_SOURCE}: the page says ${parsed.statedOpen} open but shows ${parsed.cards} cards (the rest may be on another page)`);
  }
  console.log(
    `  ${MD_BALTIMORE_SOURCE}: ${parsed.rows.length} open bids accepted (cards read: ${parsed.cards}; skips: ${
      Object.entries(parsed.skipped).map(([r, n]) => `${r}=${n}`).join(", ") || "none"
    })`,
  );
  return { rows: parsed.rows, skipped: parsed.skipped, skippedRows: parsed.skippedRows };
}
