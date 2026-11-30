/**
 * Illinois Procurement Bulletin for Public Institutions of Higher Education (`il_higher_ed`) —
 * owner 2026-11-30: "Add University of Illinois (UIUC/UIC/UIS), Southern Illinois University (SIU)".
 * Every Illinois public university posts its solicitations to this one state bulletin, so one
 * reader covers all of them.
 *
 * SOURCE (read 2026-11-30 as ContraxBot, no login; robots.txt: "User-agent: * Allow: /"):
 *   GET  https://www.procure.stateuniv.state.il.us/search.cfm?mName=findAdvancedSearch
 *   POST https://www.procure.stateuniv.state.il.us/search.cfm   (the page's own search form:
 *        competitive notice types, status Published), then its own "start=10, 20, ..." page links.
 * That night the search listed 259 published notices, 10 to a page. Only the result list is read:
 * no notice page, no document and no vendor account is opened. Requests are spaced 3 s apart.
 *
 * WHAT A ROW BECOMES: the title is the notice's own title without its "Request for Proposal: "
 * prefix (kept as `notice_type`); `agency` is the university; `location` is its campus city;
 * `due_date` is the printed due DATE, read as the end of that day in Central time, because the
 * list prints no time of day.
 * Skipped: due date passed (`closed`), unreadable date (`bad_date`), repeats (`duplicate`).
 */
import { mapCategory } from "~/lib/trade-classification";
import type { FetchResult } from "../runner";
import { SourceUnreachableError } from "../fetch-failure";
import type { RawBid } from "./sam-gov";

export const IL_HIGHER_ED_SOURCE = "il_higher_ed";
export const IL_HIGHER_ED_BASE = "https://www.procure.stateuniv.state.il.us/";
const UA = "Mozilla/5.0 (compatible; ContraxBot/1.0; +https://www.contrax.company)";
/** The bulletin's competitive notice types (its own form values). Awards, sole sources and exemptions are not bids. */
export const IL_HIGHER_ED_NOTICE_TYPES = ["Bid", "Construction", "RFP", "PA RFP", "QBS"] as const;
export const IL_HIGHER_ED_PAGE_SIZE = 10;
export const IL_HIGHER_ED_MAX_PAGES = 60;
export const IL_HIGHER_ED_GAP_MS = 3_000;

/** Institution code as the bulletin prints it → [name, campus location]. An unknown code keeps the code. */
export const IL_HIGHER_ED_INSTITUTIONS: Record<string, [string, string]> = {
  UIUC: ["University of Illinois Urbana-Champaign", "Urbana, IL"],
  UIC: ["University of Illinois Chicago", "Chicago, IL"],
  UIS: ["University of Illinois Springfield", "Springfield, IL"],
  UI: ["University of Illinois System", "Illinois"],
  UOCPRES: ["University of Illinois System", "Illinois"],
  SIUC: ["Southern Illinois University Carbondale", "Carbondale, IL"],
  SIUE: ["Southern Illinois University Edwardsville", "Edwardsville, IL"],
  SIUMed: ["Southern Illinois University School of Medicine", "Springfield, IL"],
  CSU: ["Chicago State University", "Chicago, IL"],
  GSU: ["Governors State University", "University Park, IL"],
  IMSA: ["Illinois Mathematics and Science Academy", "Aurora, IL"],
  NEIU: ["Northeastern Illinois University", "Chicago, IL"],
  NIU: ["Northern Illinois University", "DeKalb, IL"],
  EIU: ["Eastern Illinois University", "Charleston, IL"],
  ISU: ["Illinois State University", "Normal, IL"],
  WIU: ["Western Illinois University", "Macomb, IL"],
};

const clean = (v: string) =>
  v.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

/** "12/11/2026" → the end of that day in Central time as ISO UTC (DST-aware); null when invalid. PURE. */
export function higherEdDueDate(v: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v.trim());
  if (!m) return null;
  const [mo, d, y] = [+m[1], +m[2], +m[3]];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const target = { year: y, month: mo, day: d, hour: 23, minute: 59 };
  const wall = Date.UTC(y, mo - 1, d, 23, 59);
  if (new Date(wall).getUTCDate() !== d) return null;
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" });
  const hits = [5, 6].map((o) => new Date(wall + o * 3_600_000)).filter((t) => {
    const p = Object.fromEntries(fmt.formatToParts(t).map((x) => [x.type, Number(x.value)]));
    return Object.entries(target).every(([k, val]) => p[k] === val);
  });
  return hits.length === 1 ? hits[0].toISOString() : null;
}

const PREFIX: [RegExp, string][] = [
  [/^Invitation for Construction Bid:\s*/i, "ITB"],
  [/^Invitation for Bid:\s*/i, "ITB"],
  [/^(?:Professional and Artistic )?Request for Proposals?:\s*/i, "RFP"],
  [/^Request for (?:Professional Services )?Qualifications[^:]*:\s*/i, "RFQ"],
];

export interface HigherEdNotice { number: string; title: string; noticeType: string | null; institution: string; href: string; due: string }

