/**
 * State highway bidder lists (owner 2026-12-08: "build all that you can"). Before a highway letting
 * some state DOTs publish which prime contractors may bid each project, so subcontractors know who to
 * send a quote to. Each project becomes one Subs Wanted board listing that names the primes.
 *
 *   wi_dot_bidders       Wisconsin "Eligible Bidders List" PDF per letting: primes with phone and email.
 *   ky_dot_bidders       Kentucky "Eligible Bidders List" PDF per letting: prime names per project.
 *   sc_dot_plan_holders  South Carolina "Potential Plan Holders List" PDF: one listing per letting that
 *                        links to the state's own list (its table does not read back cleanly as text).
 *   va_loudoun_plan_holders  Loudoun County, Virginia (owner 2026-12-09): the "Plan Holders List" PDF
 *                        the county attaches to each open construction bid. One listing per bid.
 *
 * Every site's robots.txt is read first and the reader stops where the path is disallowed. One request
 * every 2.5 seconds. A list that is not posted yet (404) is not an error: the next sync looks again.
 */
import { mapCategory } from "~/lib/trade-classification";
import type { RawBid } from "./sam-gov";
import type { FetchResult } from "../runner";
import { SourceUnreachableError } from "../fetch-failure";
import { subnetDisallowed } from "./sba-subnet";

const UA = "ContraxBot/1.0 (+https://www.contrax.company)";
const GAP_MS = 2500;
export const PRIMES_LABEL = "Primes bidding:";

