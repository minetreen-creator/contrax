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
  /** Socrata resource address, without query. For an ArcGIS source, the layer address. */
  endpoint: string;
  /** "arcgis" for an ArcGIS feature layer; a Socrata resource when absent. */
  kind?: "arcgis";
  /** The page a person can open to check the record. */
  page: string;
  endField: string;
  select: string;
  /** An extra condition, for a service that lists more than one row per contract. */
  where?: string;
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
    key: "cook_county_il",
    jurisdiction: "Cook County",
    state: "IL",
    endpoint: "https://datacatalog.cookcountyil.gov/resource/qh8j-6k63.json",
    page: "https://datacatalog.cookcountyil.gov/d/qh8j-6k63",
    endField: "end_date",
    select: "contract_number,vendor_name,amount,description,lead_department,end_date",
    // Amendments repeat the contract; the first row per contract number is kept (localEndingRows).
    map: (r) => ({ number: tidy(r.contract_number, 60), department: tidy(r.lead_department, 100).replace(/^\d+\./, ""), vendor: tidy(r.vendor_name, 140), description: tidy(r.description), endDate: day(r.end_date), amount: money(r.amount), buyer: null }),
  },
  {
    key: "austin_tx",
    jurisdiction: "City of Austin",
    state: "TX",
    endpoint: "https://data.austintexas.gov/resource/84ih-p28j.json",
    page: "https://data.austintexas.gov/d/84ih-p28j",
    endField: "efend_dt",
    select: "doc_id,doc_dscr,lgl_nm,cat_dscr,ma_prch_lmt_am,contract_contact_nm,contract_contact_email_ad,efend_dt",
    map: (r) => {
      const email = tidy(r.contract_contact_email_ad, 120);
      return {
        number: tidy(r.doc_id, 60),
        department: tidy(r.cat_dscr, 100),
        vendor: tidy(r.lgl_nm, 140),
        description: tidy(r.doc_dscr),
        endDate: day(r.efend_dt),
        amount: money(r.ma_prch_lmt_am),
        buyer: /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email) ? { name: tidy(r.contract_contact_nm, 80), email } : null,
      };
    },
  },
  {
    key: "san_francisco_ca",
    jurisdiction: "City and County of San Francisco",
    state: "CA",
    endpoint: "https://data.sfgov.org/resource/cqi5-hm2d.json",
    page: "https://data.sfgov.org/d/cqi5-hm2d",
    endField: "term_end_date",
    select: "contract_no,contract_title,department,prime_contractor,agreed_amt,term_end_date",
    // The service lists one row per company on the project team; only the prime's row is read.
    where: "project_team_constituent = 'Prime Contractor'",
    map: (r) => ({ number: tidy(r.contract_no, 60), department: tidy(r.department, 100), vendor: tidy(r.prime_contractor, 140), description: tidy(r.contract_title), endDate: day(r.term_end_date), amount: money(r.agreed_amt), buyer: null }),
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
  {
    key: "detroit_mi",
    jurisdiction: "City of Detroit",
    state: "MI",
    kind: "arcgis",
    endpoint: "https://services2.arcgis.com/qvkbeam7Wirps6zC/arcgis/rest/services/OCP_Procurement_Contracts/FeatureServer/0",
    page: "https://services2.arcgis.com/qvkbeam7Wirps6zC/arcgis/rest/services/OCP_Procurement_Contracts/FeatureServer/0",
    endField: "end_date",
    select: "number,supplier,description,amount,end_date",
    where: "status = 'Open'",
    map: (r) => ({ number: tidy(r.number, 60), department: "", vendor: tidy(r.supplier, 140), description: tidy(r.description), endDate: day(r.end_date), amount: money(r.amount), buyer: null }),
  },
  {
    key: "washington_dc",
    jurisdiction: "District of Columbia",
    state: "DC",
    kind: "arcgis",
    endpoint: "https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Government_Operations/MapServer/37",
    page: "https://opendata.dc.gov/datasets/DCGIS::contracts-from-pass/about",
    endField: "ENDDATE",
    select: "CONTRACTNUMBER,TITLE,DESCRIPTION,AGENCY_NAME,SUPPLIER,CONTRACTAMOUNT,ENDDATE,COMMODITYDESCRIPTION,CONTRACTINGOFFICER,CONTRACTINGOFFICEREMAIL",
    // One row per version and commodity line; the live version is the published one.
    where: "CONTRACTSTATUS = 'Published'",
    map: (r) => {
      const email = tidy(r.CONTRACTINGOFFICEREMAIL, 120).toLowerCase();
      const title = tidy(r.TITLE) || tidy(r.DESCRIPTION);
      const commodity = tidy(r.COMMODITYDESCRIPTION, 80);
      return {
        number: tidy(r.CONTRACTNUMBER, 60),
        department: tidy(r.AGENCY_NAME, 100),
        vendor: tidy(r.SUPPLIER, 140),
        // The commodity line says what kind of work it is when the title does not.
        description: tidy(commodity && !title.toLowerCase().includes(commodity.toLowerCase()) ? `${title} (${commodity})` : title),
        endDate: day(r.ENDDATE),
        amount: money(r.CONTRACTAMOUNT),
        buyer: /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email) ? { name: tidy(r.CONTRACTINGOFFICER, 80), email } : null,
      };
    },
  },
];

