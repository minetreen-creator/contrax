/**
 * /builders/{company}: one public page per contractor named on three or more private commercial
 * projects in the last twelve months (owner 2026-12-23: "do it", "let it go up switched on"). This
 * is the one place a company name is public; the rule everywhere else is unchanged. The page shows
 * counts only: how many projects, in which markets and towns, what kinds, how large, and in which
 * months. It never lists a project, an address or a phone number, and no locked project links here,
 * because that link would name the contractor on that project. A person's name is never a page
 * (company-names.ts), and BUILDER_REMOVED takes a page down when the record behind it is wrong (owner 2026-12-23: a company that simply does not want to be listed stays listed; the records are public).
 */
import { MARKET_SOURCES } from "./private-delivery";

export const BUILDER_PAGES_LIVE = true;
/** Fewest projects in twelve months for a page, so no page is thin. */
export const BUILDER_MIN = 3;
/** Company keys (company-names.ts companyKey) taken down because the record was wrong: not that company, or a clerk's error. */
export const BUILDER_REMOVED: readonly string[] = [];

export const builderPath = (slug: string): string => `/builders/${slug}`;
export const builderSlugOk = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(v) && v.length <= 80;

const SOURCE_MARKET: Record<string, string> = Object.fromEntries(Object.entries(MARKET_SOURCES).flatMap(([m, list]) => list.map((s) => [s, m])));
/** The market a source belongs to, or null for a source outside the named markets. */
export const sourceMarket = (source: string): string | null => SOURCE_MARKET[source] ?? null;

const CATEGORIES: readonly [string, RegExp][] = [
  ["Apartments and multifamily", /\b(apartment|multi-?family|condo(minium)?s?|townho(me|use)s?|residential units?|dwelling units?|mixed[- ]use)\b/i],
  ["Restaurants and food service", /\b(restaurant|cafe|coffee|bakery|bar\b|brewery|kitchen|food|pizza|grill|diner)\b/i],
  ["Retail and shops", /\b(retail|store|shop|shopping|mall|showroom|supermarket|grocery|dealership|salon)\b/i],
  ["Medical and health", /\b(medical|clinic|hospital|dental|health|surgery|pharmacy|laborator(y|ies)|veterinar)/i],
  ["Warehouses and industrial", /\b(warehouse|industrial|manufactur|distribution|storage|data center|plant|factory|logistics)\b/i],
  ["Hotels", /\b(hotel|motel|inn\b|hospitality|lodging)\b/i],
  ["Schools, churches and institutions", /\b(school|college|university|church|temple|mosque|daycare|child ?care|library|museum)\b/i],
  ["Offices and interior build-outs", /\b(office|tenant|interior|fit-?out|build-?out|alteration|renovation|remodel|suite|floor)\b/i],
  ["New buildings and site work", /\b(new (construction|building)|ground-?up|shell|addition|site ?work|grading|foundation|erect)\b/i],
];
/** A plain category from a record's own title. Only the category leaves this function, never the title. */
export function projectCategory(title: unknown): string {
  const t = String(title ?? "");
  return CATEGORIES.find(([, re]) => re.test(t))?.[0] ?? "Other commercial work";
}

const BANDS: readonly [string, number][] = [["Under $250,000", 250_000], ["$250,000 to $1 million", 1_000_000], ["$1 million to $5 million", 5_000_000], ["$5 million and up", Infinity]];
export function valueBand(value: unknown): string | null {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return BANDS.find(([, top]) => n < top)?.[0] ?? null;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2026-12-17" → "December 2026". */
export function monthLabel(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})/.exec(String(iso ?? ""));
  return m && MONTHS[Number(m[2]) - 1] ? `${MONTHS[Number(m[2]) - 1]} ${m[1]}` : "";
}

export type Builder = { slug: string; key: string; name: string; projects: number; latest: string | null; markets: { market: string; projects: number }[]; towns: string[]; spellings: string[] };
export type Tally = { label: string; n: number };
export type BuilderPage = { name: string; slug: string; projects: number; latest: string; markets: { market: string; projects: number }[]; towns: string[]; categories: Tally[]; sizes: Tally[]; months: Tally[]; plans: number; permits: number; topMarket: string | null } | null;

export const builderTitle = (name: string): string => `${name}: Private Commercial Projects and Permits | Contrax`;
export function builderDescription(p: NonNullable<BuilderPage>): string {
  const where = p.markets.length ? p.markets.slice(0, 3).map((m) => m.market).join(", ") : p.towns.slice(0, 3).join(", ");
  return `${p.name} is named as contractor on ${p.projects} private commercial projects filed in the last 12 months${where ? ` in ${where}` : ""}, from public permit records. See the kinds of work, sizes and filing months.`;
}
export const BUILDER_LOCKED_LINE = "Which projects, the street addresses, the owners and the phone numbers are on the paid list.";
export const BUILDER_SOURCE_LINE = "These counts come from public permit and planning records, and cover every record that carries this name; two different companies can share a name. Contrax does not rate, review or endorse any company. If something on this page is wrong, write to contrax.companyllc@gmail.com and we will correct it.";

export function builderSitemapXml(slugs: readonly string[], origin = "https://www.contrax.company"): string {
  const urls = [...new Set(slugs)].filter(builderSlugOk).map((s) => `  <url>\n    <loc>${origin}${builderPath(s)}</loc>\n    <changefreq>weekly</changefreq>\n  </url>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}