export interface BidderPrime { name: string; phone: string; email: string }
export interface BidderProject {
  /** Stable within one letting: the proposal or contract number. */
  key: string;
  title: string;
  county: string;
  primes: BidderPrime[];
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
/** "December 8, 2026", "DEC 8th, 2026" or "12/10/2026" → "2026-12-08". Null when it is not a date. PURE. */
export function lettingDay(text: string): string | null {
  const t = text.trim();
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  let y = 0, mo = 0, d = 0;
  if (m) { mo = Number(m[1]); d = Number(m[2]); y = Number(m[3]); }
  else {
    m = /^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/.exec(t);
    if (!m) return null;
    mo = MONTHS.findIndex((n) => n.startsWith(m![1].toLowerCase().slice(0, 3))) + 1;
    d = Number(m[2]); y = Number(m[3]);
  }
  const probe = new Date(Date.UTC(y, mo - 1, d));
  if (!mo || probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Quotes have to reach the primes before bids open: the listing closes at 9 a.m. Eastern on letting day. */
export function lettingCloseIso(day: string): string {
  return new Date(`${day}T14:00:00Z`).toISOString();
}

const titleCase = (s: string) => s.toLowerCase().replace(/\b([a-z])([a-z']*)/g, (_, a: string, b: string) => a.toUpperCase() + b).replace(/\b(Us|Ky|Sth|Ush|Ih|Cth|Llc|Inc|Mi)\b/g, (w) => (w === "Mi" ? "mi" : w.toUpperCase()));

/** Wisconsin: one page per proposal (a long one continues on the next page). PURE. */
export function parseWisconsin(pages: string[]): { day: string | null; projects: BidderProject[] } {
  let day: string | null = null;
  const byKey = new Map<string, BidderProject>();
  for (const page of pages) {
    const lines = page.split("\n").map((l) => l.trim()).filter(Boolean);
    const dm = /Letting:\s*(.+)/.exec(lines.find((l) => l.startsWith("Letting:")) ?? "");
    day = day ?? (dm ? lettingDay(dm[1]) : null);
    const pm = /Proposal Number:\s*(\d+)/.exec(page);
    if (!pm) continue;
    const head = lines.findIndex((l) => /^STATE ID\b/.test(l));
    const vend = lines.findIndex((l) => /^Vendor Name/.test(l));
    if (head < 0 || vend < 0) continue;
    let project = byKey.get(pm[1]);
    if (!project) {
      const block = lines.slice(head + 1, vend);
      const last = block[block.length - 1] ?? "";
      const road = /^(LOC STR|VAR HWY|[A-Z]{2,4}\s+\S+)\s+(.+)$/.exec(last);
      const county = road ? road[2] : last.split(" ").pop() ?? "";
      const desc = block.slice(0, road ? -1 : block.length).join(" ").replace(/^\S+\s+(?:N\/A|WISC\s+\S+|\S+)\s+/, "").replace(/\s+/g, " ").replace(/,\s*$/, "").trim();
      project = { key: pm[1], title: [desc, road ? road[1].replace(/\s+/g, " ") : ""].filter(Boolean).join(", "), county, primes: [] };
      byKey.set(pm[1], project);
    }
    const rest = lines.slice(vend + 1).filter((l) => !/^(Phone Number|Number Email)/.test(l));
    let cur: BidderPrime | null = null;
    for (const l of rest) {
      const ph = /^\((\d{3})\)\s?(\d{3}-\d{4})(.*)$/.exec(l);
      const tail = ph ? ph[3].trim() : "";
      if (ph && tail.length > 3 && !/^[A-Z]{2,4}\d{2,3}$/.test(tail)) {
        cur = { name: tail, phone: `(${ph[1]}) ${ph[2]}`, email: "" };
        if (!project.primes.some((p) => p.name === cur!.name)) project.primes.push(cur);
      } else if (cur && !cur.email && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(l)) cur.email = l;
    }
  }
  return { day, projects: [...byKey.values()].filter((p) => p.title && p.primes.length > 0) };
}

const KY_SKIP = /^(KENTUCKY TRANSPORTATION CABINET|DIVISION OF CONTRACT|FRANKFORT, KY|DATE\s*:|Eligible Bidders List$|\d{6} - \d+$|\d+\/\d+$|Letting - Part Wise)/;
/** Kentucky: ContID, Road, the prime names, then Project / County / Project Type. PURE. */
export function parseKentucky(pages: string[]): { day: string | null; projects: BidderProject[] } {
  let day: string | null = null;
  const projects: BidderProject[] = [];
  let cur: { key: string; road: string; names: string[]; county: string; inNames: boolean } | null = null;
  for (const raw of pages.join("\n").split("\n")) {
    const l = raw.trim();
    if (!l) continue;
    const dm = /^Letting of:\s*(.+)$/.exec(l);
    if (dm) { day = day ?? lettingDay(titleCase(dm[1])); continue; }
    if (KY_SKIP.test(l)) continue;
    const c = /^ContID:\s*(\S+)/.exec(l);
    if (c) { cur = { key: c[1], road: "", names: [], county: "", inNames: false }; continue; }
    if (!cur) continue;
    const r = /^Road:\s*(.+)$/.exec(l);
    if (r) { cur.road = r[1]; cur.inNames = true; continue; }
    if (/^Project\b/.test(l)) { cur.inNames = false; continue; }
    const co = /^County:\s*(.+?)\s+SYP:/.exec(l);
    if (co) { cur.county = titleCase(co[1]); continue; }
    const ty = /Project Type:\s*(.+)$/.exec(l);
    if (ty) {
      if (cur.names.length) projects.push({ key: cur.key, title: `${titleCase(ty[1])}, ${titleCase(cur.road)}`, county: cur.county, primes: cur.names.map((n) => ({ name: titleCase(n), phone: "", email: "" })) });
      cur = null;
      continue;
    }
    if (cur.inNames) cur.names.push(l);
  }
  return { day, projects };
}

/** South Carolina: the letting day and how many projects the list covers. PURE. */
export function parseSouthCarolina(pages: string[]): { day: string | null; calls: number } {
  const all = pages.join("\n");
  const dm = /POTENTIAL PLAN HOLDER LIST\s*[–-]\s*([A-Za-z]{3,9}\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4})/i.exec(all);
  const calls = new Set([...all.matchAll(/^(\d{3}) \d{7} /gm)].map((m) => m[1])).size;
  return { day: dm ? lettingDay(dm[1]) : null, calls };
}

/** "Primes bidding: NAME | phone | email; NAME | | " — read back by the site to show the primes. PURE. */
export function primesText(primes: BidderPrime[]): string {
  return `${PRIMES_LABEL} ${primes.map((p) => [p.name, p.phone, p.email].join(" | ")).join("; ")}`;
}

function longDay(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** One board listing per project. Null when the letting has passed. PURE. */
export function bidderRow(source: string, state: string, day: string, p: BidderProject, url: string, now: number): RawBid | null {
  const due = lettingCloseIso(day);
  if (Date.parse(due) <= now) return null;
  const n = p.primes.length;
  const description = `${state} highway letting on ${longDay(day)}. ${n} prime ${n === 1 ? "contractor is" : "contractors are"} cleared to bid this project. Send your quote to them before the letting. ${primesText(p.primes)}`;
  return {
    external_id: `${source}-${day.replace(/-/g, "")}-${p.key}`.slice(0, 180),
    title: `Subcontract: ${p.title}`.slice(0, 240),
    agency: `${n} ${n === 1 ? "prime" : "primes"} bidding`,
    location: p.county ? `${p.county} County, ${state}` : state,
    description,
    category: mapCategory("", p.title, "highway road bridge construction"),
    due_date: due,
    estimated_value: "",
    source_url: url,
    set_aside: null,
    naics_code: null,
    psc: null,
    solicitation_number: null,
    notice_type: "Subcontract",
  };
}

// ── fetching ────────────────────────────────────────────────────────────────
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const robotsCache = new Map<string, string>();
async function allowed(url: string): Promise<boolean> {
  const u = new URL(url);
  if (!robotsCache.has(u.origin)) {
    await sleep(GAP_MS);
    const r = await fetch(`${u.origin}/robots.txt`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(25000) });
    if (r.status === 403) throw new Error(`robots.txt refused at ${u.host}`);
    robotsCache.set(u.origin, r.status === 200 ? await r.text() : "");
  }
  return !subnetDisallowed(robotsCache.get(u.origin)!, u.pathname);
}
async function get(url: string): Promise<Response | null> {
  if (!(await allowed(url))) throw new Error(`robots.txt disallows ${new URL(url).pathname}`);
  await sleep(GAP_MS);
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "*/*" }, signal: AbortSignal.timeout(60000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${new URL(url).pathname}`);
  return res;
}
async function pdfPages(url: string): Promise<string[] | null> {
  const res = await get(url);
  if (!res) return null;
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") throw new Error(`not a PDF: ${new URL(url).pathname}`);
  const { extractText, getDocumentProxy } = await import("unpdf");
  const { text } = await extractText(await getDocumentProxy(bytes), { mergePages: false });
  return text as string[];
}

/** Second Tuesday of a month, the day Wisconsin holds its lettings: "20270112". PURE. */
export function secondTuesday(year: number, month0: number): string {
  const first = new Date(Date.UTC(year, month0, 1)).getUTCDay();
  const d = 1 + ((2 - first + 7) % 7) + 7;
  const m = new Date(Date.UTC(year, month0, d));
  return `${m.getUTCFullYear()}${String(m.getUTCMonth() + 1).padStart(2, "0")}${String(m.getUTCDate()).padStart(2, "0")}`;
}

async function run(source: string, work: () => Promise<RawBid[]>): Promise<FetchResult> {
  try {
    return { rows: await work(), skipped: {}, skippedRows: [] };
  } catch (e) {
    throw new SourceUnreachableError(source, [e instanceof Error ? e.message : String(e)]);
  }
}

/**
 * Wisconsin puts a note at the list's address weeks before the list itself ("A pdf is created with
 * the most current approved eligible bidders… posted each Friday after advertisement", seen
 * 2026-12-08 for the January letting). A file that names no proposal at all is that note, not a
 * list the reader failed to read. PURE.
 */
export function wisconsinNotPostedYet(pages: string[]): boolean {
  return !pages.some((p) => /Proposal Number/i.test(p));
}

export const WI_BIDDERS_SOURCE = "wi_dot_bidders";
export function fetchWiDotBidders(now = Date.now()): Promise<FetchResult> {
  return run(WI_BIDDERS_SOURCE, async () => {
    const rows: RawBid[] = [];
    const start = new Date(now);
    for (let i = 0; i < 3; i++) {
      const at = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1));
      const ymd = secondTuesday(at.getUTCFullYear(), at.getUTCMonth());
      const day = `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6)}`;
      if (Date.parse(lettingCloseIso(day)) <= now) continue;
      const url = `https://wisconsindot.gov/hccidocs/bid-let/${ymd.slice(0, 4)}/${ymd}/eligiblebidders.pdf`;
      const pages = await pdfPages(url);
      if (!pages) continue; // not posted yet
      // Before the first list is out, the address holds a one-page note saying when it will be posted.
      if (wisconsinNotPostedYet(pages)) continue;
      const parsed = parseWisconsin(pages);
      if (!parsed.projects.length) throw new Error(`no projects read from ${ymd}/eligiblebidders.pdf`);
      for (const p of parsed.projects) { const r = bidderRow(WI_BIDDERS_SOURCE, "Wisconsin", parsed.day ?? day, p, url, now); if (r) rows.push(r); }
    }
    return rows;
  });
}

