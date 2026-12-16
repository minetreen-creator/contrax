/**
 * Hawaii Awards & Notices Data System (HANDS) open bidding opportunities — `hi_hands`, the State of
 * Hawaii's public list of solicitations from every platform its agencies post on (HIePRO, the
 * counties, the university and others), run by the State Procurement Office.
 *
 * WHY (owner 2026-12-16, "yes" to testing and adding Hawaii): Contrax read Hawaii only through
 * BidNet Direct (`hi_bidnet`), which stopped answering our reader on 2026-12-03.
 *
 * SOURCE (checked 2026-12-16 as ContraxBot, no login, no CAPTCHA, no robots.txt: 163 open):
 * the public page https://hands.ehawaii.gov/hands/opportunities loads its rows from its own call
 *   POST https://hands.ehawaii.gov/hands/api/bidding-opportunities?size=<n>&page=<p>&sort=publish_date_dt,desc
 *   {"query":"","showClosed":false,"showCancelled":false,"omitPagination":false,"categories":[],
 *    "procurementCategory":"","department":"","islands":[],"statuses":["POSTED"],"publishDate":"",
 *    "offerDueDate":"","jurisdiction":""}
 * The answer's `data.searchResult` is a page: `content` (the rows) and `totalElements`. With no
 * status named the list comes back empty, so the page's own "Posted/Released" status is sent.
 * HIePRO's own solicitation pages want a sign-in; HANDS is the state's public window onto them.
 *
 * WHAT A ROW BECOMES (data honesty: never manufacture, relabel, or loosen):
 *   - `title` = the posted title; `solicitation_number` = the posted number.
 *   - `agency` = "State of Hawaii" plus the department for the state's own branches; for any other
 *     jurisdiction (a county, the university), that jurisdiction plus the department.
 *   - `due_date` = the posted offer due date and time, which is Hawaii time (UTC-10, no daylight time).
 *   - `location` = the island named on the row ("Oahu, HI"); "Statewide" becomes "Hawaii".
 *   - `notice_type` = the posted category (Goods, Services, Construction, ...).
 *   - `source_url` = the row's own details link, or the public list when it has none.
 *   - `naics_code` / `psc` / `set_aside` NULL: the list carries none.
 * Skipped: no id or title (`missing_fields`), repeated id (`duplicate`), unreadable due date
 * (`bad_date`), due date passed or marked closed (`closed`).
 *
 * IDENTITY: `external_id = hihands-<system>-<id>`.
 */
import { mapCategory } from "~/lib/trade-classification";
import type { FetchResult } from "../runner";
import { httpFailureDetail, requestFailureDetail, SourceUnreachableError } from "../fetch-failure";
import type { RawBid } from "./sam-gov";

export const HI_HANDS_SOURCE = "hi_hands";
export const HI_HANDS_PAGE_URL = "https://hands.ehawaii.gov/hands/opportunities";
const SEARCH_URL = "https://hands.ehawaii.gov/hands/api/bidding-opportunities";
const PAGE_SIZE = 50;
const MAX_PAGES = 40;
/** Hawaii Standard Time is UTC-10 all year. */
const HST_OFFSET_HOURS = 10;

/** Our reader names itself (owner rule, 2026-11-13). */
const UA = "Mozilla/5.0 (compatible; ContraxBot/1.0; +https://www.contrax.company)";

/** The request the public page itself sends for its default view. */
export const HI_HANDS_QUERY = {
  query: "",
  showClosed: false,
  showCancelled: false,
  omitPagination: false,
  categories: [] as string[],
  procurementCategory: "",
  department: "",
  islands: [] as string[],
  statuses: ["POSTED"],
  publishDate: "",
  offerDueDate: "",
  jurisdiction: "",
};

export interface HiHandsRecord {
  id?: number | string | null;
  system?: string | null;
  title?: string | null;
  solicitionNo?: string | null;
  category?: string | null;
  department?: string | null;
  division?: string | null;
  jurisdiction?: string | null;
  island?: string | null;
  dueDate?: string | null;
  publishDate?: string | null;
  detailsUrl?: string | null;
  closed?: boolean | null;
  status?: string | null;
}

export interface HiHandsParseResult {
  rows: RawBid[];
  skipped: Record<string, number>;
  skippedRows: { id: string; reason: string }[];
}

const clean = (s: string | null | undefined): string => String(s ?? "").replace(/\s+/g, " ").trim();

/** "01/05/2027 12:00 PM" in Hawaii time → epoch ms; NaN when it is not that shape. PURE. */
export function hiHandsDueMs(s: string | null | undefined): number {
  const m = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{1,2}):(\d{2}) (AM|PM)$/i.exec(clean(s));
  if (!m) return Number.NaN;
  const [, mo, d, y, hh, mi, ap] = m;
  const month = Number(mo);
  const day = Number(d);
  let hour = Number(hh) % 12;
  if (ap.toUpperCase() === "PM") hour += 12;
  if (month < 1 || month > 12 || day < 1 || day > 31 || Number(hh) < 1 || Number(hh) > 12 || Number(mi) > 59) return Number.NaN;
  return Date.UTC(Number(y), month - 1, day, hour + HST_OFFSET_HOURS, Number(mi));
}