/** The address that asks one source for contracts ending between two days (YYYY-MM-DD). PURE. */
export function localEndingUrl(s: LocalEndingSource, from: string, to: string, limit = 5000): string {
  if (s.kind === "arcgis") {
    const q = new URLSearchParams({
      where: `${s.endField} >= DATE '${from}' AND ${s.endField} <= DATE '${to}'${s.where ? ` AND ${s.where}` : ""}`,
      outFields: s.select,
      returnGeometry: "false",
      orderByFields: `${s.endField} ASC`,
      resultRecordCount: String(Math.min(limit, 2000)),
      f: "json",
    });
    return `${s.endpoint}/query?${q.toString()}`;
  }
  const q = new URLSearchParams({
    $select: s.select,
    $where: `${s.endField} >= '${from}T00:00:00.000' AND ${s.endField} <= '${to}T23:59:59.000'${s.where ? ` AND ${s.where}` : ""}`,
    $order: `${s.endField} ASC`,
    $limit: String(limit),
  });
  return `${s.endpoint}?${q.toString()}`;
}

/**
 * An ArcGIS answer as plain rows: each row sits inside { attributes }, and a date is a count of
 * milliseconds, so it is turned into the same text the other sources give. An error answer is no rows. PURE.
 */
export function arcgisRows(body: unknown): Record<string, string | undefined>[] {
  const features = (body as { features?: { attributes?: Record<string, unknown> }[] } | null)?.features;
  if (!Array.isArray(features)) return [];
  return features.map((f) => {
    const out: Record<string, string | undefined> = {};
    for (const [k, v] of Object.entries(f?.attributes ?? {})) {
      if (v == null) continue;
      out[k] = typeof v === "number" && /date/i.test(k) && v > 1e11 ? new Date(v).toISOString() : String(v);
    }
    return out;
  });
}

/** Rows from one source's answer; a row with no end date or no description is left out. PURE. */
export function localEndingRows(s: LocalEndingSource, body: unknown): LocalEnding[] {
  if (s.kind === "arcgis") body = arcgisRows(body);
  if (!Array.isArray(body)) return [];
  const seen = new Set<string>();
  return body
    .map((r) => ({ source: s.key, jurisdiction: s.jurisdiction, state: s.state, ...s.map((r ?? {}) as Record<string, string | undefined>) }))
    .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.endDate) && r.description.length > 3)
    // One row per contract: amendments and extra team rows repeat the number.
    .filter((r) => {
      if (!r.number) return true;
      if (seen.has(r.number)) return false;
      seen.add(r.number);
      return true;
    });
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
/** Looser shapes of the same thing: supplies are not a cleaning service, and uniform rental is laundry (seen live 2026-12-08). */
const NOT_THE_TRADE_SHAPES: Record<string, RegExp[]> = {
  janitorial: [/cleaning (supplies|supply|products|chemicals|equipment|materials)/g, /uniforms?\b[^.;]{0,40}\bcleaning/g],
};
/**
 * A contract to buy goods is not work in a service trade, even when the goods are named after the
 * trade ("janitor cart liners", seen live 2026-12-08 on DC's commodity lines). A description that
 * names goods and no service at all is left out of every trade but IT, which sells goods too.
 */
const GOODS = /\b(supplies|supply|apparel|liners?|products|parts|furniture|uniforms?)\b/;
const SERVICE = /\b(services?|maintenance|repairs?|installation|construction|renovation|removal|trimming|mowing|hauling|cleaning of)\b/;
const SELLS_GOODS_TOO = new Set(["it-services"]);
export function goodsOnly(description: string): boolean {
  const text = description.toLowerCase();
  return GOODS.test(text) && !SERVICE.test(text);
}
export function matchesTrade(description: string, slug: string, radarTerm: string): boolean {
  if (!SELLS_GOODS_TOO.has(slug) && goodsOnly(description)) return false;
  let text = description.toLowerCase();
  for (const phrase of NOT_THE_TRADE[slug] ?? []) text = text.split(phrase).join(" ");
  for (const shape of NOT_THE_TRADE_SHAPES[slug] ?? []) text = text.replace(shape, " ");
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
  // A visitor never learns the holder, so a description that carries the holder's name has it covered too.
  const rows = all.slice(0, limit).map((r) => ({ ...r, description: level === "visitor" ? hideHolder(r.description, r.vendor) : r.description, vendor: level === "visitor" ? null : r.vendor, buyer: level === "pro" ? r.buyer : null }));
  return { rows, count: all.length };
}

export const LOCAL_ENDING_HEADING = "City and county contracts ending soon";
export const LOCAL_ENDING_NOTE = "From each government's own open-data record of its contracts, read today. An end date does not promise a new solicitation: a government can renew, extend or stop buying the work.";

