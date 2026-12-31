/**
 * Public pages for each market the Private Projects List sells (owner 2026-12-20, pasted plan:
 * "10-Market SEO Page Structure"). One indexable page per market with live counts and a few
 * described projects. No freebies holds: a card carries only the kind of work, the size, the cost,
 * the place and the date. It never carries an address, an owner, a contractor, an architect, a
 * phone number or free text. Pure and client-safe.
 */
import { PRIVATE_MARKETS, marketLabel } from "./private-list";
import { MARKET_SOURCES } from "./private-delivery";
import { SAMPLE_SOURCES, aboutCost, sampleCard, type LiveSampleRow } from "./private-samples";

/** Owner 2026-12-26: the Henderson market became the Las Vegas market. Its page moved to /projects/las-vegas; the old address still opens it. */
const MARKET_SLUGS: Record<string, string> = { "Henderson, NV": "las-vegas", "New Orleans": "louisiana" };
const MARKET_OLD_SLUGS: Record<string, string> = { "henderson-nv": "las-vegas", "new-orleans": "louisiana" };
export const marketSlug = (market: string): string => MARKET_SLUGS[market] ?? market.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const MARKET_PAGES: readonly { market: string; slug: string; sources: readonly string[] }[] = PRIVATE_MARKETS.map((m) => ({ market: m, slug: marketSlug(m), sources: MARKET_SOURCES[m] ?? [] }));
export const marketFromSlug = (slug: string) => { const want = String(slug || "").toLowerCase(); return MARKET_PAGES.find((p) => p.slug === (MARKET_OLD_SLUGS[want] ?? want)) ?? null; };
export const marketPath = (market: string): string => `/projects/${marketSlug(market)}`;

/** Worded the way people search ("construction projects in Dallas"), place right after the phrase (2026-12-25). */
export const marketTitle = (market: string): string => `Construction Projects in ${marketLabel(market)}: Commercial Permits & Private Jobs | Contrax`;
export const marketHeading = (market: string): string => `Private Construction Projects & Commercial Permits in ${marketLabel(market)}`;
/**
 * Markets whose public filings name no contractor, owner or architect at all (owner 2026-12-22:
 * "Update the Kansas City page copy immediately so it doesn't promise contractor or owner names it
 * doesn't have"). Charlotte joined 2026-12-26: its land development plans carry a project name, an
 * address and a status and no company, and the page promised owner, contractor and architect. Their pages say what the buyer gets and say plainly that names are not in the record.
 */
export const MARKETS_WITHOUT_NAMES: readonly string[] = ["Kansas City", "Tucson", "Charlotte"];
export const marketHasNames = (market: string): boolean => !MARKETS_WITHOUT_NAMES.includes(market);
export const marketNoNamesNote = (market: string): string =>
  `${market} city filings do not publish contractor or owner names. The paid list gives each project's street address, project name, work description and filing status.`;
export const MARKET_LOCKED_FIELDS = "Address, owner, contractor, architect and phone";
/**
 * Markets whose record names the owner but never a contractor, architect or phone (owner 2026-12-22,
 * "fix henderson wording"). Their pages promise the address and the owner, nothing more.
 */
export const MARKETS_OWNER_ONLY: readonly string[] = [];
export const marketOwnerOnly = (market: string): boolean => MARKETS_OWNER_ONLY.includes(market);
export const MARKET_LOCKED_FIELDS_OWNER_ONLY = "Address and owner";
/** Owner 2026-12-22: San Jose's record names the contractor and nothing else (no owner, architect or phone), so its pages promise only that. */
export const MARKETS_CONTRACTOR_ONLY: readonly string[] = ["San Jose"];
export const marketContractorOnly = (market: string): boolean => MARKETS_CONTRACTOR_ONLY.includes(market);
export const MARKET_LOCKED_FIELDS_CONTRACTOR_ONLY = "Address and contractor";
export const marketLockedFields = (market: string): string => (!marketHasNames(market) ? MARKET_LOCKED_FIELDS_NO_NAMES : marketOwnerOnly(market) ? MARKET_LOCKED_FIELDS_OWNER_ONLY : marketContractorOnly(market) ? MARKET_LOCKED_FIELDS_CONTRACTOR_ONLY : MARKET_LOCKED_FIELDS);
export const marketOwnerOnlyNote = (market: string): string =>
  `${market.replace(/, [A-Z]{2}$/, "")} city filings name the owner on most projects, but not the contractor, and give no dollar value. The paid list gives each project's street address, owner where the record names one, work description and filing status.`;