/** One result page → its notices, in page order. PURE. */
export function parseHigherEdPage(html: string): HigherEdNotice[] {
  const out: HigherEdNotice[] = [];
  for (const block of html.split(/<div class="cell notice-preview">/i).slice(1)) {
    const number = clean(block.match(/class="procurement-number">([\s\S]*?)<\/p>/i)?.[1] ?? "").replace(/^#/, "");
    const link = block.match(/<h3>\s*<a href="([^"]+)">([\s\S]*?)<\/a>/i);
    const due = clean(block.match(/Due Date:\s*<\/strong>([^<]*)</i)?.[1] ?? "");
    const institution = clean(block.match(/class="inst[a-z]*">([\s\S]*?)<\/p>/i)?.[1] ?? "");
    if (!number || !link) continue;
    let title = clean(link[2]);
    let noticeType: string | null = null;
    for (const [re, type] of PREFIX) {
      if (re.test(title)) { title = title.replace(re, "").trim(); noticeType = type; break; }
    }
    out.push({ number, title, noticeType, institution, href: link[1].replace(/&amp;/g, "&"), due });
  }
  return out;
}

/** "Results 1 - 10 of 259" → 259; null when the page prints no count. PURE. */
export function higherEdTotal(html: string): number | null {
  const m = /Results\s+\d+\s*-\s*\d+\s+of\s+(\d+)/i.exec(html.replace(/<[^>]+>/g, " "));
  return m ? Number(m[1]) : null;
}

/** Notices from every page → ingest rows. PURE. */
export function higherEdRows(notices: HigherEdNotice[], now: number = Date.now()): FetchResult {
  const rows: RawBid[] = [];
  const skipped: Record<string, number> = {};
  const skippedRows: { id: string; reason: string }[] = [];
  const skip = (id: string, reason: string) => {
    skipped[reason] = (skipped[reason] ?? 0) + 1;
    skippedRows.push({ id, reason });
  };
  const seen = new Set<string>();
  for (const n of notices) {
    if (seen.has(n.number)) { skip(n.number, "duplicate"); continue; }
    seen.add(n.number);
    const due = higherEdDueDate(n.due);
    if (!due) { skip(n.number, "bad_date"); continue; }
    if (Date.parse(due) <= now) { skip(n.number, "closed"); continue; }
    const [name, location] = IL_HIGHER_ED_INSTITUTIONS[n.institution] ?? [n.institution || "Illinois public university", "Illinois"];
    rows.push({
      external_id: `ilhe-${n.number}`,
      title: n.title,
      agency: name,
      location,
      description: `${name} notice ${n.number} on the Illinois Procurement Bulletin for Public Institutions of Higher Education: ${n.title}. Due ${n.due}.`,
      category: mapCategory("", n.title, ""),
      due_date: due,
      estimated_value: "",
      source_url: new URL(n.href, IL_HIGHER_ED_BASE).toString(),
      set_aside: null,
      naics_code: null,
      psc: null,
      solicitation_number: n.number,
      notice_type: n.noticeType,
    });
  }
  return { rows, skipped, skippedRows };
}

export const higherEdDeps = {
  fetch: (url: string, init: RequestInit) => fetch(url, init),
  sleep: (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
};

export async function fetchIlHigherEdBids(now: number = Date.now()): Promise<FetchResult> {
  try {
    const formUrl = `${IL_HIGHER_ED_BASE}search.cfm?mName=findAdvancedSearch`;
    const first = await higherEdDeps.fetch(formUrl, { headers: { "user-agent": UA, accept: "text/html" }, signal: AbortSignal.timeout(30000) });
    if (!first.ok) throw new Error(`HTTP ${first.status}`);
    const formHtml = await first.text();
    const token = formHtml.match(/name="pubTok" value="([^"]+)"/)?.[1];
    if (!token) throw new Error("Search form missing (page changed)");
    const cookie = (first.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
    const body = new FormData();
    body.set("mName", "processAdvancedSearch");
    body.set("pubTok", token);
    body.set("searchTerm", "");
    for (const t of IL_HIGHER_ED_NOTICE_TYPES) body.append("noticeType", t);
    body.append("noticeSearchStatus", "Published");
    body.set("submit", "Search");
    await higherEdDeps.sleep(IL_HIGHER_ED_GAP_MS);
    const headers = { "user-agent": UA, accept: "text/html", cookie, referer: formUrl };
    const res = await higherEdDeps.fetch(`${IL_HIGHER_ED_BASE}search.cfm`, { method: "POST", body, headers, signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    let html = await res.text();
    const total = higherEdTotal(html);
    const notices = parseHigherEdPage(html);
    if (total === null && notices.length === 0 && !/No (?:notices|results)/i.test(html)) throw new Error("Result list missing (page changed)");
    const pages = Math.min(IL_HIGHER_ED_MAX_PAGES, Math.ceil((total ?? notices.length) / IL_HIGHER_ED_PAGE_SIZE));
    for (let page = 1; page < pages; page++) {
      await higherEdDeps.sleep(IL_HIGHER_ED_GAP_MS);
      const next = await higherEdDeps.fetch(`${IL_HIGHER_ED_BASE}search.cfm?mName=processAdvancedSearch&openFacetList=&start=${page * IL_HIGHER_ED_PAGE_SIZE}`, { headers, signal: AbortSignal.timeout(30000) });
      if (!next.ok) throw new Error(`HTTP ${next.status} on page ${page + 1}`);
      html = await next.text();
      const more = parseHigherEdPage(html);
      if (more.length === 0) break;
      notices.push(...more);
    }
    return higherEdRows(notices, now);
  } catch (e) {
    if (e instanceof SourceUnreachableError) throw e;
    throw new SourceUnreachableError(IL_HIGHER_ED_SOURCE, [e instanceof Error ? e.message : String(e)]);
  }
}