/** The state's own branches are "State of Hawaii"; any other jurisdiction keeps its own name. PURE. */
export function hiHandsAgency(jurisdiction: string, department: string): string {
  const j = clean(jurisdiction);
  const dep = clean(department);
  const base = !j || /^(executive|judiciary|legislat|state)/i.test(j) ? "State of Hawaii" : j;
  return dep && dep.toLowerCase() !== base.toLowerCase() ? `${base}, ${dep}` : base;
}

/** "Statewide" (or nothing) is the whole state; an island keeps its name. PURE. */
export function hiHandsLocation(island: string): string {
  const i = clean(island);
  if (!i || /^statewide$/i.test(i)) return "Hawaii";
  return /^hawaii$/i.test(i) ? "Hawaii Island, HI" : `${i}, HI`;
}

function recordSkip(result: HiHandsParseResult, id: string, reason: string) {
  result.skipped[reason] = (result.skipped[reason] ?? 0) + 1;
  result.skippedRows.push({ id, reason });
}

/** PURE parse: no network, no DB; `now` is injected. */
export function buildHiHandsRows(records: HiHandsRecord[], now: number = Date.now()): HiHandsParseResult {
  const result: HiHandsParseResult = { rows: [], skipped: {}, skippedRows: [] };
  const seen = new Set<string>();
  for (const r of records) {
    const id = clean(r.id == null ? "" : String(r.id));
    const system = clean(r.system).toLowerCase().replace(/[^a-z0-9]+/g, "") || "hands";
    const rowId = `hihands-${system}-${id}`;
    const title = clean(r.title);
    if (!id || !title) {
      recordSkip(result, rowId, "missing_fields");
      continue;
    }
    if (seen.has(rowId)) {
      recordSkip(result, rowId, "duplicate");
      continue;
    }
    seen.add(rowId);
    const dueMs = hiHandsDueMs(r.dueDate);
    if (!Number.isFinite(dueMs)) {
      recordSkip(result, rowId, "bad_date");
      continue;
    }
    if (r.closed === true || dueMs < now) {
      recordSkip(result, rowId, "closed");
      continue;
    }
    const type = clean(r.category) || null;
    const number = clean(r.solicitionNo) || null;
    const division = clean(r.division);
    const platform = clean(r.system);
    const description = [
      `Hawaii ${type ? `${type.toLowerCase()} ` : ""}solicitation${number ? ` ${number}` : ""}${division ? `, ${division}` : ""}.`,
      `Listed on the State of Hawaii's public notices system (HANDS)${platform ? `; posted on ${platform}` : ""}.`,
      "Documents and responses through the posting agency's procurement site; see source link.",
    ].join(" ");
    const link = clean(r.detailsUrl);
    result.rows.push({
      external_id: rowId,
      title,
      agency: hiHandsAgency(clean(r.jurisdiction), clean(r.department)),
      description,
      location: hiHandsLocation(clean(r.island)),
      category: mapCategory("", title, description),
      due_date: new Date(dueMs).toISOString(),
      estimated_value: "Not specified",
      source_url: /^https:\/\//i.test(link) ? link : HI_HANDS_PAGE_URL,
      set_aside: null,
      notice_type: type,
      solicitation_number: number,
      naics_code: null,
      psc: null,
    });
  }
  return result;
}

function fail(detail: string): never {
  console.error(`  ${HI_HANDS_SOURCE}: ${detail}`);
  throw new SourceUnreachableError(HI_HANDS_SOURCE, [detail]);
}

/** Page the public list of posted opportunities and return ingest rows. */
export async function fetchHiHandsBids(now: number = Date.now()): Promise<FetchResult> {
  const records: HiHandsRecord[] = [];
  const ids = new Set<string>();
  let total = -1;
  // HANDS repeats some listings in its own list (164 listed, 157 distinct on 2026-12-16), so the
  // completeness check counts every row the site sent, repeats included; only distinct ones are kept.
  let received = 0;
  for (let page = 0; page < MAX_PAGES; page++) {
    const url = `${SEARCH_URL}?size=${PAGE_SIZE}&page=${page}&sort=publish_date_dt,desc`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    let body: any;
    try {
      const resp = await fetch(url, {
        method: "POST",
        headers: { "User-Agent": UA, Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify(HI_HANDS_QUERY),
        signal: controller.signal,
      });
      if (resp.status !== 200) fail(httpFailureDetail(resp.status, url));
      body = await resp.json();
    } catch (e) {
      if (e instanceof SourceUnreachableError) throw e;
      fail(requestFailureDetail(e));
    } finally {
      clearTimeout(timer);
    }
    const result = body?.data?.searchResult;
    if (!Array.isArray(result?.content) || typeof result?.totalElements !== "number") fail("response shape changed: no searchResult.content/totalElements");
    total = result.totalElements;
    received += result.content.length;
    for (const r of result.content as HiHandsRecord[]) {
      const key = `${String(r?.system ?? "")}|${String(r?.id ?? "")}`;
      if (r?.id != null && !ids.has(key)) {
        ids.add(key);
        records.push(r);
      }
    }
    if ((page + 1) * PAGE_SIZE >= total || result.content.length === 0) break;
  }
  if (received < total) fail(`only ${received} of ${total} posted opportunities read`);
  const { rows, skipped, skippedRows } = buildHiHandsRows(records, now);
  console.log(
    `  ${HI_HANDS_SOURCE}: ${rows.length} open opportunities accepted (listed: ${total}; skips: ${
      Object.entries(skipped)
        .map(([r, n]) => `${r}=${n}`)
        .join(", ") || "none"
    })`,
  );
  return { rows, skipped, skippedRows };
}