export const MARKET_LOCKED_FIELDS_NO_NAMES = "Street address, project name and filing status";
export const marketDescription = (market: string, total: number): string =>
  `${total > 0 ? `${total.toLocaleString("en-US")} private construction projects` : "Private construction projects"} in ${marketLabel(market)} from public permit and planning records: offices, retail, apartments, warehouses and medical buildings. ${marketOwnerOnly(market) ? "The full list with street addresses, owners where the record names them, work descriptions and filing status comes by email every Monday, from $49 a month. The city's filings do not name the contractor." : marketContractorOnly(market) ? "The full list with street addresses, and the contractor where the record names one, comes by email every Monday, from $49 a month." : marketHasNames(market) ? "The full list with names and phone numbers comes by email every Monday, from $49 a month." : `The full list with street addresses, project names, work descriptions and filing status comes by email every Monday, from $49 a month. ${market} city filings do not publish contractor or owner names.`}`;

export type MarketCounts = { total: number; early: number; filed: number; contractor: number; designer: number; owner: number; month: number };
export type MarketCard = { what: string; where: string; when: string; path?: string };
/**
 * A full record, shown open (owner 2026-12-28, "do both", after a review: a stranger cannot judge the list
 * from masked cards alone). Two per market, a few weeks old, so the page shows what a buyer really gets
 * without handing over the current list. No phone, no free-text title, and a name is shown only when it
 * reads as a company.
 */
export type MarketShown = { what: string; where: string; when: string; stage: string; address: string; cost: string; size: string; owner: string; contractor: string; designer: string };
/** How far ahead of the work the public record runs in this market: middle gaps in days, each with how many projects it was measured on. */
export type MarketLead = { permitDays: number; permitN: number; startDays: number; startN: number };
export type MarketPageData = { market: string; slug: string; counts: MarketCounts; cards: MarketCard[]; shown?: MarketShown[]; lead?: MarketLead } | null;
export const MARKET_LEAD_MIN_PROJECTS = 50;
export const MARKET_LEAD_MIN_DAYS = 30;
/**
 * The lead-time sentences (owner 2026-12-28, "yes"). They describe dates on the public record, never the
 * day Contrax first showed a project, and each appears only when it was measured on enough projects and
 * the gap is worth a buyer's attention. The start date is the owner's own estimate, so it is "scheduled".
 */
