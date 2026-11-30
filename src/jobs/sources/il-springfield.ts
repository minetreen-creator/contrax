/**
 * City of Springfield, Illinois (`il_springfield`) — owner 2026-11-30: "Add ... City of Springfield /
 * Peoria" (Peoria already arrives through the Illinois Purchasing Group on BidNet).
 *
 * SOURCE (read 2026-11-30 as ContraxBot, no login; the site publishes no robots.txt):
 *   GET https://www.springfield.il.us/Departments/OBM/PurchasingElectronicBiddingHome.aspx
 * One public table, "Bid Booklets & Contracts Accepting Electronic Submission". Each row carries the
 * contract number ("UE27-11-65"), the contract name, when it was posted and when bids are due
 * ("12/17/2026 @ 2:00 PM"). Only this list is read: no vendor login and no bid booklet is opened.
 *
 * WHAT A ROW BECOMES: `due_date` is the printed due time read as Central time (Springfield, IL);
 * `agency` is "City of Springfield, Illinois"; `source_url` is the list page, where the bid sits.
 * Skipped: deadline passed (`closed`), unreadable deadline (`bad_date`), repeats (`duplicate`).
 */
import { mapCategory } from "~/lib/trade-classification";
import type { FetchResult } from "../runner";
import { SourceUnreachableError } from "../fetch-failure";
import type { RawBid } from "./sam-gov";

export const IL_SPRINGFIELD_SOURCE = "il_springfield";
export const IL_SPRINGFIELD_URL = "https://www.springfield.il.us/Departments/OBM/PurchasingElectronicBiddingHome.aspx";
const UA = "Mozilla/5.0 (compatible; ContraxBot/1.0; +https://www.contrax.company)";
const NUMBER = /^[A-Z]{2,4}\d{2}-\d{2}-\d{1,4}[A-Z]?$/;
const DUE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s*@\s*(\d{1,2}):(\d{2})\s*([AP])M$/i;

/** "12/17/2026 @ 2:00 PM" in Central time → ISO UTC, DST-aware; null when it cannot be read. PURE. */
export function springfieldDeadline(v: string): string | null {
  const m = DUE.exec(v.trim());
  if (!m) return null;
  const [mo, d, y, h12, mi] = [+m[1], +m[2], +m[3], +m[4], +m[5]];
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h12 < 1 || h12 > 12 || mi > 59) return null;
  const target = { year: y, month: mo, day: d, hour: (h12 % 12) + (m[6].toUpperCase() === "P" ? 12 : 0), minute: mi };
  const wall = Date.UTC(y, mo - 1, d, target.hour, mi);
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" });
  const hits = [5, 6].map((o) => new Date(wall + o * 3_600_000)).filter((t) => {
    const p = Object.fromEntries(fmt.formatToParts(t).map((x) => [x.type, Number(x.value)]));
    return Object.entries(target).every(([k, val]) => p[k] === val);
  });
  return hits.length === 1 ? hits[0].toISOString() : null;
}

const clean = (cell: string) =>
  cell.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

/** The list page → ingest rows. PURE. Throws when the page holds no bid row at all (page changed). */
export function parseSpringfieldBids(html: string, now: number = Date.now()): FetchResult {
  const rows: RawBid[] = [];
  const skipped: Record<string, number> = {};
  const skippedRows: { id: string; reason: string }[] = [];
  const skip = (id: string, reason: string) => {
    skipped[reason] = (skipped[reason] ?? 0) + 1;
    skippedRows.push({ id, reason });
  };
  const seen = new Set<string>();
  let found = 0;
  for (const tr of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...tr[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => clean(c[1])).filter(Boolean);
    const at = cells.findIndex((c) => NUMBER.test(c));
    if (at < 0) continue;
    const number = cells[at];
    const title = cells[at + 1] ?? "";
    const dates = cells.slice(at + 2).filter((c) => DUE.test(c));
    if (!title || dates.length === 0) continue;
    found++;
    if (seen.has(number)) { skip(number, "duplicate"); continue; }
    seen.add(number);
    const printed = dates[dates.length - 1];
    const due = springfieldDeadline(printed);
    if (!due) { skip(number, "bad_date"); continue; }
    if (Date.parse(due) <= now) { skip(number, "closed"); continue; }
    rows.push({
      external_id: `ilspringfield-${number}`,
      title,
      agency: "City of Springfield, Illinois",
      location: "Springfield, IL",
      description: `City of Springfield, Illinois contract ${number}: ${title}. Bids due ${printed.replace(" @ ", " at ")} Central time.`,
      category: mapCategory("", title, ""),
      due_date: due,
      estimated_value: "",
      source_url: IL_SPRINGFIELD_URL,
      set_aside: null,
      naics_code: null,
      psc: null,
      solicitation_number: number,
      notice_type: null,
    });
  }
  if (found === 0 && !/Accepting Electronic Submission/i.test(html)) {
    throw new SourceUnreachableError(IL_SPRINGFIELD_SOURCE, ["Bid table missing (page changed)"]);
  }
  return { rows, skipped, skippedRows };
}

export const springfieldDeps = { fetch: (url: string, init: RequestInit) => fetch(url, init) };

export async function fetchIlSpringfieldBids(now: number = Date.now()): Promise<FetchResult> {
  try {
    const r = await springfieldDeps.fetch(IL_SPRINGFIELD_URL, { headers: { "user-agent": UA, accept: "text/html" }, redirect: "follow", signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return parseSpringfieldBids(await r.text(), now);
  } catch (e) {
    if (e instanceof SourceUnreachableError) throw e;
    throw new SourceUnreachableError(IL_SPRINGFIELD_SOURCE, [e instanceof Error ? e.message : String(e)]);
  }
}
