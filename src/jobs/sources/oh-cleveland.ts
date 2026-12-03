/**
 * City of Cleveland, Ohio (owner 2026-12-03: "do cleveland"). The Division of Purchases and Supplies
 * lists every Invitation to Bid over $50,000 on one page of the city's own website, each as an
 * accordion item: "132-26 - Tree Maintenance", then File Number, Description, the day sealed bids are
 * opened, the department and the buyer's contact. Robots.txt allows the page; no login, no CAPTCHA.
 * Below it, "Bids Under $50,000" lists the smaller Requests for Bid the same way: "641 - LVP Flooring
 * Replacement at WPC", File Number and "Closing Date: December 10, 2026, 3:00 PM". Both lists are read.
 * The city's proposals on OpenGov are not read (owner closed OpenGov out).
 *
 * DATA HONESTY: the title and file number are the city's. The closing time is the page's own
 * "Sealed Bids will be opened at Noon on: WEDNESDAY, DECEMBER 23, 2026", stored as 12:00 PM Eastern;
 * the page says bids must be delivered before noon. An item with no file number or no readable
 * opening day is skipped, never guessed. A smaller bid closes at the page's own date and time, Eastern;
 * its number restarts each year, so its identity carries the year from the bid document's file name
 * (or the closing year). No PDFs are read.
 */
import { mapCategory } from "~/lib/trade-classification";
import type { FetchResult } from "../runner";
import { SourceUnreachableError } from "../fetch-failure";
import type { RawBid } from "./sam-gov";
import { zonedIso } from "./revize-bids";

export const CLEVELAND_SOURCE = "oh_cleveland";
export const CLEVELAND_URL = "https://www.clevelandohio.gov/city-hall/departments/finance/invitations-bid";
const UA = "Mozilla/5.0 (compatible; ContraxBot/1.0; +https://www.contrax.company)";
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

const text = (s: string) =>
  s.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&#8211;|&ndash;/g, "–").replace(/&#8217;|&rsquo;|&#0?39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

/** The value after a bold label, up to the next line break. PURE. */
function field(body: string, label: string): string {
  const m = new RegExp(`<strong>\\s*${label}\\s*:?\\s*<\\/strong>:?([\\s\\S]*?)(?:<br|<\\/p>)`, "i").exec(body);
  return m ? text(m[1]) : "";
}

/** "WEDNESDAY, DECEMBER 23, 2026" → its parts, or null. PURE. */
export function clevelandOpeningDay(s: string): { y: number; mo: number; d: number } | null {
  const m = /([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})/.exec(s.replace(/^[A-Za-z]+day,?\s*/i, ""));
  if (!m) return null;
  const mo = MONTHS.indexOf(m[1].toLowerCase()) + 1;
  const d = Number(m[2]);
  const y = Number(m[3]);
  if (!mo || d < 1 || d > 31 || y < 2024 || y > 2100) return null;
  return { y, mo, d };
}

/** "December 10, 2026, 3:00 PM" → its parts (24-hour), or null. PURE. */
export function clevelandClosing(s: string): { y: number; mo: number; d: number; h: number; mi: number } | null {
  const day = clevelandOpeningDay(s);
  const t = /(\d{1,2}):(\d{2})\s*([AP])\.?M/i.exec(s);
  if (!day || !t) return null;
  const h = (Number(t[1]) % 12) + (t[3].toUpperCase() === "P" ? 12 : 0);
  const mi = Number(t[2]);
  if (h > 23 || mi > 59) return null;
  return { ...day, h, mi };
}