export const KY_BIDDERS_SOURCE = "ky_dot_bidders";
const KY_BASE = "https://transportation.ky.gov";
export function fetchKyDotBidders(now = Date.now()): Promise<FetchResult> {
  return run(KY_BIDDERS_SOURCE, async () => {
    const index = await get(`${KY_BASE}/Construction-Procurement/Pages/default.aspx`);
    if (!index) throw new Error("letting index missing");
    const html = await index.text();
    const days = [...new Set([...html.matchAll(/Lettings\.aspx\?letting=(\d{1,2}\/\d{1,2}\/\d{4})/g)].map((m) => m[1]))]
      .map((d) => ({ raw: d, day: lettingDay(d) }))
      .filter((d): d is { raw: string; day: string } => !!d.day && Date.parse(lettingCloseIso(d.day)) > now)
      .slice(0, 3);
    if (!/Lettings\.aspx\?letting=/.test(html)) throw new Error("letting index shape changed");
    const rows: RawBid[] = [];
    for (const d of days) {
      const url = `${KY_BASE}/Construction-Procurement/Publications/${d.day}/Eligible%20Bidders%20List.pdf`;
      const pages = await pdfPages(url);
      if (!pages) continue; // not posted yet
      const parsed = parseKentucky(pages);
      if (!parsed.projects.length) throw new Error(`no projects read from the ${d.day} list`);
      for (const p of parsed.projects) { const r = bidderRow(KY_BIDDERS_SOURCE, "Kentucky", parsed.day ?? d.day, p, url, now); if (r) rows.push(r); }
    }
    return rows;
  });
}

