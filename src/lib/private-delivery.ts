/**
 * Delivery of the Private Projects List (2026-12-20): until now each list was put together by hand
 * from an export emailed to the owner. With nine markets and three plans that cannot keep the
 * promise made at checkout (first list within one business day, then every Monday), so the list is
 * built and sent by a job: src/jobs/private-list-send.ts. Pure and client-safe: which stored
 * sources make up each market, and how a list is written out.
 */
import { MY_MAP_EMAIL_LINE } from "./geocode";
import { tradeFitLine } from "./trade-fit";
import { PRIVATE_MARKETS } from "./private-list";
import { standardStage, ROLES_NOTE } from "./project-stage";

/** The readers behind each market (src/lib/private-leads.ts). A market with no source here sends nothing. */
export const MARKET_SOURCES: Record<string, readonly string[]> = {
  Virginia: ["va_deq_stormwater", "norfolk_permits", "vb_permits", "henrico_permits", "cville_permits", "va_early_plans", "va_hand_plans"],
  Maryland: ["moco_permits", "baltco_permits", "baltcity_permits"],
  "Washington, DC": ["dc_permits"],
  "New Jersey": ["nj_dca_permits"],
  "New York City": ["nyc_dob_filings"],
  Philadelphia: ["philly_permits"],
  // 2026-12-21: Durham read 177 non-residential permits and joins the Raleigh (Triangle) market.
  Raleigh: ["raleigh_permits", "cary_permits", "durham_nc_permits"],
  Miami: ["miami_permits", "miami_dade_permits"],
  Orlando: ["orlando_permits"],
  // Owner 2026-12-20 ("East Coast gaps"): Boston read 762 on its first run; Cambridge moves in with it.
  Boston: ["boston_ma_permits", "cambridge_ma_permits"],
  // Owner 2026-12-20 ("test it"): Charlotte read 300 city development plans on its first run.
  Charlotte: ["charlotte_nc_plans"],
  // Owner 2026-12-20: Birmingham, AL, read by hand each week (no permit feed there).
  Birmingham: ["birmingham_al_plans"],
  // Owner 2026-12-21 ("add the West Coast now", "add San Diego too"), after a real first read of each.
  Seattle: ["seattle_wa_permits"],
  "San Francisco": ["sf_ca_permits"],
  // Owner 2026-12-23 ("yes"): LA County (unincorporated areas and the cities the county permits for) kept 95 on its first real read (of 202 fetched; void, denied, reroofs, antennas and public work out); no owner or contractor column.
  "Los Angeles": ["la_ca_permits", "la_county_ca_permits"],
  "San Diego": ["san_diego_ca_permits"],
  // Owner 2026-12-21 ("arent we missing oregon?", "and sacramento", "lets add, WV, TN, Kentucky"), each after a real first read.
  Sacramento: ["sacramento_ca_permits"],
  "Portland, OR": ["portland_or_permits"],
  Nashville: ["nashville_tn_permits"],
  Louisville: ["louisville_ky_permits"],
  // Owner 2026-12-21 ("then Ohio"): Columbus read 288 on its first run. Cleveland read only 7 and stays an extra.
  "Columbus, OH": ["columbus_oh_permits"],
  // Owner 2026-12-21 ("cleveland oh too", "knoxville too"): Cleveland read 153 once the Commercial Building
  // category was read; Knoxville read 50 (its layer runs about three months behind).
  Cleveland: ["cleveland_oh_permits"],
  Knoxville: ["knoxville_tn_permits"],
  // Owner 2026-12-21 ("and cincinnati"): 205 on its first full read.
  Cincinnati: ["cincinnati_oh_permits"],
  // Owner 2026-12-21 ("Texas would be a big addition"): Austin read 197, Dallas 508 (Dallas names no cost or contractor).
  // Owner 2026-12-27 ("Yes"): the Texas project registry (state pages, early stage, owner and design firm) joins each Texas market by county.
  Austin: ["austin_tx_permits", "tx_tabs_austin"],
  // Owner 2026-12-23 ("we could combine Forth Worth with Dallas"): Fort Worth 340 kept on its first real read (of 577 fetched; void, withdrawn and public work out); no contractor column.
  // Owner 2026-12-26 ("do those 3"): Collin County (Plano, Frisco, McKinney, Allen) and Arlington join Dallas-Fort Worth.
  Dallas: ["dallas_tx_permits", "fort_worth_tx_permits", "collin_county_tx_permits", "arlington_tx_permits", "tx_tabs_dfw"],
  // Owner 2026-12-21: Houston read 513 from the weekly reports; Chicago ("add chicago") read 962, 946 naming the contractor.
  Houston: ["houston_tx_permits", "tx_tabs_houston"],
  Chicago: ["chicago_il_permits"],
  // Owner 2026-12-21 ("Let's add Detroit"): 209 on its first read; the city names no contractor.
  Detroit: ["detroit_mi_permits"],
  // Owner 2026-12-21 ("add atlanta"): the city read 565 on its first real read; DeKalb County (already read, 298) joins it. Neither names a contractor.
  // 2026-12-21: Gwinnett County read 309 commercial permits from its weekly reports and joins the Atlanta market.
  Atlanta: ["atlanta_ga_permits", "dekalb_ga_permits", "gwinnett_ga_permits"],
  // Owner 2026-12-21 ("maybe add Denver, CO"): 310 on its first real read, 300 naming the contractor.
  Denver: ["denver_co_permits"],
  // Owner 2026-12-21 ("Chattanooga, Tennessee"): 145 on its first full read, 116 naming the contractor. The city's file carries no cost.
  Chattanooga: ["chattanooga_tn_permits"],
  // Owner 2026-12-21 ("Let's do Phoenix next"): the city's own permit layer holds houses, so the market is the city's
  // planning applications (439), Mesa's commercial permits (89, 77 naming the contractor) and Tempe's (86).
  Phoenix: ["phoenix_az_plans", "mesa_az_permits", "tempe_az_permits"],
  // Owner 2026-12-22 ("lets add: Minneapolis, Kansas City, and Pittsburgh"): 210 on its first real read, 171 naming the contractor.
  Minneapolis: ["minneapolis_mn_permits"],
  // Same request: 302 on the first read with the refit rule (2026-12-22). The city's file carries no valuation and no contractor or owner.
  "Kansas City": ["kansas_city_mo_permits"],
  // Owner 2026-12-22 (pasted list): Tucson 140 on its first real read (value and size, no names); Henderson 109 (no valuation; owner when a company).
  Tucson: ["tucson_az_permits"],
  // Owner 2026-12-26 ("yes"): the City of Las Vegas joins this market, shown as "Las Vegas" at /projects/las-vegas; the stored market name stays "Henderson, NV".
  "Henderson, NV": ["las_vegas_nv_permits", "henderson_nv_permits"],
  // Owner 2026-12-22 (pasted list, "yes"): San Jose 265 on its first real read, 175 naming the contractor.
  "San Jose": ["san_jose_ca_permits"],
  // Owner 2026-12-22 ("we have nothing for SC", "yes"): Charleston site plans 54 plus Greenville permits 25 (20 name the contractor).
  "South Carolina": ["charleston_sc_plans", "greenville_sc_permits"],
  // Owner 2026-12-23 (pasted list, "yes"): New Orleans 137 on its first real read, 109 naming the contractor.
  // Owner 2026-12-26 ("yes"): Baton Rouge joins this market, shown as "Louisiana" at /projects/louisiana; the stored market name stays "New Orleans".
  "New Orleans": ["new_orleans_la_permits", "baton_rouge_la_permits"],
  // Owner 2026-12-26 ("yes"): Little Rock 47 on its first real read (of 70 permits), 37 naming the contractor.
  "Little Rock": ["little_rock_ar_permits"],
  // Owner 2026-12-27 ("yes" to lifting the Pittsburgh skip): the city's permits from the Western Pennsylvania Regional Data Center.
  Pittsburgh: ["pittsburgh_pa_permits"],
  // Owner 2026-12-28 ("all"): Sioux Falls moves from an All-Access extra to a market of its own, the first in South Dakota.
  "Sioux Falls": ["sioux_falls_sd_permits"],
  // Owner 2026-12-28 ("all"): the first North Dakota market, from the City of Fargo's open reports.
  Fargo: ["fargo_nd_permits"],
  // Owner 2026-12-28 ("what about Wisconsin"): the first Wisconsin market, from the City of Madison's public permit report.
  Madison: ["madison_wi_permits"],
};

