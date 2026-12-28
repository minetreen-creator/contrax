/**
 * One public page per stored project (owner 2026-12-21, a page layout and a note he passed along:
 * "every commercial rezoning, site plan, and permit should have its own clean, Google-indexable summary
 * page"). No freebies holds exactly as on the market pages: a page carries the kind of work, the rounded
 * cost, the size, the place, the stage and the date. It never carries an address, an owner, a contractor,
 * an architect, a phone number or the record's free text, and the page's address is built from a short
 * fingerprint, never from the permit number. Pure and client-safe.
 */
import { marketCard, marketPath, marketHasNames, marketNoNamesNote, marketOwnerOnly, marketOwnerOnlyNote, marketContractorOnly } from "./market-pages";
import { aboutCost, type LiveSampleRow } from "./private-samples";

export type ProjectRow = LiveSampleRow & { kind?: string | null; key: string };
export type ProjectLink = { what: string; when: string; path: string };
export type ProjectPageData = {
  market: string; marketSlug: string; total: number; path: string;
  what: string; where: string; when: string; stage: string; status: string; cost: string; size: string;
  /** Where the project sits in PROJECT_STEPS (0 early plan, 1 permit filed, 2 permit issued), and how many projects its market saw in the last 30 days. */
  step: number; month: number;
  more: ProjectLink[];
  /** Dates and stages only (owner 2026-12-28, "what changed"); never a name. */
  history?: { what: string; when: string }[];
  /** The ten-character key in the page's address, for the watch box. */
  key?: string;
} | null;

/** The fingerprint is ten letters and digits, a to f and 0 to 9. */
export const projectKeyOk = (key: string): boolean => /^[0-9a-f]{10}$/.test(key);
export const keyFromSlug = (slug: string): string | null => /(?:^|-)([0-9a-f]{10})$/.exec(String(slug || "").toLowerCase())?.[1] ?? null;
export function projectSlug(what: string, key: string): string {
  const words = what.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");
  return `${words || "project"}-${key}`;
}
export const projectPath = (market: string, slug: string): string => `${marketPath(market)}/${slug}`;

/** How many other projects in the same market each project page links to. */
export const PROJECT_MORE = 12;
export const PROJECT_STAGE_EARLY = "Early plan, before a builder is picked";
export function projectStage(r: { kind?: string | null; issued: string | null }): string {
  return r.kind === "plan" ? PROJECT_STAGE_EARLY : r.issued ? "Permit issued" : "Permit filed";
}

/** The link to one project's page, or null when the row cannot be described without its free text. */
export function projectLink(market: string, r: ProjectRow): ProjectLink | null {
  const card = projectKeyOk(r.key) ? marketCard(r) : null;
  return card ? { what: card.what, when: card.when, path: projectPath(market, projectSlug(card.what, r.key)) } : null;
}

/**
 * The life of a private project as the public record shows it, and when each kind of trade is usually
 * bought (owner 2026-12-25, from a review: a single permit record looks thin on its own, so the page
 * says where the project sits and what its market is doing). No dates are promised: the record shows
 * what has happened, never what will.
 */
export const PROJECT_STEPS: readonly { name: string; buys: string }[] = [
  { name: "Early plan or rezoning", buys: "No builder is usually picked yet. Site work, concrete and steel are priced first." },
  { name: "Permit filed", buys: "A contractor is often named. Mechanical, electrical and plumbing are usually bought around now." },
  { name: "Permit issued", buys: "The job is cleared to start. Finish trades such as drywall, paint, flooring and cleaning are still ahead." },
];
export const projectStep = (r: { kind?: string | null; issued: string | null }): number => (r.kind === "plan" ? 0 : r.issued ? 2 : 1);