export const SC_PLAN_HOLDERS_SOURCE = "sc_dot_plan_holders";
const SC_BASE = "https://www.scdot.org";
export function fetchScDotPlanHolders(now = Date.now()): Promise<FetchResult> {
  return run(SC_PLAN_HOLDERS_SOURCE, async () => {
    const info = await get(`${SC_BASE}/business/constructionletting-info.html`);
    if (!info) throw new Error("letting information page missing");
    const html = await info.text();
    const href = /href="([^"]+Plan%20Holders%20List\.pdf)"/i.exec(html)?.[1];
    if (!href) return []; // no list linked between lettings
    const url = new URL(href, SC_BASE).toString();
    const pages = await pdfPages(url);
    if (!pages) return [];
    const { day, calls } = parseSouthCarolina(pages);
    if (!day || !calls) throw new Error("plan holders list did not read back");
    const due = lettingCloseIso(day);
    if (Date.parse(due) <= now) return [];
    return [{
      external_id: `${SC_PLAN_HOLDERS_SOURCE}-${day.replace(/-/g, "")}`,
      title: `Subcontract: South Carolina highway letting, ${calls} ${calls === 1 ? "project" : "projects"}`,
      agency: "Primes bidding state highway projects",
      location: "South Carolina",
      description: `South Carolina highway letting on ${longDay(day)}. The state's plan holders list names the prime contractors looking at each of the ${calls} ${calls === 1 ? "project" : "projects"}, with a contact name, phone and email for each. Send your quote to them before the letting.`,
      category: "Construction",
      due_date: due,
      estimated_value: "",
      source_url: url,
      set_aside: null,
      naics_code: null,
      psc: null,
      solicitation_number: null,
      notice_type: "Subcontract",
    }];
  });
}


