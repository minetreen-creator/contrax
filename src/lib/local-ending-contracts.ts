/**
 * City and county contracts ending soon (owner 2026-12-08: "yes"). Some local governments publish
 * every contract with its end date on a free open-data portal. A contract that is about to end is
 * work the government will usually buy again, so it sits beside the federal list on /recompetes,
 * under the same viewing rule: a visitor sees a few rows without the holder, a paying member sees
 * ten with the holder, Professional sees every row and the buyer's contact where one is published.
 * Each row is a public record read live from the government's own data service. PURE.
 */
export interface LocalEndingSource {
  key: string;
  jurisdiction: string;
  state: string;
  /** Socrata resource address, without query. */
  endpoint: string;
  /** The page a person can open to check the record. */
  page: string;
  endField: string;
  select: string;
  map: (row: Record<string, string | undefined>) => Omit<LocalEnding, "source" | "jurisdiction" | "state">;
}

export interface LocalEnding {
  source: string;
  jurisdiction: string;
  state: string;
  number: string;
  department: string;
  /** Null until the viewer is a paying member. */
  vendor: string | null;
  description: string;
  /** YYYY-MM-DD */
  endDate: string;
  amount: number | null;
  /** Professional only, where the government publishes it. */
  buyer: { name: string; email: string } | null;
}

const day = (v: string | undefined) => String(v ?? "").slice(0, 10);
const money = (v: string | undefined) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};
const tidy = (v: string | undefined, max = 220) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export const LOCAL_ENDING_SOURCES: readonly LocalEndingSource[] = [
  {
    key: "richmond_va",
    jurisdiction: "City of Richmond",
    state: "VA",
    endpoint: "https://data.richmondgov.com/resource/xqn7-jvv2.json",
    page: "https://data.richmondgov.com/d/xqn7-jvv2",
    endField: "effective_to",
    select: "contract_number,agency_department,supplier,description,contract_value,effective_to",
    map: (r) => ({ number: tidy(r.contract_number, 60), department: tidy(r.agency_department, 100), vendor: tidy(r.supplier, 140), description: tidy(r.description), endDate: day(r.effective_to), amount: money(r.contract_value), buyer: null }),
  },
  {
    key: "montgomery_county_md",
    jurisdiction: "Montgomery County",
    state: "MD",
    endpoint: "https://data.montgomerycountymd.gov/resource/vmu2-pnrc.json",
    page: "https://data.montgomerycountymd.gov/d/vmu2-pnrc",
    endField: "expiration",
    select: "contractno,contractdesc,vendor,deptname,buyerfirst,buyerlast,buyeremail,expiration",
    map: (r) => {
      const email = tidy(r.buyeremail, 120);
      return {
        number: tidy(r.contractno, 60),
        department: tidy(r.deptname, 100),
        vendor: tidy(r.vendor, 140),
        description: tidy(r.contractdesc),
        endDate: day(r.expiration),
        amount: null,
        buyer: /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email) ? { name: tidy(`${r.buyerfirst ?? ""} ${r.buyerlast ?? ""}`, 80), email } : null,
      };
    },
  },
  {
    key: "chicago_il",
    jurisdiction: "City of Chicago",
    state: "IL",
    endpoint: "https://data.cityofchicago.org/resource/rsxa-ify5.json",
    page: "https://data.cityofchicago.org/d/rsxa-ify5",
    endField: "end_date",
    select: "purchase_order_contract_number,vendor_name,department,purchase_order_description,end_date,award_amount",
    map: (r) => ({ number: tidy(r.purchase_order_contract_number, 60), department: tidy(r.department, 100), vendor: tidy(r.vendor_name, 140), description: tidy(r.purchase_order_description), endDate: day(r.end_date), amount: money(r.award_amount), buyer: null }),
  },
];

/** The address that asks one source for contracts ending between two days (YYYY-MM-DD). PURE. */
export function localEndingUrl(s: LocalEndingSource, from: string, to: string, limit = 1000): string {
  const q = new URLSearchParams({
    $select: s.select,
    $where: `${s.endField} >= '${from}T00:00:00.000' AND ${s.endField} <= '${to}T23:59:59.000'`,
    $order: `${s.endField} ASC`,
    $limit: String(limit),
  });
  return `${s.endpoint}?${q.toString()}`;
}

/** Rows from one source's answer; a row with no end date or no description is left out. PURE. */
export function localEndingRows(s: LocalEndingSource, body: unknown): LocalEnding[] {
  if (!Array.isArray(body)) return [];
  return body
    .map((r) => ({ source: s.key, jurisdiction: s.jurisdiction, state: s.state, ...s.map((r ?? {}) as Record<string, string | undefined>) }))
    .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.endDate) && r.description.length > 3);
}

/** Words that pick a trade's contracts out of a description. The trade's own search term is the default. */
const TRADE_WORDS: Record<string, string[]> = {
  janitorial: ["janitor", "custodial", "cleaning"],
  "security-guard": ["security guard", "security service", "guard service", "unarmed", "armed security"],
  trucking: ["trucking", "hauling", "freight", "towing"],
  landscaping: ["landscap", "mowing", "grounds", "tree ", "lawn"],
  construction: ["construction", "renovation", "paving", "roof", "sidewalk", "demolition", "concrete"],
  hvac: ["hvac", "plumbing", "heating", "air condition", "boiler", "chiller"],
  electrical: ["electric", "lighting", "generator"],
  "it-services": ["software", "information technology", "network", "it services", "hardware", "licens"],
};
/**
 * Phrases that contain a trade word and mean other work (owner 2026-12-08). They are taken out of the
 * description before matching, so "Janitorial and dry cleaning" still counts and "Uniform dry cleaning"
 * does not. Only phrases that one of the trade's own words would catch are listed.
 */
const NOT_THE_TRADE: Record<string, string[]> = {
  janitorial: ["dry cleaning", "data cleaning", "pipe cleaning", "sewer cleaning", "catch basin cleaning", "duct cleaning", "drain cleaning"],
  "security-guard": ["cybersecurity", "cyber security", "information security", "network security", "crossing guard"],
  landscaping: ["background", "decision tree", "tree of life", "grounds for"],
};
export function matchesTrade(description: string, slug: string, radarTerm: string): boolean {
  let text = description.toLowerCase();
  for (const phrase of NOT_THE_TRADE[slug] ?? []) text = text.split(phrase).join(" ");
  return (TRADE_WORDS[slug] ?? [radarTerm.toLowerCase()]).some((w) => text.includes(w));
}

export type LocalEndingLevel = "visitor" | "paying" | "pro";
export const LOCAL_ENDING_VISITOR_ROWS = 3;

/**
 * What one viewer may see: how many rows, whether the holder is named, whether the buyer's contact
 * shows. Runs on the server, so a hidden name never reaches the browser. PURE.
 */
export function localEndingView(all: LocalEnding[], level: LocalEndingLevel, payingRows: number): { rows: LocalEnding[]; count: number } {
  const limit = level === "pro" ? all.length : level === "paying" ? payingRows : LOCAL_ENDING_VISITOR_ROWS;
  const rows = all.slice(0, limit).map((r) => ({ ...r, vendor: level === "visitor" ? null : r.vendor, buyer: level === "pro" ? r.buyer : null }));
  return { rows, count: all.length };
}

export const LOCAL_ENDING_HEADING = "City and county contracts ending soon";
export const LOCAL_ENDING_NOTE = "From each government's own open-data record of its contracts, read today. An end date does not promise a new solicitation: a government can renew, extend or stop buying the work.";