export function marketLeadLine(market: string, lead: MarketLead | null | undefined): string {
  if (!lead) return "";
  const place = marketLabel(market);
  const out: string[] = [];
  if (lead.startN >= MARKET_LEAD_MIN_PROJECTS && lead.startDays >= MARKET_LEAD_MIN_DAYS) out.push(`State-registered ${place} projects are on record about ${Math.round(lead.startDays)} days before work is scheduled to start (the middle figure across ${lead.startN.toLocaleString("en-US")} projects, from the owner's own start date).`);
  if (lead.permitN >= MARKET_LEAD_MIN_PROJECTS && lead.permitDays >= MARKET_LEAD_MIN_DAYS) out.push(`A ${place} permit is typically filed about ${Math.round(lead.permitDays)} days before it is issued (the middle figure across ${lead.permitN.toLocaleString("en-US")} permits), and the list shows it when it is filed.`);
  return out.join(" ");
}
export const MARKET_SHOWN_COUNT = 2;
export const MARKET_SHOWN_MIN_AGE_DAYS = 21;
export const marketShownHeading = (market: string, n: number): string => `${n === 1 ? "One full record" : "Two full records"} from the ${marketLabel(market)} list, nothing hidden`;
export const MARKET_SHOWN_NOTE = "These are real records from a few weeks back, shown the way every record arrives. Where a line says the record does not name one, that is what the public filing gives, and the same is true on the full list.";
export const SHOWN_NOT_NAMED = "Not named on the record";
/** A stored address as the open record shows it: a nine-digit zip run onto the end is cut to five. */
export const shownAddress = (v: string): string => v.trim().replace(/,?\s*(\d{5})-?\d{4}$/, ", $1").replace(/\s+/g, " ");
const COMPANY = /\b(llc|l\.l\.c|inc|incorporated|corp|corporation|co|company|lp|llp|ltd|pllc|pc|group|partners|partnership|properties|property|holdings|trust|builders|building|construction|constructors|contractors|contracting|associates|development|developers|realty|bank|church|hospital|health|university|college|homes|enterprises|investments|services|architects|architecture|engineering|engineers|design|studio|ventures|capital|management|restaurants|stores|foods|hotels|apartments|center|centre|association|foundation|ministries|electric|mechanical|plumbing|roofing|systems|solutions|industries|logistics|storage|motors|clinic|medical|dental|school|academy|club|market|usa|america)\b/i;
/** A stored name as the open record shows it: the name when it reads as a company, else the plain "not named" line. A name that could be a person's is never shown. */
export const shownName = (v: string | null | undefined): string => { const t = (v ?? "").trim().replace(/[\s,;.]+$/, (m) => (/\.$/.test(m) && /\b(inc|co|corp|ltd|l\.l\.c|l\.p)\.$/i.test((v ?? "").trim()) ? "." : "")); return t && COMPANY.test(t) && t.length <= 80 ? t : SHOWN_NOT_NAMED; };

/**
 * What this market's list is good for, in plain words, from its own counts (owner 2026-12-28, "do both":
 * say what each market is strong and weak at, so the right buyer picks it and nobody is surprised).
 */
