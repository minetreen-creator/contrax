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
export type MarketPageData = { market: string; slug: string; counts: MarketCounts; cards: MarketCard[] } | null;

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
export const marketPassCta = (market: string): string => `Or see the full ${marketLabel(market)} list for 14 days: $19 (comes off your first month if you stay)`;
export const marketPassHref = (market: string): string => `/pricing?market=${encodeURIComponent(market)}&source=market_page_pass#pass`;
export const MARKET_PASS_NOTE = "One time, one market. The $19 comes off your first month if you move to a monthly plan within the 14 days.";

/**
 * A contractor's public comment on the Kansas City Facebook post, quoted with his yes (owner
 * 2026-12-22: "we can quote that" / "He said yes"). He is not a customer, so it is labelled as a
 * comment, not a review, and carries no name. Only his first sentence is used: the rest spoke of
 * knowing who runs each job, which the Kansas City list does not give.
 */
/** Owner 2026-12-22 (his own words, cleaned up; "yes"): why the list is worth paying for. Homepage hero and above the $19 button. */
export const CITY_HALL_LINE = "You could go to city hall and dig through thousands of permits yourself. Or pay $19 and see the ones that matter in your city today.";
export const CONTRACTOR_COMMENT = { text: "That's powerful data.", by: "A contractor, commenting on our Kansas City list on Facebook" } as const;