// ── Loudoun County, Virginia: plan holders per open construction bid (owner 2026-12-09) ──────────────
// A Virginia visitor looking for subcontract work found two listings. Loudoun attaches a "Plan Holders
// List" PDF to each open construction bid under Related Documents: every company that took the plans,
// one per line as "Company Name  Contact  Phone  E-mail". Measured 2026-12-09: robots.txt allows
// /bids.aspx and /DocumentCenter; four construction bids open; one list read back as 13 lines, 13 emails.
// Plan holders are not all primes (suppliers and subs take plans too), and the listing says so.

export const VA_LOUDOUN_PLAN_HOLDERS_SOURCE = "va_loudoun_plan_holders";
const LOUDOUN_BASE = "https://www.loudoun.gov";
/** No more than this many bid pages are opened in one run. */
const LOUDOUN_MAX_BIDS = 25;

export interface LoudounBidPage { title: string; day: string | null; planHref: string | null }

/** The open bids' ids, in the board's order. PURE. */
export function loudounBidIds(boardHtml: string): string[] {
  return [...new Set([...boardHtml.matchAll(/bids\.aspx\?bidID=(\d{1,7})/gi)].map((m) => m[1]))];
}

const unescapeHtml = (t: string) => t.replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/&ndash;|&#8211;/g, "–").replace(/&nbsp;/g, " ");

