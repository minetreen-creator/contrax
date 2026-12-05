/**
 * City of Crestview, Florida (owner 2026-12-02: "fix crestview"). The city left CivicPlus for a Revize
 * site; its bids are one "Document Center" accordion, first on the City Clerk's page and since
 * 2026-12-05 on the Finance department's (the old address still answers, without the bids): each section is a
 * solicitation ("RFP 26-09-15PR Athletic and Recreational Facility Concession Services") holding its
 * PDFs. There are no dates on the page.
 *
 * DATA HONESTY: Crestview numbers a solicitation by its due date in the city's fiscal year
 * (October to September): "26-02-24" closed February 24, 2026 and "26-11-20" closed November 20, 2025,
 * both confirmed against the city's own notices. The closing day is read from that number, taken as
 * 11:59 PM Central because no time is given, and the description says so. A section with no such
 * number is skipped, never guessed. A section that is an award notice, or that already holds a bid
 * tabulation or a notice of intent to award, is skipped as decided. No PDFs are read.
 */
import { mapCategory } from "~/lib/trade-classification";
import type { FetchResult } from "../runner";
import { SourceUnreachableError } from "../fetch-failure";
import type { RawBid } from "./sam-gov";
import { zonedIso } from "./revize-bids";

export const CRESTVIEW_SOURCE = "fl_crestview";
export const CRESTVIEW_URL = "https://www.cityofcrestview.org/departments/finance/bids_rfps.php";
const UA = "Mozilla/5.0 (compatible; ContraxBot/1.0; +https://www.contrax.company)";

const text = (s: string) =>
  s.replace(/<[^>]+>/g, " ").replace(/&#8211;|&ndash;/g, "–").replace(/&#8217;|&rsquo;|&#0?39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

const NUMBER = /\b(RFP|RFQ|ITB|Bid)\s*(?:No\.?|#)?\s*((\d{2})-(\d{2})-(\d{2})(?:\s*-?\s*[A-Z&]{1,4}\b)?)/i;

/**
 * The solicitation number and its closing day (fiscal year runs October to September). The city
 * writes the number at the front of a title, at the end, or only on the documents, so it is found
 * wherever it sits and `rest` is the title without it. PURE.
 */
export function crestviewNumber(title: string): { kind: string; number: string; y: number; mo: number; d: number; rest: string } | null {
  const m = NUMBER.exec(title);
  if (!m) return null;
  const fy = 2000 + Number(m[3]);
  const mo = Number(m[4]);
  const d = Number(m[5]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const rest = (title.slice(0, m.index) + " " + title.slice(m.index + m[0].length)).replace(/\s+/g, " ").replace(/^[\s–:-]+|[\s–:-]+$/g, "").trim();
  return { kind: m[1].toUpperCase() === "BID" ? "ITB" : m[1].toUpperCase(), number: m[2].replace(/\s+/g, "").toUpperCase(), y: mo >= 10 ? fy - 1 : fy, mo, d, rest };
}

export interface CrestviewParseResult extends FetchResult {
  rows: RawBid[];
  skipped: Record<string, number>;
  skippedRows: { id: string; reason: string }[];
}

export function parseCrestviewBids(html: string, now: number = Date.now()): CrestviewParseResult {
  if (!/doc-section-title/.test(html)) throw new SourceUnreachableError(CRESTVIEW_SOURCE, ["Crestview document center missing (page changed)"]);
  const r: CrestviewParseResult = { rows: [], skipped: {}, skippedRows: [] };
  const skip = (id: string, reason: string) => {
    r.skipped[reason] = (r.skipped[reason] ?? 0) + 1;
    r.skippedRows.push({ id, reason });
  };
  const seen = new Set<string>();
  const sections = html.split(/<div class="accordion-item">/).slice(1);
  for (const section of sections) {
    const title = text(/<span class="doc-section-title">([\s\S]*?)<\/span>/.exec(section)?.[1] ?? "");
    if (!title) { skip("?", "missing_fields"); continue; }
    if (/^notice of intent|^award|cancel/i.test(title)) { skip(title.slice(0, 60), "awarded"); continue; }
    const docs = [...section.matchAll(/<span class="doc-name[^"]*">([\s\S]*?)<\/span>/g)].map((m) => text(m[1]));
    // Document names write the number with spaces ("RFQ 26 02 05 PS …"); read them the same way.
    const fromDocs = () => docs.map((d) => crestviewNumber(d.replace(/\b(\d{2}) (\d{2}) (\d{2})\b/, "$1-$2-$3"))).find((x) => x);
    const inTitle = crestviewNumber(title);
    const found = inTitle ?? fromDocs();
    const n = found ? { ...found, rest: inTitle ? inTitle.rest : title } : null;
    if (!n || !n.rest) { skip(title.slice(0, 60), "bad_date"); continue; }
    if (seen.has(n.number)) { skip(n.number, "duplicate"); continue; }
    seen.add(n.number);
    if (docs.some((d) => /\bNOIA\b|notice of intent|bid tab|tabulation|rejection|award/i.test(d))) { skip(n.number, "awarded"); continue; }
    const iso = zonedIso("America/Chicago", n.y, n.mo, n.d, 23, 59);
    if (!iso) { skip(n.number, "bad_date"); continue; }
    if (Date.parse(iso) <= now) { skip(n.number, "closed"); continue; }
    const day = new Date(Date.UTC(n.y, n.mo - 1, n.d)).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
    r.rows.push({
      external_id: `flcrestview-${n.number}`,
      title: n.rest,
      agency: "City of Crestview",
      location: "Crestview, FL",
      description: `City of Crestview ${n.kind} ${n.number}: ${n.rest}. Closes ${day}, read from the solicitation number; the page gives no time, so check the bid documents. ${docs.length} document${docs.length === 1 ? "" : "s"} posted on the City Clerk's bids page.`,
      category: mapCategory("", n.rest, ""),
      due_date: iso,
      estimated_value: "",
      source_url: CRESTVIEW_URL,
      set_aside: null,
      naics_code: null,
      psc: null,
      solicitation_number: n.number,
      notice_type: n.kind === "RFP" ? "RFP" : n.kind === "RFQ" ? "RFQ" : null,
    });
  }
  return r;
}

export const crestviewDeps = { fetch: (url: string, init: RequestInit) => fetch(url, init) };

export async function fetchCrestview(now: number = Date.now()): Promise<FetchResult> {
  try {
    const res = await crestviewDeps.fetch(CRESTVIEW_URL, { headers: { "user-agent": UA, accept: "text/html" }, redirect: "follow", signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return parseCrestviewBids(await res.text(), now);
  } catch (e) {
    if (e instanceof SourceUnreachableError) throw e;
    throw new SourceUnreachableError(CRESTVIEW_SOURCE, [e instanceof Error ? e.message : String(e)]);
  }
}

export const CRESTVIEW_SOURCES: { name: string; fetchFn: () => Promise<FetchResult> }[] = [{ name: CRESTVIEW_SOURCE, fetchFn: () => fetchCrestview() }];