/** Places read but not yet sold as a market of their own. The all-markets plan gets them. */
// Owner 2026-12-27 ("All access"): the Texas registry projects outside Houston, Dallas-Fort Worth and Austin go to All-Access only.
export const ALL_ACCESS_EXTRA: readonly string[] = ["hartford_permits", "buffalo_ny_permits", "delaware_dev_plans", "hand_read_plans", "tallahassee_fl_permits", "tx_tabs_other", "boise_id_plans"];

/** The stored sources for a subscriber's markets; every market's sources, and the extra places, when the plan covers all of them. */
export function sourcesFor(markets: readonly string[], all: boolean): string[] {
  const list = all ? (PRIVATE_MARKETS as readonly string[]) : markets;
  return [...new Set([...list.flatMap((m) => MARKET_SOURCES[m] ?? []), ...(all ? ALL_ACCESS_EXTRA : [])])];
}

export type ListRow = {
  locality: string;
  title: string;
  address: string | null;
  value: string | null;
  sqft: string | null;
  status: string | null;
  applied: string | null;
  issued: string | null;
  owner: string | null;
  contractor: string | null;
  phone: string | null;
  /** The architect or engineer of record, where the source names one. */
  designer?: string | null;
  /** "plan" or "permit"; used only to name the stage. */
  kind?: string | null;
};
export type Builder = { locality: string; contractor: string; jobs: number; total: string; phone: string | null };

