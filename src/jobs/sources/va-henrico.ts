/**
 * Henrico County, Virginia: the County's own "Bids and Proposals" page (`va_henrico`).
 * Owner 2026-12-10 ("yes"): fill the Richmond-area gap around Chester.
 *
 * SOURCE (read 2026-12-10, no login): https://apds.henrico.gov/ords/prod/f?p=233193:410, linked
 * from the Purchasing Division's Solicitations page on henrico.gov. One server-rendered table:
 * solicitation number, title, type (IFB / RFP / RFI ...), closing date and "amended on" date.
 * The host serves no robots.txt (HTTP 404), and henrico.gov's own robots file does not disallow
 * the purchasing pages. ONE GET per sync.
 *
 * WHAT A ROW BECOMES (never manufactured or loosened):
 *   - `title` = the page's title, verbatim; `solicitation_number` = its number; `notice_type` = its type.
 *   - `agency` = "Henrico County"; `location` = "Henrico County, VA" (the County publishes the page).
 *   - `due_date`: the page prints a DATE with no time, so the deadline is stored at 11:59 PM Eastern
 *     on that date and the description says so. A row whose date cannot be read is skipped.
 *   - `source_url` = the page itself. Rows open inside the page, so there is no per-bid link.
 *   - value, set-aside, NAICS and PSC stay empty: the table has none.
 * A page that lost its table FAILS; a table with no rows is an honest empty.
 */
import { mapCategory } from "~/lib/trade-classification";
import type { FetchResult } from "../runner";
import { httpFailureDetail, requestFailureDetail, SourceUnreachableError } from "../fetch-failure";

export const VA_HENRICO_SOURCE = "va_henrico";
export const VA_HENRICO_URL = "https://apds.henrico.gov/ords/prod/f?p=233193:410";
export const VA_HENRICO_AGENCY = "Henrico County";
export const VA_HENRICO_LOCATION = "Henrico County, VA";
const UA = "Mozilla/5.0 (compatible; ContraxBot/1.0; +https://www.contrax.company)";

const MONTHS: Record<string, number> = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };

function decode(s: string): string {
  return s
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** True when the page still carries the solicitation table (its column for the number). */
export function vaHenricoShapeOk(html: string): boolean {
  return /id="SOLICITATION_NUMBER"|headers="SOLICITATION_NUMBER"/.test(html);
}

/** "20-JAN-2027" → 11:59 PM Eastern that day as epoch ms (EDT/EST by US rules), or NaN. */
export function vaHenricoDueMs(text: string): number {
  const m = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/.exec(text.trim());
  if (!m) return NaN;
  const d = Number(m[1]);
  const mo = MONTHS[m[2].toUpperCase()];
  const y = Number(m[3]);
  if (!mo || d < 1 || d > 31) return NaN;
  const nthSunday = (month: number, n: number) => {
    const first = new Date(Date.UTC(y, month - 1, 1)).getUTCDay();
    return 1 + ((7 - first) % 7) + 7 * (n - 1);
  };
  const dstStart = Date.UTC(y, 2, nthSunday(3, 2));
  const dstEnd = Date.UTC(y, 10, nthSunday(11, 1));
  const day = Date.UTC(y, mo - 1, d);
  const offsetHours = day >= dstStart && day < dstEnd ? 4 : 5;
  return Date.UTC(y, mo - 1, d, 23 + offsetHours, 59);
}

export interface VaHenricoRow {
  number: string;
  title: string;
  type: string;
  endDate: string;
  amendedOn: string;
  bidId: string;
}

/** The table's rows, in the page's own order. PURE. */
export function parseVaHenricoRows(html: string): VaHenricoRow[] {
  const out: VaHenricoRow[] = [];
  for (const tr of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const cells = new Map<string, string>();
    for (const td of tr[1].matchAll(/<td[^>]*headers="([A-Z_]+)"[^>]*>([\s\S]*?)<\/td>/g)) cells.set(td[1], decode(td[2]));
    if (!cells.has("SOLICITATION_NUMBER") || !cells.has("TITLE")) continue;
    out.push({
      number: cells.get("SOLICITATION_NUMBER") ?? "",
      title: cells.get("TITLE") ?? "",
      type: cells.get("SOLICITATION_TYPE") ?? "",
      endDate: cells.get("END_DATE") ?? "",
      amendedOn: (cells.get("AMENDED_ON") ?? "").replace(/^-$/, ""),
      bidId: cells.get("BID_ID") ?? "",
    });
  }
  return out;
}

/** "row(s) 1 - 15 of 40"-style paging text, when the page prints one. PURE. */
export function vaHenricoPaging(html: string): string {
  const m = /(\d+)\s*-\s*(\d+)\s+of\s+(\d+)/.exec(decode(html.slice(html.search(/t-Report-pagination|pagination/i) >>> 0).slice(0, 600)));
  return m ? m[0] : "";
}

/** PURE parse: no network, no DB; `now` is injected. */
export function parseVaHenrico(html: string, now: number = Date.now()): FetchResult {
  const result: FetchResult = { rows: [], skipped: {}, skippedRows: [] };
  const skip = (id: string, reason: string) => {
    result.skipped[reason] = (result.skipped[reason] ?? 0) + 1;
    result.skippedRows.push({ id, reason });
  };
  const seen = new Set<string>();
  for (const r of parseVaHenricoRows(html)) {
    const key = r.bidId || r.number;
    const id = `henrico-${key.replace(/[^A-Za-z0-9-]+/g, "-")}`;
    if (!key || !r.title) {
      skip(id, "missing_title");
      continue;
    }
    const dueMs = vaHenricoDueMs(r.endDate);
    if (!Number.isFinite(dueMs)) {
      skip(id, "bad_date");
      continue;
    }
    if (seen.has(id)) {
      skip(id, "duplicate");
      continue;
    }
    seen.add(id);
    if (dueMs < now) {
      skip(id, "closed");
      continue;
    }
    const description = [
      `${r.type || "Solicitation"} ${r.number} from Henrico County's Bids and Proposals page.`,
      r.amendedOn ? `Amended on ${r.amendedOn}.` : "",
      "The page lists the closing DATE only (no time); Contrax stores the deadline at 11:59 PM Eastern on that date. Confirm the exact time on the solicitation.",
      "Documents, addenda, sign-in sheets and plan holders lists are on the County's page (see the source link); find the solicitation by its number.",
    ]
      .filter(Boolean)
      .join(" ");
    result.rows.push({
      external_id: id,
      title: r.title,
      agency: VA_HENRICO_AGENCY,
      description,
      location: VA_HENRICO_LOCATION,
      category: mapCategory("", r.title, ""),
      due_date: new Date(dueMs).toISOString(),
      estimated_value: "Not specified",
      source_url: VA_HENRICO_URL,
      set_aside: null,
      notice_type: r.type || null,
      solicitation_number: r.number || null,
      naics_code: null,
      psc: null,
    });
  }
  return result;
}

function fail(detail: string): never {
  throw new SourceUnreachableError(VA_HENRICO_SOURCE, [detail]);
}

/** Read Henrico County's Bids and Proposals page: ONE GET; a page without its table fails. */
export async function fetchVaHenricoBids(now: number = Date.now()): Promise<FetchResult> {
  let html = "";
  try {
    const resp = await fetch(VA_HENRICO_URL, { headers: { "User-Agent": UA, Accept: "text/html" }, signal: AbortSignal.timeout(60000) });
    if (resp.status !== 200) fail(httpFailureDetail(resp.status, VA_HENRICO_URL));
    html = await resp.text();
  } catch (e) {
    if (e instanceof SourceUnreachableError) throw e;
    fail(requestFailureDetail(e));
  }
  if (!vaHenricoShapeOk(html)) fail("page shape changed: the Bids and Proposals table is missing");
  const result = parseVaHenrico(html, now);
  const paging = vaHenricoPaging(html);
  console.log(`  va_henrico: ${result.rows.length} open solicitation(s) accepted (rows read: ${parseVaHenricoRows(html).length}${paging ? `; page says "${paging}"` : ""})`);
  return result;
}
