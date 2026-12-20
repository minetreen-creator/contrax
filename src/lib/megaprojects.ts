/**
 * Megaprojects near you (owner 2026-10-25, "1"): the big PRIVATE plants going
 * up in the US (chip fabs, factories, pharma campuses). They aren't government
 * bids, but each one hires hundreds of local small businesses as subs and
 * suppliers, before and after it opens.
 *
 * Curated by hand: every amount, job count and contractor comes from the
 * linked source (the company's own announcement, a state or county economic
 * development office, or a major outlet), checked on `checked`. Nothing here
 * is estimated. A field the source doesn't give stays null and the page says
 * nothing about it.
 */
export type MegaSector = "semiconductors" | "tech" | "manufacturing" | "automotive" | "pharma" | "aerospace-defense" | "battery" | "metals" | "energy" | "food" | "entertainment" | "infrastructure" | "housing";

export interface Megaproject {
  slug: string;
  company: string;
  project: string;
  city: string;
  state: string;
  sector: MegaSector;
  /** Headline investment for this site, in dollars; null when the source doesn't give one. */
  amount: number | null;
  /** How the source frames the amount, e.g. "up to $100 billion over 20+ years". */
  amountNote: string | null;
  jobs: number | null;
  jobsNote: string | null;
  status: string;
  summary: string;
  generalContractor: { name: string; url: string | null } | null;
  /** Where local suppliers and subs can register or learn how to bid. */
  supplierUrl: { label: string; url: string } | null;
  source: { name: string; url: string };
  checked: string;
  /** Set on the copy a free visitor gets (lockMegaproject): who is building it and where to sign up are for members. */
  accessLocked?: boolean;
  /** On a locked copy: whether the source names a general contractor. */
  contractorNamed?: boolean;
  /** On a locked copy: whether there is a supplier or subcontractor sign-up link. */
  signupLinked?: boolean;
}

export const MEGA_SECTORS: Record<MegaSector, { label: string; icon: string }> = {
  semiconductors: { label: "Semiconductors", icon: "💾" },
  tech: { label: "Tech", icon: "🖥️" },
  manufacturing: { label: "Manufacturing", icon: "🏭" },
  automotive: { label: "Automotive", icon: "🚗" },
  pharma: { label: "Pharmaceuticals", icon: "💊" },
  "aerospace-defense": { label: "Aerospace & defense", icon: "🚀" },
  battery: { label: "Batteries", icon: "🔋" },
  metals: { label: "Steel & metals", icon: "🏗️" },
  energy: { label: "Energy", icon: "☀️" },
  food: { label: "Food & beverage", icon: "🥤" },
  entertainment: { label: "Entertainment venues", icon: "🎤" },
  infrastructure: { label: "Highways & infrastructure", icon: "🛣️" },
  housing: { label: "Housing & mixed-use", icon: "🏘️" },
};

/** The kinds of local work a site like this typically buys (general guidance, not a promise from the company). */
export const LOCAL_WORK = [
  "Site work, paving and concrete",
  "Electrical, HVAC and plumbing",
  "Trucking, hauling and equipment rental",
  "Security guards",
  "Janitorial and industrial cleaning",
  "Landscaping and snow removal",
  "Fencing, signage and maintenance",
  "Catering, staffing and office supply",
];

/**
 * The list itself lives in src/data/megaprojects.json and is read on the server only
 * (megaprojects-pages.ts). Edit that file to add a project; megaprojects.test.ts checks every entry.
 * It is no longer a public file (owner 2026-12-04, "yes"): the general contractor and the sign-up
 * link are what a member pays for, so they must not be downloadable by everyone.
 */

/** Where a free visitor goes to get the member view. */
// Owner 2026-12-20 ("2,3,4,5"): megaprojects are the free front door to the Private Projects List. The
// Starter plan is closed, so the link goes to the list. The builder name and sign-up link stay members-only.
export const MEGA_UNLOCK_HREF = "/private-projects?from=megaprojects";
export const MEGA_LOCKED_LINE = "Who is building it and where to sign up as a subcontractor or supplier come with the Private Projects List, in your Monday email.";

/**
 * The copy a visitor without a paid plan gets (owner 2026-12-04: the project, the money and the
 * place stay public; the general contractor and the sign-up link are the paid part). The
 * contractor's name is also taken out of the summary and status, where some entries repeat it.
 * The news source stays: these facts come from public reporting and the page says so. PURE.
 */