/** One bid page: its title, closing day and the plan holders link, when it has one. PURE. */
export function parseLoudounBidPage(html: string): LoudounBidPage {
  const rawTitle = /<title>\s*Bid Postings\s*(?:•|&bull;|&#8226;)\s*([^<]+)<\/title>/i.exec(html)?.[1] ?? "";
  // "Route 15 North Widening: Battlefield Parkway to Montresor Road, IFB NG00004" → the job's own name.
  const title = unescapeHtml(rawTitle).replace(/,\s*(?:IFB|RFQ|RFP|ITB)\b.*$/i, "").replace(/\s+/g, " ").trim().slice(0, 200);
  const close = /Closing Date[\s\S]{0,300}?(\d{1,2}\/\d{1,2}\/\d{4})/i.exec(html)?.[1] ?? "";
  // Loudoun writes the links without quotes: <a target=_blank href=/DocumentCenter/View/222699>Plan Holders List (PDF)</a>
  const planHref = /<a\b[^>]*\bhref\s*=\s*["']?(\/DocumentCenter\/View\/\d+)[^>]*>\s*Plan\s*Holders?\s*List[^<]*<\/a>/i.exec(html)?.[1] ?? null;
  return { title, day: close ? lettingDay(close) : null, planHref };
}

const COMPANY_END = /\b(?:inc|llc|l\.l\.c|corp|corporation|company|co|ltd|lp|llp|pllc|pc|contractors?|contracting|construction|constructors?|builders?|group|services|enterprises|associates|industries|paving|excavating|utilities|electric|mechanical|plumbing|roofing|concrete|masonry|landscaping)\b[.,]*/gi;
const PHONE = /\(?\d{3}\)?[-. ]\s?\d{3}[-. ]\d{4}(?:\s*(?:x|ext\.?)\s*\d{1,6})?/;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;

/**
 * The company's own name from "Company Name  Contact Name": cut after the last word a company name
 * ends in, when one to four words (the contact) follow it. When no such word is found the text is
 * kept whole, as the county wrote it. PURE.
 */
export function companyFromPlanLine(left: string): string {
  const t = left.replace(/\s+/g, " ").trim();
  let cut = -1;
  for (const m of t.matchAll(COMPANY_END)) cut = (m.index ?? 0) + m[0].length;
  if (cut > 0) {
    const rest = t.slice(cut).trim();
    const words = rest ? rest.split(" ").length : 0;
    if (words >= 1 && words <= 4 && !/\d/.test(rest)) return t.slice(0, cut).replace(/[\s,]+$/, "").trim();
  }
  return t;
}

export interface LoudounPlanList { updated: string | null; holders: BidderPrime[]; emails: number }

/** A plan holders list as text: one company per line, phone and email at the end of the line. PURE. */
export function parseLoudounPlanHolders(pages: string[]): LoudounPlanList {
  const all = pages.join("\n");
  const updated = /Last updated:\s*[\d:]*\s*[ap]\.?m\.?\s*(\d{1,2}\/\d{1,2}\/\d{4})/i.exec(all)?.[1] ?? null;
  const emails = (all.match(new RegExp(EMAIL.source, "g")) ?? []).length;
  const holders: BidderPrime[] = [];
  const seen = new Set<string>();
  for (const raw of all.split("\n")) {
    const line = raw.replace(/\s+/g, " ").trim();
    const email = EMAIL.exec(line)?.[0];
    const phone = PHONE.exec(line);
    if (!email || !phone || (phone.index ?? 0) < 3) continue;
    const name = companyFromPlanLine(line.slice(0, phone.index)).slice(0, 120);
    const key = name.toLowerCase();
    if (name.length < 2 || seen.has(key)) continue;
    seen.add(key);
    holders.push({ name: name.replace(/[|;]/g, " "), phone: phone[0].replace(/\s+/g, " "), email: email.toLowerCase() });
  }
  return { updated: updated ? lettingDay(updated) : null, holders, emails };
}

/** One board listing for one Loudoun bid. Null when the closing day has passed or the list is empty. PURE. */
export function loudounPlanRow(bidId: string, page: LoudounBidPage, list: LoudounPlanList, now: number): RawBid | null {
  if (!page.day || !page.title) return null;
  const due = lettingCloseIso(page.day);
  if (Date.parse(due) <= now) return null;
  // Every line with an email has to have read back as a company. When some did not, the listing
  // gives the count and sends the reader to the county's own list instead of naming a partial set.
  const complete = list.holders.length > 0 && list.holders.length >= list.emails;
  const n = complete ? list.holders.length : Math.max(list.emails, list.holders.length);
  if (!n) return null;
  const asOf = list.updated ? ` as of ${longDay(list.updated)}` : "";
  const lead = `Loudoun County construction bid, due ${longDay(page.day)}. ${n} ${n === 1 ? "company has" : "companies have"} taken the plans for this job, from the county's own plan holders list${asOf}. Plan holders include the primes that will bid and also suppliers and subcontractors. If you want part of this job, send your quote to the primes before bids are due.`;
  return {
    external_id: `${VA_LOUDOUN_PLAN_HOLDERS_SOURCE}-${bidId}`,
    title: `Subcontract: ${page.title}`.slice(0, 240),
    agency: `${n} plan ${n === 1 ? "holder" : "holders"}`,
    location: "Loudoun County, VA",
    description: complete ? `${lead} ${primesText(list.holders)}` : `${lead} The county's list, linked from the bid page, has a contact, phone and email for each.`,
    category: mapCategory("", page.title, "construction"),
    due_date: due,
    estimated_value: "",
    source_url: `${LOUDOUN_BASE}/bids.aspx?bidID=${bidId}`,
    set_aside: null,
    naics_code: null,
    psc: null,
    solicitation_number: null,
    notice_type: "Subcontract",
  };
}

export function fetchVaLoudounPlanHolders(now = Date.now()): Promise<FetchResult> {
  return run(VA_LOUDOUN_PLAN_HOLDERS_SOURCE, async () => {
    const board = await get(`${LOUDOUN_BASE}/bids.aspx`);
    if (!board) throw new Error("bid board missing");
    const ids = loudounBidIds(await board.text());
    if (!ids.length) throw new Error("no bids read from the board");
    const rows: RawBid[] = [];
    for (const id of ids.slice(0, LOUDOUN_MAX_BIDS)) {
      const res = await get(`${LOUDOUN_BASE}/bids.aspx?bidID=${id}`);
      if (!res) continue;
      const page = parseLoudounBidPage(await res.text());
      // Most bids have no list (it is only kept for construction), and a closed bid is not opened further.
      if (!page.planHref || !page.day || Date.parse(lettingCloseIso(page.day)) <= now) continue;
      const pages = await pdfPages(`${LOUDOUN_BASE}${page.planHref}`);
      if (!pages) continue;
      const row = loudounPlanRow(id, page, parseLoudounPlanHolders(pages), now);
      if (row) rows.push(row);
    }
    return rows;
  });
}