export function projectPage(market: string, marketSlug: string, total: number, r: ProjectRow, others: ProjectRow[], month = 0): ProjectPageData {
  const card = projectKeyOk(r.key) ? marketCard(r) : null;
  if (!card) return null;
  const links = others.filter((o) => o.key !== r.key).map((o) => projectLink(market, o)).filter((x): x is ProjectLink => x != null)
    .filter((x, i, all) => all.findIndex((y) => y.what === x.what && y.when === x.when) === i);
  // Start at a different place for each page, so the pages between them link to more than the same five.
  // Twelve, not five (2026-12-25, after reading how the largest lead service links its project pages
  // to about fifteen neighbours each): more ways for a reader and a crawler to reach the next project.
  const start = links.length > PROJECT_MORE ? parseInt(r.key.slice(0, 6), 16) % links.length : 0;
  const more = [...links.slice(start), ...links.slice(0, start)].slice(0, PROJECT_MORE);
  const status = (r.status ?? "").trim();
  return {
    market, marketSlug, total, path: projectPath(market, projectSlug(card.what, r.key)),
    what: card.what, where: card.where, when: card.when, stage: projectStage(r), step: projectStep(r), month,
    status: status && status.length <= 30 && !/\d{3,}/.test(status) ? status : "",
    cost: aboutCost(r.value) || "Not listed on the filing",
    size: Number(r.sqft) > 0 ? `${Math.round(Number(r.sqft)).toLocaleString("en-US")} sq ft` : "Not listed on the filing",
    more,
  };
}

export const PROJECT_LOCKED: readonly string[] = ["General contractor or builder", "Owner or developer", "Architect or engineer", "Street address", "Phone number, where the record lists one"];
export const projectTitle = (what: string, where: string): string => `${what.split(",")[0]} in ${where} | Contrax Private Projects`;
/** The same box for a market whose filings name no companies (MARKETS_WITHOUT_NAMES). */
export const PROJECT_LOCKED_NO_NAMES: readonly string[] = ["Street address", "Project name", "Work description", "Filing status"];
export const PROJECT_LOCKED_OWNER_ONLY: readonly string[] = ["Street address", "Owner, where the record names one", "Work description", "Filing status"];
export const PROJECT_LOCKED_CONTRACTOR_ONLY: readonly string[] = ["Street address", "Contractor, where the record names one", "Type of work", "Permit value and size"];
export const projectLocked = (market: string): readonly string[] => (!marketHasNames(market) ? PROJECT_LOCKED_NO_NAMES : marketOwnerOnly(market) ? PROJECT_LOCKED_OWNER_ONLY : marketContractorOnly(market) ? PROJECT_LOCKED_CONTRACTOR_ONLY : PROJECT_LOCKED);
export const projectLockedHeading = (market: string): string => (marketOwnerOnly(market) ? "Who owns this project?" : marketHasNames(market) ? "Who is running this job?" : "Where is this job?");
export const projectLockedNote = (market: string): string =>
  marketOwnerOnly(market) ? `${marketOwnerOnlyNote(market)} Subscribers see it for every project on the ${market} list.` : marketHasNames(market) ? `Where the public record names them, subscribers see it, along with every other project on the ${market} list.` : `${marketNoNamesNote(market)} Subscribers see it for every project on the ${market} list.`;
export const projectDescription = (what: string, where: string, when: string, market: string): string =>
  `${what} in ${where}. ${when}. From public permit and planning records. ${marketOwnerOnly(market) ? "The street address and the owner, where the record names one, are" : marketHasNames(market) ? "The address and the companies behind it are" : "The street address and project name are"} on the ${market} list, from $49 a month.`;
export const projectCta = (market: string): string => `Unlock the ${market} list: $49 a month`;
/** Owner 2026-12-27 ("yes"): the project page leads with the $19 pass, said as what it does for the project on screen. It promises only what the list holds: no bid documents, no contact people. */
export const projectPassCta = (market: string): string => `Unlock this project: the full ${market} list for 14 days, $19 (comes off your first month if you stay)`;
export const projectMonthlyLine = (market: string): string => `Or get the ${market} list every Monday: $49 a month`;

/** How many project links one page of a market's full list shows. */
export const MARKET_LIST_SIZE = 100;
export type MarketProjectList = { links: ProjectLink[]; page: number; pages: number };
export const marketListPath = (market: string, page: number): string => (page > 1 ? `${marketPath(market)}?page=${page}` : marketPath(market));

/** /sitemap-projects.xml: every project page, one address each. PURE. */
export function projectSitemapXml(paths: readonly string[], origin = "https://www.contrax.company"): string {
  const urls = [...new Set(paths)].map((p) => `  <url>\n    <loc>${origin}${p}</loc>\n    <changefreq>weekly</changefreq>\n  </url>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}