const dollars = (v: string | null): string => (v && Number(v) > 0 ? `$${Math.round(Number(v)).toLocaleString("en-US")}` : "");
const csvCell = (v: string | null | undefined): string => {
  const t = (v ?? "").replace(/\r?\n/g, " ");
  // A cell that opens with =, +, - or @ would run as a formula in a spreadsheet; a leading apostrophe stops that.
  const safe = /^[=+\-@]/.test(t) ? `'${t}` : t;
  return /[",]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export const LIST_CSV_HEAD = "place,project,address,value,square feet,stage,status,applied,issued,owner,contractor,phone,architect or engineer";
/** With a trade, the sheet gains a last column saying why each project may fit it (owner 2026-12-28). */
export function listCsv(rows: ListRow[], trade = ""): string {
  return [trade ? `${LIST_CSV_HEAD},why it may fit your trade` : LIST_CSV_HEAD, ...rows.map((r) => [r.locality, r.title, r.address, dollars(r.value), r.sqft && Number(r.sqft) > 0 ? String(Math.round(Number(r.sqft))) : "", standardStage(r), r.status, r.applied, r.issued, r.owner, r.contractor, r.contractor ? r.phone : "", r.designer, ...(trade ? [tradeFitLine(trade, r.title).replace(/^Why it may fit [^:]+: /, "")] : [])].map(csvCell).join(","))].join("\r\n");
}

/**
 * The three numbers that open the Monday email (owner 2026-12-28, "yes", after a review: a buyer should
 * see what changed without digging through the spreadsheet). Counts only what this email carries.
 */
export function weekSummary(fresh: number, moved: number, named: number): string {
  const n = (v: number, one: string, many: string) => `${v.toLocaleString("en-US")} ${v === 1 ? one : many}`;
  return `THIS WEEK AT A GLANCE: ${n(fresh, "new project", "new projects")} · ${n(moved, "changed stage", "changed stage")} · ${n(named, "now names a contractor", "now name a contractor")}`;
}

function rowText(r: ListRow, trade = ""): string {
  const who = [r.owner ? `Owner: ${r.owner}` : "", r.contractor ? `Contractor: ${r.contractor}${r.phone ? `, ${r.phone}` : ""}` : "", r.designer ? `Architect or engineer: ${r.designer}` : ""].filter(Boolean).join(" · ");
  const when = r.applied ? `applied ${r.applied}` : r.issued ? `issued ${r.issued}` : "";
  return [
    `${r.locality}: ${r.title}`,
    [r.address, dollars(r.value), `Stage: ${standardStage(r)}`, r.status && r.status.toLowerCase() !== standardStage(r).toLowerCase() ? r.status : "", when].filter(Boolean).join(" · "),
    who,
    trade ? tradeFitLine(trade, r.title) : "",
  ].filter(Boolean).join("\n");
}

/**
 * Owner 2026-12-26 ("2,3,4"): the first thing a new buyer opens is the five jobs to call about, not
 * a long list. Taken from the projects that name their trade when any do, otherwise from the
 * newest 400. A project that names its contractor ranks first (there is someone to call), then one
 * with a phone number, an owner and a larger value; ties keep the list's newest-first order.
 */
export const BEST_MATCHES = 5;
export function bestMatches(rows: ListRow[], tradeMatched = 0, n = BEST_MATCHES): ListRow[] {
  const pool = tradeMatched > 0 ? rows.slice(0, tradeMatched) : rows.slice(0, 400);
  const score = (r: ListRow): number => (r.contractor ? 3 : 0) + (r.phone ? 1 : 0) + (r.owner ? 1 : 0) + Math.min(2, Math.log10(Math.max(1, Number(r.value) || 0)) / 4);
  return pool.map((r, i) => ({ r, i, s: score(r) })).sort((x, y) => y.s - x.s || x.i - y.i).slice(0, n).map((x) => x.r);
}

/** The email for one subscriber: the newest projects in the body, the whole list in the attached file. */
/** `daily` is the morning email the all-markets plan gets between Mondays (owner 2026-12-20: daily alerts as the higher tier). */
/** The states the list sells (owner 2026-12-20: "the entire eastern seaboard"). */
export const EAST_COAST_STATES: readonly string[] = ["ME", "NH", "MA", "RI", "CT", "NY", "NJ", "PA", "DE", "MD", "DC", "VA", "NC", "SC", "GA", "FL"];

/**
 * Owner 2026-12-20 ("2,3,4,5" on megaprojects): All-Access subscribers get a short "big
 * jobs to watch" section in the Monday list: the East Coast megaprojects checked most recently,
 * biggest first among the same day. The project, the money, the town and the status only; these are
 * the public facts. PURE.
 */
/** The state each market sits in, so a subscriber gets the megaprojects in the states they bought. */
export const MARKET_STATE: Record<string, string> = { Virginia: "VA", Maryland: "MD", "Washington, DC": "DC", "New Jersey": "NJ", "New York City": "NY", Philadelphia: "PA", Raleigh: "NC", Miami: "FL", Orlando: "FL", Boston: "MA", Charlotte: "NC", Birmingham: "AL", Seattle: "WA", "San Francisco": "CA", "Los Angeles": "CA", "San Diego": "CA", Sacramento: "CA", "Portland, OR": "OR", Nashville: "TN", Louisville: "KY", "Columbus, OH": "OH", Cleveland: "OH", Knoxville: "TN", Cincinnati: "OH", Austin: "TX", Dallas: "TX", Houston: "TX", Chicago: "IL", Detroit: "MI", Atlanta: "GA", Denver: "CO", Chattanooga: "TN", Phoenix: "AZ", Minneapolis: "MN", "Kansas City": "MO", Tucson: "AZ", "Henderson, NV": "NV", "San Jose": "CA", "South Carolina": "SC", "New Orleans": "LA", "Little Rock": "AR", Pittsburgh: "PA", "Sioux Falls": "SD", Fargo: "ND", Madison: "WI" };

type BigJob = { company: string; project: string; city: string; state: string; amount: number | null; status: string; checked: string; generalContractor?: { name: string; url: string | null } | null; supplierUrl?: { label: string; url: string } | null };

/**
 * Owner 2026-12-20 ("yes"): who is building a megaproject and where to sign up as a subcontractor
 * or supplier come with the Private Projects List, by email, since list subscribers have no login.
 * `states` null means the whole East Coast (All-Access); otherwise the states of the subscriber's
 * markets. Newest check first, biggest first on the same day. PURE.
 */
export function bigJobLines(list: readonly BigJob[], states: readonly string[] | null = null, n = 6): string[] {
  const money = (a: number | null): string => (a == null ? "" : a >= 1e9 ? `$${Math.round(a / 1e8) / 10} billion` : `$${Math.round(a / 1e6)} million`);
  const want = states ?? EAST_COAST_STATES;
  return list
    .filter((p) => want.includes(p.state))
    .slice()
    .sort((a, b) => b.checked.localeCompare(a.checked) || (b.amount ?? -1) - (a.amount ?? -1))
    .slice(0, n)
    .map((p) => {
      const head = `${p.city}, ${p.state}: ${p.company}, ${p.project}${money(p.amount) ? ` (${money(p.amount)})` : ""}. ${p.status}.`.replace(/\.\.$/, ".");
      const gc = p.generalContractor?.name ? ` Built by ${p.generalContractor.name}${p.generalContractor.url ? ` (${p.generalContractor.url})` : ""}.` : " General contractor not announced.";
      const signup = p.supplierUrl?.url ? ` Sign up as a sub or supplier: ${p.supplierUrl.url}` : "";
      return `${head}${gc}${signup}`;
    });
}

export function listEmail(o: { /** The subscriber's private map address (2026-12-28). */ mapUrl?: string | null; /** The subscriber's trade id; with it each project says why it may fit (owner 2026-12-28). */ tradeId?: string; /** How many rows fit by kind of project without naming the trade. */ tradeLikely?: number; first: boolean; daily?: boolean; planName: string; markets: string; rows: ListRow[]; shown: number; builders: Builder[]; insuranceUrl?: string; bigJobs?: string[]; /** Projects already sent whose status changed since the last list (owner 2026-12-20: follow a project through its stages). */ moved?: ListRow[]; /** Projects already sent that gained a contractor name since the last list (owner 2026-12-28). */ named?: ListRow[]; /** The subscriber's trade and how many of the rows name it; those rows come first. */ trade?: string; tradeMatched?: number; /** The first email's opening section: the handful of projects to call about first (bestMatches). */ best?: ListRow[] }): { subject: string; text: string } {
  const top = o.rows.slice(0, o.shown);
  const best = o.first && o.best && o.best.length ? o.best : [];
  const lines = [
    ...(best.length
      ? [`START HERE: YOUR ${best.length} BEST ${o.trade && o.tradeMatched ? `${o.trade.toUpperCase()} ` : ""}${best.length === 1 ? "JOB" : "JOBS"} TO CALL ABOUT FIRST`, "", ...best.flatMap((r) => [rowText(r, o.tradeId), ""]), "The full list follows.", ""]
      : []),
    ...(!o.first && !o.daily
      ? [weekSummary(o.rows.length, o.moved?.length ?? 0, o.named?.length ?? 0), ""]
      : []),
    o.first ? "Here is your first Private Projects List." : o.daily ? "Here are the projects added to your list since yesterday's email." : "Here is this week's Private Projects List.",
    `Your plan: ${o.planName}${o.markets ? ` (${o.markets})` : ""}.`,
    ...(o.mapUrl ? ["", `${MY_MAP_EMAIL_LINE}: ${o.mapUrl}`, "The link is yours. Keep it to your own team."] : []),
    "",
    ROLES_NOTE,
    "",
    o.rows.length === 0
      ? "Nothing new turned up in your markets since your last list. The readers run every day, and the next list comes Monday."
      : `${o.rows.length.toLocaleString("en-US")} project${o.rows.length === 1 ? "" : "s"} ${o.first ? "on your list" : "new since your last list"}. The ${top.length} newest are below; every one is in the attached spreadsheet file.`,
    "",
    ...(o.trade && o.rows.length ? [o.tradeMatched ? `Your trade is ${o.trade}: the ${o.tradeMatched.toLocaleString("en-US")} project${o.tradeMatched === 1 ? "" : "s"} that name it come first, here and in the spreadsheet${o.tradeLikely ? `, then ${o.tradeLikely.toLocaleString("en-US")} more that are the kind of project that usually includes it` : ""}. Each one says why.` : o.tradeLikely ? `Your trade is ${o.trade}. None of this list's projects name it in the scope, but ${o.tradeLikely.toLocaleString("en-US")} are the kind of project that usually includes it. Those come first, and each one says why.` : `Your trade is ${o.trade}. None of this list's projects name it in the scope, so they are in date order.`, ""] : []),
    ...top.flatMap((r) => [rowText(r, o.tradeId), ""]),
    ...(o.builders.length
      ? ["WHO IS BUILDING RIGHT NOW (contractors named on the most projects in the last 90 days)", "", ...o.builders.map((b) => `${b.locality}: ${b.contractor}, ${b.jobs} project${b.jobs === 1 ? "" : "s"}${dollars(b.total) ? `, ${dollars(b.total)}` : ""}${b.phone ? `, ${b.phone}` : ""}`), ""]
      : []),
    ...(o.named && o.named.length
      ? ["BUILDER NOW NAMED (projects from earlier lists that gained a contractor since your last list)", "", ...o.named.flatMap((r) => [rowText(r, o.tradeId), ""])]
      : []),
    ...(o.moved && o.moved.length
      ? ["WHAT MOVED THIS WEEK (projects from earlier lists whose status changed)", "", ...o.moved.flatMap((r) => [rowText(r, o.tradeId), ""])]
      : []),
    ...(o.bigJobs && o.bigJobs.length ? ["BIG JOBS TO WATCH (megaprojects in your states: who is building and where to sign up)", "", ...o.bigJobs.flatMap((l) => [l, ""])] : []),
    "Owners, contractors, architects and phone numbers appear where the public record gives them. These come from public records and published reports. Plans change, get delayed or get cancelled, and the list is not a promise of work.",
    "",
    ...(o.insuranceUrl ? [`Most owners and general contractors ask for a certificate of insurance before you set foot on site. Free quote from NEXT Insurance: ${o.insuranceUrl}`, "(Partner link. Contrax may earn a referral fee if you request a quote, at no cost to you.)", ""] : []),
    ...(o.trade ? [] : ["Reply to this email with your trade and I will put the closest matches at the top of yours."]),
    "",
    "Nathaniel",
    "Contrax",
  ];
  return {
    subject: best.length ? `Your ${best.length} best ${o.trade && o.tradeMatched ? `${o.trade.toLowerCase()} ` : ""}${best.length === 1 ? "job" : "jobs"} to call first, and your full Private Projects List` : o.first ? "Your first Private Projects List from Contrax" : `Private Projects List: ${o.rows.length.toLocaleString("en-US")} new ${o.daily ? "today" : "this week"}`,
    text: lines.join("\n"),
  };
}

/**
 * True when this subscriber's last list went out on the same day as `now` (the day the email
 * service's once-a-day key uses). 2026-12-28: a buyer's first list went at 1:23 PM and that
 * afternoon's Monday send tried a second one, which only the email service's duplicate check stopped.
 * One list email a day at most.
 */
export function sentToday(lastSentAt: string | null | undefined, now: Date): boolean {
  if (!lastSentAt) return false;
  const t = new Date(lastSentAt);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === now.toISOString().slice(0, 10);
}