/** The city writes the description in capitals ("FOR THE DIVISION OF WATER ..."); this reads it in title case. PURE. */
function sentence(s: string): string {
  if (s !== s.toUpperCase()) return s;
  const small = new Set(["of", "and", "the", "for", "in", "to", "a", "an", "at", "on"]);
  return s.toLowerCase().split(" ").map((w, i) => (i > 0 && small.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(" ");
}

export interface ClevelandParseResult extends FetchResult {
  rows: RawBid[];
  skipped: Record<string, number>;
  skippedRows: { id: string; reason: string }[];
}

export function parseClevelandBids(html: string, now: number = Date.now()): ClevelandParseResult {
  if (!/id="invitations-to-bid-over-50000"/.test(html) && !/accordion-item/.test(html)) throw new SourceUnreachableError(CLEVELAND_SOURCE, ["Cleveland invitations to bid list missing (page changed)"]);
  const r: ClevelandParseResult = { rows: [], skipped: {}, skippedRows: [] };
  const skip = (id: string, reason: string) => {
    r.skipped[reason] = (r.skipped[reason] ?? 0) + 1;
    r.skippedRows.push({ id, reason });
  };
  const seen = new Set<string>();
  const items = html.split(/<div class="accordion-item[^"]*">/).slice(1);
  for (const item of items) {
    if (!/File Number/i.test(item)) continue; // other accordions on the page (forms, instructions)
    const anchor = /<h3[^>]*\bid="([^"]+)"/.exec(item)?.[1] ?? "";
    const heading = text(/<span class="ms-2 h3">([\s\S]*?)<\/span>/.exec(item)?.[1] ?? "");
    const number = field(item, "File Number").replace(/\s+/g, "") || (/^(\d{1,4}(?:-\d{2})?)\b/.exec(heading)?.[1] ?? "");
    const title = heading.replace(/^\d{1,4}(?:-\d{2})?\s*[-–:]\s*/, "").trim();
    const small = /^\d{2,4}$/.test(number); // "Bids Under $50,000": a plain number and a "Closing Date"
    if ((!small && !/^\d{1,4}-\d{2}$/.test(number)) || !title) { skip(heading.slice(0, 60) || "?", "missing_fields"); continue; }
    if (/cancel/i.test(heading)) { skip(number, "cancelled"); continue; }
    if (small) {
      const c = clevelandClosing(field(item, "Closing Date"));
      const iso = c ? zonedIso("America/New_York", c.y, c.mo, c.d, c.h, c.mi) : null;
      if (!c || !iso) { skip(number, "bad_date"); continue; }
      const year = /\/(\d{4})\/\d+RFB\1\.pdf/i.exec(item)?.[1] ?? String(c.y);
      const key = `rfb-${year}-${number}`;
      if (seen.has(key)) { skip(number, "duplicate"); continue; }
      seen.add(key);
      if (Date.parse(iso) <= now) { skip(number, "closed"); continue; }
      const when = new Date(Date.UTC(c.y, c.mo - 1, c.d)).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
      const time = `${((c.h + 11) % 12) + 1}:${String(c.mi).padStart(2, "0")} ${c.h >= 12 ? "PM" : "AM"}`;
      r.rows.push({
        external_id: `ohcleveland-${key}`,
        title,
        agency: "City of Cleveland",
        location: "Cleveland, OH",
        description: `City of Cleveland Request for Bid ${number} (under $50,000): ${title}. Closes ${when} at ${time} Eastern. The bid document is on the Division of Purchases and Supplies page.`,
        category: mapCategory("", title, ""),
        due_date: iso,
        estimated_value: "",
        source_url: anchor ? `${CLEVELAND_URL}#${anchor}` : CLEVELAND_URL,
        set_aside: null,
        naics_code: null,
        psc: null,
        solicitation_number: `RFB ${number}`,
        notice_type: null,
      });
      continue;
    }
    if (seen.has(number)) { skip(number, "duplicate"); continue; }
    seen.add(number);
    const day = clevelandOpeningDay(field(item, "Sealed Bids will be opened at Noon on"));
    const iso = day ? zonedIso("America/New_York", day.y, day.mo, day.d, 12, 0) : null;
    if (!day || !iso) { skip(number, "bad_date"); continue; }
    if (Date.parse(iso) <= now) { skip(number, "closed"); continue; }
    const about = sentence(field(item, "Description")).replace(/,? as authorized by ordinance[\s\S]*$/i, ".").replace(/\.\.$/, ".");
    const dept = field(item, "Department");
    const when = new Date(Date.UTC(day.y, day.mo - 1, day.d)).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
    r.rows.push({
      external_id: `ohcleveland-${number}`,
      title,
      agency: "City of Cleveland",
      location: "Cleveland, OH",
      description: `City of Cleveland Invitation to Bid ${number}: ${title}. ${about ? `${about} ` : ""}Sealed bids are opened at noon Eastern on ${when} and must be delivered to the Division of Purchases and Supplies, City Hall, before then.${/Meeting:<\/strong>\s*Yes/i.test(item) ? " The city lists a pre-bid meeting on its page." : ""}`,
      category: mapCategory("", `${title} ${dept}`, ""),
      due_date: iso,
      estimated_value: "",
      source_url: anchor ? `${CLEVELAND_URL}#${anchor}` : CLEVELAND_URL,
      set_aside: null,
      naics_code: null,
      psc: null,
      solicitation_number: number,
      notice_type: null,
    });
  }
  if (!r.rows.length && !r.skippedRows.length) throw new SourceUnreachableError(CLEVELAND_SOURCE, ["Cleveland invitations to bid list has no items (page changed)"]);
  return r;
}

export const clevelandDeps = { fetch: (url: string, init: RequestInit) => fetch(url, init) };

export async function fetchCleveland(now: number = Date.now()): Promise<FetchResult> {
  try {
    const res = await clevelandDeps.fetch(CLEVELAND_URL, { headers: { "user-agent": UA, accept: "text/html" }, redirect: "follow", signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return parseClevelandBids(await res.text(), now);
  } catch (e) {
    if (e instanceof SourceUnreachableError) throw e;
    throw new SourceUnreachableError(CLEVELAND_SOURCE, [e instanceof Error ? e.message : String(e)]);
  }
}

export const CLEVELAND_SOURCES: { name: string; fetchFn: () => Promise<FetchResult> }[] = [{ name: CLEVELAND_SOURCE, fetchFn: () => fetchCleveland() }];
