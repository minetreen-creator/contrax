/**
 * Delivery of the Private Projects List (2026-12-20): until now each list was put together by hand
 * from an export emailed to the owner. With nine markets and three plans that cannot keep the
 * promise made at checkout (first list within one business day, then every Monday), so the list is
 * built and sent by a job: src/jobs/private-list-send.ts. Pure and client-safe: which stored
 * sources make up each market, and how a list is written out.
 */
import { PRIVATE_MARKETS } from "./private-list";

/** The readers behind each market (src/lib/private-leads.ts). A market with no source here sends nothing. */
export const MARKET_SOURCES: Record<string, readonly string[]> = {
  Virginia: ["va_deq_stormwater", "norfolk_permits", "vb_permits", "henrico_permits", "cville_permits"],
  Maryland: ["moco_permits", "baltco_permits", "baltcity_permits"],
  "Washington, DC": ["dc_permits"],
  "New Jersey": ["nj_dca_permits"],
  "New York City": ["nyc_dob_filings"],
  Philadelphia: ["philly_permits"],
  Raleigh: ["raleigh_permits", "cary_permits"],
  Miami: ["miami_permits", "miami_dade_permits"],
  Orlando: ["orlando_permits"],
};

/** Places read but not yet sold as a market of their own. The all-markets plan gets them. */
export const ALL_ACCESS_EXTRA: readonly string[] = ["hartford_permits", "cambridge_ma_permits", "buffalo_ny_permits", "dekalb_ga_permits", "charleston_sc_plans", "delaware_dev_plans", "hand_read_plans"];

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
};
export type Builder = { locality: string; contractor: string; jobs: number; total: string; phone: string | null };

const dollars = (v: string | null): string => (v && Number(v) > 0 ? `$${Math.round(Number(v)).toLocaleString("en-US")}` : "");
const csvCell = (v: string | null | undefined): string => {
  const t = (v ?? "").replace(/\r?\n/g, " ");
  // A cell that opens with =, +, - or @ would run as a formula in a spreadsheet; a leading apostrophe stops that.
  const safe = /^[=+\-@]/.test(t) ? `'${t}` : t;
  return /[",]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export const LIST_CSV_HEAD = "place,project,address,value,square feet,status,applied,issued,owner,contractor,phone,architect or engineer";
export function listCsv(rows: ListRow[]): string {
  return [LIST_CSV_HEAD, ...rows.map((r) => [r.locality, r.title, r.address, dollars(r.value), r.sqft && Number(r.sqft) > 0 ? String(Math.round(Number(r.sqft))) : "", r.status, r.applied, r.issued, r.owner, r.contractor, r.phone, r.designer].map(csvCell).join(","))].join("\r\n");
}

function rowText(r: ListRow): string {
  const who = [r.owner ? `Owner: ${r.owner}` : "", r.contractor ? `Contractor: ${r.contractor}${r.phone ? `, ${r.phone}` : ""}` : "", r.designer ? `Architect or engineer: ${r.designer}` : ""].filter(Boolean).join(" · ");
  const when = r.applied ? `applied ${r.applied}` : r.issued ? `issued ${r.issued}` : "";
  return [
    `${r.locality}: ${r.title}`,
    [r.address, dollars(r.value), r.status, when].filter(Boolean).join(" · "),
    who,
  ].filter(Boolean).join("\n");
}

/** The email for one subscriber: the newest projects in the body, the whole list in the attached file. */
/** `daily` is the morning email the all-markets plan gets between Mondays (owner 2026-12-20: daily alerts as the higher tier). */
/** The states the list sells (owner 2026-12-20: "the entire eastern seaboard"). */
export const EAST_COAST_STATES: readonly string[] = ["ME", "NH", "MA", "RI", "CT", "NY", "NJ", "PA", "DE", "MD", "DC", "VA", "NC", "SC", "GA", "FL"];

/**
 * Owner 2026-12-20 ("2,3,4,5" on megaprojects): East Coast All-Access subscribers get a short "big
 * jobs to watch" section in the Monday list: the East Coast megaprojects checked most recently,
 * biggest first among the same day. The project, the money, the town and the status only; these are
 * the public facts. PURE.
 */
export function bigJobLines(list: readonly { company: string; project: string; city: string; state: string; amount: number | null; status: string; checked: string }[], n = 5): string[] {
  const money = (a: number | null): string => (a == null ? "" : a >= 1e9 ? `$${Math.round(a / 1e8) / 10} billion` : `$${Math.round(a / 1e6)} million`);
  return list
    .filter((p) => EAST_COAST_STATES.includes(p.state))
    .slice()
    .sort((a, b) => b.checked.localeCompare(a.checked) || (b.amount ?? -1) - (a.amount ?? -1))
    .slice(0, n)
    .map((p) => `${p.city}, ${p.state}: ${p.company}, ${p.project}${money(p.amount) ? ` (${money(p.amount)})` : ""}. ${p.status}.`.replace(/\.\.$/, "."));
}

export function listEmail(o: { first: boolean; daily?: boolean; planName: string; markets: string; rows: ListRow[]; shown: number; builders: Builder[]; insuranceUrl?: string; bigJobs?: string[] }): { subject: string; text: string } {
  const top = o.rows.slice(0, o.shown);
  const lines = [
    o.first ? "Here is your first Private Projects List." : o.daily ? "Here are the projects added to your list since yesterday's email." : "Here is this week's Private Projects List.",
    `Your plan: ${o.planName}${o.markets ? ` (${o.markets})` : ""}.`,
    "",
    o.rows.length === 0
      ? "Nothing new turned up in your markets since your last list. The readers run every day, and the next list comes Monday."
      : `${o.rows.length.toLocaleString("en-US")} project${o.rows.length === 1 ? "" : "s"} ${o.first ? "on your list" : "new since your last list"}. The ${top.length} newest are below; every one is in the attached spreadsheet file.`,
    "",
    ...top.flatMap((r) => [rowText(r), ""]),
    ...(o.builders.length
      ? ["WHO IS BUILDING RIGHT NOW (contractors named on the most projects in the last 90 days)", "", ...o.builders.map((b) => `${b.locality}: ${b.contractor}, ${b.jobs} project${b.jobs === 1 ? "" : "s"}${dollars(b.total) ? `, ${dollars(b.total)}` : ""}${b.phone ? `, ${b.phone}` : ""}`), ""]
      : []),
    ...(o.bigJobs && o.bigJobs.length ? ["BIG JOBS TO WATCH (East Coast megaprojects in the news; details at contrax.company/megaprojects)", "", ...o.bigJobs, ""] : []),
    "Owners, contractors, architects and phone numbers appear where the public record gives them. These come from public records and published reports. Plans change, get delayed or get cancelled, and the list is not a promise of work.",
    "",
    ...(o.insuranceUrl ? [`Most owners and general contractors ask for a certificate of insurance before you set foot on site. Free quote from NEXT Insurance: ${o.insuranceUrl}`, "(Partner link. Contrax may earn a referral fee if you request a quote, at no cost to you.)", ""] : []),
    "Reply to this email with your trade and I will put the closest matches at the top of yours.",
    "",
    "Nathaniel",
    "Contrax",
  ];
  return {
    subject: o.first ? "Your first Private Projects List from Contrax" : `Private Projects List: ${o.rows.length.toLocaleString("en-US")} new ${o.daily ? "today" : "this week"}`,
    text: lines.join("\n"),
  };
}