export const HOME_ENDING_HEADING = "Contracts ending soon";
export const HOME_ENDING_FOOT = "City and county contracts that end in the next few months. See who holds them.";
export interface HomeEnding { key: string; description: string; place: string; state: string; endDate: string; amount: number | null }

/**
 * Three contracts for the homepage (owner 2026-12-08: "up to near the main hero bids"): one per
 * government, ending 30 to 180 days out so there is time to prepare, the larger ones first. The
 * holder is never included. PURE.
 */
/**
 * A short title for the homepage card (owner 2026-12-08: "yes"). Some governments write a contract
 * as chunks between slashes: a bid number, what it is, the department, then the term. The card
 * keeps the first two chunks that say what the contract is. The full text stays on /recompetes. PURE.
 */
export function homeEndingTitle(description: string): string {
  // A trailing bracketed note (a commodity line, a phase) is left for the full list; the card shows the name.
  const bare = /^(.{12,}?)\s+\(.*\)\s*$/.exec(description)?.[1];
  if (bare) description = bare;
  const parts = description.split(/\s+\/\s+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length < 3) {
    // Chunks run together with bare slashes ("Welding Services/Req. 210001051/Term: 2 yr"): the first one is the name.
    const tight = description.split("/");
    return capTitle(tight.length >= 3 && tight[0]!.trim().length >= 20 ? tight[0]!.trim() : description);
  }
  const kept = parts
    .filter((p, i) => !(i === 0 && /^(ifb|rfp|rfq|itb|bid|req(uisition)?)\b\s*(no\.?|number)?[\s#\d-]*$/i.test(p)))
    .filter((p) => !/\b(initial (period|term)|renewals?|extension|years?)\b/i.test(p));
  return capTitle(kept.length ? kept.slice(0, 2).join(" · ") : description);
}

/** The longest title a homepage card shows on one line. */
export const HOME_ENDING_TITLE_MAX = 60;
/** Drops a leading spec or bid number and cuts a long title at a word, with an ellipsis. PURE. */
export function capTitle(title: string, max = HOME_ENDING_TITLE_MAX): string {
  const t = title.replace(/^\s*(spec|ifb|rfp|rfq|itb|bid|contract|req(uisition)?)\b\.?\s*(no\.?|number)?\s*#?\s*[\w-]*\d[\w-]*\s*[:\-–—/]?\s*/i, "").trim() || title.trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max + 1);
  const at = cut.lastIndexOf(" ");
  return `${cut.slice(0, at > 30 ? at : max).replace(/[\s,;:\-–—&(]+$/, "")}…`;
}

/** True when the description carries the holder's own name (its first word of four letters or more). PURE. */
export function namesHolder(description: string, vendor: string | null): boolean {
  const word = holderWord(vendor);
  return !!word && description.toLowerCase().includes(word);
}
function holderWord(vendor: string | null): string | undefined {
  return String(vendor ?? "").toLowerCase().split(/[^a-z0-9]+/).find((w) => w.length >= 4 && !["city", "county", "the", "inc", "llc", "corp", "company", "services", "service", "construction", "contracting", "group", "systems", "solutions", "national", "american", "general"].includes(w));
}

/** The description with the holder's own name covered, for a viewer who may not see the holder. PURE. */
export function hideHolder(description: string, vendor: string | null): string {
  const word = holderWord(vendor);
  if (!word) return description;
  return description.replace(new RegExp(`[A-Za-z0-9&.'-]*${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[A-Za-z0-9&.'-]*`, "gi"), "(company hidden)");
}

export function pickHomeEnding(all: LocalEnding[], now: number, want = 3): HomeEnding[] {
  const from = new Date(now + 30 * 86_400_000).toISOString().slice(0, 10);
  const to = new Date(now + 180 * 86_400_000).toISOString().slice(0, 10);
  const pool = all
    .filter((r) => r.endDate >= from && r.endDate <= to && r.description.length >= 12 && !/^[A-Z0-9_]+$/.test(r.description))
    // A listed value of a billion dollars or more is a purchasing ceiling shared by many buyers, not
    // one contract's size ("$2000.0 million" uniform rental, seen live 2026-12-08), so it is not shown.
    .filter((r) => (r.amount ?? 0) < 1_000_000_000)
    // The card hides who holds a contract, so a description that names the holder is not shown either.
    .filter((r) => !namesHolder(r.description, r.vendor))
    .filter((r) => !goodsOnly(r.description))
    .sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0));
  const out: HomeEnding[] = [];
  const used = new Set<string>();
  for (const r of pool) {
    if (used.has(r.source)) continue;
    used.add(r.source);
    out.push({ key: `${r.source}-${r.number}`, description: homeEndingTitle(r.description), place: r.jurisdiction, state: r.state, endDate: r.endDate, amount: r.amount });
    if (out.length === want) break;
  }
  return out.sort((a, b) => a.endDate.localeCompare(b.endDate));
}