export function marketFitLine(market: string, c: MarketCounts): string {
  if (!c.total) return "";
  const place = marketLabel(market);
  const share = (n: number) => n / c.total;
  const n = (v: number) => v.toLocaleString("en-US");
  const parts: string[] = [];
  if (share(c.contractor) >= 0.4) parts.push(`A contractor is named on ${n(c.contractor)} of the ${n(c.total)} ${place} projects, so this list suits trades looking for a builder to call.`);
  else if (share(c.contractor) < 0.1 && share(c.owner) + share(c.designer) >= 0.3) parts.push(`Most ${place} projects are on record before a builder is picked: ${n(c.owner)} name the owner, ${n(c.designer)} name the architect or engineer and ${n(c.contractor)} name a contractor. That suits general contractors and early trades such as site work, concrete and steel more than finish trades.`);
  else if (share(c.contractor) + share(c.owner) + share(c.designer) < 0.1) parts.push(`These ${place} records name almost no companies. The list tells you where the work is and how big it is, and you find out who is running it.`);
  else parts.push(`Of the ${n(c.total)} ${place} projects, ${n(c.contractor)} name a contractor and ${n(c.owner)} name the owner. The rest give the address and the work with no company attached.`);
  if (c.month < 10) parts.push(`This is a thin market right now: ${n(c.month)} project${c.month === 1 ? " was" : "s were"} filed in the last 30 days.`);
  else if (share(c.early) >= 0.5) parts.push("More than half are early plans and rezonings, months ahead of a permit.");
  return parts.join(" ");
}
export const MARKET_FIT_HEADING = "What this list is good for";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const day = (iso: string | null): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}` : "";
};

/** Kansas City's work classes, in plain words. Anything else shows no card. */
const KANSAS_CITY_WORK: Record<string, string> = {
  new: "new building", addition: "addition", "addition with change of occupancy": "addition", "site improvement": "site work",
  "grading only": "grading", renovation: "renovation", "change of occupancy": "renovation",
};

/**
 * One described project. Sources whose stored title starts with a plain category (the homepage's
 * list) show that category; every other source shows a generic kind, because its title is free text
 * that can name a business.
 */
export function marketCard(r: LiveSampleRow & { kind?: string | null }): MarketCard | null {
  const when = r.applied ? `Filed ${day(r.applied)}` : r.issued ? `Permit issued ${day(r.issued)}` : "";
  if (!when) return null;
  if (SAMPLE_SOURCES.some((s) => s.source === r.source)) {
    const card = sampleCard(r);
    // Pools, fences, signs and accessory structures undersell the list (seen on the live Orlando page, 2026-12-20).
    if (card && /^(pool|accessory|fence|sign|shed|deck|tent|awning|solar)\b/i.test(card.what)) return null;
    return card ? { what: card.what, where: r.locality, when } : null;
  }
  const sqft = Number(r.sqft) > 0 ? `${Math.round(Number(r.sqft)).toLocaleString("en-US")} sq ft` : "";
  const what = ["Commercial project", aboutCost(r.value), sqft].filter(Boolean).join(", ");
  // A source that gives no cost or size (Charlotte's city plans) still shows what kind of record it is and when it was filed.
  // Kansas City's file gives no cost or size, but its stored title carries the city's own work class, a plain category (owner 2026-12-22, "yes" to project pages by type of work).
  if (what === "Commercial project" && r.source === "kansas_city_mo_permits") {
    const kind = KANSAS_CITY_WORK[String(r.title ?? "").split(" · ")[1]?.trim().toLowerCase() ?? ""];
    return kind ? { what: `Commercial building permit, ${kind}`, where: r.locality, when } : null;
  }
  // Henderson's layer gives no cost or size either; its stored title starts with the city's work class.
  if (what === "Commercial project" && r.source === "henderson_nv_permits") {
    const kind = /^Commercial (remodel|tenant improvement|addition|shell|new[a-z ]*)\b/i.exec(String(r.title ?? ""))?.[1]?.toLowerCase();
    return kind ? { what: `Commercial building permit, ${kind.startsWith("new") ? "new building" : kind}`, where: r.locality, when } : null;
  }
  if (what === "Commercial project") return r.kind === "plan" ? { what: r.source === "birmingham_al_plans" ? "Commercial project, planned or under construction" : "Commercial development plan in city review", where: r.locality, when: r.source === "birmingham_al_plans" ? when.replace(/^Filed/, "Added") : when } : null;
  return { what, where: r.locality, when };
}

/** The words every card shows where the paid details would be. */
export const MARKET_LOCKED = "Subscriber access";
export const marketCta = (market: string, total: number): string =>
  `Get ${total > 0 ? `all ${total.toLocaleString("en-US")} ` : ""}${marketLabel(market)} projects every Monday: $49 a month, month to month`;

/** The city page's second button (owner 2026-12-22, "yes for the button"): the $19 14-Day Pass, with this market already picked on the plans page. */
export const marketPassCta = (market: string): string => `Or see the full ${marketLabel(market)} list for 14 days: $19 ($19 credit toward a monthly plan)`;
export const marketPassHref = (market: string): string => `/pricing?market=${encodeURIComponent(market)}&source=market_page_pass#pass`;
export const MARKET_PASS_NOTE = "One time, one market. Use your pass-email upgrade link within 14 days for $19 off your first monthly payment; otherwise the same-email credit applies to the next renewal.";

/**
 * A contractor's public comment on the Kansas City Facebook post, quoted with his yes (owner
 * 2026-12-22: "we can quote that" / "He said yes"). He is not a customer, so it is labelled as a
 * comment, not a review, and carries no name. Only his first sentence is used: the rest spoke of
 * knowing who runs each job, which the Kansas City list does not give.
 */
/** Owner 2026-12-22 (his own words, cleaned up; "yes"): why the list is worth paying for. Homepage hero and above the $19 button. */
export const CITY_HALL_LINE = "You could go to city hall and dig through thousands of permits yourself. Or pay $19 and see the ones that matter in your city today.";
export const CONTRACTOR_COMMENT = { text: "That's powerful data.", by: "A contractor, commenting on our Kansas City list on Facebook" } as const;
