/**
 * SBA SubNet: subcontracting work posted by prime contractors, on the Small Business
 * Administration's public list. These are not bids to a government agency. A company that already
 * holds a contract is asking smaller companies to quote part of it, so every row's title starts with
 * SUBCONTRACT_PREFIX and its description says who the quote goes to.
 *
 * The list is plain HTML, ten rows a page, sorted by closing date. The site's robots.txt is read on
 * every run and the reader stops if the list or the item pages are disallowed. One request every
 * two seconds; list pages only (the row carries everything stored here).
 */
import { mapCategory } from "~/lib/trade-classification";
import { stripHtml, type RawBid } from "./sam-gov";
import type { FetchResult } from "../runner";
import { SourceUnreachableError } from "../fetch-failure";

export const SUBNET_SOURCE = "sba_subnet";
export const SUBCONTRACT_PREFIX = "Subcontract: ";
const ORIGIN = "https://legacy.sba.gov";
const LIST_PATH = "/federal-contracting/contracting-guide/prime-subcontracting/subcontracting-opportunities";
const UA = "ContraxBot/1.0 (+https://www.contrax.company)";
const MAX_PAGES = 40;
const GAP_MS = 2000;

export interface SubnetListing {
  slug: string;
  title: string;
  business: string;
  summary: string;
  closing: string;
  place: string;
  naics: string | null;
  naicsLabel: string;
}

const clean = (h: string) => stripHtml(h).replace(/&nbsp;/g, " ").replace(/&#0?39;/g, "'").replace(/\s+/g, " ").trim();

/** Rows of one list page. A row without a link, a title or a closing date is left out. PURE. */
export function readSubnetList(html: string): SubnetListing[] {
  const out: SubnetListing[] = [];
  for (const m of html.matchAll(/<tr[\s\S]*?<\/tr>/gi)) {
    const row = m[0];
    const link = /<span class="subnet_title">\s*<a href="\/opportunity\/([^"?#]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(row);
    if (!link) continue;
    const cell = (name: string) => clean(new RegExp(`views-field-field-subnet-${name}[^"]*"[^>]*>([\\s\\S]*?)</td>`, "i").exec(row)?.[1] ?? "");
    const first = /<td[^>]*views-field-title[^>]*>([\s\S]*?)<\/td>/i.exec(row)?.[1] ?? "";
    const summary = clean(first.replace(/<span class="subnet_title">[\s\S]*?<\/span>/i, "").replace(/<span class="subnet_business_name">[\s\S]*?<\/span>/i, ""));
    const naicsText = cell("naics");
    const title = clean(link[2]);
    const closing = cell("closing-timestamp");
    if (!title || !closing) continue;
    out.push({
      slug: link[1],
      title,
      business: clean(/<span class="subnet_business_name">([\s\S]*?)<\/span>/i.exec(row)?.[1] ?? ""),
      summary,
      closing,
      place: cell("place-performance"),
      naics: /^(\d{6})\b/.exec(naicsText)?.[1] ?? null,
      naicsLabel: naicsText.replace(/^\d{6}\s*:\s*/, ""),
    });
  }
  return out;
}

/**
 * "12/8/2026" as the end of that day in Eastern time. The list gives a date and no hour, so the
 * whole day counts as open. Null for anything that is not a real M/D/YYYY date. PURE.
 */
export function subnetClosing(text: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim());
  if (!m) return null;
  const month = Number(m[1]), day = Number(m[2]), year = Number(m[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) return null;
  for (const offset of [4, 5]) {
    const at = new Date(Date.UTC(year, month - 1, day, 23 + offset, 59, 0));
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", day: "numeric", hour: "numeric", hourCycle: "h23" }).formatToParts(at).map((p) => [p.type, p.value]));
    if (Number(parts.day) === day && Number(parts.hour) === 23) return at.toISOString();
  }
  return null;
}

/** One stored row, or null when the listing is closed or has no readable closing date. PURE. */
export function subnetRow(l: SubnetListing, now: number): RawBid | null {
  const due = subnetClosing(l.closing);
  if (!due || Date.parse(due) <= now) return null;
  const work = l.naicsLabel ? ` Kind of work: ${l.naicsLabel}.` : "";
  const description = `Subcontracting work. A company that already holds the contract is looking for a subcontractor, so you send your quote to that company, not to a government agency.${work}${l.summary ? ` ${l.summary}` : ""}`;
  return {
    external_id: `subnet-${l.slug}`.slice(0, 180),
    title: `${SUBCONTRACT_PREFIX}${l.title}`,
    agency: l.business || "Prime contractor",
    location: l.place,
    description,
    category: mapCategory("", l.title, `${l.naicsLabel} ${l.summary}`),
    due_date: due,
    estimated_value: "",
    source_url: `${ORIGIN}/opportunity/${l.slug}`,
    set_aside: null,
    naics_code: l.naics,
    psc: null,
    solicitation_number: null,
    notice_type: "Subcontract",
  };
}

/** True when robots.txt disallows `path` for every crawler. PURE. */
export function subnetDisallowed(robots: string, path: string): boolean {
  let star = false;
  for (const raw of robots.split(/\r?\n/)) {
    const line = raw.split("#")[0].trim();
    const i = line.indexOf(":");
    if (i < 0) continue;
    const key = line.slice(0, i).trim().toLowerCase();
    const value = line.slice(i + 1).trim();
    if (key === "user-agent") star = value === "*";
    else if (star && key === "disallow" && value && !value.includes("*") && path.startsWith(value)) return true;
  }
  return false;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function get(url: string): Promise<string> {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "text/html" }, signal: AbortSignal.timeout(25000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${new URL(url).pathname}`);
  return res.text();
}

export async function fetchSbaSubnetBids(now = Date.now()): Promise<FetchResult> {
  try {
    const robots = await get(`${ORIGIN}/robots.txt`);
    if (subnetDisallowed(robots, LIST_PATH) || subnetDisallowed(robots, "/opportunity/x")) throw new Error("robots.txt disallows the list");
    const rows: RawBid[] = [];
    const skipped: Record<string, number> = {};
    const skippedRows: { id: string; reason: string }[] = [];
    const seen = new Set<string>();
    for (let page = 0; page < MAX_PAGES; page++) {
      await sleep(GAP_MS);
      const html = await get(`${ORIGIN}${LIST_PATH}?state=All&keyword=&order=field_subnet_closing_timestamp&sort=desc&page=${page}`);
      if (page === 0 && !/subnet_title/.test(html)) throw new Error("list page shape changed");
      const listings = readSubnetList(html).filter((l) => !seen.has(l.slug));
      if (listings.length === 0) break;
      let open = 0;
      for (const l of listings) {
        seen.add(l.slug);
        const row = subnetRow(l, now);
        if (row) { rows.push(row); open++; }
        else { skipped.closed_or_undated = (skipped.closed_or_undated ?? 0) + 1; skippedRows.push({ id: l.slug.slice(0, 60), reason: "closed_or_undated" }); }
      }
      // Sorted latest closing date first: a page with nothing open means the rest is closed too.
      if (open === 0) break;
    }
    return { rows, skipped, skippedRows };
  } catch (e) {
    throw new SourceUnreachableError(SUBNET_SOURCE, [e instanceof Error ? e.message : String(e)]);
  }
}