export function lockMegaproject(p: Megaproject): Megaproject {
  const name = p.generalContractor?.name?.trim() ?? "";
  const hide = (t: string | null): string | null => {
    if (!t || !name) return t;
    return t.split(name).join("the general contractor");
  };
  // In the summary a sentence that names the contractor usually names its partners too ("AnderCorp
  // and Davis Brothers are building it"), so the whole sentence goes, not only the one name.
  const summary = name
    ? p.summary.split(/(?<=[.!?])\s+(?=[A-Z0-9"])/).filter((sentence) => !sentence.includes(name)).join(" ").trim()
    : p.summary;
  return {
    ...p,
    summary: summary || `${p.company}'s ${p.project.toLowerCase()} in ${p.city}, ${p.state}.`,
    status: hide(p.status) ?? p.status,
    amountNote: hide(p.amountNote),
    jobsNote: hide(p.jobsNote),
    generalContractor: null,
    supplierUrl: null,
    accessLocked: true,
    contractorNamed: !!p.generalContractor,
    signupLinked: !!p.supplierUrl,
  };
}

/** $1.5 billion, $600 million, $225 million. */
export function megaMoney(n: number | null): string | null {
  if (n == null || !Number.isFinite(n) || n <= 0) return null;
  if (n >= 1e9) return `$${trimZero(n / 1e9)} billion`;
  if (n >= 1e6) return `$${trimZero(n / 1e6)} million`;
  return `$${Math.round(n).toLocaleString("en-US")}`;
}

function trimZero(x: number): string {
  return (Math.round(x * 10) / 10).toString();
}

/** Biggest first; projects without an amount after, by company. */
export function sortMegaprojects(list: readonly Megaproject[]): Megaproject[] {
  return [...list].sort((a, b) => (b.amount ?? -1) - (a.amount ?? -1) || a.company.localeCompare(b.company));
}

export function megaStateCounts(list: readonly Megaproject[]): { code: string; count: number }[] {
  const m = new Map<string, number>();
  for (const p of list) m.set(p.state, (m.get(p.state) ?? 0) + 1);
  return [...m].map(([code, count]) => ({ code, count })).sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
}

export function megaTotals(list: readonly Megaproject[]): { projects: number; amount: number; jobs: number } {
  return {
    projects: list.length,
    amount: list.reduce((s, p) => s + (p.amount ?? 0), 0),
    jobs: list.reduce((s, p) => s + (p.jobs ?? 0), 0),
  };
}

/**
 * Homepage highlight (owner 2026-11-07: "we need to highlight megaprojects on the main page"):
 * the most recently checked projects first, then the biggest. PURE.
 */
export function featuredMegaprojects(list: readonly Megaproject[], n = 4): Megaproject[] {
  return [...list].sort((a, b) => b.checked.localeCompare(a.checked) || (b.amount ?? -1) - (a.amount ?? -1)).slice(0, n);
}

export function megaprojectsIn(list: readonly Megaproject[], state: string): Megaproject[] {
  const st = state.toUpperCase();
  return sortMegaprojects(list.filter((p) => p.state === st));
}

// ── Indexable pages (owner 2026-11-08: "each project and state … a clean, server-rendered,
// indexable landing page", not a list that only appears after the browser loads it) ──

const NAME_SLUG = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** "/megaprojects/micron-clay-ny". PURE. */
export function megaprojectHref(p: { slug: string }): string {
  return `/megaprojects/${p.slug}`;
}

/** "/megaprojects-in/new-york" for a state code, or null for an unknown code. PURE. */
export function megaStateHref(code: string, names: Record<string, string>): string | null {
  const name = names[String(code).toUpperCase()];
  return name ? `/megaprojects-in/${NAME_SLUG(name)}` : null;
}

/** The state code for a "/megaprojects-in/{slug}" slug, or null. PURE. */
export function megaStateFromSlug(slug: string, names: Record<string, string>): string | null {
  const want = String(slug ?? "").toLowerCase();
  for (const [code, name] of Object.entries(names)) if (NAME_SLUG(name) === want) return code;
  return null;
}

/** The page title a contractor searches for. PURE. */
export function megaprojectTitle(p: Pick<Megaproject, "company" | "project" | "city" | "state">): string {
  return `Subcontracting opportunities: ${p.company} ${p.project} in ${p.city}, ${p.state}`;
}

/** One-sentence page description from the sourced facts only. PURE. */
export function megaprojectDescription(p: Megaproject, stateName: string): string {
  const money = megaMoney(p.amount);
  const gc = p.generalContractor ? ` General contractor: ${p.generalContractor.name}.` : "";
  return `${p.company}'s ${money ? `${money} ` : ""}${p.project.toLowerCase()} in ${p.city}, ${stateName}: status, who's building it, and how local subcontractors and suppliers get on the list.${gc}`.slice(0, 300);
}
