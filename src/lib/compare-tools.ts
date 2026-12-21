/**
 * Comparison pages against the big construction lead services (owner 2026-12-20: "1,2 but take out
 * cancel anytime"; "and do comparison pages too"). These replace the government-tool comparisons,
 * which belonged to the product Contrax no longer sells. The rule is unchanged: every fact about
 * another company is taken from that company's own public page, named in `source`, on the date in
 * CHECKED. Nothing is claimed about a competitor that its own page does not say, and each page says
 * plainly when the other service is the better buy. PURE data.
 */
export const CHECKED = "December 20, 2026";

export interface CompareTool {
  slug: string;
  name: string;
  /** What it is, in one line, in neutral words. */
  what: string;
  /** Facts from the company's own page. */
  facts: { label: string; value: string }[];
  source: { label: string; url: string };
  /** When that tool is the better choice. */
  betterWhen: string;
}

export const COMPARE_TOOLS: readonly CompareTool[] = [
  {
    slug: "constructconnect",
    name: "ConstructConnect",
    what: "A preconstruction platform that pairs public and private project data with takeoff, estimating and bid management tools.",
    facts: [
      { label: "What it combines", value: "Project leads, takeoff, estimating, bid management and analytics" },
      { label: "Who uses it", value: "Over 100,000 construction professionals, by its own count" },
      { label: "Company contacts", value: "575,000+ construction companies" },
      { label: "Price", value: "Not shown on its comparison page; you take a tour or get started through its site" },
    ],
    source: { label: "ConstructConnect's own comparison page", url: "https://www.constructconnect.com/en/dodge-construction-network-alternative" },
    betterWhen: "you want takeoff, estimating and bid management in the same software as your leads, and you have the staff to use them every day.",
  },
  {
    slug: "dodge-construction-network",
    name: "Dodge Construction Network",
    what: "A commercial construction project database with a subcontractor network, market intelligence and forecasting.",
    facts: [
      { label: "Projects", value: "10,000 added or updated daily, across every stage of a project" },
      { label: "Firms", value: "677K+ firms with project details" },
      { label: "Bid invitations", value: "99M+ sent a year through its network" },
      { label: "Price", value: "Not published; you request a demo" },
    ],
    source: { label: "Dodge Construction Network for subcontractors", url: "https://www.construction.com/subcontractors/" },
    betterWhen: "you work across the whole country, want invitations to bid from general contractors in its network, or need market forecasts.",
  },
  {
    slug: "planhub",
    name: "PlanHub",
    what: "A preconstruction platform where general contractors post projects and subcontractors and suppliers find them and bid.",
    facts: [
      { label: "For general contractors", value: "Free to post projects; paid plans from $1,399 for advanced features" },
      { label: "Price range it gives", value: "$1,999 to $4,369 a year, from its own pricing data" },
      { label: "For subs and suppliers", value: "Two-week free trial; paid plans depend on mileage radius or market reach" },
    ],
    source: { label: "PlanHub's own comparison page", url: "https://planhub.com/?p=32618" },
    betterWhen: "you want invitations to bid on projects general contractors have posted, with the plans attached and bidding done in one dashboard.",
  },
];

export const COMPARE_BY_SLUG: Readonly<Record<string, CompareTool>> = Object.fromEntries(COMPARE_TOOLS.map((t) => [t.slug, t]));

/** What Contrax offers beside any of them. The prices are the site's own. */
export const CONTRAX_SIDE: { label: string; value: string }[] = [
  { label: "What you get", value: "A list of private construction projects in your market, by email every Monday" },
  { label: "Where it comes from", value: "Building permits, site plans and planning records, read every day" },
  { label: "What each project shows", value: "What is being built, where, where it stands, and the owner, contractor and phone number wherever the record gives them" },
  { label: "Price", value: "$49 a month for one market, $129 for up to four, $249 for every market. Published, no sales call" },
  { label: "Contract", value: "Month to month. No annual contract, no demo and no sales call. Yearly plans get an email two weeks before they renew" },
  { label: "Where", value: "Coast to coast: the East Coast from Virginia to Boston and Florida, plus Seattle, San Francisco, Los Angeles and San Diego" },
];

/**
 * The plain case for Contrax on every comparison page (owner 2026-12-20, pasted block). Only our
 * own facts. PlanHub's yearly range is quoted on PlanHub's own page only, since it is PlanHub's figure.
 */
export const CONTRAX_REASONS: { head: string; text: string }[] = [
  { head: "Month to month, no annual contract", text: "$49 a month for one market, $129 for up to four, or $249 for All-Access. The price is on the page before you talk to anyone." },
  { head: "No sales calls or demos", text: "Pick your market and check out online. Your first list arrives by email within one business day, then every Monday." },
  { head: "Straight from public records", text: "Rezonings, site plans and commercial building permits read from city, county and state records, with the owner, contractor and architect wherever the record names them." },
];

export const compareTitle = (t: CompareTool) => `${t.name} Alternative: Private Construction Leads from $49 a Month | Contrax`;
export const compareDescription = (t: CompareTool) =>
  `${t.name} is a full platform. Contrax is a plain list: private construction projects in your market from permits and site plans, emailed every Monday, from $49 a month without an annual contract. See how they differ.`;
