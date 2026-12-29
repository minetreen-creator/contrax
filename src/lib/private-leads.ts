/**
 * Private (non-government) building work read from public city and county data feeds, for the
 * Private Projects List (src/lib/private-list.ts). Owner 2026-12-17: "can we make these readers
 * automatic?"; "we need readers for all over the state, doing this by hand would be a full time
 * job within itself".
 *
 * Pure mapping only. The rows are stored in the private_leads table (private-leads.server.ts) and
 * go out in the paid emailed list; they are never shown on a public page and never printed in the
 * job log (the repository's logs are public: counts only).
 */

import { excelDay } from "~/lib/xlsx-lite";

export type PrivateLead = {
  source: string;
  ref: string;
  /** "plan" is a site plan or planning case, filed before any permit: the early stage. */
  kind: "permit" | "plan";
  locality: string;
  title: string;
  address: string | null;
  value: number | null;
  sqft: number | null;
  status: string | null;
  appliedAt: string | null;
  issuedAt: string | null;
  /** Only some sources name these (Henrico does). They are stored for the paid list and never printed in a log. */
  owner?: string | null;
  contractor?: string | null;
  contractorPhone?: string | null;
  /**
   * The architect or engineer of record, where the source names one (owner 2026-12-20: "where there
   * is no contractor, for all sources, we should add architect of record"). Today only New York
   * City's filings carry it; a source whose records do not name a design professional leaves it empty.
   */
  designer?: string | null;
};

/** One row of Norfolk's "Permits" open dataset (data.norfolk.gov, fahm-yuh4), as its JSON feed gives it. */
export type NorfolkPermitRow = {
  permit_number?: string;
  address?: string;
  type?: string;
  use_class?: string;
  work_type?: string;
  use_type?: string;
  structure?: string;
  status?: string;
  application_date?: string;
  issue_date?: string;
  project_cost?: string;
  square_footage?: string;
};

export const NORFOLK_SOURCE = "norfolk_permits";
/** Smaller jobs than this are repairs and swaps, not work a contractor chases. */
export const PRIVATE_LEAD_MIN_VALUE = 50000;

const num = (v: string | undefined): number | null => {
  const n = Number(v);
  return v != null && v !== "" && Number.isFinite(n) ? n : null;
};
const day = (v: string | undefined): string | null => (v && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
const clean = (v: string | undefined): string => (v ?? "").replace(/\s+/g, " ").trim();

/** A lead from one Norfolk permit row, or null when the row has no number or is too small to matter. */
export function mapNorfolkPermit(r: NorfolkPermitRow): PrivateLead | null {
  const ref = clean(r.permit_number);
  if (!ref) return null;
  const value = num(r.project_cost);
  if (value == null || value < PRIVATE_LEAD_MIN_VALUE) return null;
  const parts = [clean(r.work_type), clean(r.use_type) || clean(r.structure), clean(r.type)].filter(Boolean);
  return {
    source: NORFOLK_SOURCE,
    ref,
    kind: "permit",
    locality: "Norfolk",
    title: [...new Set(parts)].join(" · ") || "Permit",
    address: clean(r.address) || null,
    value,
    sqft: num(r.square_footage),
    status: clean(r.status) || null,
    appliedAt: day(r.application_date),
    issuedAt: day(r.issue_date),
  };
}

/** One row of Virginia Beach's "Building Permits Applications" public feed, as its JSON gives it. Dates arrive as text. */
export type VbPermitRow = {
  PermitNumber?: string | null;
  WorkType?: string | null;
  WorkDesc?: string | null;
  ApplicationDate?: string | null;
  IssueDate?: string | null;
  Status?: string | null;
  StreetAddress?: string | null;
  AddressUnit?: string | null;
};

export const VB_SOURCE = "vb_permits";

/** A date written as 2026-12-01..., 2026/12/01 (Virginia Beach), 12/1/2026... or a millisecond count, as YYYY-MM-DD; null when it is none of those. */
export function looseDay(v: string | number | null | undefined): string | null {
  if (v == null || v === "") return null;
  const s = String(v).trim();
  const iso = /^(\d{4})[-/](\d{2})[-/](\d{2})/.exec(s);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  if (us) return `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`;
  if (/^\d{12,13}$/.test(s)) return new Date(Number(s)).toISOString().slice(0, 10);
  return null;
}

const plain = (v: string | null | undefined): string =>
  (v ?? "").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&ndash;/g, "-").replace(/&[a-z]+;/g, " ").replace(/\s+/g, " ").trim();

/** A lead from one Virginia Beach commercial building permit row, or null when it has no number. The feed carries no cost. */
export function mapVbPermit(r: VbPermitRow): PrivateLead | null {
  const ref = plain(r.PermitNumber);
  if (!ref) return null;
  const desc = plain(r.WorkDesc).slice(0, 220);
  return {
    source: VB_SOURCE,
    ref,
    kind: "permit",
    locality: "Virginia Beach",
    title: [plain(r.WorkType), desc].filter(Boolean).join(" · ") || "Commercial building permit",
    address: [plain(r.StreetAddress), plain(r.AddressUnit)].filter(Boolean).join(" ") || null,
    value: null,
    sqft: null,
    status: plain(r.Status) || null,
    appliedAt: looseDay(r.ApplicationDate),
    issuedAt: looseDay(r.IssueDate),
  };
}

/** One row of Charlottesville's public "Building Permits" layer (gisweb.charlottesville.org open data). Dates arrive as millisecond counts. */
export type CvillePermitRow = {
  PermitNumber?: string | null;
  PermitType?: string | null;
  WorkDescription?: string | null;
  BuildingUseCode?: string | null;
  PropertyAddress?: string | null;
  Status?: string | null;
  Valuation?: number | null;
  AppliedDate?: number | null;
  IssuedDate?: number | null;
};

export const CVILLE_SOURCE = "cville_permits";
/** Commercial building permits, plus site plans and planning cases, which come before any permit. */
export const CVILLE_TYPES = ["C-BLDG", "PL-SITEPLN", "PL-PLANNG"] as const;

/** A lead from one Charlottesville row. Site plans and planning cases are kept whatever their value; small commercial permits are left out. */
export function mapCvillePermit(r: CvillePermitRow): PrivateLead | null {
  const ref = plain(r.PermitNumber);
  if (!ref) return null;
  const plan = /^PL-/.test(r.PermitType ?? "");
  const value = typeof r.Valuation === "number" && r.Valuation > 0 ? r.Valuation : null;
  if (!plan && (value == null || value < PRIVATE_LEAD_MIN_VALUE)) return null;
  const use = plain(r.BuildingUseCode).replace(/^[A-Z0-9/]+\s*-\s*/, "");
  return {
    source: CVILLE_SOURCE,
    ref,
    kind: plan ? "plan" : "permit",
    locality: "Charlottesville",
    title: [plan ? (r.PermitType === "PL-SITEPLN" ? "Site plan" : "Planning case") : "", plain(r.WorkDescription), use].filter(Boolean).join(" · ") || "Commercial building permit",
    address: plain(r.PropertyAddress) || null,
    value,
    sqft: null,
    status: plain(r.Status) || null,
    appliedAt: looseDay(r.AppliedDate),
    issuedAt: looseDay(r.IssuedDate),
  };
}


export const HENRICO_SOURCE = "henrico_permits";

/** A lead from one row of Henrico's monthly building-permit sheet, or null for homes, small jobs and rows with no number. */
export function mapHenricoPermit(r: Record<string, string>): PrivateLead | null {
  const ref = (r["Permit Number"] ?? "").trim();
  if (!ref || /resid/i.test(r["Use Type"] ?? "")) return null;
  const value = Number(r["Total Project Value"]) || Number(r["Estimated Value Building"]) || 0;
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  const sqft = Number(r["Finished SqFt."]) || null;
  const desc = (r["Work Description"] ?? "").slice(0, 220);
  return {
    source: HENRICO_SOURCE,
    ref,
    kind: "permit",
    locality: "Henrico",
    title: [...new Set([r["Work Type"], r["Primary Work Scope"], desc].map((x) => (x ?? "").trim()).filter(Boolean))].join(" · ") || "Commercial building permit",
    address: (r["Permit Address"] ?? "").trim() || null,
    value,
    sqft,
    status: (r["Permit Status"] ?? "").trim() || null,
    appliedAt: null,
    issuedAt: excelDay(r["Permit Issue Date"]),
    owner: (r["Owner Name"] ?? "").trim() || null,
    contractor: (r["Contractor"] ?? "").trim() || null,
    contractorPhone: (r["Contractor Phone Number"] ?? "").trim() || null,
  };
}

/**
 * One row of Virginia DEQ's public "Stormwater Permits (Daily)" layer: the construction stormwater
 * permit any project disturbing an acre or more needs before breaking ground. Statewide, one feed.
 */
export type DeqStormwaterRow = {
  SWC_PERMIT_NO?: string | null;
  PERMIT_NUMBER?: string | null;
  SWC_ACTIVITY?: string | null;
  SWC_APP_STATUS_CD?: string | null;
  SWC_OPE_NAME?: string | null;
  SWC_OPE_PHONE?: string | null;
  SWC_LOC_NAME?: string | null;
  SWC_LOC_ADDRESS1?: string | null;
  SWC_LOC_CITY?: string | null;
  SWC_NATURE?: string | null;
  SWC_DISTURB_ACRES?: number | null;
  SWC_APP_RECD_DT?: number | null;
  SWC_EST_PROJ_START_DATE?: number | null;
  SWC_VDOT_OPERATOR_YN?: string | null;
  SWC_LINEAR_PROJ_YN?: string | null;
};

export const DEQ_SOURCE = "va_deq_stormwater";

/** Operators that are public bodies: their work goes out as public bids, which is the other half of the site. */
const PUBLIC_OPERATOR = /\b(county|city of|town of|commonwealth|virginia department|department of|vdot|school|schools|public works|public utilit|authority|university|college|u\.?s\.? |united states|navy|army|air force|federal|sanitation district|service district|municipal|state park|airport)\b/i;
export const isPublicOperator = (name: string | null | undefined): boolean => PUBLIC_OPERATOR.test(name ?? "");

/**
 * Projects that are public work whoever filed for them: the first run let a county fire station and a
 * county ball field through because a county department and a turf contractor filed without the word "county".
 */
const PUBLIC_PROJECT = /\b(fire station|rescue station|police|sheriff|courthouse|jail|library|elementary school|middle school|high school|public school|athletic complex|community center|recreation center|park improvements|wastewater|water treatment|pump station|landfill|transfer station)\b/i;
export const isPublicProject = (name: string | null | undefined): boolean => PUBLIC_PROJECT.test(name ?? "");

/** A lead from one new stormwater permit application, or null for public bodies, road and pipeline work, and anything but a new issuance. */
export function mapDeqStormwater(r: DeqStormwaterRow): PrivateLead | null {
  const ref = plain(r.SWC_PERMIT_NO) || plain(r.PERMIT_NUMBER);
  if (!ref || (r.SWC_ACTIVITY ?? "") !== "I") return null;
  if ((r.SWC_VDOT_OPERATOR_YN ?? "") === "Y" || (r.SWC_LINEAR_PROJ_YN ?? "") === "Y" || isPublicOperator(r.SWC_OPE_NAME) || isPublicProject(r.SWC_LOC_NAME)) return null;
  const acres = typeof r.SWC_DISTURB_ACRES === "number" && r.SWC_DISTURB_ACRES > 0 ? r.SWC_DISTURB_ACRES : null;
  const start = looseDay(r.SWC_EST_PROJ_START_DATE);
  return {
    source: DEQ_SOURCE,
    ref,
    kind: "plan",
    locality: plain(r.SWC_LOC_CITY) || "Virginia",
    title: [plain(r.SWC_LOC_NAME), plain(r.SWC_NATURE).slice(0, 160), acres != null ? `${Math.round(acres * 10) / 10} acres disturbed` : "", start ? `planned start ${start}` : ""].filter(Boolean).join(" · ") || "Construction stormwater permit",
    address: plain(r.SWC_LOC_ADDRESS1) || null,
    value: null,
    sqft: null,
    status: plain(r.SWC_APP_STATUS_CD) || null,
    appliedAt: looseDay(r.SWC_APP_RECD_DT),
    issuedAt: null,
    owner: plain(r.SWC_OPE_NAME) || null,
    contractor: null,
    contractorPhone: plain(r.SWC_OPE_PHONE) || null,
  };
}

/**
 * One row of Washington DC's public "Building Permits" yearly layer (owner 2026-12-17, asked whether
 * to add DC: "yes"). Northern Virginia contractors work across the river. The feed has no job cost
 * and no commercial flag, so homes are left out by zoning and small jobs by the permit fee.
 */
export type DcPermitRow = {
  PERMIT_ID?: string | null;
  PERMIT_TYPE_NAME?: string | null;
  PERMIT_SUBTYPE_NAME?: string | null;
  APPLICATION_STATUS_NAME?: string | null;
  FULL_ADDRESS?: string | null;
  DESC_OF_WORK?: string | null;
  ZONING?: string | null;
  OWNER_NAME?: string | null;
  FEES_PAID?: number | null;
  ISSUE_DATE?: number | null;
};

export const DC_SOURCE = "dc_permits";
export const DC_SUBTYPES = ["NEW BUILDING", "ADDITION ALTERATION REPAIR", "ALTERATION AND REPAIR", "DEMOLITION"] as const;
/** A permit fee this size or larger marks a job worth a contractor's call; the feed gives no job cost. */
export const DC_MIN_FEE = 1500;
/** DC's house and rowhouse zones (R-1, R-2, RF-1 ...). Apartment (RA), mixed-use and downtown zones are kept. */
const DC_HOUSE_ZONE = /^\s*(R|RF)-/i;

export function mapDcPermit(r: DcPermitRow): PrivateLead | null {
  const ref = plain(r.PERMIT_ID);
  if (!ref || (r.PERMIT_TYPE_NAME ?? "") !== "CONSTRUCTION") return null;
  if (!(DC_SUBTYPES as readonly string[]).includes(r.PERMIT_SUBTYPE_NAME ?? "")) return null;
  if (DC_HOUSE_ZONE.test(r.ZONING ?? "") || (r.FEES_PAID ?? 0) < DC_MIN_FEE || isPublicOperator(r.OWNER_NAME) || /\bdistrict of columbia\b|\bdc government\b|\bwmata\b/i.test(r.OWNER_NAME ?? "")) return null;
  // The first run's sample (2026-12-17) was about nine in ten commercial fit-outs. What slipped through:
  // homeowners (owner written "LAST, FIRST" with a house or kitchen job), solar arrays, and small
  // revisions to permits already issued. Those are left out.
  const desc = plain(r.DESC_OF_WORK);
  const personOwner = /^[A-Z' -]+,\s*[A-Z' .-]+$/i.test(plain(r.OWNER_NAME)) && !/\b(llc|inc|corp|trust|lp|llp|company|co)\b/i.test(r.OWNER_NAME ?? "");
  if (personOwner && /single[- ]family|kitchen|bathroom|dwelling|basement|deck|porch/i.test(desc)) return null;
  if (/\bsolar\b|\bcarport\b/i.test(desc) || /^\s*(interior\s+)?revision to\b/i.test(desc)) return null;
  const sub = plain(r.PERMIT_SUBTYPE_NAME).toLowerCase().replace(/^./, (c) => c.toUpperCase());
  return {
    source: DC_SOURCE,
    ref,
    kind: "permit",
    locality: "Washington, DC",
    title: [sub, plain(r.DESC_OF_WORK).slice(0, 220)].filter(Boolean).join(" · ") || "Construction permit",
    address: plain(r.FULL_ADDRESS) || null,
    value: null,
    sqft: null,
    status: plain(r.APPLICATION_STATUS_NAME) || null,
    appliedAt: null,
    issuedAt: looseDay(r.ISSUE_DATE),
    owner: plain(r.OWNER_NAME) || null,
    contractor: null,
    contractorPhone: null,
  };
}

/**
 * Montgomery County, Maryland: commercial building permits (owner 2026-12-18, "lets look at maryland
 * next", then "yes" to building this reader). The county's own open data, updated daily; it allows
 * automated readers. A row gives the address, the work, the declared value and the building size.
 * It names no owner and no builder, so these rows never count toward "who is running the job".
 */
export type MocoPermitRow = {
  permitno?: string;
  status?: string;
  stno?: string;
  stname?: string;
  suffix?: string;
  city?: string;
  zip?: string;
  addeddate?: string;
  buildingarea?: string;
  declaredvaluation?: string;
  description?: string;
  applicationtype?: string;
  worktype?: string;
  usecode?: string;
};
export const MOCO_SOURCE = "moco_permits";
/** Work the list is not for: solar, signs, tents, cell antennas and paperwork-only revisions. */
const MOCO_SKIP = /\b(solar|photovoltaic|pv system|sign\b|signage|tent|antenna|revision to|revise permit)/i;

export function mapMocoPermit(r: MocoPermitRow): PrivateLead | null {
  const ref = clean(r.permitno);
  if (!ref) return null;
  const value = num(r.declaredvaluation);
  if (value == null || value < PRIVATE_LEAD_MIN_VALUE) return null;
  const desc = clean(r.description).replace(/^customer wants to use eplans( interior work only)?\s*,?\s*/i, "");
  if (MOCO_SKIP.test(desc) || isPublicProject(desc)) return null;
  const parts = [clean(r.worktype), clean(r.usecode), desc.slice(0, 140)].filter(Boolean);
  const street = [clean(r.stno), clean(r.stname), clean(r.suffix)].filter(Boolean).join(" ");
  const sqft = num(r.buildingarea);
  return {
    source: MOCO_SOURCE,
    ref,
    kind: "permit",
    locality: "Montgomery County, MD",
    title: [...new Set(parts)].join(" · ") || "Commercial permit",
    address: [street, clean(r.city), clean(r.zip)].filter(Boolean).join(", ") || null,
    value,
    sqft: sqft && sqft > 0 ? sqft : null,
    status: clean(r.status) || null,
    appliedAt: day(r.addeddate),
    issuedAt: null,
  };
}

/**
 * Baltimore County, Maryland: commercial building permits (owner 2026-12-18, "yes" to building the
 * two Baltimore readers). The county's own map feed. Its permits layer is mostly house work
 * (fences, decks, solar), so only the commercial new, alteration, addition and razing types are kept.
 * The feed has owner and contractor columns, but on the larger commercial rows they are nearly
 * always empty (5 and 14 of 310 when checked 2026-12-18), so it adds almost nothing to the named count.
 */
export type BaltCountyPermitRow = {
  PERMITNO?: string | null;
  APPL_DATE?: number | string | null;
  ISSDATE?: number | string | null;
  OWNER_NAME?: string | null;
  P_ADDRESS?: string | null;
  ZIP?: string | null;
  LANDUSE_TYPE?: string | null;
  DESC_WORK?: string | null;
  OWNERSHIP?: string | null;
  EST_COST?: string | null;
  FLOOR_AREA?: string | null;
  STATUS?: string | null;
  CONTRACTOR?: string | null;
  TYPEDESCRIPTION?: string | null;
  SUBTYPE_DESCRIPTION?: string | null;
};
export const BALT_COUNTY_SOURCE = "baltco_permits";
export const BALT_COUNTY_TYPES = ["Commercial New", "Commercial Alteration", "Commercial Addition", "Commercial Razing"] as const;
const SMALL_TRADE = /\b(sign|sprinkler|solar|tank|antenna|fence|tent)s?\b/i;
const money = (v: string | number | null | undefined): number | null => {
  const n = Number(String(v ?? "").replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
};
const name = (v: string | null | undefined): string | null => {
  const t = plain(v);
  return t.length > 2 ? t : null;
};

export function mapBaltCountyPermit(r: BaltCountyPermitRow): PrivateLead | null {
  const ref = plain(r.PERMITNO);
  if (!ref) return null;
  const type = plain(r.TYPEDESCRIPTION);
  if (!(BALT_COUNTY_TYPES as readonly string[]).includes(type)) return null;
  const value = money(r.EST_COST);
  if (value == null || value < PRIVATE_LEAD_MIN_VALUE) return null;
  const desc = plain(r.DESC_WORK);
  const sub = plain(r.SUBTYPE_DESCRIPTION);
  if (SMALL_TRADE.test(sub) || /^public$/i.test(plain(r.OWNERSHIP)) || /public school/i.test(plain(r.LANDUSE_TYPE))) return null;
  if (isPublicProject(desc) || isPublicOperator(r.OWNER_NAME)) return null;
  const sqft = money(r.FLOOR_AREA);
  return {
    source: BALT_COUNTY_SOURCE,
    ref,
    kind: "permit",
    locality: "Baltimore County, MD",
    title: [...new Set([type, sub, desc.slice(0, 140)].filter(Boolean))].join(" · "),
    address: [plain(r.P_ADDRESS), plain(r.ZIP)].filter(Boolean).join(", ") || null,
    value,
    sqft,
    status: plain(r.STATUS) || null,
    appliedAt: looseDay(r.APPL_DATE),
    issuedAt: looseDay(r.ISSDATE),
    owner: name(r.OWNER_NAME),
    contractor: name(r.CONTRACTOR),
  };
}

/**
 * Baltimore City, Maryland: building permits issued (same owner yes). The city's open data, current
 * to the day. Most rows are rowhouse and single-house work, so houses are left out; apartment
 * buildings stay. A row gives the address, the work, the cost and the current and proposed use.
 * It names no owner and no builder.
 */
export type BaltCityPermitRow = {
  CaseNumber?: string | null;
  Description?: string | null;
  IssuedDate?: number | string | null;
  Address?: string | null;
  ExistingUse?: string | null;
  ProposedUse?: string | null;
  Cost?: number | string | null;
  PermitName?: string | null;
};
export const BALT_CITY_SOURCE = "baltcity_permits";
const BALT_CITY_HOUSE = /^(single family dwelling|two family dwelling|dwelling: (rowhouse|detached|semi-detached))/i;
const BALT_CITY_PUBLIC_USE = /^(library|educational facility: primary|government|fire station|police|recreation center|park)/i;

/**
 * Found 2026-12-18 reading the first stored rows: the city's feed mixes in permits that are one trade's
 * paperwork, not a building job (fire alarm, sprinkler, boiler swaps, electrical service, antenna
 * systems) and amendments to older permits. A permit is that kind when its description OPENS with
 * it; a fit-out that merely mentions sprinklers further down is kept.
 */
const TRADE_ONLY = /\b(fire alarm|sprinkler|boiler|like for like|electrical (permit|circuits|service)|\d+ ?amp\b|das\b|erces|generator|elevator|amend(ed|ment)? (to )?permit|permit amendment|revision to permit|revise permit)|^amend\b/i;
export function isTradeOnlyPermit(desc: string | null | undefined): boolean {
  const head = plain(desc).replace(/^[^A-Za-z0-9]+/, "").slice(0, 70);
  return TRADE_ONLY.test(head);
}

export function mapBaltCityPermit(r: BaltCityPermitRow): PrivateLead | null {
  const ref = plain(r.CaseNumber);
  if (!ref) return null;
  const value = money(r.Cost);
  if (value == null || value < PRIVATE_LEAD_MIN_VALUE) return null;
  const use = plain(r.ProposedUse) || plain(r.ExistingUse);
  if (!use || BALT_CITY_HOUSE.test(use) || BALT_CITY_PUBLIC_USE.test(use)) return null;
  const desc = plain(r.Description);
  const label = plain(r.PermitName);
  if (isPublicProject(desc) || isPublicProject(label) || /\bcity hall\b|\bcity of baltimore\b|\bpublic school/i.test(`${desc} ${label}`)) return null;
  if (/\b(solar|photovoltaic)\b/i.test(desc) || /^alternative energy/i.test(use)) return null;
  if (isTradeOnlyPermit(desc)) return null;
  return {
    source: BALT_CITY_SOURCE,
    ref,
    kind: "permit",
    locality: "Baltimore City, MD",
    title: [...new Set([use, desc.slice(0, 140)].filter(Boolean))].join(" · "),
    address: plain(r.Address) || null,
    value,
    sqft: null,
    status: "Issued",
    appliedAt: null,
    issuedAt: looseDay(r.IssuedDate),
  };
}

/**
 * North Carolina (owner 2026-12-20: "I also want to go into NC and SC"; "do 3": Raleigh, Wake and
 * Cary first). Raleigh and Cary both publish permits in the BLDS open standard, so one mapping
 * serves both; only the cost and owner columns are named differently. Raleigh's rows name the
 * contractor and a phone number. Wake County's own feed is left out: its site's robots file refuses
 * automated reading. Mecklenburg County (Charlotte) is left out on the owner's word ("skip 2"): its
 * terms do not support passing its permit data on.
 */
export type BldsPermitRow = {
  permitnum?: string | null;
  applieddate?: number | string | null;
  issueddate?: number | string | null;
  issuedate?: number | string | null;
  estprojectcost?: number | string | null;
  projectcost?: number | string | null;
  permitclassmapped?: string | null;
  workclassmapped?: string | null;
  workclass?: string | null;
  permittypemapped?: string | null;
  permittypedesc?: string | null;
  statuscurrent?: string | null;
  statuscurrentmapped?: string | null;
  proposedworkdescription?: string | null;
  description?: string | null;
  projectname?: string | null;
  originaladdress1?: string | null;
  originalzip?: string | null;
  totalsqft?: number | string | null;
  contractorcompanyname?: string | null;
  contractorphone?: string | null;
  parcelownername?: string | null;
  ownername?: string | null;
  govtownedprop?: number | string | null;
};
export const RALEIGH_SOURCE = "raleigh_permits";
export const CARY_SOURCE = "cary_permits";
/** The columns asked of Raleigh's layer: the ones the mapping reads and no others. */
export const RALEIGH_FIELDS = "permitnum,applieddate,issueddate,estprojectcost,permitclassmapped,workclassmapped,workclass,permittypemapped,statuscurrent,statuscurrentmapped,proposedworkdescription,description,projectname,originaladdress1,originalzip,totalsqft,contractorcompanyname,contractorphone,parcelownername,govtownedprop";

function mapBldsPermit(r: BldsPermitRow, source: string, locality: string): PrivateLead | null {
  const ref = plain(r.permitnum);
  if (!ref) return null;
  const value = money(r.estprojectcost ?? r.projectcost);
  if (value == null || value < PRIVATE_LEAD_MIN_VALUE) return null;
  // Houses are left out, as everywhere on the list; a row with no class is kept and judged by the rest.
  if (/^residential/i.test(plain(r.permitclassmapped))) return null;
  if (/cancel|void|withdrawn|denied/i.test(`${plain(r.statuscurrentmapped)} ${plain(r.statuscurrent)}`)) return null;
  const owner = name(r.parcelownername ?? r.ownername);
  const desc = plain(r.proposedworkdescription) || plain(r.description);
  const project = plain(r.projectname);
  if (Number(r.govtownedprop) === 1 || isPublicOperator(owner) || isPublicProject(desc) || isPublicProject(project)) return null;
  if (/\b(solar|photovoltaic)\b/i.test(desc) || isTradeOnlyPermit(desc)) return null;
  const type = plain(r.permittypemapped) || plain(r.permittypedesc);
  if (type && !/^building$/i.test(type) && /\b(electrical|mechanical|plumbing|fence|pool|sign|roof|demolition)\b/i.test(type)) return null;
  const work = plain(r.workclassmapped) || plain(r.workclass);
  return {
    source,
    ref,
    kind: "permit",
    locality,
    title: [...new Set([work, project, desc.slice(0, 140)].filter(Boolean))].join(" · ") || "Permit",
    address: [plain(r.originaladdress1), plain(r.originalzip)].filter(Boolean).join(", ") || null,
    value,
    sqft: money(r.totalsqft),
    status: plain(r.statuscurrentmapped) || plain(r.statuscurrent) || null,
    appliedAt: looseDay(r.applieddate),
    issuedAt: looseDay(r.issueddate ?? r.issuedate),
    owner,
    contractor: name(r.contractorcompanyname),
    contractorPhone: plain(r.contractorphone) || null,
  };
}

export const mapRaleighPermit = (r: BldsPermitRow): PrivateLead | null => mapBldsPermit(r, RALEIGH_SOURCE, "Raleigh, NC");
export const mapCaryPermit = (r: BldsPermitRow): PrivateLead | null => mapBldsPermit(r, CARY_SOURCE, "Cary, NC");

/**
 * New York City and Philadelphia (owner 2026-12-20: "we can add GA, FL, PA and NY"; "we need as many
 * sources as we can for all listed states"). Both are the cities' own open data, published for
 * programs to read.
 *
 * New York City: "DOB NOW: Build - Job Application Filings" (data.cityofnewyork.us, w9ak-ipjd). A
 * filing is the application, so these are early. It names the owner's business and the estimated
 * cost; it names the design professional, not a builder, so no contractor is stored from it.
 */
export type NycFilingRow = {
  job_filing_number?: string | null;
  filing_status?: string | null;
  house_no?: string | null;
  street_name?: string | null;
  borough?: string | null;
  owner_s_business_name?: string | null;
  initial_cost?: string | null;
  total_construction_floor_area?: string | null;
  building_type?: string | null;
  job_type?: string | null;
  filing_date?: string | null;
  first_permit_date?: string | null;
  applicant_first_name?: string | null;
  applicant_last_name?: string | null;
  applicant_professional_title?: string | null;
};
export const NYC_SOURCE = "nyc_dob_filings";
export const NYC_FIELDS = "job_filing_number,filing_status,house_no,street_name,borough,owner_s_business_name,initial_cost,total_construction_floor_area,building_type,job_type,filing_date,first_permit_date,applicant_first_name,applicant_last_name,applicant_professional_title";
const NYC_PUBLIC_OWNER = /\b(nyc|n\.y\.c\.|new york city|city of new york|housing authority|nycha|dcas|school construction|mta\b|metropolitan transportation|port authority|dormitory authority|health and hospitals|state of new york)\b/i;

export function mapNycFiling(r: NycFilingRow): PrivateLead | null {
  const ref = plain(r.job_filing_number);
  if (!ref) return null;
  const value = money(r.initial_cost);
  if (value == null || value < PRIVATE_LEAD_MIN_VALUE) return null;
  const job = plain(r.job_type);
  if (!/new building|alteration|demolition/i.test(job)) return null;
  const kind = plain(r.building_type);
  if (/\b(1|one)\s*-?\s*(2|two)?\b.*famil/i.test(kind)) return null;
  if (/withdrawn|disapproved|cancel/i.test(plain(r.filing_status))) return null;
  const owner = name(r.owner_s_business_name);
  if (isPublicOperator(owner) || NYC_PUBLIC_OWNER.test(owner ?? "")) return null;
  const street = [plain(r.house_no), plain(r.street_name)].filter(Boolean).join(" ");
  return {
    source: NYC_SOURCE,
    ref,
    kind: "permit",
    locality: "New York City, NY",
    title: [...new Set([job, kind].filter(Boolean))].join(" · ") || "Job filing",
    address: [street, plain(r.borough)].filter(Boolean).join(", ") || null,
    value,
    sqft: money(r.total_construction_floor_area),
    status: plain(r.filing_status) || null,
    appliedAt: looseDay(r.filing_date),
    issuedAt: looseDay(r.first_permit_date),
    owner: owner && owner.toUpperCase() !== "N/A" ? owner : null,
    designer: nycDesigner(r),
  };
}

/** The filing's applicant when they are a registered architect or professional engineer: "Jane Doe, RA". */
export function nycDesigner(r: NycFilingRow): string | null {
  const title = plain(r.applicant_professional_title).toUpperCase();
  const who = [plain(r.applicant_first_name), plain(r.applicant_last_name)].filter(Boolean).join(" ");
  if (who.length < 4 || !/^(RA|PE|R\.A\.|P\.E\.|REGISTERED ARCHITECT|PROFESSIONAL ENGINEER)$/.test(title)) return null;
  const kind = /^R|ARCHITECT/.test(title) ? "RA" : "PE";
  return `${who.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase())}, ${kind}`;
}

/**
 * Philadelphia: Licenses and Inspections "permits" table (phl.carto.com). Commercial building
 * permits only. The city gives no cost, so the kind of work stands in for size: new construction,
 * additions, alterations and full demolitions are kept, and one-trade paperwork is left out. Rows
 * name the contractor.
 */
export type PhillyPermitRow = {
  permitnumber?: string | null;
  permittype?: string | null;
  permitdescription?: string | null;
  commercialorresidential?: string | null;
  typeofwork?: string | null;
  approvedscopeofwork?: string | null;
  permitissuedate?: string | null;
  status?: string | null;
  contractorname?: string | null;
  address?: string | null;
  zip?: string | null;
  opa_owner?: string | null;
};
export const PHILLY_SOURCE = "philly_permits";
export const PHILLY_FIELDS = "permitnumber,permittype,permitdescription,commercialorresidential,typeofwork,approvedscopeofwork,permitissuedate,status,contractorname,address,zip,opa_owner";
const PHILLY_PUBLIC_OWNER = /\b(city of phila|philadelphia (housing|redevelopment|authority)|school district|septa|commonwealth of p)/i;

export function mapPhillyPermit(r: PhillyPermitRow): PrivateLead | null {
  const ref = plain(r.permitnumber);
  if (!ref) return null;
  if (!/^commercial$/i.test(plain(r.commercialorresidential)) || !/^building$/i.test(plain(r.permittype))) return null;
  const work = plain(r.typeofwork);
  if (!/new construction|addition|alteration|demolition/i.test(work) || /minor|sign|fence|tent/i.test(work)) return null;
  if (/denied|withdrawn|cancel|revoked/i.test(plain(r.status))) return null;
  const scope = plain(r.approvedscopeofwork);
  const owner = name(r.opa_owner);
  if (isPublicOperator(owner) || PHILLY_PUBLIC_OWNER.test(owner ?? "") || isPublicProject(scope)) return null;
  if (/\b(solar|photovoltaic)\b/i.test(scope) || isTradeOnlyPermit(scope)) return null;
  return {
    source: PHILLY_SOURCE,
    ref,
    kind: "permit",
    locality: "Philadelphia, PA",
    title: [...new Set([work, scope.slice(0, 140)].filter(Boolean))].join(" · ") || "Building permit",
    address: [plain(r.address), plain(r.zip).slice(0, 5)].filter(Boolean).join(", ") || null,
    value: null,
    sqft: null,
    status: plain(r.status) || null,
    appliedAt: null,
    issuedAt: looseDay(r.permitissuedate),
    owner,
    contractor: name(r.contractorname),
  };
}

/**
 * Orlando, Florida: the city's "Permit Applications" open dataset (data.cityoforlando.net,
 * ryhf-m453), linked from the city's own "View Permitting Data" page. Applications, so early. Rows
 * give the estimated cost, the project name, the owner, and the contractor with a phone number.
 */
export type OrlandoPermitRow = {
  permit_number?: string | null;
  application_type?: string | null;
  worktype?: string | null;
  permit_address?: string | null;
  property_owner_name?: string | null;
  contractor_name?: string | null;
  contractor_phone_number?: string | null;
  plan_review_type?: string | null;
  estimated_cost?: string | number | null;
  processed_date?: string | null;
  issue_permit_date?: string | null;
  project_name?: string | null;
  application_status?: string | null;
  square_footage?: string | number | null;
};
export const ORLANDO_SOURCE = "orlando_permits";
export const ORLANDO_FIELDS = "permit_number,application_type,worktype,permit_address,property_owner_name,contractor_name,contractor_phone_number,plan_review_type,estimated_cost,processed_date,issue_permit_date,project_name,application_status,square_footage";
const ORLANDO_HOUSE = /\b(residential|single[- ]family|1\s*(&|and|\/|-)?\s*2\s*family|duplex|townho|mobile home)\b/i;

export function mapOrlandoPermit(r: OrlandoPermitRow): PrivateLead | null {
  const ref = plain(r.permit_number);
  if (!ref) return null;
  const value = money(r.estimated_cost);
  if (value == null || value < PRIVATE_LEAD_MIN_VALUE) return null;
  const type = plain(r.application_type);
  if (!/building|demolition|site/i.test(type) || /sign|fence|roof|pool|tent/i.test(type)) return null;
  const work = plain(r.worktype);
  const review = plain(r.plan_review_type);
  if (ORLANDO_HOUSE.test(review) || ORLANDO_HOUSE.test(work) || ORLANDO_HOUSE.test(type)) return null;
  if (/withdrawn|cancel|void|denied|expired/i.test(plain(r.application_status))) return null;
  const owner = name(r.property_owner_name);
  const project = plain(r.project_name);
  if (isPublicOperator(owner) || isPublicProject(project) || /\bcity of orlando\b|orange county (public|government|bcc)/i.test(`${owner ?? ""} ${project}`)) return null;
  if (/\b(solar|photovoltaic)\b/i.test(`${work} ${project}`) || isTradeOnlyPermit(project) || isTradeOnlyPermit(work)) return null;
  return {
    source: ORLANDO_SOURCE,
    ref,
    kind: "permit",
    locality: "Orlando, FL",
    title: [...new Set([work || type, project.slice(0, 140)].filter(Boolean))].join(" · ") || "Permit application",
    address: plain(r.permit_address) || null,
    value,
    sqft: money(r.square_footage),
    status: plain(r.application_status) || null,
    appliedAt: looseDay(r.processed_date),
    issuedAt: looseDay(r.issue_permit_date),
    owner,
    contractor: name(r.contractor_name),
    contractorPhone: plain(r.contractor_phone_number) || null,
  };
}

/**
 * Boston, Massachusetts (owner 2026-12-20: "East Coast gaps"): the city's "Approved Building
 * Permits" file on its open data site, refreshed daily. The site's lookup service is closed to
 * automated readers, so the whole published file is downloaded once a day and read row by row.
 * Rows give the permit type, the scope, the declared value, the occupancy type, the square feet
 * and the address. The applicant is usually a person and is not read; the owner is kept only when
 * it reads as a company.
 */
export type BostonPermitRow = Record<string, string | undefined>;
export const BOSTON_SOURCE = "boston_ma_permits";
const BOSTON_COMPANY = /\b(llc|l\.l\.c|inc|corp|corporation|company|co\b|lp|llp|ltd|trust|trs|realty|properties|partners|associates|holdings|group|development|ventures|bank|university|college|hospital|church)\b/i;

export function mapBostonPermit(r: BostonPermitRow): PrivateLead | null {
  const ref = plain(r.permitnumber);
  if (!ref) return null;
  const value = money(r.declared_valuation);
  if (value == null || value < PRIVATE_LEAD_MIN_VALUE) return null;
  const type = plain(r.permittypedescr);
  if (!/long form|erect|new construction|foundation|short form/i.test(type) || /amendment/i.test(type)) return null;
  const occupancy = plain(r.occupancytype);
  if (/^1-|^1unit|^2unit|^3unit|^4unit/i.test(occupancy)) return null;
  if (/void|revoked|denied|cancel|expired/i.test(plain(r.status))) return null;
  const work = plain(r.description);
  const scope = plain(r.comments);
  const ownerRaw = plain(r.owner);
  if (isPublicProject(scope) || /\b(city of boston|boston public|boston housing auth|boston redevelopment|bpda|commonwealth of mass|\bmbta\b|massport|mass(achusetts)? bay transp|united states)/i.test(`${ownerRaw} ${scope}`)) return null;
  if (/\b(solar|photovoltaic)\b/i.test(`${work} ${scope}`) || isTradeOnlyPermit(scope) || isTradeOnlyPermit(work)) return null;
  const street = plain(r.address);
  const city = plain(r.city) || "Boston";
  const zip = plain(r.zip);
  return {
    source: BOSTON_SOURCE,
    ref,
    kind: "permit",
    locality: "Boston, MA",
    title: [...new Set([type, work, scope.slice(0, 160)].filter(Boolean))].join(" · ") || "Building permit",
    address: street ? `${street}, ${city}, MA${zip ? ` ${zip}` : ""}` : null,
    value,
    sqft: money(r.sq_feet),
    status: plain(r.status) || "Issued",
    appliedAt: null,
    issuedAt: looseDay(r.issued_date),
    owner: BOSTON_COMPANY.test(ownerRaw) ? name(ownerRaw) : null,
  };
}

/**
 * Reads CSV text a piece at a time and hands back each finished row as a record keyed by the
 * header row (lower-cased). Quoted fields may hold commas, quotes and line breaks. Used for files
 * too large to hold in memory whole.
 */
export function csvRowReader(onRow: (row: Record<string, string>) => void): { push: (chunk: string) => void; end: () => void } {
  let header: string[] | null = null;
  let field = "";
  let row: string[] = [];
  let quoted = false;
  let quotePending = false;
  const finishRow = () => {
    row.push(field);
    field = "";
    if (row.length > 1 || row[0] !== "") {
      if (!header) header = row.map((h) => h.trim().toLowerCase());
      else {
        const rec: Record<string, string> = {};
        for (let i = 0; i < header.length; i++) rec[header[i]] = row[i] ?? "";
        onRow(rec);
      }
    }
    row = [];
  };
  const push = (chunk: string) => {
    for (let i = 0; i < chunk.length; i++) {
      const c = chunk[i];
      if (quoted) {
        if (quotePending) {
          quotePending = false;
          if (c === '"') { field += '"'; continue; }
          quoted = false;
        } else if (c === '"') { quotePending = true; continue; } else { field += c; continue; }
      }
      if (c === '"') quoted = true;
      else if (c === ",") { row.push(field); field = ""; }
      else if (c === "\n") finishRow();
      else if (c !== "\r") field += c;
    }
  };
  const end = () => { if (field !== "" || row.length) finishRow(); };
  return { push, end };
}

/**
 * Charlotte, North Carolina (owner 2026-12-20: "test it"): the City of Charlotte's own "Land
 * Development Commercial Projects" map layer: commercial site and construction plans in review,
 * with the project name, the address, the kind of review and the status. These are plans filed
 * with the city before building permits, so they are early-stage. No cost, owner or builder is
 * given. Mecklenburg County's permit file is not read: the county says it does not support
 * secondary distribution of that data.
 */
export type CharlottePlanRow = {
  ProjectNumber?: string | null;
  ProjectName?: string | null;
  ProjectType?: string | null;
  OpenDate?: number | string | null;
  Status?: string | null;
  StatusDate?: number | string | null;
  Address?: string | null;
  Category?: string | null;
};
export const CHARLOTTE_SOURCE = "charlotte_nc_plans";
export const CHARLOTTE_FIELDS = "ProjectNumber,ProjectName,ProjectType,OpenDate,Status,StatusDate,Address,Category";

export function mapCharlottePlan(r: CharlottePlanRow): PrivateLead | null {
  const ref = plain(r.ProjectNumber);
  const project = plain(r.ProjectName);
  if (!ref || !project) return null;
  const status = plain(r.Status);
  if (/withdrawn|void|no show|not eligible|replaced|closed/i.test(status) || /^closed$/i.test(plain(r.Category))) return null;
  const type = plain(r.ProjectType);
  if (/targeted question|minor plat/i.test(type)) return null;
  if (isPublicProject(project) || /\b(cms|charlotte[- ]mecklenburg|city of charlotte|mecklenburg county|cats\b|clt airport|charlotte douglas|charlotte water|fire station|police|library|elementary|middle school|high school|public school|park and rec|greenway)\b/i.test(project)) return null;
  const stage = /pre-?submittal|sketch/i.test(type) ? "Pre-submittal meeting" : /revision/i.test(type) ? "Revision to an approved plan" : /construction plan/i.test(type) ? "Land development construction plan" : "Commercial plan review";
  const address = plain(r.Address);
  return {
    source: CHARLOTTE_SOURCE,
    ref,
    kind: "plan",
    locality: "Charlotte, NC",
    title: [...new Set([stage, project.slice(0, 140)])].join(" · "),
    address: address || null,
    value: null,
    sqft: null,
    status: status || null,
    appliedAt: looseDay(r.OpenDate),
    issuedAt: null,
  };
}

/**
 * City of Miami, Florida: "Building Permits Since 2014" (the city's ArcGIS open data, reloaded
 * daily). Read by plan-created date, so applications show before they are issued. Rows give the
 * scope of work, the total cost and the contractor's company; they name no owner.
 */
export type MiamiPermitRow = {
  PermitNumber?: string | null;
  ApplicationNumber?: string | null;
  ProcessNumber?: string | null;
  PropertyType?: string | null;
  ScopeofWork?: string | null;
  WorkItems?: string | null;
  TotalCost?: string | number | null;
  TotalSQFT?: number | string | null;
  CompanyName?: string | null;
  DeliveryAddress?: string | null;
  IssuedDate?: number | string | null;
  PlanCreatedDate?: number | string | null;
  BuildingPermitStatusDescription?: string | null;
};
export const MIAMI_SOURCE = "miami_permits";
export const MIAMI_FIELDS = "PermitNumber,ApplicationNumber,ProcessNumber,PropertyType,ScopeofWork,WorkItems,TotalCost,TotalSQFT,CompanyName,DeliveryAddress,IssuedDate,PlanCreatedDate,BuildingPermitStatusDescription";

export function mapMiamiPermit(r: MiamiPermitRow): PrivateLead | null {
  const ref = plain(r.PermitNumber) || plain(r.ApplicationNumber) || plain(r.ProcessNumber);
  if (!ref) return null;
  const value = money(r.TotalCost);
  if (value == null || value < PRIVATE_LEAD_MIN_VALUE) return null;
  const kind = plain(r.PropertyType);
  if (/resid|single|duplex/i.test(kind)) return null;
  if (/cancel|void|withdrawn|denied|expired|revoked/i.test(plain(r.BuildingPermitStatusDescription))) return null;
  const scope = plain(r.ScopeofWork);
  const items = plain(r.WorkItems);
  if (isPublicProject(scope) || /\bcity of miami\b|miami-dade county|school board/i.test(scope)) return null;
  if (/\b(solar|photovoltaic)\b/i.test(`${scope} ${items}`) || isTradeOnlyPermit(scope)) return null;
  return {
    source: MIAMI_SOURCE,
    ref,
    kind: "permit",
    locality: "Miami, FL",
    title: [...new Set([kind, scope.slice(0, 140) || items.slice(0, 140)].filter(Boolean))].join(" · ") || "Building permit",
    address: plain(r.DeliveryAddress) || null,
    value,
    sqft: money(r.TotalSQFT),
    status: plain(r.BuildingPermitStatusDescription) || null,
    appliedAt: looseDay(r.PlanCreatedDate),
    issuedAt: looseDay(r.IssuedDate),
    contractor: name(r.CompanyName),
  };
}

/**
 * New Jersey, statewide (owner 2026-12-20: "Might as well add the entire eastern seaboard"): the
 * Department of Community Affairs' "NJ Construction Permit Data" (data.nj.gov, w9se-dmra), which
 * every municipality reports into; reloaded about monthly, public domain. Rows give the town, the
 * county, the tax block and lot, the kind of permit, the use group, the cost and the square feet.
 * They give no street address and name no owner or contractor. One- and two-family houses and
 * public buildings are left out.
 */
export type NjPermitRow = {
  pk?: string | null;
  comu?: string | null;
  recordid?: string | null;
  muniname?: string | null;
  county?: string | null;
  block?: string | null;
  lot?: string | null;
  permitno?: string | null;
  status?: string | null;
  permitdate?: string | null;
  permittypedesc?: string | null;
  squarefeet?: string | number | null;
  constcost?: string | number | null;
  usegroup?: string | null;
  usegroupdesc?: string | null;
  public?: string | null;
  storage?: string | null;
};
export const NJ_SOURCE = "nj_dca_permits";
export const NJ_FIELDS = "pk,comu,recordid,muniname,county,block,lot,permitno,status,permitdate,permittypedesc,squarefeet,constcost,usegroup,usegroupdesc,public,storage";
const titleCase = (v: string): string => v.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());

export function mapNjPermit(r: NjPermitRow): PrivateLead | null {
  const ref = plain(r.pk) || [plain(r.comu), plain(r.recordid)].filter(Boolean).join("-");
  if (!ref || !plain(r.muniname)) return null;
  if (plain(r.status).toUpperCase() !== "P") return null;
  const value = money(r.constcost);
  if (value == null || value < PRIVATE_LEAD_MIN_VALUE) return null;
  if (plain(r.public).toUpperCase() === "X" || plain(r.storage).toUpperCase() === "X") return null;
  const use = plain(r.usegroup).toUpperCase();
  if (/^R-?[345]\b/.test(use)) return null;
  const town = titleCase(plain(r.muniname));
  const county = titleCase(plain(r.county));
  const lot = [plain(r.block) ? `Block ${plain(r.block)}` : "", plain(r.lot) ? `Lot ${plain(r.lot)}` : ""].filter(Boolean).join(", ");
  return {
    source: NJ_SOURCE,
    ref,
    kind: "permit",
    locality: `${town}, NJ`,
    title: [...new Set([plain(r.permittypedesc), plain(r.usegroupdesc) || use].filter(Boolean))].join(" · ") || "Construction permit",
    address: [lot, county ? `${county} County` : ""].filter(Boolean).join(", ") || null,
    value,
    sqft: money(r.squarefeet),
    status: "Permit issued",
    appliedAt: null,
    issuedAt: looseDay(r.permitdate),
  };
}

/**
 * Hartford, Connecticut: "Building Permits 20200101 to Current" (the city's open data, loaded
 * nightly from its permit system, public domain). Rows give the record type, a description, the
 * address, the total construction cost, and the opened and issued dates. They name no owner or
 * contractor.
 */
export type HartfordPermitRow = {
  RECORD_ID?: string | null;
  DESCRIPTION?: string | null;
  DATE_OPENED?: string | null;
  RECORD_TYPE_TYPE?: string | null;
  B1_APP_TYPE_ALIAS?: string | null;
  RECORD_STATUS?: string | null;
  PROPERTY_ADDRESS?: string | null;
  PROPERTY_ZIP?: string | null;
  Total_Construction_Cost?: number | string | null;
  DateIssued?: number | string | null;
};
export const HARTFORD_SOURCE = "hartford_permits";
export const HARTFORD_FIELDS = "RECORD_ID,DESCRIPTION,DATE_OPENED,RECORD_TYPE_TYPE,B1_APP_TYPE_ALIAS,RECORD_STATUS,PROPERTY_ADDRESS,PROPERTY_ZIP,Total_Construction_Cost,DateIssued";

export function mapHartfordPermit(r: HartfordPermitRow): PrivateLead | null {
  const ref = plain(r.RECORD_ID);
  if (!ref) return null;
  const value = money(r.Total_Construction_Cost);
  if (value == null || value < PRIVATE_LEAD_MIN_VALUE) return null;
  const type = plain(r.B1_APP_TYPE_ALIAS) || plain(r.RECORD_TYPE_TYPE);
  if (/resid|1\s*(&|and|-)?\s*2\s*family|single family/i.test(type)) return null;
  if (/electrical|plumbing|mechanical|sign|fence|roof|solar|tank|tent|sprinkler|fire alarm/i.test(type)) return null;
  if (/void|withdrawn|cancel|denied|expired/i.test(plain(r.RECORD_STATUS))) return null;
  const desc = plain(r.DESCRIPTION);
  if (isPublicProject(desc) || /\bcity of hartford\b|board of education|state of connecticut/i.test(desc)) return null;
  if (/\b(solar|photovoltaic)\b/i.test(desc) || isTradeOnlyPermit(desc)) return null;
  return {
    source: HARTFORD_SOURCE,
    ref,
    kind: "permit",
    locality: "Hartford, CT",
    title: [...new Set([type, desc.slice(0, 140)].filter(Boolean))].join(" · ") || "Building permit",
    address: [plain(r.PROPERTY_ADDRESS), plain(r.PROPERTY_ZIP).slice(0, 5)].filter(Boolean).join(", ") || null,
    value,
    sqft: null,
    status: plain(r.RECORD_STATUS) || null,
    appliedAt: looseDay(r.DATE_OPENED),
    issuedAt: looseDay(r.DateIssued),
  };
}

/**
 * Miami-Dade County, Florida: "miamidade_permit_data" (the county's ArcGIS open data: permits the
 * county itself issues, mostly in the unincorporated area). Rows give the kind of work, the
 * proposed use, the estimated value, the owner, the contractor with a phone number, and the
 * architect. Only commercial building permits are read.
 */
export type MiamiDadePermitRow = {
  PermitNumber?: string | null;
  ProcessNumber?: string | null;
  PermitIssuedDate?: string | number | null;
  ApplicationDate?: string | number | null;
  PermitType?: string | null;
  ResidentialCommercial?: string | null;
  EstimatedValue?: string | number | null;
  ApplicationTypeDescription?: string | null;
  ProposedUseDescription?: string | null;
  DetailDescriptionComments?: string | null;
  OwnerName?: string | null;
  PropertyAddress?: string | null;
  ArchitectName?: string | null;
  ContractorName?: string | null;
  ContractorPhone?: string | null;
  SquareFootage?: string | number | null;
  City?: string | null;
};
export const MIAMI_DADE_SOURCE = "miami_dade_permits";
export const MIAMI_DADE_FIELDS = "PermitNumber,ProcessNumber,PermitIssuedDate,ApplicationDate,PermitType,ResidentialCommercial,EstimatedValue,ApplicationTypeDescription,ProposedUseDescription,DetailDescriptionComments,OwnerName,PropertyAddress,ArchitectName,ContractorName,ContractorPhone,SquareFootage,City";
const NOT_A_FIRM = /^(owner|owner[- ]builder|not listed|none|n\/?a|unknown|tbd)$/i;

export function mapMiamiDadePermit(r: MiamiDadePermitRow): PrivateLead | null {
  const ref = plain(r.PermitNumber) || plain(r.ProcessNumber);
  if (!ref) return null;
  if (plain(r.PermitType).toUpperCase() !== "BLDG" || plain(r.ResidentialCommercial).toUpperCase() !== "C") return null;
  const value = money(r.EstimatedValue);
  if (value == null || value < PRIVATE_LEAD_MIN_VALUE) return null;
  const use = plain(r.ProposedUseDescription);
  if (/single fam|duplex|town ?house|mobile home/i.test(use)) return null;
  const work = plain(r.ApplicationTypeDescription);
  if (/sign|fence|roof|pool|tent|awning|shutter|window|door/i.test(work)) return null;
  const desc = plain(r.DetailDescriptionComments);
  const owner = name(r.OwnerName);
  if (isPublicOperator(owner) || isPublicProject(desc) || /miami[- ]dade county|school board|\bcity of\b|state of florida/i.test(`${owner ?? ""} ${desc}`)) return null;
  if (/\b(solar|photovoltaic)\b/i.test(desc) || isTradeOnlyPermit(desc)) return null;
  const firm = plain(r.ContractorName);
  const architect = plain(r.ArchitectName);
  const phone = plain(r.ContractorPhone).replace(/\D/g, "");
  const town = plain(r.City);
  return {
    source: MIAMI_DADE_SOURCE,
    ref,
    kind: "permit",
    locality: "Miami-Dade County, FL",
    title: [...new Set([work, use, desc.slice(0, 140)].filter(Boolean))].join(" · ") || "Building permit",
    address: [plain(r.PropertyAddress), town].filter(Boolean).join(", ") || null,
    value,
    sqft: money(r.SquareFootage),
    status: looseDay(r.PermitIssuedDate) ? "Issued" : "Applied",
    appliedAt: looseDay(r.ApplicationDate),
    issuedAt: looseDay(r.PermitIssuedDate),
    owner,
    contractor: firm && !NOT_A_FIRM.test(firm) ? name(firm) : null,
    contractorPhone: phone.length === 10 ? `${phone.slice(0, 3)}-${phone.slice(3, 6)}-${phone.slice(6)}` : null,
    designer: architect && !NOT_A_FIRM.test(architect) ? name(architect) : null,
  };
}

/**
 * DeKalb County, Georgia (metro Atlanta): "Hansen Building Applications" on the county's GIS
 * server. Rows give the application name, the work, the occupancy type, the declared valuation,
 * the square footage and the address. The contact on a row is the person who applied, so it is
 * not read: no owner or contractor is taken from this source.
 */
export type DekalbPermitRow = {
  applicationNumber?: string | null;
  applicationName?: string | null;
  applicationDateTime?: number | string | null;
  issuedDateTime?: number | string | null;
  declaredValuation?: string | number | null;
  comments?: string | null;
  locationLine1?: string | null;
  OccupancyTypeDescription?: string | null;
  WorkTypeDescription?: string | null;
  squareFootage?: string | number | null;
  statusDescription?: string | null;
  processState?: string | null;
};
export const DEKALB_SOURCE = "dekalb_ga_permits";
export const DEKALB_FIELDS = "applicationNumber,applicationName,applicationDateTime,issuedDateTime,declaredValuation,comments,locationLine1,OccupancyTypeDescription,WorkTypeDescription,squareFootage,statusDescription,processState";

export function mapDekalbPermit(r: DekalbPermitRow): PrivateLead | null {
  const ref = plain(r.applicationNumber);
  if (!ref) return null;
  const value = money(r.declaredValuation);
  if (value == null || value < PRIVATE_LEAD_MIN_VALUE) return null;
  const use = plain(r.OccupancyTypeDescription);
  if (!use || /single family|duplex|town ?ho|mobile|manufactured|residential accessory/i.test(use)) return null;
  const work = plain(r.WorkTypeDescription);
  if (/sign|fence|roof|pool|tent|electrical|plumbing|mechanical|hvac|low voltage/i.test(work)) return null;
  if (/void|withdrawn|cancel|denied|expired|closed/i.test(plain(r.statusDescription))) return null;
  const project = plain(r.applicationName);
  const desc = plain(r.comments);
  if (isPublicProject(`${project} ${desc}`) || /dekalb county|board of education|\bmarta\b|state of georgia|\bcity of\b/i.test(`${project} ${desc}`)) return null;
  if (/\b(solar|photovoltaic)\b/i.test(desc) || isTradeOnlyPermit(desc)) return null;
  const sqft = money(r.squareFootage);
  return {
    source: DEKALB_SOURCE,
    ref,
    kind: "permit",
    locality: "DeKalb County, GA",
    title: [...new Set([work === "County Review" ? "" : work, use, project.slice(0, 80), desc.slice(0, 140)].filter(Boolean))].join(" · ") || "Building application",
    address: plain(r.locationLine1) ? `${plain(r.locationLine1)}, DeKalb County, GA` : null,
    value,
    sqft: sqft != null && sqft >= 100 ? sqft : null,
    status: plain(r.processState) || plain(r.statusDescription) || null,
    appliedAt: looseDay(r.applicationDateTime),
    issuedAt: looseDay(r.issuedDateTime),
  };
}

/**
 * Owner 2026-12-20 ("is the count and everything on the homepage accurate?"): the homepage counts
 * the Virginia early-stage projects read by hand on 2026-12-17, but they lived only on the public
 * page, so a subscriber's emailed list did not carry them. They are stored like any other early
 * plan, as the page describes them: what, where and the stage. No names were kept for these rows.
 */
export const VA_EARLY_SOURCE = "va_early_plans";
export function mapVaEarly(r: { region: string; what: string; where: string; stage: string }): PrivateLead | null {
  const what = plain(r.what);
  const where = plain(r.where);
  if (!what || !where) return null;
  const ref = `${where}-${what}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 90);
  return {
    source: VA_EARLY_SOURCE,
    ref,
    kind: "plan",
    locality: `${where}, VA`,
    title: what.slice(0, 220),
    address: null,
    value: null,
    sqft: null,
    status: plain(r.stage) || null,
    appliedAt: "2026-12-17",
    issuedAt: null,
  };
}

/**
 * Projects read by hand (owner 2026-12-20: "is there anything we can do by hand instead of a reader
 * like we have done before?"; "yes"). Where a state has no feed, the public planning board agendas
 * and staff reports are read once a week and the building projects on them are typed into
 * src/data/hand-read-projects.json. Early-stage: no cost. House-lot subdivisions and public
 * buildings are not entered. An individual person named on an agenda is not entered; a company is.
 */
export type HandReadRow = {
  ref: string;
  locality: string;
  title: string;
  address: string | null;
  sqft: number | null;
  status: string;
  /** The day of the meeting or report the project was read from. */
  seen: string;
  owner: string | null;
  designer: string | null;
  /** The company named as contractor on the permit, when the source gives one. Shown on the paid list only. */
  contractor?: string | null;
  sourceName: string;
};
export const HAND_READ_SOURCE = "hand_read_plans";
/** Owner 2026-12-20 (a Birmingham cleaning contractor asked to subscribe): Alabama hand-read entries are stored under their own source so Birmingham can be sold as a market. */
export const BIRMINGHAM_SOURCE = "birmingham_al_plans";
/** Owner 2026-12-26 (Richmond, Chesterfield County and Colonial Heights have no current feed): Virginia hand-read entries get their own source so they land on the Virginia list. */
export const VA_HAND_SOURCE = "va_hand_plans";

export function mapHandRead(r: HandReadRow): PrivateLead | null {
  const ref = plain(r.ref);
  const title = plain(r.title);
  const locality = plain(r.locality);
  if (!ref || !title || !/, [A-Z]{2}$/.test(locality) || !/^\d{4}-\d{2}-\d{2}$/.test(plain(r.seen))) return null;
  return {
    source: /, AL$/.test(locality) ? BIRMINGHAM_SOURCE : /, VA$/.test(locality) ? VA_HAND_SOURCE : HAND_READ_SOURCE,
    ref,
    kind: "plan",
    locality,
    title: title.slice(0, 220),
    address: plain(r.address) || null,
    value: null,
    sqft: typeof r.sqft === "number" && r.sqft >= 100 ? Math.round(r.sqft) : null,
    status: plain(r.status) || null,
    appliedAt: r.seen,
    issuedAt: null,
    owner: plain(r.owner) || null,
    designer: plain(r.designer) || null,
    contractor: plain(r.contractor ?? "") || null,
  };
}

/**
 * Delaware, statewide (owner 2026-12-20: "find more sources in states where coverage is thin";
 * "might have to do those differently"). Delaware has no usable permit feed, so this reads a
 * different kind of record: the Office of State Planning Coordination's list of development
 * applications that the counties and towns approved, with the project name, the town, the parcel
 * and the non-residential square footage. The state adds a year at a time, so these are approved
 * plans, not this week's filings. No cost, owner or builder is given. Housing-only plans are left out.
 */
export type DelawareDevRow = {
  GLOBALID?: string | null;
  OBJECTID?: number | null;
  JURISDICTION?: string | null;
  PARCEL_ID?: string | null;
  R_NR?: string | null;
  R_UNITS?: number | null;
  NR_SF?: number | null;
  NOTES?: string | null;
  RECTYPE?: string | null;
  COUNTY?: string | null;
  P_YEAR?: string | null;
};
export const DELAWARE_SOURCE = "delaware_dev_plans";
/** A plan smaller than this is a shed or a kiosk, not a job worth a call. */
export const DELAWARE_MIN_SQFT = 2000;

export function mapDelawareDevApp(r: DelawareDevRow): PrivateLead | null {
  const ref = plain(r.GLOBALID).replace(/[{}]/g, "") || (r.OBJECTID != null ? `de-${r.OBJECTID}` : "");
  if (!ref) return null;
  const type = plain(r.R_NR).toUpperCase();
  if (type !== "NR" && type !== "MIXED") return null;
  const sqft = typeof r.NR_SF === "number" && r.NR_SF > 0 ? Math.round(r.NR_SF) : null;
  const units = typeof r.R_UNITS === "number" && r.R_UNITS > 0 ? Math.round(r.R_UNITS) : 0;
  if ((sqft ?? 0) < DELAWARE_MIN_SQFT && !(type === "MIXED" && units >= 5)) return null;
  const name = plain(r.NOTES);
  if (!name) return null;
  if (isPublicProject(name) || /(school district|state of delaware|city of|town of|county of|fire (co|company|station)|library|police)/i.test(name)) return null;
  const year = /^\d{4}$/.test(plain(r.P_YEAR)) ? plain(r.P_YEAR) : "";
  const town = plain(r.JURISDICTION);
  const county = plain(r.COUNTY).replace(/ county$/i, "");
  const place = town && !/county$/i.test(town) ? `${town}, DE` : county ? `${county} County, DE` : "Delaware";
  const parcel = plain(r.PARCEL_ID);
  return {
    source: DELAWARE_SOURCE,
    ref,
    kind: "plan",
    locality: place,
    title: [...new Set(["Approved development plan", name.slice(0, 120), sqft ? `${sqft.toLocaleString("en-US")} sq ft non-residential` : "", units ? `${units} homes` : ""].filter(Boolean))].join(" · "),
    address: parcel ? `Parcel ${parcel}, ${place}` : null,
    value: null,
    sqft,
    status: year ? `Plan approved ${year}` : "Plan approved",
    appliedAt: year ? `${year}-12-31` : null,
    issuedAt: null,
  };
}

/**
 * Charleston, South Carolina (owner 2026-12-20: "do it"): the city's Technical Review Committee
 * agendas, posted weekly as PDFs. Each lists the site plans under review with the project name,
 * the address, the city's project number, the owner and the applicant, which is the engineering
 * or design firm. These are early-stage plans: no cost is given. The contact person on each entry
 * is not read. Subdivision plats (house lots) and public owners are left out.
 */
export const CHARLESTON_SOURCE = "charleston_sc_plans";
const CHS_LABELS = ["Project Classification:", "Address:", "City Project ID#:", "City Project ID #:", "Location:", "Submittal Review #:", "Primary TMS:", "TMS#:", "TMS #:", "Acres:", "# Lots:", "# Units:", "Lots:", "Units:", "Zoning:", "Owner:", "Applicant:", "Contact:", "Board Approval Required:", "Board Approval:", "Council District:", "Misc notes:", "Summary:", "RESULTS:"];
const chsTitle = (v: string) => v.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/\b(Llc|Lp|Llp|Ii|Iii|Sc)\b/g, (m) => m.toUpperCase());

/** One entry's labelled values: the text after each label, up to the next label. */
function chsFields(block: string): Record<string, string> {
  const hits: { label: string; at: number; end: number }[] = [];
  for (const label of CHS_LABELS) {
    let from = 0;
    for (;;) {
      const at = block.indexOf(label, from);
      if (at < 0) break;
      hits.push({ label, at, end: at + label.length });
      from = at + label.length;
    }
  }
  hits.sort((a, b) => a.at - b.at || b.label.length - a.label.length);
  const out: Record<string, string> = {};
  let last = -1;
  for (let i = 0; i < hits.length; i++) {
    if (hits[i].at < last) continue; // a shorter label found inside a longer one
    last = hits[i].end;
    const next = hits.slice(i + 1).find((h) => h.at >= hits[i].end);
    const key = hits[i].label.replace(/[:#]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
    if (!(key in out)) out[key] = block.slice(hits[i].end, next ? next.at : block.length).replace(/\s+/g, " ").trim();
  }
  return out;
}

/** The site plans on one agenda. `meetingDay` is the agenda's date, YYYY-MM-DD. */
export function parseCharlestonAgenda(text: string, meetingDay: string): PrivateLead[] {
  const flat = text.replace(/\u00a0/g, " ");
  const starts = [...flat.matchAll(/#\s*(\d{1,2})\.\s+/g)].map((m) => m.index ?? 0);
  const leads: PrivateLead[] = [];
  for (let i = 0; i < starts.length; i++) {
    const block = flat.slice(starts[i], i + 1 < starts.length ? starts[i + 1] : flat.length);
    const f = chsFields(block);
    const cls = f["project classification"] ?? "";
    if (!/site plan/i.test(cls)) continue;
    const ref = (/TRC-[A-Z]{1,4}\d{4}-\d{3,7}/.exec(f["city project id"] ?? block) ?? [""])[0];
    if (!ref) continue;
    const head = block.replace(/^#\s*\d{1,2}\.\s+/, "").split(/Project Classification:/)[0];
    const projectName = plain(head.replace(/\beReview\b/gi, " ").replace(/\b\d{1,2}:\d{2}\b\s*(am|pm)?/gi, " "));
    const owner = name(f["owner"]);
    if (isPublicOperator(owner) || isPublicProject(projectName) || /charleston county|city of charleston|school district|state of south carolina|housing authority|\bscdot\b|\bcarta\b/i.test(`${owner ?? ""} ${projectName}`)) continue;
    const notes = plain(f["misc notes"] ?? f["summary"] ?? "");
    const acres = Number((f["acres"] ?? "").replace(/[^\d.]/g, ""));
    const units = Number((f["# units"] ?? f["units"] ?? "").replace(/[^\d]/g, ""));
    const review = (f["submittal review"] ?? "").replace(/[^\d]/g, "");
    const street = plain(f["address"] ?? "");
    const area = plain(f["location"] ?? "");
    leads.push({
      source: CHARLESTON_SOURCE,
      ref,
      kind: "plan",
      locality: area ? `Charleston, SC (${chsTitle(area)})` : "Charleston, SC",
      title: [...new Set(["Site plan", chsTitle(projectName).slice(0, 90), notes.slice(0, 140), units > 0 ? `${units} units` : "", acres > 0 ? `${acres} acres` : ""].filter(Boolean))].join(" · "),
      address: street ? `${chsTitle(street)}, Charleston, SC` : null,
      value: null,
      sqft: null,
      status: review ? `Site plan review ${review}` : "Site plan under review",
      appliedAt: meetingDay,
      issuedAt: null,
      owner,
      designer: name(f["applicant"]),
    });
  }
  return leads;
}

/** The agenda links on the city's agenda search page that are Technical Review Committee agendas (not results), newest first, with each meeting's day. */
export function charlestonAgendaLinks(html: string): { path: string; day: string }[] {
  const out = new Map<string, string>();
  const take = (chunk: string) => {
    const m = /\/AgendaCenter\/ViewFile\/Agenda\/_(\d{2})(\d{2})(\d{4})-\d+/.exec(chunk);
    if (m) out.set(m[0], `${m[3]}-${m[1]}-${m[2]}`);
  };
  for (const row of html.split(/<tr\b/i)) {
    if (/T\.?R\.?C\.?\s+Meeting\s+Agenda|Technical Review Committee[^<]{0,40}Agenda/i.test(row) && !/Meeting\s+Results/i.test(row)) take(row);
  }
  return [...out].map(([path, day]) => ({ path, day })).sort((a, b) => b.day.localeCompare(a.day));
}

/**
 * Cambridge, Massachusetts: "Building Permits: New Construction" (9qm7-wbdc) and "Building Permits:
 * Addition/Alteration" (qu2z-8suj) on the city's open data. Rows give the address, the work, the
 * total cost, the contractor's firm and the architecture firm. The applicant is a person's name and
 * is not read. The two datasets name some columns differently, so each is tried.
 */
export type CambridgePermitRow = {
  id?: string | number | null;
  full_address?: string | null;
  status?: string | null;
  applicant_submit_date?: string | null;
  issue_date?: string | null;
  permit_type?: string | null;
  proposed_building_use?: string | null;
  building_use?: string | null;
  current_property_use?: string | null;
  description_of_work?: string | null;
  detailed_description_of_work?: string | null;
  total_cost_of_construction?: string | number | null;
  total_cost?: string | number | null;
  gross_square_footage?: string | number | null;
  licensed_name?: string | null;
  firm_name?: string | null;
  architect_firm?: string | null;
  architecture_firm?: string | null;
};
export const CAMBRIDGE_SOURCE = "cambridge_ma_permits";
const CAMBRIDGE_HOUSE = /\b(single|one|1|two|2)[- ]?famil|\b1 and 2 family|\bduplex\b/i;

export function mapCambridgePermit(r: CambridgePermitRow): PrivateLead | null {
  const ref = plain(r.id == null ? "" : String(r.id));
  if (!ref) return null;
  const value = money(r.total_cost_of_construction) ?? money(r.total_cost);
  if (value == null || value < PRIVATE_LEAD_MIN_VALUE) return null;
  const use = plain(r.proposed_building_use) || plain(r.building_use) || plain(r.current_property_use);
  if (CAMBRIDGE_HOUSE.test(use)) return null;
  if (/void|withdrawn|cancel|denied|expired|rejected/i.test(plain(r.status))) return null;
  const desc = plain(r.description_of_work) || plain(r.detailed_description_of_work);
  if (isPublicProject(desc) || /\bcity of cambridge\b|cambridge public schools|commonwealth of massachusetts|\bmbta\b/i.test(desc)) return null;
  if (/\b(solar|photovoltaic)\b/i.test(desc) || isTradeOnlyPermit(desc)) return null;
  const type = plain(r.permit_type).replace(/^Building:\s*/i, "");
  // The firm column is the company; licensed_name is often the license holder, a person, so it is
  // used only when it reads as a company.
  const licensed = plain(r.licensed_name);
  const contractor = name(r.firm_name) ?? (/\b(llc|inc|corp|co\b|company|construction|builders|contract|group|associates|ltd|lp)\b/i.test(licensed) ? name(licensed) : null);
  return {
    source: CAMBRIDGE_SOURCE,
    ref,
    kind: "permit",
    locality: "Cambridge, MA",
    title: [...new Set([type, use, desc.slice(0, 140)].filter(Boolean))].join(" · ") || "Building permit",
    address: plain(r.full_address) || null,
    value,
    sqft: money(r.gross_square_footage),
    status: plain(r.status) || null,
    appliedAt: looseDay(r.applicant_submit_date),
    issuedAt: looseDay(r.issue_date),
    contractor,
    designer: name(r.architect_firm) ?? name(r.architecture_firm),
  };
}

/**
 * Buffalo, New York: "Permits" (9p2d-f3yt) on the city's open data. Rows give the permit type, the
 * address, the work, the value and the applicant with its license type. Only whole-job permit types
 * are read; heating, electrical and plumbing permits are one-trade paperwork. The state's property
 * class code tells houses (200s) from the rest.
 */
export type BuffaloPermitRow = {
  apno?: string | null;
  aptype?: string | null;
  issued?: string | null;
  stname?: string | null;
  zip?: string | null;
  applicant?: string | null;
  lictype?: string | null;
  value?: string | number | null;
  descofwork?: string | null;
  property_class_code?: string | number | null;
};
export const BUFFALO_SOURCE = "buffalo_ny_permits";
export const BUFFALO_FIELDS = "apno,aptype,issued,stname,zip,applicant,lictype,value,descofwork,property_class_code";
export const BUFFALO_TYPES = ["GC", "REPAIR", "REP-PLANS", "INTBLDOUT", "DEMOLITION", "PARKINGLOT", "TEAROUT"];

export function mapBuffaloPermit(r: BuffaloPermitRow): PrivateLead | null {
  const ref = plain(r.apno);
  if (!ref) return null;
  const value = money(r.value);
  if (value == null || value < PRIVATE_LEAD_MIN_VALUE) return null;
  const type = plain(r.aptype).toUpperCase();
  if (!BUFFALO_TYPES.includes(type)) return null;
  const cls = plain(r.property_class_code == null ? "" : String(r.property_class_code));
  if (/^2\d\d$/.test(cls)) return null;
  const desc = plain(r.descofwork);
  if (isPublicProject(desc) || /\bcity of buffalo\b|buffalo public schools|\bbmha\b|\bnfta\b|erie county/i.test(desc)) return null;
  if (/\b(solar|photovoltaic)\b/i.test(desc) || isTradeOnlyPermit(desc)) return null;
  const label: Record<string, string> = { GC: "General construction", REPAIR: "Repair", "REP-PLANS": "Repair with plans", INTBLDOUT: "Interior build-out", DEMOLITION: "Demolition", PARKINGLOT: "Parking lot", TEAROUT: "Tear-out" };
  const applicant = name(r.applicant);
  return {
    source: BUFFALO_SOURCE,
    ref,
    kind: "permit",
    locality: "Buffalo, NY",
    title: [...new Set([label[type] ?? type, desc.slice(0, 140)].filter(Boolean))].join(" · "),
    address: [plain(r.stname), plain(r.zip).slice(0, 5)].filter(Boolean).join(", ") || null,
    value,
    sqft: null,
    status: "Issued",
    appliedAt: null,
    issuedAt: looseDay(r.issued),
    contractor: /contractor/i.test(plain(r.lictype)) ? applicant : null,
  };
}

/**
 * New York City contractors (owner 2026-12-20: "so how do we do NY and NJ if no contractors are
 * named?"). A job filing names no builder, but the city's "DOB NOW: Build - Approved Permits"
 * dataset (rbx6-tga4) is issued to the firm doing the work. Matching a permit to its filing by job
 * filing number fills in the contractor once a permit exists; a job with no permit yet keeps only
 * its owner, which is the right contact that early.
 */
export type NycPermitRow = {
  job_filing_number?: string | null;
  applicant_business_name?: string | null;
  permittee_s_license_type?: string | null;
  work_type?: string | null;
  applicant_license?: string | null;
};
export const NYC_PERMIT_FIELDS = "job_filing_number,applicant_business_name,permittee_s_license_type,work_type,applicant_license";

/**
 * The contractor for each job filing number: the general contractor's permit first, then a general
 * construction permit. Where a job has neither, the firm on its trade permit is used with the trade
 * beside the name, since on a plumbing or mechanical job that firm is the one doing the work
 * (owner 2026-12-20, after the first match named 1,322 of 7,962: "thats a small contractor list").
 */
export function nycContractors(rows: NycPermitRow[]): Map<string, string> {
  const gc = new Map<string, string>();
  const general = new Map<string, string>();
  const trade = new Map<string, string>();
  for (const r of rows) {
    const job = plain(r.job_filing_number);
    const firm = name(r.applicant_business_name);
    if (!job || !firm || /^n\/?a$/i.test(firm)) continue;
    const work = plain(r.work_type);
    if (/^gc$|general contractor/i.test(plain(r.permittee_s_license_type))) gc.set(job, firm);
    else if (/general construction/i.test(work)) general.set(job, firm);
    else if (work && !/sign|scaffold|shed|fence|antenna|curb/i.test(work) && !trade.has(job)) trade.set(job, `${firm} (${work})`);
  }
  return new Map([...trade, ...general, ...gc]);
}

/**
 * Owner 2026-12-20 ("1,5": phone numbers for the builders already named). New York City's permits
 * carry the contractor's license number, and the city's public license list carries the business
 * phone for that license. This gives the license number behind the firm nycContractors picks for
 * each job, in the same order of preference. Digits only, leading zeros dropped. PURE.
 */
export const nycLicenseKey = (v: string | null | undefined): string => plain(v).replace(/\D/g, "").replace(/^0+/, "");
export function nycContractorLicenses(rows: NycPermitRow[]): Map<string, string> {
  const gc = new Map<string, string>();
  const general = new Map<string, string>();
  const trade = new Map<string, string>();
  for (const r of rows) {
    const job = plain(r.job_filing_number);
    const firm = name(r.applicant_business_name);
    const license = nycLicenseKey(r.applicant_license);
    if (!job || !firm || /^n\/?a$/i.test(firm)) continue;
    const work = plain(r.work_type);
    if (/^gc$|general contractor/i.test(plain(r.permittee_s_license_type))) gc.set(job, license);
    else if (/general construction/i.test(work)) general.set(job, license);
    else if (work && !/sign|scaffold|shed|fence|antenna|curb/i.test(work) && !trade.has(job)) trade.set(job, license);
  }
  return new Map([...trade, ...general, ...gc]);
}

export type NycLicenseRow = { license_number?: string | null; business_name?: string | null; business_phone_number?: string | null };
/** Two spellings of one business: the first word of each matches (the license list cuts long names short). */
export function sameBusiness(a: string, b: string): boolean {
  const first = (s: string) => (s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").trim().split(/\s+/)[0] ?? "");
  return first(a).length >= 2 && first(a) === first(b);
}
/** License number to a ten-digit business phone, keeping the business name so the match can be checked. PURE. */
export function nycLicensePhones(rows: NycLicenseRow[]): Map<string, { phone: string; business: string }> {
  const out = new Map<string, { phone: string; business: string }>();
  for (const r of rows) {
    const key = nycLicenseKey(r.license_number);
    const digits = plain(r.business_phone_number).replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
    const business = plain(r.business_name);
    if (!key || digits.length !== 10 || !business) continue;
    out.set(`${key}|${business.toLowerCase()}`, { phone: `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`, business });
  }
  return out;
}

/**
 * West Coast (owner 2026-12-21: "I say we add the West Coast now", "add San Diego too"). Four city
 * open data sets, each published for reuse: Seattle and San Francisco and Los Angeles through their
 * open data sites, San Diego as a daily file. Houses, trade-only permits and public work are left
 * out, as everywhere else. Only Seattle names the contractor; San Diego's permit holder is kept
 * only when it reads as a company.
 */
const WEST_DWELLING = /\b(single[- ]family|sfd|sfr|adu|accessory dwelling|duplex|1 family|2 family|townhouse|residence remodel|kitchen remodel|bath(room)? remodel|reroof|re-roof)\b/i;
const WEST_COMPANY = /\b(llc|l\.l\.c|inc|corp|corporation|company|co\b|lp|llp|ltd|trust|realty|properties|partners|associates|holdings|group|development|ventures|builders|construction|contractors|architects|engineering|design)\b/i;

export type SeattlePermitRow = { permitnum?: string | null; permitclass?: string | null; permittypedesc?: string | null; description?: string | null; estprojectcost?: string | number | null; applieddate?: string | null; issueddate?: string | null; statuscurrent?: string | null; originaladdress1?: string | null; originalzip?: string | null; contractorcompanyname?: string | null };
export const SEATTLE_SOURCE = "seattle_wa_permits";
export const SEATTLE_FIELDS = "permitnum,permitclass,permittypedesc,description,estprojectcost,applieddate,issueddate,statuscurrent,originaladdress1,originalzip,contractorcompanyname";
export function mapSeattlePermit(r: SeattlePermitRow): PrivateLead | null {
  const ref = plain(r.permitnum);
  if (!ref) return null;
  const value = money(r.estprojectcost);
  if (value == null || value < PRIVATE_LEAD_MIN_VALUE) return null;
  if (!/^(commercial|multifamily|industrial|institutional)$/i.test(plain(r.permitclass))) return null;
  const status = plain(r.statuscurrent);
  if (/withdrawn|cancel|expired|denied|closed/i.test(status)) return null;
  const desc = plain(r.description);
  if (isPublicProject(desc) || /\b(city of seattle|seattle public|sound transit|king county|port of seattle|university of washington|state of washington)\b/i.test(desc)) return null;
  if (/\b(solar|photovoltaic)\b/i.test(desc) || isTradeOnlyPermit(desc)) return null;
  const type = plain(r.permittypedesc);
  const zip = plain(r.originalzip).slice(0, 5);
  const street = plain(r.originaladdress1);
  return {
    source: SEATTLE_SOURCE, ref, kind: "permit", locality: "Seattle, WA",
    title: [...new Set([type, desc.slice(0, 160)].filter(Boolean))].join(" · ") || "Building permit",
    address: street ? `${street}, Seattle, WA${zip ? ` ${zip}` : ""}` : null,
    value, sqft: null, status: status || "Filed",
    appliedAt: looseDay(r.applieddate), issuedAt: looseDay(r.issueddate),
    contractor: name(plain(r.contractorcompanyname)),
  };
}

export type SfPermitRow = { permit_number?: string | null; permit_type_definition?: string | null; description?: string | null; status?: string | null; filed_date?: string | null; issued_date?: string | null; estimated_cost?: string | number | null; revised_cost?: string | number | null; proposed_use?: string | null; existing_use?: string | null; street_number?: string | null; street_name?: string | null; street_suffix?: string | null; zipcode?: string | null };
export const SF_SOURCE = "sf_ca_permits";
export const SF_FIELDS = "permit_number,permit_type_definition,description,status,filed_date,issued_date,estimated_cost,revised_cost,proposed_use,existing_use,street_number,street_name,street_suffix,zipcode";
export function mapSfPermit(r: SfPermitRow): PrivateLead | null {
  const ref = plain(r.permit_number);
  if (!ref) return null;
  const value = Math.max(money(r.revised_cost) ?? 0, money(r.estimated_cost) ?? 0);
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  const type = plain(r.permit_type_definition);
  if (/sign|grade or quarry/i.test(type)) return null;
  const use = plain(r.proposed_use) || plain(r.existing_use);
  if (!use || /^(1|2) family dwelling$/i.test(use) || /\b(public|school|prkng garage\/public|fire|police|museum|library)\b/i.test(use) && /\b(city|sfusd|public)\b/i.test(plain(r.description))) return null;
  const status = plain(r.status);
  if (/withdrawn|cancel|expired|disapproved|revoked/i.test(status)) return null;
  const desc = plain(r.description);
  if (isPublicProject(desc) || /\b(city and county of san francisco|sfmta|sfpuc|sfusd|port of san francisco|bart)\b/i.test(desc)) return null;
  if (/\b(solar|photovoltaic)\b/i.test(desc) || isTradeOnlyPermit(desc)) return null;
  const street = [plain(r.street_number), plain(r.street_name), plain(r.street_suffix)].filter(Boolean).join(" ");
  const zip = plain(r.zipcode).slice(0, 5);
  const label = type ? type.charAt(0).toUpperCase() + type.slice(1) : "Building permit";
  return {
    source: SF_SOURCE, ref, kind: "permit", locality: "San Francisco, CA",
    title: [...new Set([label, use, desc.slice(0, 160)].filter(Boolean))].join(" · "),
    address: street ? `${street}, San Francisco, CA${zip ? ` ${zip}` : ""}` : null,
    value, sqft: null, status: status ? status.charAt(0).toUpperCase() + status.slice(1) : "Filed",
    appliedAt: looseDay(r.filed_date), issuedAt: looseDay(r.issued_date),
  };
}

export type LaPermitRow = { permit_nbr?: string | null; primary_address?: string | null; zip_code?: string | null; permit_type?: string | null; permit_sub_type?: string | null; use_desc?: string | null; submitted_date?: string | null; issue_date?: string | null; square_footage?: string | null; status_desc?: string | null; valuation?: string | null; work_desc?: string | null };
export const LA_SOURCE = "la_ca_permits";
export const LA_FIELDS = "permit_nbr,primary_address,zip_code,permit_type,permit_sub_type,use_desc,submitted_date,issue_date,square_footage,status_desc,valuation,work_desc";
export const LA_TYPES = ["Bldg-New", "Bldg-Addition", "Bldg-Alter/Repair", "Bldg-Demolition", "Nonbldg-New"];
export function mapLaPermit(r: LaPermitRow): PrivateLead | null {
  const ref = plain(r.permit_nbr);
  if (!ref) return null;
  const value = money(r.valuation);
  if (value == null || value < PRIVATE_LEAD_MIN_VALUE) return null;
  if (!/^(commercial|apartment)$/i.test(plain(r.permit_sub_type))) return null;
  const type = plain(r.permit_type);
  if (!LA_TYPES.includes(type)) return null;
  const status = plain(r.status_desc);
  if (/expired|closed|revoked|withdrawn/i.test(status)) return null;
  const use = plain(r.use_desc);
  const desc = plain(r.work_desc);
  if (isPublicProject(desc) || /\b(city of los angeles|lausd|los angeles unified|ladwp|metro(politan)? transportation|county of los angeles|lawa|port of los angeles)\b/i.test(desc)) return null;
  if (/\b(solar|photovoltaic)\b/i.test(desc) || isTradeOnlyPermit(desc)) return null;
  const street = plain(r.primary_address);
  const zip = plain(r.zip_code).slice(0, 5);
  const sqft = money(r.square_footage);
  return {
    source: LA_SOURCE, ref, kind: "permit", locality: "Los Angeles, CA",
    title: [...new Set([type.replace(/^Bldg-/, "").replace(/^Nonbldg-/, "Non-building "), use, desc.slice(0, 160)].filter(Boolean))].join(" · "),
    address: street ? `${street}, Los Angeles, CA${zip ? ` ${zip}` : ""}` : null,
    value, sqft: sqft && sqft > 0 ? sqft : null, status: status || "Issued",
    appliedAt: looseDay(r.submitted_date), issuedAt: looseDay(r.issue_date),
  };
}

/** San Diego's file has changed its column names before, so each value is looked up under either spelling. */
export type SanDiegoRow = Record<string, string | undefined>;
export const SAN_DIEGO_SOURCE = "san_diego_ca_permits";
const sd = (r: SanDiegoRow, ...keys: string[]): string => {
  for (const k of keys) { const v = r[k] ?? r[k.toUpperCase()] ?? r[k.toLowerCase()]; if (v != null && v !== "") return plain(v); }
  return "";
};
export const sanDiegoCreated = (r: SanDiegoRow): string | null => looseDay(sd(r, "date_approval_create", "approval_create_date"));
export function mapSanDiegoApproval(r: SanDiegoRow): PrivateLead | null {
  const ref = sd(r, "approval_id");
  if (!ref) return null;
  const value = money(sd(r, "approval_valuation"));
  if (value == null || value < PRIVATE_LEAD_MIN_VALUE) return null;
  const type = sd(r, "approval_type");
  if (!/building permit|construction permit|demolition/i.test(type) || /combination|photovoltaic|solar|sign|pool|mobile ?home/i.test(type)) return null;
  const status = sd(r, "approval_status");
  if (/cancel|withdrawn|expired|void|denied/i.test(status)) return null;
  const scope = sd(r, "approval_scope") || sd(r, "project_scope");
  const title = sd(r, "project_title");
  const text = `${title} ${scope}`;
  if (WEST_DWELLING.test(text) && !/\b(apartment|multi-?family|mixed[- ]use|commercial|units)\b/i.test(text)) return null;
  if (isPublicProject(text) || /\b(city of san diego|san diego unified|sdusd|county of san diego|port of san diego|mts\b|sdsu|ucsd|caltrans)\b/i.test(text)) return null;
  if (/\b(solar|photovoltaic)\b/i.test(text) || isTradeOnlyPermit(scope)) return null;
  const street = sd(r, "address_job", "job_address");
  const holder = sd(r, "approval_permit_holder");
  return {
    source: SAN_DIEGO_SOURCE, ref, kind: "permit", locality: "San Diego, CA",
    title: [...new Set([type, title, scope.slice(0, 160)].filter(Boolean))].join(" · "),
    address: street ? (/san diego/i.test(street) ? street : `${street}, San Diego, CA`) : null,
    value, sqft: null, status: status || "Created",
    appliedAt: sanDiegoCreated(r), issuedAt: looseDay(sd(r, "date_approval_issue", "approval_issue_date")),
    contractor: WEST_COMPANY.test(holder) ? name(holder) : null,
  };
}

/** Portland, Oregon (owner 2026-12-21: "arent we missing oregon?"): the city's public permit map service, commercial building permits only. It names no contractor or owner. */
export type PortlandPermitRow = { APPLICATION?: string | null; STATUS?: string | null; HOUSE?: string | null; DIRECTION?: string | null; PROPSTREET?: string | null; STREETTYPE?: string | null; PERMIT?: string | null; TYPE?: string | null; WORK_DESCRIPTION?: string | null; ISSUED?: number | string | null; DESCRIPTION?: string | null; SUBMITTEDVALUATION?: number | null; FINALVALUATION?: number | null; TOTALSQFT?: number | null; CREATEDATE?: number | string | null };
export const PORTLAND_OR_SOURCE = "portland_or_permits";
export const PORTLAND_OR_FIELDS = "APPLICATION,STATUS,HOUSE,DIRECTION,PROPSTREET,STREETTYPE,PERMIT,TYPE,WORK_DESCRIPTION,ISSUED,DESCRIPTION,SUBMITTEDVALUATION,FINALVALUATION,TOTALSQFT,CREATEDATE";
export function mapPortlandOrPermit(r: PortlandPermitRow): PrivateLead | null {
  const ref = plain(r.APPLICATION);
  if (!ref || !/commercial building permit/i.test(plain(r.PERMIT))) return null;
  const value = Math.max(Number(r.FINALVALUATION) || 0, Number(r.SUBMITTEDVALUATION) || 0);
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  const status = plain(r.STATUS);
  if (/cancel|withdrawn|void|expired|denied|abandon/i.test(status)) return null;
  const desc = plain(r.DESCRIPTION);
  if (isPublicProject(desc) || /\b(city of portland|portland public schools|\bpps\b|multnomah county|trimet|port of portland|portland state|\bpsu\b|\bohsu\b|home forward|metro regional)\b/i.test(desc)) return null;
  if (/\b(solar|photovoltaic)\b/i.test(desc) || isTradeOnlyPermit(desc)) return null;
  const street = [plain(r.HOUSE), plain(r.DIRECTION), plain(r.PROPSTREET), plain(r.STREETTYPE)].filter(Boolean).join(" ");
  const sqft = Number(r.TOTALSQFT) || 0;
  return {
    source: PORTLAND_OR_SOURCE, ref, kind: "permit", locality: "Portland, OR",
    title: [...new Set([plain(r.WORK_DESCRIPTION), plain(r.TYPE), desc.slice(0, 160)].filter(Boolean))].join(" · ") || "Commercial building permit",
    address: street ? `${street}, Portland, OR` : null,
    value, sqft: sqft > 0 ? sqft : null, status: status || "Application",
    appliedAt: looseDay(r.CREATEDATE == null ? null : String(r.CREATEDATE)), issuedAt: looseDay(r.ISSUED == null ? null : String(r.ISSUED)),
  };
}

/**
 * Sacramento, California (owner 2026-12-21: "and sacramento"): the city's "Issued Building Permits
 * Current Year" table on its open data site. The city refreshes it once a month and it holds issued
 * permits only, so it runs a few weeks behind the other West Coast cities. It names the contractor.
 */
export type SacramentoPermitRow = { Type?: string | null; Sub_Type?: string | null; Category?: string | null; Application?: string | null; Status_Date?: string | null; Current_Status?: string | null; Address?: string | null; ZIP?: string | null; Project_Sq_Ft?: number | null; Valuation?: number | null; Contractor?: string | null; Work_Desc?: string | null; Project_Name?: string | null };
export const SACRAMENTO_SOURCE = "sacramento_ca_permits";
export const SACRAMENTO_FIELDS = "Type,Sub_Type,Category,Application,Status_Date,Current_Status,Address,ZIP,Project_Sq_Ft,Valuation,Contractor,Work_Desc,Project_Name";
export function mapSacramentoPermit(r: SacramentoPermitRow): PrivateLead | null {
  const ref = plain(r.Application);
  if (!ref || !/^commercial$/i.test(plain(r.Type))) return null;
  const value = Number(r.Valuation) || 0;
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  const category = plain(r.Category);
  if (/single family|duplex|mobile ?home/i.test(category)) return null;
  const sub = plain(r.Sub_Type);
  if (/temp power|sign|solar|photovoltaic|re-?roof|demo of pool/i.test(sub)) return null;
  const status = plain(r.Current_Status);
  if (/cancel|withdrawn|void|expired|revoked/i.test(status)) return null;
  const desc = plain(r.Work_Desc);
  const project = plain(r.Project_Name);
  const text = `${project} ${desc}`;
  if (isPublicProject(text) || /\b(city of sacramento|sacramento county|county of sacramento|scusd|sacramento city unified|\bsmud\b|regional transit|state of california|\bdgs\b|sac(ramento)? state|\bcsus\b)\b/i.test(text)) return null;
  if (/\b(solar|photovoltaic)\b/i.test(desc) || isTradeOnlyPermit(desc)) return null;
  const street = plain(r.Address);
  const zip = plain(r.ZIP).slice(0, 5);
  const sqft = Number(r.Project_Sq_Ft) || 0;
  return {
    source: SACRAMENTO_SOURCE, ref, kind: "permit", locality: "Sacramento, CA",
    title: [...new Set([sub, category, project, desc.slice(0, 160)].filter(Boolean))].join(" · ") || "Commercial building permit",
    address: street ? `${street}, Sacramento, CA${zip ? ` ${zip}` : ""}` : null,
    value, sqft: sqft > 0 ? sqft : null, status: status || "Issued",
    appliedAt: null, issuedAt: looseDay(r.Status_Date),
    contractor: name(plain(r.Contractor)),
  };
}

/**
 * Tennessee and Kentucky (owner 2026-12-21: "lets add, WV, TN, Kentucky"). Nashville's "Building
 * Permits Issued" and Louisville Metro's "Active Construction Permits", both on their cities' open
 * data sites. Nashville's contact and Louisville's contractor are kept only when they read as a company.
 */
export type NashvillePermitRow = { Permit__?: string | null; Permit_Type_Description?: string | null; Permit_Subtype_Description?: string | null; Date_Entered?: number | string | null; Date_Issued?: number | string | null; Const_Cost?: number | null; Address?: string | null; City?: string | null; Contact?: string | null; Purpose?: string | null; ZIP?: string | number | null };
export const NASHVILLE_SOURCE = "nashville_tn_permits";
export const NASHVILLE_FIELDS = "Permit__,Permit_Type_Description,Permit_Subtype_Description,Date_Entered,Date_Issued,Const_Cost,Address,City,Contact,Purpose,ZIP";
export function mapNashvillePermit(r: NashvillePermitRow): PrivateLead | null {
  const ref = plain(r.Permit__);
  if (!ref) return null;
  const type = plain(r.Permit_Type_Description);
  if (!/^building commercial/i.test(type) || /sign|tent|roofing|siding/i.test(type)) return null;
  const value = Number(r.Const_Cost) || 0;
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  const sub = plain(r.Permit_Subtype_Description);
  const purpose = plain(r.Purpose);
  const text = `${sub} ${purpose}`;
  if (isPublicProject(text) || /\b(metro (nashville|government|parks|schools|water)|mnps|\bmdha\b|state of tennessee|\bwego\b|\bmta\b|airport authority)\b/i.test(text)) return null;
  if (/\b(solar|photovoltaic)\b/i.test(purpose) || isTradeOnlyPermit(purpose)) return null;
  const street = plain(r.Address);
  const city = titleCase(plain(r.City) || "Nashville");
  const zip = plain(r.ZIP == null ? "" : String(r.ZIP)).replace(/\.0$/, "").slice(0, 5);
  const contact = plain(r.Contact);
  return {
    source: NASHVILLE_SOURCE, ref, kind: "permit", locality: "Nashville, TN",
    title: [...new Set([type.replace(/^Building Commercial - /i, ""), sub, purpose.slice(0, 160)].filter(Boolean))].join(" · ") || "Commercial building permit",
    address: street ? `${street}, ${city}, TN${zip ? ` ${zip}` : ""}` : null,
    value, sqft: null, status: "Issued",
    appliedAt: looseDay(r.Date_Entered == null ? null : String(r.Date_Entered)), issuedAt: looseDay(r.Date_Issued == null ? null : String(r.Date_Issued)),
    contractor: WEST_COMPANY.test(contact) ? name(contact) : null,
  };
}

export type LouisvillePermitRow = { PERMIT_NUMBER?: string | null; PERMIT_TYPE?: string | null; PERMIT_STATUS?: string | null; CONTRACTOR?: string | null; CATEGORY_NAME?: string | null; WORK_TYPE?: string | null; SQFT?: number | null; PROJECT_COSTS?: number | null; ADDRESS?: string | null; CITY?: string | null; ZIPCODE?: string | null; ISSUE_DATE?: number | string | null };
export const LOUISVILLE_SOURCE = "louisville_ky_permits";
export const LOUISVILLE_FIELDS = "PERMIT_NUMBER,PERMIT_TYPE,PERMIT_STATUS,CONTRACTOR,CATEGORY_NAME,WORK_TYPE,SQFT,PROJECT_COSTS,ADDRESS,CITY,ZIPCODE,ISSUE_DATE";
export function mapLouisvillePermit(r: LouisvillePermitRow): PrivateLead | null {
  const ref = plain(r.PERMIT_NUMBER);
  if (!ref) return null;
  const type = plain(r.PERMIT_TYPE);
  if (!/^commercial/i.test(type) || /sign|tent|electrical|hvac|plumbing|fire/i.test(type)) return null;
  const value = Number(r.PROJECT_COSTS) || 0;
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  const status = plain(r.PERMIT_STATUS);
  if (/cancel|withdrawn|void|expired|revoked/i.test(status)) return null;
  const builder = plain(r.CONTRACTOR);
  if (/\b(louisville metro|jefferson county public|\bjcps\b|\btarc\b|\bmsd\b|commonwealth of kentucky|university of louisville)\b/i.test(builder)) return null;
  const street = plain(r.ADDRESS);
  const city = titleCase(plain(r.CITY) || "Louisville");
  const zip = plain(r.ZIPCODE).slice(0, 5);
  const sqft = Number(r.SQFT) || 0;
  return {
    source: LOUISVILLE_SOURCE, ref, kind: "permit", locality: "Louisville, KY",
    title: [...new Set([type, plain(r.CATEGORY_NAME), plain(r.WORK_TYPE)].filter(Boolean))].join(" · "),
    address: street ? `${street}, ${city}, KY${zip ? ` ${zip}` : ""}` : null,
    value, sqft: sqft > 0 ? sqft : null, status: status || "Issued",
    appliedAt: null, issuedAt: looseDay(r.ISSUE_DATE == null ? null : String(r.ISSUE_DATE)),
    contractor: builder.length > 2 ? name(builder) : null,
  };
}

/**
 * Ohio (owner 2026-12-21: "then Ohio"). Columbus's building permits layer and Cleveland's "Issued
 * Building Permits", both on their cities' open data sites. Columbus gives an applicant business
 * name on some permits; the applicant's personal name is never read. Cleveland gives the
 * contractor's business name; the contractor's personal name is never read.
 */
export type ColumbusPermitRow = { B1_ALT_ID?: string | null; B1_PER_TYPE?: string | null; B1_PER_SUB_TYPE?: string | null; B1_PER_CATEGORY?: string | null; GENERAL_TYPE?: string | null; SITE_ADDRESS?: string | null; B1_SITUS_ZIP?: string | null; PERMIT_STATUS?: string | null; APPLICANT_BUS_NAME?: string | null; SQFT?: number | null; G3_VALUE_TTL?: number | null; ISSUED_DT?: number | string | null; VALUE_DESC?: string | null };
export const COLUMBUS_SOURCE = "columbus_oh_permits";
export const COLUMBUS_FIELDS = "B1_ALT_ID,B1_PER_TYPE,B1_PER_SUB_TYPE,B1_PER_CATEGORY,GENERAL_TYPE,SITE_ADDRESS,B1_SITUS_ZIP,PERMIT_STATUS,APPLICANT_BUS_NAME,SQFT,G3_VALUE_TTL,ISSUED_DT,VALUE_DESC";
export function mapColumbusPermit(r: ColumbusPermitRow): PrivateLead | null {
  const ref = plain(r.B1_ALT_ID);
  if (!ref || !/^commercial$/i.test(plain(r.B1_PER_TYPE))) return null;
  const value = Number(r.G3_VALUE_TTL) || 0;
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  const category = plain(r.B1_PER_CATEGORY);
  const sub = plain(r.B1_PER_SUB_TYPE);
  if (/certificate of occupancy|sign|tent|electrical|mechanical|plumbing|hvac|fire|sprinkler|alarm|solar|roof/i.test(`${category} ${sub}`)) return null;
  const status = plain(r.PERMIT_STATUS);
  if (/cancel|withdrawn|void|expired|revoked|denied/i.test(status)) return null;
  const applicant = plain(r.APPLICANT_BUS_NAME);
  if (/\b(city of columbus|columbus city schools|franklin county|\bcota\b|ohio state university|state of ohio|metropolitan housing)\b/i.test(applicant)) return null;
  const street = plain(r.SITE_ADDRESS);
  const zip = plain(r.B1_SITUS_ZIP).slice(0, 5);
  const sqft = Number(r.SQFT) || 0;
  return {
    source: COLUMBUS_SOURCE, ref, kind: "permit", locality: "Columbus, OH",
    title: [...new Set([category, sub, plain(r.VALUE_DESC)].filter(Boolean))].join(" · ") || "Commercial building permit",
    address: street ? `${street}, Columbus, OH${zip ? ` ${zip}` : ""}` : null,
    value, sqft: sqft > 0 ? sqft : null, status: status || "Permit Issued",
    appliedAt: null, issuedAt: looseDay(r.ISSUED_DT == null ? null : String(r.ISSUED_DT)),
    contractor: applicant.length > 2 ? name(applicant) : null,
  };
}

export type ClevelandPermitRow = { PERMIT_ID?: string | null; PRIMARY_ADDRESS?: string | null; PERMIT_TYPE?: string | null; PERMIT_SUBTYPE?: string | null; PERMIT_CATEGORY?: string | null; JOB_DESCRIPTION?: string | null; USE_GROUP_1?: string | null; WORK_DESCRIPTION?: string | null; CONTRATOR_BUSINESS_NAME?: string | null; JOB_VALUE?: number | string | null; FILE_DATE?: number | string | null; ISSUE_DATE?: number | string | null; CURRENT_TASK_STATUS?: string | null };
export const CLEVELAND_SOURCE = "cleveland_oh_permits";
export const CLEVELAND_FIELDS = "PERMIT_ID,PRIMARY_ADDRESS,PERMIT_TYPE,PERMIT_SUBTYPE,PERMIT_CATEGORY,JOB_DESCRIPTION,USE_GROUP_1,WORK_DESCRIPTION,CONTRATOR_BUSINESS_NAME,JOB_VALUE,FILE_DATE,ISSUE_DATE,CURRENT_TASK_STATUS";
export function mapClevelandPermit(r: ClevelandPermitRow): PrivateLead | null {
  const ref = plain(r.PERMIT_ID);
  // Owner 2026-12-21 ("cleveland oh too"): the first read kept only 7. The city's current permits say
  // "Building Permits" as the subtype and "Commercial Building" as the category; the old subtype
  // "Commercial" is only on a few older ones. Townhouse and house work (use group R-3) is left out.
  if (!ref || !(/^commercial$/i.test(plain(r.PERMIT_SUBTYPE)) || /commercial building/i.test(plain(r.PERMIT_CATEGORY)))) return null;
  if (/^R-3\b/i.test(plain(r.USE_GROUP_1))) return null;
  const value = Number(r.JOB_VALUE) || 0;
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  const category = plain(r.PERMIT_CATEGORY);
  if (/electrical|plumbing|hvac|mechanical|sign|fire|sprinkler|elevator|boiler|refrigeration/i.test(category)) return null;
  const desc = plain(r.WORK_DESCRIPTION);
  if (isPublicProject(desc) || /\b(city of cleveland|cleveland metropolitan school|\bcmsd\b|cuyahoga county|\bcmha\b|\brta\b|cleveland state|state of ohio|port authority)\b/i.test(desc)) return null;
  if (/\b(solar|photovoltaic)\b/i.test(desc) || isTradeOnlyPermit(desc)) return null;
  const street = plain(r.PRIMARY_ADDRESS).replace(/,\s*OH,\s*/i, ", OH ");
  const builder = plain(r.CONTRATOR_BUSINESS_NAME);
  return {
    source: CLEVELAND_SOURCE, ref, kind: "permit", locality: "Cleveland, OH",
    title: [...new Set([category, plain(r.JOB_DESCRIPTION), plain(r.USE_GROUP_1), desc.slice(0, 160)].filter(Boolean))].join(" · ") || "Commercial building permit",
    address: street || null,
    value, sqft: null, status: plain(r.CURRENT_TASK_STATUS) || "Issued",
    appliedAt: looseDay(r.FILE_DATE == null ? null : String(r.FILE_DATE)), issuedAt: looseDay(r.ISSUE_DATE == null ? null : String(r.ISSUE_DATE)),
    contractor: builder.length > 2 ? name(builder) : null,
  };
}

/**
 * Knoxville, Tennessee (owner 2026-12-21, "knoxville too"): Knoxville-Knox County Planning's public
 * permit layer, which carries the City of Knoxville, Knox County and the Town of Farragut. The layer
 * runs about three months behind, so the job reads a longer window for it. Only company names are
 * kept: a contractor written "Person of Company" keeps the company, and a person alone is dropped.
 */
export type KnoxvillePermitRow = { PERMITNUMBER?: string | null; PERMITVALUE?: number | string | null; DESCRIPTION?: string | null; USEOCCUPANCY?: string | null; SQFEET?: number | string | null; PERMITSOURCE?: string | null; PERMITTYPE?: string | null; CLASSWORK?: string | null; LANDUSE?: string | null; ADDRESS?: string | null; RESNONRES?: string | null; DATEISSUED?: number | string | null; OWNER?: string | null; CONTRACTOR?: string | null };
export const KNOXVILLE_SOURCE = "knoxville_tn_permits";
export const KNOXVILLE_FIELDS = "PERMITNUMBER,PERMITVALUE,DESCRIPTION,USEOCCUPANCY,SQFEET,PERMITSOURCE,PERMITTYPE,CLASSWORK,LANDUSE,ADDRESS,RESNONRES,DATEISSUED,OWNER,CONTRACTOR";
const KNOX_PUBLIC = /\b(city of knoxville|knox county|knoxville'?s community dev|\bkcdc\b|university of tennessee|board of education|knoxville utilities|\bkub\b|tennessee valley authority|\btva\b|state of tennessee|town of farragut)\b/i;
export function mapKnoxvillePermit(r: KnoxvillePermitRow): PrivateLead | null {
  const ref = plain(r.PERMITNUMBER);
  if (!ref || !/non-?res/i.test(plain(r.RESNONRES))) return null;
  const value = Number(r.PERMITVALUE) || 0;
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  const landUse = plain(r.LANDUSE);
  if (/^(AG|PU)$/i.test(plain(r.PERMITTYPE)) || /agricultur|public|single family/i.test(landUse)) return null;
  const desc = plain(r.DESCRIPTION);
  const ownerRaw = plain(r.OWNER);
  if (isPublicProject(desc) || KNOX_PUBLIC.test(`${desc} ${ownerRaw}`)) return null;
  const place = /farragut/i.test(plain(r.PERMITSOURCE)) ? "Farragut, TN" : /city of knoxville/i.test(plain(r.PERMITSOURCE)) ? "Knoxville, TN" : "Knox County, TN";
  const company = (v: string): string | null => {
    const c = v.replace(/^.{2,40}?\s+of\s+(?=\S)/i, (m) => (WEST_COMPANY.test(m) ? m : "")).trim();
    return c.length > 2 && WEST_COMPANY.test(c) ? name(c) : null;
  };
  const street = plain(r.ADDRESS);
  const sqft = Number(r.SQFEET) || 0;
  const work = plain(r.CLASSWORK);
  return {
    source: KNOXVILLE_SOURCE, ref, kind: "permit", locality: place,
    title: [...new Set([work && `${work} commercial`, desc, landUse, plain(r.USEOCCUPANCY)].filter(Boolean))].join(" · ") || "Commercial building permit",
    address: street ? `${titleCase(street)}, ${place}` : null,
    value, sqft: sqft > 0 ? sqft : null, status: "Permit Issued",
    appliedAt: null, issuedAt: looseDay(r.DATEISSUED == null ? null : String(r.DATEISSUED)),
    owner: company(ownerRaw), contractor: company(plain(r.CONTRACTOR)),
  };
}

/**
 * Cincinnati, Ohio (owner 2026-12-21, "and cincinnati"): the city's permit file, updated daily. Permit
 * class OBC is the Ohio Building Code (commercial, apartments, industrial); RCO is houses and is not
 * read. Only the company name column is read.
 */
export type CincinnatiPermitRow = { permitnum?: string | null; description?: string | null; applieddate?: string | null; issueddate?: string | null; originaladdress1?: string | null; originalzip?: string | null; permitclass?: string | null; statuscurrent?: string | null; workclass?: string | null; permittype?: string | null; companyname?: string | null; estprojectcostdec?: string | number | null; proposeduse?: string | null };
export const CINCINNATI_SOURCE = "cincinnati_oh_permits";
export const CINCINNATI_FIELDS = "permitnum,description,applieddate,issueddate,originaladdress1,originalzip,permitclass,statuscurrent,workclass,permittype,companyname,estprojectcostdec,proposeduse";
export function mapCincinnatiPermit(r: CincinnatiPermitRow): PrivateLead | null {
  const ref = plain(r.permitnum);
  if (!ref || !/^obc$/i.test(plain(r.permitclass))) return null;
  const value = money(r.estprojectcostdec == null ? null : String(r.estprojectcostdec));
  if (value == null || value < PRIVATE_LEAD_MIN_VALUE) return null;
  const status = plain(r.statuscurrent);
  if (/withdrawn|cancel|expired|denied|void|revoked/i.test(status)) return null;
  const desc = plain(r.description);
  const builder = plain(r.companyname);
  if (isPublicProject(desc) || /\b(city of cincinnati|cincinnati public schools|hamilton county|metropolitan housing|\bcmha\b|university of cincinnati|state of ohio|port authority|metropolitan sewer)\b/i.test(`${desc} ${builder}`)) return null;
  if (/\b(solar|photovoltaic)\b/i.test(desc) || isTradeOnlyPermit(desc)) return null;
  const zip = plain(r.originalzip).slice(0, 5);
  const street = plain(r.originaladdress1);
  return {
    source: CINCINNATI_SOURCE, ref, kind: "permit", locality: "Cincinnati, OH",
    title: [...new Set([plain(r.workclass), plain(r.proposeduse), desc.slice(0, 160)].filter(Boolean))].join(" · ") || "Commercial building permit",
    address: street ? `${titleCase(street)}, Cincinnati, OH${zip ? ` ${zip}` : ""}` : null,
    value, sqft: null, status: status || "Permit Issued",
    appliedAt: looseDay(r.applieddate), issuedAt: looseDay(r.issueddate),
    contractor: builder.length > 2 ? name(builder) : null,
  };
}

/**
 * Texas (owner 2026-12-21, "Texas would be a big addition"). Austin: the city's issued construction
 * permits, building permits of the commercial class. Only company columns are read; the full-name
 * columns never are.
 */
export type AustinPermitRow = { permit_number?: string | null; permit_type_desc?: string | null; permit_class?: string | null; work_class?: string | null; description?: string | null; applieddate?: string | null; issue_date?: string | null; status_current?: string | null; total_job_valuation?: string | number | null; total_new_add_sqft?: string | number | null; remodel_repair_sqft?: string | number | null; original_address1?: string | null; original_zip?: string | null; contractor_company_name?: string | null; applicant_org?: string | null };
export const AUSTIN_SOURCE = "austin_tx_permits";
export const AUSTIN_FIELDS = "permit_number,permit_type_desc,permit_class,work_class,description,applieddate,issue_date,status_current,total_job_valuation,total_new_add_sqft,remodel_repair_sqft,original_address1,original_zip,contractor_company_name,applicant_org";
const TX_PUBLIC = /\b(city of (austin|dallas)|austin independent school|\baisd\b|dallas independent school|\bdisd\b|travis county|dallas county|university of texas|state of texas|capital metro|\bdart\b|housing authority|austin energy|austin water)\b/i;
export function mapAustinPermit(r: AustinPermitRow): PrivateLead | null {
  const ref = plain(r.permit_number);
  if (!ref) return null;
  const value = money(r.total_job_valuation == null ? null : String(r.total_job_valuation));
  if (value == null || value < PRIVATE_LEAD_MIN_VALUE) return null;
  const status = plain(r.status_current);
  if (/withdrawn|cancel|expired|denied|void/i.test(status)) return null;
  const desc = plain(r.description);
  const builder = plain(r.contractor_company_name);
  const applicant = plain(r.applicant_org);
  if (isPublicProject(desc) || TX_PUBLIC.test(`${desc} ${applicant}`)) return null;
  if (/\b(solar|photovoltaic)\b/i.test(desc) || isTradeOnlyPermit(desc)) return null;
  const zip = plain(r.original_zip).slice(0, 5);
  const street = plain(r.original_address1);
  const sqft = (Number(r.total_new_add_sqft) || 0) + (Number(r.remodel_repair_sqft) || 0);
  return {
    source: AUSTIN_SOURCE, ref, kind: "permit", locality: "Austin, TX",
    title: [...new Set([plain(r.work_class), plain(r.permit_class), desc.slice(0, 160)].filter(Boolean))].join(" · ") || "Commercial building permit",
    address: street ? `${titleCase(street)}, Austin, TX${zip ? ` ${zip}` : ""}` : null,
    value, sqft: sqft > 0 ? sqft : null, status: status || "Permit Issued",
    appliedAt: looseDay(r.applieddate), issuedAt: looseDay(r.issue_date),
    contractor: builder.length > 2 ? name(builder) : null,
  };
}

/**
 * Dallas: the city's building permits file. It carries no cost and no contractor, and the issued date
 * is text ("12/20/26"). Commercial and apartment building permits are kept: new construction and
 * additions always, other work only at 2,500 square feet or more, since there is no cost to judge by.
 */
export type DallasPermitRow = { permit_number?: string | null; permit_type?: string | null; issued_date?: string | null; work_description?: string | null; street_address?: string | null; zip_code?: string | null; area?: string | number | null };
export const DALLAS_SOURCE = "dallas_tx_permits";
export const DALLAS_FIELDS = "permit_number,permit_type,issued_date,work_description,street_address,zip_code,area";
export const dallasDay = (v: string | null | undefined): string | null => {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2})$/.exec(plain(v));
  return m ? `20${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : looseDay(v);
};
export function mapDallasPermit(r: DallasPermitRow, since?: string): PrivateLead | null {
  const ref = plain(r.permit_number);
  const type = plain(r.permit_type).replace(/\s+/g, " ");
  if (!ref || !/^(commercial (new construction|alteration addition)|building \(bu\) (commercial|multi family))/i.test(type)) return null;
  const issued = dallasDay(r.issued_date);
  if (!issued || (since && issued < since)) return null;
  const sqft = Number(r.area) || 0;
  if (!(/new construction/i.test(type) || /(commercial|multi family) addition$/i.test(type)) && sqft < 2500) return null;
  const desc = plain(r.work_description);
  if (isPublicProject(desc) || TX_PUBLIC.test(desc)) return null;
  if (/\b(solar|photovoltaic)\b/i.test(desc) || isTradeOnlyPermit(desc)) return null;
  const zip = plain(r.zip_code).slice(0, 5);
  const street = plain(r.street_address);
  return {
    source: DALLAS_SOURCE, ref, kind: "permit", locality: "Dallas, TX",
    title: [...new Set([type, desc.slice(0, 160)].filter(Boolean))].join(" · "),
    address: street ? `${titleCase(street)}, Dallas, TX${zip ? ` ${zip}` : ""}` : null,
    value: null, sqft: sqft > 0 ? sqft : null, status: "Permit Issued",
    appliedAt: null, issuedAt: issued,
  };
}

/**
 * Houston (owner 2026-12-21, "yes" to building it): the Houston Permitting Center's weekly Permit
 * Activity Report, a spreadsheet with six columns (zip code, permit date, permit type, project number,
 * address, comments). It carries no cost and no contractor. Commercial-code work is told from the
 * comments, which end with the code ("2021 IBC" is commercial, "IRC" is houses). New buildings are
 * kept always; other work only at 2,500 square feet or more.
 */
export type HoustonReportRow = { zip?: string | null; date?: string | null; type?: string | null; project?: string | null; address?: string | null; comments?: string | null };
export const HOUSTON_SOURCE = "houston_tx_permits";
/** A spreadsheet date: Excel's day number, or a date written as text. */
export const sheetDay = (v: string | null | undefined): string | null => {
  const s = plain(v);
  if (/^\d{5}(\.\d+)?$/.test(s)) return new Date(Math.round((Number(s) - 25569) * 86400000)).toISOString().slice(0, 10);
  return looseDay(s);
};
/** The report file links on the Houston Permitting Center page: direct links, and links that open the file in the online spreadsheet viewer. */
export function houstonReportLinks(html: string, sinceMonth: string): string[] {
  const out = new Set<string>();
  for (const m of html.matchAll(/href="([^"]+)"/g)) {
    let href = m[1].replace(/&amp;/g, "&");
    const src = /[?&]src=([^&]+)/.exec(href);
    if (src) { try { href = decodeURIComponent(src[1]); } catch { continue; } }
    const file = /^https:\/\/www\.houstonpermittingcenter\.org\/sites\/g\/files\/[^/]+\/files\/(\d{4}-\d{2})\/[^?#]+\.xlsx$/i.exec(href);
    if (file && file[1] >= sinceMonth) out.add(href);
  }
  return [...out];
}
export function mapHoustonReportRow(r: HoustonReportRow, since?: string): PrivateLead | null {
  const ref = plain(r.project).replace(/\.0+$/, "");
  if (!/^\d{6,}$/.test(ref) || !/building/i.test(plain(r.type))) return null;
  const issued = sheetDay(r.date);
  if (!issued || (since && issued < since)) return null;
  const comments = plain(r.comments);
  if (!/\bIBC\b/i.test(comments) || /\bIRC\b|\bS\.?F\.? RES|SINGLE FAMILY|\bDUPLEX\b|TOWNHO/i.test(comments)) return null;
  const sq = /([\d,]{3,})\s*(?:SQ\.?\s*FT\.?|SF\b|S\.F\.)/i.exec(comments);
  const sqft = sq ? Number(sq[1].replace(/,/g, "")) || 0 : 0;
  if (!/\bNEW\b/i.test(comments) && sqft < 2500) return null;
  if (isPublicProject(comments) || /\b(city of houston|\bhisd\b|houston independent school|harris county|\bmetro\b|university of houston|state of texas|port of houston|housing authority)\b/i.test(comments)) return null;
  if (/\b(solar|photovoltaic)\b/i.test(comments) || isTradeOnlyPermit(comments)) return null;
  const work = comments.replace(/\s+\d+-\d+-\d+-[A-Z0-9]+-[A-Z]\b.*$/i, "").replace(/\s+\d{4}\s+IBC\b.*$/i, "").trim();
  const zip = plain(r.zip).slice(0, 5);
  const street = plain(r.address);
  return {
    source: HOUSTON_SOURCE, ref, kind: "permit", locality: "Houston, TX",
    title: titleCase(work || comments).slice(0, 180) || "Commercial building permit",
    address: street ? `${titleCase(street)}, Houston, TX${/^\d{5}$/.test(zip) ? ` ${zip}` : ""}` : null,
    value: null, sqft: sqft > 0 ? sqft : null, status: "Permit Issued",
    appliedAt: null, issuedAt: issued,
  };
}

/**
 * Chicago (owner 2026-12-21, "add chicago"): the city's building permits file, updated daily. New
 * construction and renovation permits of the minimum cost or more. Houses are left out by the work
 * description (Chicago writes the occupancy group there; R-5 is a house or two-flat). Each permit lists
 * its contacts by role: the general contractor's and the owner's business names are kept; a contact
 * written as a person ("LAST, FIRST", as architects are) is never stored.
 */
export type ChicagoPermitRow = Record<string, string | number | null | undefined>;
export const CHICAGO_SOURCE = "chicago_il_permits";
const CHI_PUBLIC = /\b(city of chicago|chicago public schools|board of education|chicago housing authority|chicago transit|\bcta\b|park district|cook county|state of illinois|university of illinois|city colleges|metropolitan water|public building commission|\bmetra\b)\b/i;
const CHI_HOUSE = /\bSFR\b|SINGLE[- ]FAMILY|\bR-5\b|TOWNHO|TWO[- ]FLAT|\b2[- ]FLAT|COACH HOUSE|DETACHED (FRAME |MASONRY |BRICK )?GARAGE|\b(ONE|TWO|1|2)[- ]DWELLING UNIT/i;
const chiCompany = (v: string, strict: boolean): string | null => {
  const s = v.trim();
  if (s.length < 3 || (/^[A-Z'. -]+,\s*[A-Z][A-Z'. -]*$/i.test(s) && !WEST_COMPANY.test(s))) return null;
  if (strict && !WEST_COMPANY.test(s) && !/\b(bank|union|church|hospital|university|college|school|center|foundation|association|hotel|casino|stores?|restaurants?|foods?|health|medical)\b/i.test(s)) return null;
  return name(s);
};
export function mapChicagoPermit(r: ChicagoPermitRow): PrivateLead | null {
  const ref = plain(r.permit_ == null ? null : String(r.permit_));
  const type = plain(r.permit_type == null ? null : String(r.permit_type));
  if (!ref || !/new construction|renovation\/alteration/i.test(type)) return null;
  const value = Number(r.reported_cost) || 0;
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  const desc = plain(r.work_description == null ? null : String(r.work_description));
  if (CHI_HOUSE.test(desc) || isPublicProject(desc) || /\b(solar|photovoltaic)\b/i.test(desc) || isTradeOnlyPermit(desc)) return null;
  let contractor: string | null = null;
  let owner: string | null = null;
  for (let i = 1; i <= 15; i++) {
    const role = plain(r[`contact_${i}_type`] == null ? null : String(r[`contact_${i}_type`]));
    const who = plain(r[`contact_${i}_name`] == null ? null : String(r[`contact_${i}_name`]));
    if (!role || !who) continue;
    if (CHI_PUBLIC.test(who)) return null;
    if (!contractor && /general contractor/i.test(role)) contractor = chiCompany(who, false);
    if (!owner && /^owner/i.test(role)) owner = chiCompany(who, true);
  }
  const status = plain(r.permit_status == null ? null : String(r.permit_status));
  if (/cancel|revoked|void|expired/i.test(status)) return null;
  const street = [r.street_number, r.street_direction, r.street_name].map((x) => plain(x == null ? null : String(x))).filter(Boolean).join(" ");
  const work = desc.replace(/^(SELF CERT|SC|SPR|DDS|TDS|EPP)\b[^:]{0,24}:\s*/i, "");
  return {
    source: CHICAGO_SOURCE, ref, kind: "permit", locality: "Chicago, IL",
    title: [/new construction/i.test(type) ? "New construction" : "Renovation", titleCase(work).slice(0, 160)].filter(Boolean).join(" · "),
    address: street ? `${titleCase(street)}, Chicago, IL` : null,
    value, sqft: null, status: "Permit Issued",
    appliedAt: looseDay(r.application_start_date == null ? null : String(r.application_start_date)), issuedAt: looseDay(r.issue_date == null ? null : String(r.issue_date)),
    owner, contractor,
  };
}

/**
 * Durham, North Carolina (the 2026-12-20 retry list, run 2026-12-21): the city-county "All Building
 * Permits" layer. Non-residential permits of the minimum cost or more. The layer has no street address
 * and no contractor column; its COMMENTS column holds people's names and emails and is never read.
 * The address comes from the "Active Building Permits" layer when that permit is listed there.
 */
export type DurhamPermitRow = { PermitNum?: string | null; ISSUE_DATE?: number | string | null; DESCRIPTION?: string | null; PROJECT_NAME?: string | null; BLDB_ACTIVITY?: string | null; BLD_Cost?: number | string | null; SQFT_FLOOR?: number | string | null; BLD_Type?: string | null; Occupancy?: string | null; TYPE?: string | null; PmtStatus?: string | null };
export const DURHAM_SOURCE = "durham_nc_permits";
export const DURHAM_FIELDS = "PermitNum,ISSUE_DATE,DESCRIPTION,PROJECT_NAME,BLDB_ACTIVITY,BLD_Cost,SQFT_FLOOR,BLD_Type,Occupancy,TYPE,PmtStatus";
const DURHAM_WORK: Record<string, string> = { NEW: "New building", I_ALT: "Interior alteration", ALT: "Alteration", ADD: "Addition", E_ALT: "Exterior alteration", UPFIT: "Upfit" };
export function mapDurhamPermit(r: DurhamPermitRow, addresses?: Map<string, string>): PrivateLead | null {
  const ref = plain(r.PermitNum);
  if (!ref || !/^non/i.test(plain(r.TYPE))) return null;
  const value = Number(r.BLD_Cost) || 0;
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  const desc = plain(r.DESCRIPTION);
  const project = plain(r.PROJECT_NAME);
  if (isPublicProject(`${desc} ${project}`) || /\b(city of durham|durham county|durham public schools|high school|middle school|elementary|duke energy|nccu|north carolina central|housing authority|\bgodurham\b)\b/i.test(`${desc} ${project}`)) return null;
  if (/\b(solar|photovoltaic)\b/i.test(desc) || isTradeOnlyPermit(desc)) return null;
  const status = plain(r.PmtStatus);
  if (/void|withdrawn|cancel|expired|denied/i.test(status)) return null;
  const sqft = Number(r.SQFT_FLOOR) || 0;
  const street = addresses?.get(ref) ?? "";
  const work = DURHAM_WORK[plain(r.BLDB_ACTIVITY).toUpperCase()] ?? "";
  return {
    source: DURHAM_SOURCE, ref, kind: "permit", locality: "Durham, NC",
    title: [...new Set([work, plain(r.Occupancy), project, desc.slice(0, 160)].filter(Boolean))].join(" · ") || "Commercial building permit",
    address: street ? `${titleCase(street)}, Durham, NC` : null,
    value, sqft: sqft > 0 ? sqft : null, status: status || "Permit Issued",
    appliedAt: null, issuedAt: looseDay(r.ISSUE_DATE == null ? null : String(r.ISSUE_DATE)),
  };
}

/**
 * Maine (the 2026-12-20 retry list, run 2026-12-21): the Department of Environmental Protection's land
 * applications and permits table, which is written into the page itself. Most rows are a homeowner's
 * dock or shoreline work under a person's name; those are left out. A row is kept only when the
 * applicant is a business and the work is not shoreline, house or public work. People's names are
 * never stored.
 */
export type MaineDepRow = { ats: string; license: string; town: string; applicant: string; description: string; status: string; received: string; accepted: string; concluded: string };
export const MAINE_DEP_SOURCE = "maine_dep_permits";
export function maineDepRows(html: string): MaineDepRow[] {
  const out: MaineDepRow[] = [];
  const text = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
  const push = (c: string[]) => {
    if (c.length >= 11 && c[0] && !/^ats number$/i.test(c[0])) out.push({ ats: c[0], license: c[1], town: c[2], applicant: c[3], description: c[4], status: c[7], received: c[8], accepted: c[9], concluded: c[10] });
  };
  // The first read (2026-12-21) found no rows with closed tr/td pairs, so the table is read loosely:
  // rows and cells are split on their opening tags, closed or not.
  for (const row of html.split(/<tr\b[^>]*>/i).slice(1)) {
    const cells = row.split(/<\/tr>/i)[0].split(/<td\b[^>]*>/i).slice(1).map((c) => text(c.split(/<\/td>/i)[0]));
    push(cells);
  }
  if (out.length > 0) return out;
  // Or the rows are a list of lists inside a script, as the table library also accepts.
  for (const m of html.matchAll(/\[((?:\s*(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|null)\s*,){10,}\s*(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|null)\s*)\]/g)) {
    const cells = [...m[1].matchAll(/"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|null/g)].map((c) => text((c[1] ?? c[2] ?? "").replace(/\\(["'\\/])/g, "$1")));
    push(cells);
  }
  return out;
}
/** What the Maine page looks like when no rows are found, for the read log: tag counts and the text around the first table. */
export function maineDepShape(html: string): string {
  const n = (re: RegExp) => (html.match(re) ?? []).length;
  const at = html.search(/<table\b/i);
  const scripts = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/gi)].map((m) => m[1]).filter((u) => !/jquery|datatables|superfish|smartmenus|analytics|gtag/i.test(u)).slice(0, 6).join(" ");
  return `${html.length} chars, ${n(/<tr\b/gi)} tr, ${n(/<td\b/gi)} td, ${n(/<table\b/gi)} table; scripts: ${scripts || "none"}; near the table: ${html.slice(Math.max(0, at), Math.max(0, at) + 260).replace(/\s+/g, " ")}`;
}
const MAINE_SMALL = /shore|pier\b|dock|riprap|rip-rap|float|seawall|sea wall|retaining wall|driveway|garage|resid|single[- ]family|\bhouse\b|\bhome\b|\bcamp\b|cottage|culvert|boat|\bramp\b|stairs|vegetat|\btree|septic|\bwell\b|beach|dredg|mooring|\bpond\b|stream crossing|utility line|\bpole|timber|harvest|gravel pit|subdivision/i;
export function mapMaineDepRow(r: MaineDepRow, since?: string): PrivateLead | null {
  const ref = plain(r.ats);
  const received = looseDay(r.received);
  if (!ref || !received || (since && received < since)) return null;
  if (/returned|withdrawn|cancel|denied|not eligible/i.test(r.status)) return null;
  const who = plain(r.applicant);
  if (!WEST_COMPANY.test(who)) return null;
  const desc = plain(r.description);
  if (!desc || MAINE_SMALL.test(desc)) return null;
  if (isPublicProject(`${desc} ${who}`) || /\b(city of|town of|county of|state of|department|maine dot|mainedot|school|university|water district|sewer district|utility district|turnpike|housing authority)\b/i.test(`${desc} ${who}`)) return null;
  const town = titleCase(plain(r.town));
  return {
    source: MAINE_DEP_SOURCE, ref, kind: "plan", locality: town ? `${town}, ME` : "Maine",
    title: desc.slice(0, 180), address: null, value: null, sqft: null,
    status: plain(r.status) || (plain(r.accepted) ? "Accepted for review" : "Application received"),
    appliedAt: received, issuedAt: looseDay(r.concluded),
    owner: name(who),
  };
}

/**
 * Detroit (owner 2026-12-21, "Let's add Detroit"): the city's building permits layer. Records numbered
 * BLD are commercial and multi-family work; RES are houses and are not read. The layer carries the
 * contractor's estimated cost but no contractor, owner or applicant name.
 */
export type DetroitPermitRow = { record_id?: string | null; address?: string | null; submitted_date?: string | null; issued_date?: string | null; work_description?: string | null; permit_type?: string | null; current_use_type?: string | null; proposed_use_type?: string | null; use_group?: string | null; num_stories?: number | string | null; num_units?: number | string | null; amt_estimated_contractor_cost?: number | string | null; zip_code?: string | null };
export const DETROIT_SOURCE = "detroit_mi_permits";
export const DETROIT_FIELDS = "record_id,address,submitted_date,issued_date,work_description,permit_type,current_use_type,proposed_use_type,use_group,num_stories,num_units,amt_estimated_contractor_cost,zip_code";
export function mapDetroitPermit(r: DetroitPermitRow): PrivateLead | null {
  const ref = plain(r.record_id);
  if (!/^BLD/i.test(ref)) return null;
  const value = Number(r.amt_estimated_contractor_cost) || 0;
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  const desc = plain(r.work_description);
  const use = plain(r.proposed_use_type) || plain(r.current_use_type);
  if (/^R-3\b/i.test(plain(r.use_group)) || /\b(one|two|single)[- ]family\b|townhouse/i.test(use)) return null;
  if (isPublicProject(`${desc} ${use}`) || /\b(public park|city of detroit|detroit public schools|\bdpscd\b|wayne county|wayne state|state of michigan|housing commission|land bank|\bdlba\b|\bddot\b)\b/i.test(`${desc} ${use}`)) return null;
  if (/\b(solar|photovoltaic)\b/i.test(desc) || isTradeOnlyPermit(desc)) return null;
  const zip = plain(r.zip_code).slice(0, 5);
  const street = plain(r.address);
  const sq = /([\d,]{4,})\s*(?:sq\.?\s*ft\.?|sf\b|square f)/i.exec(desc);
  const sqft = sq ? Number(sq[1].replace(/,/g, "")) || 0 : 0;
  return {
    source: DETROIT_SOURCE, ref, kind: "permit", locality: "Detroit, MI",
    title: [...new Set([plain(r.permit_type), use, desc.slice(0, 160)].filter(Boolean))].join(" · ") || "Commercial building permit",
    address: street ? `${titleCase(street)}, Detroit, MI${/^\d{5}$/.test(zip) ? ` ${zip}` : ""}` : null,
    value, sqft: sqft > 0 ? sqft : null, status: plain(r.issued_date) ? "Permit Issued" : "Permit applied for",
    appliedAt: looseDay(r.submitted_date), issuedAt: looseDay(r.issued_date),
  };
}

/**
 * Atlanta (owner 2026-12-21, "add atlanta", after a paving contractor in an Atlanta subcontractors
 * group asked for work): the Department of City Planning's building permit layer. The first real read
 * of the older "Building_Permit_Tracker" service kept nothing: it stopped in November 2024. The city's
 * current service is "building_permit_featureLayer", with the same columns and the cost in JOB_VALUE. Use_ is
 * Commercial, Multi Family, Residential or Online; only the first two are read. The layer carries the
 * job value and the project's name but no contractor, owner or applicant.
 */
export type AtlantaPermitRow = { RecordID?: string | null; Name?: string | null; Opend?: number | string | null; Use_?: string | null; Subtype?: string | null; TypeCombo?: string | null; Address?: string | null; Status_1?: string | null; StatusDate?: number | string | null; JobValue?: number | string | null; JOB_VALUE?: number | string | null; GrpdStatus?: string | null; statusP?: string | null };
export const ATLANTA_SOURCE = "atlanta_ga_permits";
export const ATLANTA_FIELDS = "RecordID,Name,Opend,Use_,Subtype,TypeCombo,Address,Status_1,StatusDate,JOB_VALUE,JobValue,statusP";
export function mapAtlantaPermit(r: AtlantaPermitRow): PrivateLead | null {
  const ref = plain(r.RecordID);
  const use = plain(r.Use_);
  if (!ref || !/^(commercial|multi family)$/i.test(use)) return null;
  const value = Math.round(Number(r.JOB_VALUE) || Number(r.JobValue) || 0);
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  const name = plain(r.Name);
  if (isPublicProject(name) || /\b(marta|city of atlanta|atlanta public schools|\baps\b|fulton county|dekalb county|state of georgia|georgia state univ|georgia tech|georgia institute|atlanta housing|hartsfield|beltline inc|invest atlanta|watershed)\b/i.test(name)) return null;
  if (/\b(solar|photovoltaic)\b/i.test(name) || isTradeOnlyPermit(name)) return null;
  const ms = (v: number | string | null | undefined): string | null => (Number(v) > 0 ? new Date(Number(v)).toISOString().slice(0, 10) : null);
  const status = plain(r.Status_1);
  const issued = !/not issued/i.test(plain(r.statusP)) && /issued|constructed|closed|complete/i.test(`${status} ${plain(r.GrpdStatus)} ${plain(r.statusP)}`);
  // The layer writes "GA 00000" where it has no zip code.
  const street = plain(r.Address).replace(/,?\s*GA\s+00000$/i, ", GA");
  return {
    source: ATLANTA_SOURCE, ref, kind: "permit", locality: "Atlanta, GA",
    title: [...new Set([plain(r.TypeCombo) || [use, plain(r.Subtype)].filter(Boolean).join(" "), name.slice(0, 160)].filter(Boolean))].join(" · ") || "Commercial building permit",
    address: street ? titleCase(street).replace(/\bGa\b/, "GA").replace(/\b(Ne|Nw|Se|Sw)\b/g, (q) => q.toUpperCase()) : null,
    value, sqft: null, status: status.slice(0, 30) || null,
    appliedAt: ms(r.Opend), issuedAt: issued ? ms(r.StatusDate) : null,
  };
}

/**
 * Chattanooga (owner 2026-12-21, "Chattanooga, Tennessee"): the city's daily "All Permits" file on its
 * open data hub, in the shared permit-data layout (permitnum, applieddate, permittype, estprojectcost,
 * contractorcompanyname and so on). The file could not be sampled before the first read, so columns
 * are found by name, whatever their order or letter case, and the job logs the header when it keeps
 * nothing. Kept: commercial building permits of the minimum cost or more that are not classed
 * residential. A contractor is stored only when it reads as a company.
 */
export const CHATTANOOGA_SOURCE = "chattanooga_tn_permits";
export const chattKey = (h: string): string => h.toLowerCase().replace(/[^a-z0-9]/g, "");
export function mapChattanoogaPermit(r: Record<string, string>, since: string): PrivateLead | null {
  const pick = (...keys: string[]): string => { for (const k of keys) { const v = plain(r[k]); if (v) return v; } return ""; };
  const ref = pick("permitnum", "permitnumber", "recordid");
  if (!ref) return null;
  // In the city's file "permitclass" is the kind of permit ("Commercial Building Permit") and "permittype" is Commercial or Residential.
  const type = pick("permitclass", "permittypedesc", "permittypemapped");
  const cls = pick("permittype", "permitclassmapped");
  if (!/commercial building/i.test(type) || /residential/i.test(cls)) return null;
  // The real file leaves every cost column empty (first read, 2026-12-21), so a permit with no cost is kept; one with a cost under the floor is not.
  const value = money(pick("estprojectcost", "estprojectcostdec", "estprojectcosttext", "projectcost", "valuation", "jobvalue"));
  if (value != null && value < PRIVATE_LEAD_MIN_VALUE) return null;
  const applied = looseDay(pick("applieddate", "applicationdate"));
  const issued = looseDay(pick("issueddate", "issuedate"));
  if ((applied ?? issued ?? "") < since) return null;
  const desc = pick("description", "projectname", "workdescription");
  if (isPublicProject(desc) || /\b(city of chattanooga|hamilton county|\butc\b|university of tennessee|\btva\b|\bepb\b|carta|chattanooga housing authority|board of education)\b/i.test(desc)) return null;
  if (/\b(solar|photovoltaic)\b/i.test(desc) || isTradeOnlyPermit(desc)) return null;
  const street = pick("originaladdress1", "address", "originaladdress");
  const zip = pick("originalzip", "zip").replace(/[^0-9]/g, "").slice(0, 5);
  const sqft = Number(pick("totalsqft").replace(/[^0-9.]/g, "")) || 0;
  const co = pick("contractorcompanyname", "contractorcompany");
  const status = pick("statuscurrent", "statuscurrentmapped", "status");
  return {
    source: CHATTANOOGA_SOURCE, ref, kind: "permit", locality: "Chattanooga, TN",
    title: [...new Set([type, pick("workclass"), pick("projectname").slice(0, 80), desc.slice(0, 160)].filter(Boolean))].join(" · ") || "Commercial building permit",
    address: street ? `${titleCase(street)}, Chattanooga, TN${zip.length === 5 ? ` ${zip}` : ""}` : null,
    value, sqft: sqft > 0 ? Math.round(sqft) : null, status: status.slice(0, 30) || null,
    appliedAt: applied, issuedAt: issued,
    ...(co && WEST_COMPANY.test(co) ? { contractor: co } : {}),
  };
}

/**
 * Denver (owner 2026-12-21, "maybe add Denver, CO"): the city's commercial construction permits layer,
 * taken from its permit system every day. Every row is a commercial permit (type COMMCON) with its
 * valuation, the kind of work (New Building, Alteration/Tenant Finish and so on) and the contractor.
 * A row marked exempt is public or tax-exempt work and is not read. A contractor is stored only when
 * it reads as a company.
 */
export type DenverPermitRow = { PERMIT_NUM?: string | null; DATE_ISSUED?: number | string | null; DATE_RECEIVED?: number | string | null; ADDRESS?: string | null; CLASS?: string | null; UNITS?: string | number | null; VALUATION?: number | string | null; CONTRACTOR_NAME?: string | null; EXEMPT?: string | number | null; NEIGHBORHOOD?: string | null; CANCEL?: number | string | null };
export const DENVER_SOURCE = "denver_co_permits";
export const DENVER_FIELDS = "PERMIT_NUM,DATE_ISSUED,DATE_RECEIVED,ADDRESS,CLASS,UNITS,VALUATION,CONTRACTOR_NAME,EXEMPT,NEIGHBORHOOD,CANCEL";
export function mapDenverPermit(r: DenverPermitRow): PrivateLead | null {
  const ref = plain(r.PERMIT_NUM);
  if (!ref || Number(r.CANCEL) > 0) return null;
  const value = Math.round(Number(r.VALUATION) || 0);
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  if (/^(1|y|yes|true)$/i.test(plain(String(r.EXEMPT ?? "")))) return null;
  const kind = plain(r.CLASS);
  if (isTradeOnlyPermit(kind) || /\b(sign|fence|solar|roof(ing)?|antenna|temporary)\b/i.test(kind)) return null;
  const co = plain(r.CONTRACTOR_NAME);
  if (/\b(city and county of denver|denver public schools|\brtd\b|state of colorado|denver water|denver housing authority|university of colorado|auraria)\b/i.test(co)) return null;
  const ms = (v: number | string | null | undefined): string | null => (Number(v) > 0 ? new Date(Number(v)).toISOString().slice(0, 10) : null);
  const units = Number(r.UNITS) > 1 ? `${Math.round(Number(r.UNITS))} units` : "";
  const street = plain(r.ADDRESS);
  const hood = plain(r.NEIGHBORHOOD);
  return {
    source: DENVER_SOURCE, ref, kind: "permit", locality: "Denver, CO",
    title: [kind || "Commercial construction", units, hood].filter(Boolean).join(" · "),
    address: street ? `${street.replace(/\b(ST|AVE|BLVD|DR|RD|CT|PL|WAY|PKWY|LN|CIR)\b/g, (q) => q.charAt(0) + q.slice(1).toLowerCase())}, Denver, CO` : null,
    value, sqft: null, status: "Permit Issued",
    appliedAt: ms(r.DATE_RECEIVED), issuedAt: ms(r.DATE_ISSUED),
    ...(co && WEST_COMPANY.test(co) ? { contractor: co } : {}),
  };
}

/**
 * Gwinnett County, Georgia (owner 2026-12-21, "then Gwinnett County", for the Atlanta market): the
 * county posts a PDF of the building permits it issued each week, one permit to a page. Commercial
 * permits carry a COMBLD number; houses (RESBLD) and trade permits are not read. The page prints its
 * labels and values in the order the PDF stores them, so each field is found by its own label or shape,
 * and the job logs two sample pages while the rule is being fitted.
 */
export const GWINNETT_SOURCE = "gwinnett_ga_permits";
export const GWINNETT_SITE = "https://www.gwinnettcounty.gov";
export const GWINNETT_INDEX = `${GWINNETT_SITE}/government/departments/planning-development/building-services/building-permits-issued`;
/** The weekly report links on the county's page, newest first, each once, without the download marker. PURE. */
export function gwinnettReportLinks(html: string): string[] {
  const out: string[] = [];
  for (const m of String(html ?? "").matchAll(/href="([^"]*\/documents\/d\/gwinnett-county\/[a-z0-9.+_-]*building-permits[a-z0-9.+_-]*)(?:\?[^"]*)?"/gi)) {
    const path = m[1].replace(/^https?:\/\/[^/]+/i, "");
    if (!out.includes(path)) out.push(path);
  }
  return out;
}
/**
 * One block per permit: each begins at its "ST ADDRESS, CITY:" line. The real PDF text (first read,
 * 2026-12-21) runs the page footers between permits, and writes the case number glued to its label
 * and sometimes broken across two lines ("PARCEL #COMBLD2025- / 02616 / CASE NUMBER"). PURE.
 */
export function gwinnettPages(text: string): string[] {
  return String(text ?? "").split(/(?=ST ADDRESS, CITY:)/i).map((p) => p.replace(/PRINTED ON:[^\n]*\n?/gi, "").replace(/TOTAL PERMITS ISSUED:\s*\d+/gi, "").trim()).filter((p) => /^ST ADDRESS, CITY:/i.test(p) && /PARCEL #/i.test(p));
}
export const gwinnettCase = (page: string): string => (/PARCEL #\s*([A-Z]{3,8}\d{4}-\s*\d{3,6})/.exec(page)?.[1] ?? "").replace(/\s+/g, "");
export function mapGwinnettPage(page: string, printed: string | null): PrivateLead | null {
  const ref = gwinnettCase(page);
  if (!/^COMBLD/.test(ref)) return null;
  const lines = page.split(/\n/).map((l) => l.trim()).filter(Boolean);
  const costAt = lines.findIndex((l) => /^\$\s?[\d,]+(\.\d{2})?$/.test(l));
  const value = costAt >= 0 ? Number(lines[costAt].replace(/[^0-9.]/g, "")) || 0 : 0;
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  const where = plain(/ST ADDRESS, CITY:\s*([^\n]{4,90})/i.exec(page)?.[1] ?? "");
  const use = plain(/USE OF CONST\.?:\s*([^\n]{3,200})/i.exec(page)?.[1] ?? "").replace(/^(Sewer\/Septic|City Limit).*$/i, "");
  const head = /([^\n]*)PROJECT:\s*(\d{1,2}\/\d{1,2}\/\d{4})?\s*ISSUED ON/i.exec(page);
  const project = plain(head?.[1] ?? "");
  // Between the "HEATED AREA:" label and the cost: the kind of work, then the use with Commercial or Residential glued to its end.
  const from = lines.findIndex((l) => /^HEATED AREA:/i.test(l));
  const mid = lines.slice(from + 1, costAt >= 0 ? costAt : from + 8).filter((l) => /[A-Za-z]{4}/.test(l));
  const classLine = mid.find((l) => /(Commercial|Residential|Online Permitting)$/i.test(l)) ?? "";
  if (/Residential$/i.test(classLine)) return null;
  const kind = plain(classLine.replace(/(Commercial|Online Permitting)$/i, ""));
  const work = plain(mid.find((l) => l !== classLine && !/^\d/.test(l)) ?? "");
  if (/\b(mechanical|electrical|plumbing|gas|low voltage) only\b/i.test(work) || isTradeOnlyPermit(use) || /\b(sign|fence|solar|antenna|tent|temporary)\b/i.test(`${work} ${kind}`)) return null;
  if (isPublicProject(`${use} ${project} ${kind}`) || /\b(gwinnett county|board of education|public schools?|city of [a-z]+|state of georgia|\bgdot\b)\b/i.test(`${project} ${use}`)) return null;
  // After the cost: the contractor's name (it can wrap to a second line), then its street address, which starts with a number.
  const after = costAt >= 0 ? lines.slice(costAt + 1, costAt + 7) : [];
  const stop = after.findIndex((l) => /^(\d|P\.?\s?O\.?\s?Box|#|Sewer)/i.test(l));
  // The real pages repeat the project's name between the cost and the contractor (second read, 2026-12-21); it is taken back off.
  const joined = plain(after.slice(0, stop < 0 ? 1 : stop).join(" "));
  const co = project && joined.toLowerCase().startsWith(project.toLowerCase()) ? plain(joined.slice(project.length)) : joined;
  const parts = where.split(",").map((x) => x.trim());
  const city = parts.length > 1 ? titleCase(parts[parts.length - 1]) : "";
  return {
    source: GWINNETT_SOURCE, ref, kind: "permit", locality: "Gwinnett County, GA",
    title: [...new Set([`Commercial${kind ? ` ${kind}` : ""}`, work, project.slice(0, 80), use.slice(0, 140)].filter(Boolean))].join(" · "),
    address: where ? `${titleCase(parts[0])}${city ? `, ${city}` : ""}, GA` : null,
    value, sqft: null, status: "Permit Issued",
    appliedAt: null, issuedAt: looseDay(head?.[2] ?? null) ?? printed,
    ...(co && WEST_COMPANY.test(co) ? { contractor: co } : {}),
  };
}

/**
 * Phoenix (owner 2026-12-21, "Let's do Phoenix next"). The City of Phoenix's own permit layer holds
 * houses and almost no commercial work, so the Phoenix market is read from three public sources:
 * the city's planning applications (rezonings and the like: the early plans), and the commercial
 * permits of Mesa and Tempe. Applicants' personal names are never stored.
 */
export type PhoenixAppRow = { ID?: string | null; NAME?: string | null; ADDRESS?: string | null; STATUS?: string | null; APPLICATION_TYPE?: string | null; SUBTYPE?: string | null; EXISTING_ZONING?: string | null; PROPOSED_ZONING?: string | null; HEARING_DATE?: number | string | null; CREATED_DATE?: number | string | null };
export const PHOENIX_PLANS_SOURCE = "phoenix_az_plans";
export const PHOENIX_PLANS_FIELDS = "ID,NAME,ADDRESS,STATUS,APPLICATION_TYPE,SUBTYPE,EXISTING_ZONING,PROPOSED_ZONING,HEARING_DATE,CREATED_DATE";
const msDay = (v: number | string | null | undefined): string | null => (Number(v) > 0 ? new Date(Number(v)).toISOString().slice(0, 10) : null);
export function mapPhoenixApp(r: PhoenixAppRow): PrivateLead | null {
  const ref = plain(r.ID);
  if (!ref) return null;
  const type = plain(r.APPLICATION_TYPE);
  const sub = plain(r.SUBTYPE);
  const label = plain(r.NAME);
  const to = plain(r.PROPOSED_ZONING);
  // The city files about forty kinds of application here (first read, 2026-12-21): lot combinations, appeals, plats, historic
  // reviews and the like. Only the ones that mean a project is coming are kept: site plans, development pre-applications,
  // rezonings and general plan amendments. A model home or construction trailer plan and a one- or two-unit lot plan are not.
  if (!/\b(site plan|pre-application - development|rezoning|general plan amendment)\b/i.test(type)) return null;
  if (/\b(model home|construction trailer|individual lot|1-2 unit|single[- ]family)\b/i.test(`${type} ${sub}`)) return null;
  if (/^(R1|RE|R-?\d{1,2}\b|S-1)/i.test(to) && !/R-?[345]/i.test(to)) return null;
  if (isPublicProject(label) || /\b(city of phoenix|school district|maricopa county|state of arizona|\badot\b)\b/i.test(label)) return null;
  const street = plain(r.ADDRESS);
  const hearing = msDay(r.HEARING_DATE);
  const from = plain(r.EXISTING_ZONING);
  return {
    source: PHOENIX_PLANS_SOURCE, ref, kind: "plan", locality: "Phoenix, AZ",
    title: [...new Set([type || "Planning application", sub, label.slice(0, 100), to ? `Zoning ${from ? `${from} to ` : "to "}${to}` : ""].filter(Boolean))].join(" · "),
    address: street ? `${titleCase(street)}, Phoenix, AZ` : null,
    value: null, sqft: null, status: (hearing ? `Hearing ${hearing}` : plain(r.STATUS)).slice(0, 30) || null,
    appliedAt: msDay(r.CREATED_DATE), issuedAt: null,
  };
}
export type MesaPermitRow = { permit_number?: string | null; property_address?: string | null; status?: string | null; description_of_work?: string | null; permit_type?: string | null; type_of_work?: string | null; total_square_feet?: string | number | null; contractor_name?: string | null; issued_date?: string | null; applied_date?: string | null; finaled_date?: string | null; valuation?: string | number | null; value?: string | number | null };
export const MESA_SOURCE = "mesa_az_permits";
export function mapMesaPermit(r: MesaPermitRow): PrivateLead | null {
  const ref = plain(r.permit_number);
  if (!ref || !/^COM/i.test(plain(r.permit_type))) return null;
  const work = plain(r.type_of_work);
  const desc = plain(r.description_of_work);
  if (/\b(sign|plumbing|electrical|mechanical|fence|solar|demolition|pool|fire)\b/i.test(work) || isTradeOnlyPermit(desc) || /\bno construction\b/i.test(desc)) return null;
  if (isPublicProject(desc) || /\b(city of mesa|mesa public schools|maricopa county|state of arizona)\b/i.test(desc)) return null;
  const sqft = Number(r.total_square_feet) || 0;
  const value = money(r.valuation ?? r.value ?? null);
  // Mesa's file carries no cost on most rows: new buildings and additions are always kept, other work at 2,500 square feet or more.
  if (value != null ? value < PRIVATE_LEAD_MIN_VALUE : !(/\b(new|addition)\b/i.test(work) || sqft >= 2500)) return null;
  const street = plain(r.property_address);
  const co = plain(r.contractor_name);
  return {
    source: MESA_SOURCE, ref, kind: "permit", locality: "Mesa, AZ",
    title: [...new Set([work || "Commercial permit", desc.slice(0, 160)].filter(Boolean))].join(" · "),
    address: street ? `${titleCase(street)}, Mesa, AZ` : null,
    value, sqft: sqft > 0 ? Math.round(sqft) : null, status: plain(r.status).slice(0, 30) || null,
    appliedAt: looseDay(r.applied_date), issuedAt: looseDay(r.issued_date),
    ...(co && WEST_COMPANY.test(co) ? { contractor: co } : {}),
  };
}
export type TempePermitRow = { PermitNum?: string | null; Description?: string | null; AppliedDateDtm?: number | string | null; IssuedDateDtm?: number | string | null; Type?: string | null; StatusCurrent?: string | null; OriginalAddress1?: string | null; OriginalZip?: string | null; PermitClass?: string | null; PermitType?: string | null; PermitTypeDesc?: string | null; TotalSqFt?: number | string | null; EstProjectCost?: number | string | null; ContractorCompanyName?: string | null; ProjectName?: string | null };
export const TEMPE_SOURCE = "tempe_az_permits";
export const TEMPE_FIELDS = "PermitNum,Description,AppliedDateDtm,IssuedDateDtm,Type,StatusCurrent,OriginalAddress1,OriginalZip,PermitClass,PermitType,PermitTypeDesc,TotalSqFt,EstProjectCost,ContractorCompanyName,ProjectName";
export function mapTempePermit(r: TempePermitRow): PrivateLead | null {
  const ref = plain(r.PermitNum);
  if (!ref) return null;
  const value = Math.round(Number(r.EstProjectCost) || 0);
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  // Tempe's PermitClass is a census code and its name (first read, 2026-12-21): 104 and 105 are apartment buildings, the 300s
  // are new commercial and industrial buildings, 437 is additions and alterations to them. Houses, guesthouses, pools,
  // signs, solar and the "no value" trade codes are every other number.
  const code = Number(/^\s*(\d{3})\b/.exec(plain(r.PermitClass))?.[1] ?? 0);
  if (!(code === 104 || code === 105 || (code >= 300 && code < 400) || code === 437)) return null;
  const kinds = plain(r.PermitClass).replace(/^\s*\d{3}\s*-\s*/, "");
  const desc = plain(r.Description);
  if (/\b(sign|solar|photovoltaic|pool|fence|roof)\b/i.test(kinds) || isTradeOnlyPermit(desc) || /\b(solar|photovoltaic)\b/i.test(desc)) return null;
  if (isPublicProject(`${desc} ${plain(r.ProjectName)}`) || /\b(city of tempe|arizona state university|\basu\b|tempe (union|elementary)|maricopa county|state of arizona)\b/i.test(`${desc} ${plain(r.ProjectName)}`)) return null;
  const street = plain(r.OriginalAddress1);
  const zip = plain(r.OriginalZip).slice(0, 5);
  const sqft = Number(r.TotalSqFt) || 0;
  const co = plain(r.ContractorCompanyName);
  return {
    source: TEMPE_SOURCE, ref, kind: "permit", locality: "Tempe, AZ",
    title: [...new Set([kinds || "Commercial building permit", plain(r.ProjectName).slice(0, 80), desc.slice(0, 160)].filter(Boolean))].join(" · "),
    address: street ? `${titleCase(street)}, Tempe, AZ${/^\d{5}$/.test(zip) ? ` ${zip}` : ""}` : null,
    value, sqft: sqft > 0 ? Math.round(sqft) : null, status: plain(r.StatusCurrent).slice(0, 30) || null,
    appliedAt: msDay(r.AppliedDateDtm), issuedAt: msDay(r.IssuedDateDtm),
    ...(co && WEST_COMPANY.test(co) ? { contractor: co } : {}),
  };
}

/**
 * Minneapolis (owner 2026-12-22, "lets add: Minneapolis, Kansas City, and Pittsburgh"): the city's
 * Construction Code Services permits layer. permitType "Commercial" is a building permit on a
 * commercial or apartment building (trade permits have their own types); it carries the value, the
 * kind of work, the applicant (the contractor's company on the rows checked) and the owner.
 * A person's name is never stored: only names that read as a company.
 */
export type MinneapolisPermitRow = { permitNumber?: string | null; Display?: string | null; applicantName?: string | null; permitType?: string | null; occupancyType?: string | null; workType?: string | null; status?: string | null; permit_Value?: number | string | null; comments?: string | null; issueDate?: number | string | null; fullName?: string | null; Neighborhoods_Desc?: string | null };
export const MINNEAPOLIS_SOURCE = "minneapolis_mn_permits";
export const MINNEAPOLIS_FIELDS = "permitNumber,Display,applicantName,permitType,occupancyType,workType,status,permit_Value,comments,issueDate,fullName,Neighborhoods_Desc";
export function mapMinneapolisPermit(r: MinneapolisPermitRow): PrivateLead | null {
  const ref = plain(r.permitNumber);
  if (!ref || !/^commercial$/i.test(plain(r.permitType))) return null;
  const value = Math.round(Number(r.permit_Value) || 0);
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  const owner = plain(r.fullName);
  const note = plain(r.comments);
  if (/\b(hennepin county|city of minneapolis|minneapolis public|public schools|park (and|&) recreation board|state of minnesota|university of minnesota|regents of|metropolitan council|metro transit|housing authority|united states|\busps\b)\b/i.test(`${owner} ${note}`) || isPublicProject(note)) return null;
  const work = plain(r.workType);
  if (isTradeOnlyPermit(note) || /\b(sign|solar|photovoltaic|antenna|reroof|re-roof)\b/i.test(`${work} ${note.slice(0, 60)}`)) return null;
  const street = plain(r.Display);
  const co = plain(r.applicantName);
  const day = Number(r.issueDate) > 0 ? new Date(Number(r.issueDate)).toISOString().slice(0, 10) : null;
  return {
    source: MINNEAPOLIS_SOURCE, ref, kind: "permit", locality: "Minneapolis, MN",
    title: [...new Set([`Commercial ${work || "building permit"}`.trim(), plain(r.Neighborhoods_Desc), note.slice(0, 160)].filter(Boolean))].join(" · "),
    address: street ? `${titleCase(street)}, Minneapolis, MN` : null,
    value, sqft: null, status: plain(r.status).slice(0, 30) || null,
    appliedAt: null, issuedAt: day,
    ...(owner && WEST_COMPANY.test(owner) ? { owner } : {}),
    ...(co && WEST_COMPANY.test(co) ? { contractor: co } : {}),
  };
}
/**
 * Kansas City, Missouri (same request): the city's "City Issued Permits" file, which mixes every
 * department's permits (traffic control, elevator inspections, certificates of occupancy) with
 * building permits. The first real read (2026-12-22) showed the valuation and square-feet columns
 * are 0 on every commercial building permit, so there is no dollar floor to apply: kept are
 * "CPPU - Building (Commercial)" permits for new buildings, additions, site work and grading, and
 * renovations whose project name does not read as a small trade job. The file names the project
 * but no contractor or owner.
 */
export type KansasCityPermitRow = { permit_number?: string | null; application_date?: string | null; issue_date?: string | null; valuation?: string | number | null; square_feet?: string | number | null; project?: string | null; permit_type?: string | null; work_class?: string | null; permit_status?: string | null; main_address_line1?: string | null; main_address_line2?: string | null };
export const KANSAS_CITY_SOURCE = "kansas_city_mo_permits";
/** Renovation project names that read as a small trade job, not a building project. */
const KANSAS_CITY_SMALL = /\b(rtu|roof(ing|top)?|re-?roof|hvac|unit replacement|replac\w*|repair\w*|antenna|tower|cell|t-?mobile|verizon|at&t|sign(age)?|awning|fence|solar|generator|ev charg\w*|charger|racking|hood|cooler|freezer|fire (alarm|damage)|sprinkler|stair|deck|ramp|tent|temporary|kiosk|atm|door|window|dock|canopy)\b/i;
export function mapKansasCityPermit(r: KansasCityPermitRow): PrivateLead | null {
  const ref = plain(r.permit_number);
  if (!ref) return null;
  const type = plain(r.permit_type);
  const work = plain(r.work_class);
  if (!/^CPPU - Building \(Commercial\)$/i.test(type)) return null;
  const project = plain(r.project);
  const ground = /^(new|addition|addition with change of occupancy|site improvement|grading only)$/i.test(work);
  if (!ground && !/^(renovation|change of occupancy)$/i.test(work)) return null;
  if (!ground && (!project || KANSAS_CITY_SMALL.test(project))) return null;
  const v = money(r.valuation ?? null);
  const value = v != null && v > 0 ? v : null;
  if (value != null && value < PRIVATE_LEAD_MIN_VALUE) return null;
  if (isPublicProject(project) || /\b(city of kansas city|kcmo|kansas city public|school district|jackson county|state of missouri|kcata|port authority|aviation department|kci)\b/i.test(project)) return null;
  const street = plain(r.main_address_line1);
  const sqft = Number(r.square_feet) || 0;
  return {
    source: KANSAS_CITY_SOURCE, ref, kind: "permit", locality: "Kansas City, MO",
    title: [...new Set([type.replace(/^[A-Z]{2,6}\s*-\s*/, ""), work, titleCase(project).slice(0, 100)].filter(Boolean))].join(" · "),
    address: street ? `${street}, ${plain(r.main_address_line2) || "Kansas City, MO"}` : null,
    value, sqft: sqft > 0 ? Math.round(sqft) : null, status: plain(r.permit_status).slice(0, 30) || null,
    appliedAt: looseDay(r.application_date), issuedAt: looseDay(r.issue_date),
  };
}

/**
 * Tucson (owner 2026-12-22, pasted list): the city's "PDSD_CommercialBldg" layer. Value, size, the
 * city's work class and a description; no contractor or owner. City projects (fire stations) and
 * rows the city marks restricted keep only the work class as their title.
 */
export type TucsonPermitRow = { NUMBER?: string | null; ADDRESS?: string | null; UNITORSUITE?: string | null; STATUS?: string | null; TYPE?: string | null; WORKCLASS?: string | null; APPLYDATE?: number | null; ISSUEDATE?: number | null; VALUE?: number | null; SQUAREFEET?: number | null; PROJECTNAME?: string | null; DESCRIPTION?: string | null };
export const TUCSON_SOURCE = "tucson_az_permits";
export const TUCSON_FIELDS = "NUMBER,ADDRESS,UNITORSUITE,STATUS,TYPE,WORKCLASS,APPLYDATE,ISSUEDATE,VALUE,SQUAREFEET,PROJECTNAME,DESCRIPTION";
export function mapTucsonPermit(r: TucsonPermitRow): PrivateLead | null {
  const ref = plain(r.NUMBER);
  if (!ref) return null;
  const value = Math.round(Number(r.VALUE) || 0);
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  const status = plain(r.STATUS);
  if (/\b(void|cancel|withdraw|denied|expired)/i.test(status)) return null;
  const work = plain(r.WORKCLASS).replace(/\s*permit$/i, "");
  if (isTradeOnlyPermit(work) || /\b(sign|fence|solar|roof(ing)?|antenna|temporary|demolition|pool)\b/i.test(work)) return null;
  const name = plain(r.PROJECTNAME);
  const desc = plain(r.DESCRIPTION);
  const both = `${name} ${desc}`;
  if (isPublicProject(both) || /\b(city of tucson|pima county|fire station|tucson unified|\btusd\b|university of arizona|state of arizona|tucson water|sun tran|davis[- ]monthan|pima community college)\b/i.test(both)) return null;
  const ms = (v: number | string | null | undefined): string | null => (Number(v) > 0 ? new Date(Number(v)).toISOString().slice(0, 10) : null);
  const street = plain(r.ADDRESS);
  const sqft = Number(r.SQUAREFEET) || 0;
  const restricted = /restricted record/i.test(desc);
  return {
    source: TUCSON_SOURCE, ref, kind: "permit", locality: "Tucson, AZ",
    title: [work || "Commercial building", titleCase(name).slice(0, 80), restricted ? "" : desc.slice(0, 160)].filter(Boolean).join(" · "),
    address: street ? `${titleCase(street)}, Tucson, AZ` : null,
    value, sqft: sqft > 0 ? Math.round(sqft) : null, status: status.slice(0, 30) || null,
    appliedAt: ms(r.APPLYDATE), issuedAt: ms(r.ISSUEDATE),
  };
}

/**
 * Henderson, Nevada (same list; the way into the Las Vegas valley while the City of Las Vegas layer
 * returns nothing current): the city's "Other Permits" layer, commercial building cases (BCOM). No
 * valuation, so kept by work class: new buildings, additions, shells, tenant improvements and
 * remodels. The owner is stored only when it reads as a company; the phone column is not read.
 */
export type HendersonPermitRow = { CASENUMBER?: string | null; STATUS?: string | null; WORKCLASS?: string | null; CASETYPE?: string | null; APPLICATIONDATE?: number | null; ISSUEDATE?: number | null; PROJECTNAME?: string | null; DESCRIPTION?: string | null; MAIN_ADDRESS_LINE1?: string | null; MAIN_ADDRESS_LINE2?: string | null; OWNER?: string | null };
export const HENDERSON_SOURCE = "henderson_nv_permits";
export const HENDERSON_FIELDS = "CASENUMBER,STATUS,WORKCLASS,CASETYPE,APPLICATIONDATE,ISSUEDATE,PROJECTNAME,DESCRIPTION,MAIN_ADDRESS_LINE1,MAIN_ADDRESS_LINE2,OWNER";
export function mapHendersonPermit(r: HendersonPermitRow): PrivateLead | null {
  const ref = plain(r.CASENUMBER);
  if (!/^BCOM/i.test(ref)) return null;
  const status = plain(r.STATUS);
  if (/\b(cancel|void|withdraw|denied|expired)/i.test(status)) return null;
  const work = plain(r.WORKCLASS);
  if (!/\b(new|addition|shell|tenant|remodel|alteration|improvement|build[- ]?out)\b/i.test(work) || /\b(repair|accessory|sign|fence|solar|roof|antenna|temporary|demolition|pool|trailer)\b/i.test(work)) return null;
  const street = plain(r.MAIN_ADDRESS_LINE1);
  const desc = plain(r.DESCRIPTION);
  if (!street || !desc) return null;
  const owner = plain(r.OWNER);
  const both = `${plain(r.PROJECTNAME)} ${desc} ${owner}`;
  if (isPublicProject(both) || /\b(city of henderson|clark county|school district|\bccsd\b|state of nevada|nevada state|college of southern nevada|water district|redevelopment agency)\b/i.test(both)) return null;
  if (/\b(rtu|re-?roof|roof(ing|top)?|antenna|t-?mobile|verizon|at&t|sign(age)?|awning|fence|solar|generator|ev charg\w*|racking|fire (alarm|damage)|sprinkler|temporary|kiosk|atm|turnstile|enclosure)\b/i.test(desc)) return null;
  const ms = (v: number | string | null | undefined): string | null => (Number(v) > 0 ? new Date(Number(v)).toISOString().slice(0, 10) : null);
  return {
    source: HENDERSON_SOURCE, ref, kind: "permit", locality: "Henderson, NV",
    title: [`Commercial ${work}`, titleCase(desc).slice(0, 140)].filter(Boolean).join(" · "),
    address: `${titleCase(street)}, Henderson, NV`,
    value: null, sqft: null, status: status.slice(0, 30) || null,
    appliedAt: ms(r.APPLICATIONDATE), issuedAt: ms(r.ISSUEDATE),
    ...(owner && WEST_COMPANY.test(owner) ? { owner } : {}),
  };
}

/**
 * Tallahassee and Leon County, Florida (owner 2026-12-22: "look into Valdosta" / "and southern GA";
 * Valdosta publishes nothing readable, and this is the nearest city that does). TLCGIS's "Active
 * Building Permits" layer, taken daily from both permitting systems. Kept: commercial building
 * permits for real buildings (not cell towers, pools, utility work or single houses). The layer's
 * cost column repeats the permit fee, so it is not used as a value. The contractor's company name
 * is stored when it reads as a company; the person's name, phone and email columns are never read.
 */
export type TallahasseePermitRow = { PermitNum?: string | null; Description?: string | null; AppliedDate?: number | null; IssuedDate?: number | null; StatusCurrent?: string | null; OriginalAddress1?: string | null; OriginalCity?: string | null; Jurisdiction?: string | null; PermitClassMapped?: string | null; PermitTypeMapped?: string | null; PermitTypeDesc?: string | null; TotalSqFt?: number | string | null; ContractorCompanyName?: string | null; ProjectName?: string | null };
export const TALLAHASSEE_SOURCE = "tallahassee_fl_permits";
export const TALLAHASSEE_FIELDS = "PermitNum,Description,AppliedDate,IssuedDate,StatusCurrent,OriginalAddress1,OriginalCity,Jurisdiction,PermitClassMapped,PermitTypeMapped,PermitTypeDesc,TotalSqFt,ContractorCompanyName,ProjectName";
export function mapTallahasseePermit(r: TallahasseePermitRow): PrivateLead | null {
  const ref = plain(r.PermitNum);
  if (!ref) return null;
  const type = plain(r.PermitTypeDesc);
  if (!/commercial/i.test(type) || /\b(cell|tower|pool|sign|demolition|roof|mechanical|electrical|plumbing)\b/i.test(type)) return null;
  const use = plain(r.PermitClassMapped);
  if (/\b(one family|single family|two family|duplex|townhouse|triplex|quadriplex|mobile|manufactured|cellular|tower|utility|pool|not used)\b/i.test(use)) return null;
  const work = plain(r.PermitTypeMapped);
  if (/\b(demol|roof|repair|sign|mechanical|electrical|plumbing|gas|fence|pool|tent|temporary)/i.test(work)) return null;
  const status = plain(r.StatusCurrent);
  if (/\b(void|cancel|withdraw|denied|expired)/i.test(status)) return null;
  const name = plain(r.ProjectName) || plain(r.Description);
  const co = plain(r.ContractorCompanyName);
  const both = `${name} ${co}`;
  if (isPublicProject(both) || /\b(city of tallahassee|leon county|florida state university|\bfsu\b|florida a&m|\bfamu\b|tallahassee (state|community) college|state of florida|school board|\bcot\b)\b/i.test(both)) return null;
  const sqft = Math.round(Number(r.TotalSqFt) || 0);
  if (!/\bnew\b|addition/i.test(work) && sqft < 1500) return null;
  const ms = (v: number | string | null | undefined): string | null => (Number(v) > 0 ? new Date(Number(v)).toISOString().slice(0, 10) : null);
  const street = plain(r.OriginalAddress1);
  const city = titleCase(plain(r.OriginalCity) || "Tallahassee");
  return {
    source: TALLAHASSEE_SOURCE, ref, kind: "permit", locality: "Tallahassee, FL",
    title: [use || "Commercial building", work, titleCase(name).slice(0, 120)].filter(Boolean).join(" · "),
    address: street ? `${titleCase(street)}, ${city}, FL` : null,
    value: null, sqft: sqft >= 100 ? sqft : null, status: status.slice(0, 30) || null,
    appliedAt: ms(r.AppliedDate), issuedAt: ms(r.IssuedDate),
    ...(co && WEST_COMPANY.test(co) ? { contractor: co } : {}),
  };
}

/**
 * San Jose, California (owner 2026-12-22, pasted list, "yes"): the city's own map server, "Active
 * Building Permit" layer, refreshed daily. Value, size, the city's work and building type, and the
 * contractor when it reads as a company. Houses, duplexes, backyard units, re-roofs, solar and cell
 * sites are left out. The applicant column carries people's names and is never read.
 */
export type SanJosePermitRow = { FOLDERNUM?: string | null; ADDRESS?: string | null; WORKDESC?: string | null; SUBDESC?: string | null; ISSUEDATE?: number | null; PERMITVALUE?: number | null; SQUAREFOOT?: number | null; CONTRACTOR?: string | null };
export const SAN_JOSE_SOURCE = "san_jose_ca_permits";
export const SAN_JOSE_FIELDS = "FOLDERNUM,ADDRESS,WORKDESC,SUBDESC,ISSUEDATE,PERMITVALUE,SQUAREFOOT,CONTRACTOR";
export function mapSanJosePermit(r: SanJosePermitRow): PrivateLead | null {
  const ref = plain(r.FOLDERNUM);
  if (!ref) return null;
  const value = Math.round(Number(r.PERMITVALUE) || 0);
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  const work = plain(r.WORKDESC);
  const use = plain(r.SUBDESC);
  if (!work || !use) return null;
  if (isTradeOnlyPermit(work) || /\b(re-?roof|photovoltaic|solar|demolition|sign|pool|fence|antenna)\b/i.test(work)) return null;
  if (/\b(single[- ]family|duplex|adu|accessory dwelling|1 & 2 family|townhouse|antenna|cell site|undefined|mobile ?home)\b/i.test(use)) return null;
  if (/^condo$/i.test(use) && !/new construction/i.test(work)) return null;
  const co = plain(r.CONTRACTOR).replace(/,(?=\S)/g, ", ");
  if (isPublicProject(`${use} ${co}`) || /\b(city of san jose|county of santa clara|santa clara county|san jose unified|school district|state of california|valley water|\bvta\b|san jose state)\b/i.test(co)) return null;
  const street = plain(r.ADDRESS).split(",")[0].replace(/\s+/g, " ").trim();
  const sqft = Math.round(Number(r.SQUAREFOOT) || 0);
  return {
    source: SAN_JOSE_SOURCE, ref, kind: "permit", locality: "San Jose, CA",
    title: `${work} · ${use}`,
    address: street ? `${titleCase(street)}, San Jose, CA` : null,
    value, sqft: sqft >= 100 ? sqft : null, status: "Issued",
    appliedAt: null, issuedAt: Number(r.ISSUEDATE) > 0 ? new Date(Number(r.ISSUEDATE)).toISOString().slice(0, 10) : null,
    ...(co && WEST_COMPANY.test(co) ? { contractor: co } : {}),
  };
}

/**
 * Greenville, South Carolina (owner 2026-12-22: "we have nothing for SC", "yes"): the city's
 * "Building Permits, prior two years" layer. Commercial building permits (type BLDC) with the
 * city's valuation, and the owner and contractor when each reads as a company. The owner and
 * contractor mailing-address columns are not read.
 */
export type GreenvillePermitRow = { PERMIT_NUM?: string | number | null; PERMIT_TYPE?: string | null; APPLICDATE?: number | null; APPLIC_DESCRIPTION?: string | null; BP_STATUS?: string | null; STREETADDRESS?: string | null; PERMIT_VALUATION?: number | null; OWNER_NAME?: string | null; CONTRACTOR_NAME?: string | null; NewIssueDate?: number | null; PERMIT_COMMENTS?: string | null };
export const GREENVILLE_SOURCE = "greenville_sc_permits";
export const GREENVILLE_FIELDS = "PERMIT_NUM,PERMIT_TYPE,APPLICDATE,APPLIC_DESCRIPTION,BP_STATUS,STREETADDRESS,PERMIT_VALUATION,OWNER_NAME,CONTRACTOR_NAME,NewIssueDate,PERMIT_COMMENTS";
export function mapGreenvillePermit(r: GreenvillePermitRow): PrivateLead | null {
  const ref = plain(String(r.PERMIT_NUM ?? ""));
  if (!ref || plain(r.PERMIT_TYPE).toUpperCase() !== "BLDC") return null;
  const value = Math.round(Number(r.PERMIT_VALUATION) || 0);
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  const kind = plain(r.APPLIC_DESCRIPTION);
  const note = plain(r.PERMIT_COMMENTS);
  if (/\b(demolition|sign|re-?roof|roofing|pool|fence|antenna|tower|temporary|tent|solar)\b/i.test(`${kind} ${note}`)) return null;
  const owner = plain(r.OWNER_NAME);
  const co = plain(r.CONTRACTOR_NAME);
  const both = `${kind} ${note} ${owner}`;
  if (isPublicProject(both) || /\b(city of greenville|greenville county|county of greenville|school district|state of south carolina|greenville technical|housing authority|greenville water|renewable water)\b/i.test(both)) return null;
  const day = String(Math.round(Number(r.APPLICDATE) || 0));
  const street = plain(r.STREETADDRESS).replace(/^0\s+/, "").replace(/\s+/g, " ").trim();
  return {
    source: GREENVILLE_SOURCE, ref, kind: "permit", locality: "Greenville, SC",
    title: [titleCase(kind) || "Commercial building", titleCase(note).slice(0, 140)].filter(Boolean).join(" · "),
    address: street ? `${titleCase(street)}, Greenville, SC` : null,
    value, sqft: null, status: plain(r.BP_STATUS).toUpperCase() === "IS" ? "Issued" : null,
    appliedAt: /^20\d{6}$/.test(day) ? `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}` : null,
    issuedAt: Number(r.NewIssueDate) > 0 ? new Date(Number(r.NewIssueDate)).toISOString().slice(0, 10) : null,
    ...(owner && WEST_COMPANY.test(owner) ? { owner } : {}),
    ...(co && WEST_COMPANY.test(co) ? { contractor: co } : {}),
  };
}

/**
 * New Orleans, Louisiana (owner 2026-12-23, pasted list, "yes"): the city's permits table on
 * data.nola.gov. New construction and renovations of the minimum value or more, with the city's
 * construction value, building area, work description, and the owner and contractor when each
 * reads as a company. One- and two-family homes are left out. The applicant column carries
 * people's names and is never read; an owner that is a person, a trust, an estate or a
 * succession is not stored.
 */
export type NewOrleansPermitRow = { numstring?: string | null; address?: string | null; owner?: string | null; description?: string | null; type?: string | null; code?: string | null; filingdate?: string | null; issuedate?: string | null; currentstatus?: string | null; landuse?: string | null; landuseshort?: string | null; bldgarea?: string | number | null; constrval?: string | number | null; contractors?: string | null };
export const NEW_ORLEANS_SOURCE = "new_orleans_la_permits";
export const NEW_ORLEANS_FIELDS = "numstring,address,owner,description,type,code,filingdate,issuedate,currentstatus,landuse,landuseshort,bldgarea,constrval,contractors";
export const NEW_ORLEANS_CODES: readonly string[] = ["NEWC", "RENO", "RNVS", "RNVN"];
/** The first owner named, with any "%care of" tail cut off; null unless it reads as a company. */
export function newOrleansOwner(raw: string | null | undefined): string | null {
  let o = plain(raw).split("%")[0].trim().replace(/,\s*$/, "");
  const parts = o.split(/,\s+(?!(?:inc|llc|l\.l\.c|ltd|lp|l\.p|llp|corp|co|pllc|apc)\b)/i);
  o = (parts[0] ?? "").trim();
  if (!o || /\b(trust|trustee|estate|succession|heirs|et al|etal|rev|usufruct)\b/i.test(o)) return null;
  return WEST_COMPANY.test(o) ? o : null;
}
export function mapNewOrleansPermit(r: NewOrleansPermitRow): PrivateLead | null {
  const ref = plain(r.numstring);
  const code = plain(r.code).toUpperCase();
  if (!ref || !NEW_ORLEANS_CODES.includes(code)) return null;
  const value = Math.round(Number(r.constrval) || 0);
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  if (/^(RSFD|RSF2)$/i.test(plain(r.landuseshort)) || /\b(single|two)[- ]family\b/i.test(plain(r.landuse))) return null;
  const status = plain(r.currentstatus);
  if (/\b(denied|withdrawn|void|cancel|expired|revoked)/i.test(status)) return null;
  const desc = plain(r.description);
  const rawOwner = plain(r.owner);
  const co = plain(r.contractors);
  const both = `${desc} ${rawOwner}`;
  if (isPublicProject(both) || /\b(city of new orleans|orleans parish|parish of orleans|state of louisiana|housing authority|sewerage (and|&) water|school board|regional transit|port of new orleans|board of commissioners|aviation board|united states)\b/i.test(both)) return null;
  const owner = newOrleansOwner(rawOwner);
  const street = plain(r.address).replace(/\s+/g, " ").trim();
  const sqft = Math.round(Number(r.bldgarea) || 0);
  const day = (v: string | null | undefined): string | null => (/^\d{4}-\d{2}-\d{2}/.test(v ?? "") ? (v as string).slice(0, 10) : null);
  return {
    source: NEW_ORLEANS_SOURCE, ref, kind: "permit", locality: "New Orleans, LA",
    title: [plain(r.type) || "Building permit", plain(r.landuse), desc.slice(0, 160)].filter(Boolean).join(" · "),
    address: street ? `${titleCase(street)}, New Orleans, LA` : null,
    value, sqft: sqft >= 100 ? sqft : null, status: status.slice(0, 30) || null,
    appliedAt: day(r.filingdate), issuedAt: day(r.issuedate),
    ...(owner ? { owner } : {}),
    ...(co && WEST_COMPANY.test(co) && !/\b(owner|homeowner|self)\b/i.test(co) ? { contractor: co } : {}),
  };
}

/**
 * Collin County, Texas (owner 2026-12-26: "do those 3"): Plano, Frisco, McKinney, Allen and the
 * county's other cities, from the Collin Central Appraisal District's open "Building Permits" table
 * on data.texas.gov, refreshed 2026-12-25. Commercial new construction, remodels, finish-outs and
 * additions of the minimum value or more. The table carries no work description, so the title is
 * the permit type. The owner and the builder are stored only when the name reads as a company.
 * These rows join the Dallas market (shown as Dallas-Fort Worth).
 */
export type CollinPermitRow = { permitid?: string | number | null; permitnum?: string | null; permittypedescr?: string | null; permitissueddate?: string | null; permitissuedby?: string | null; permitvalue?: string | number | null; permitbldgarea?: string | number | null; permitbuildername?: string | null; proprescom?: string | null; propownername?: string | null; situsconcat?: string | null; situscity?: string | null };
export const COLLIN_SOURCE = "collin_county_tx_permits";
export const COLLIN_FIELDS = "permitid,permitnum,permittypedescr,permitissueddate,permitissuedby,permitvalue,permitbldgarea,permitbuildername,proprescom,propownername,situsconcat,situscity";
const COLLIN_KEEP: Record<string, string> = { "new construction": "Commercial new construction", "remodeling of existing structure": "Commercial remodel", "finish out": "Commercial finish-out", "addition to existing structure": "Commercial addition" };
export function mapCollinPermit(r: CollinPermitRow): PrivateLead | null {
  const ref = plain(String(r.permitid ?? ""));
  const kind = COLLIN_KEEP[plain(r.permittypedescr).toLowerCase()];
  if (!ref || !kind || !/^commercial$/i.test(plain(r.proprescom))) return null;
  const value = Math.round(Number(r.permitvalue) || 0);
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  const owner = plain(r.propownername);
  if (isPublicProject(owner) || /\b(city of|town of|county of|collin county|independent school|\bisd\b|school district|collin college|community college|state of texas|housing authority|municipal utility|united states)\b/i.test(owner)) return null;
  const co = plain(r.permitbuildername);
  const city = titleCase(plain(r.situscity)) || titleCase(plain(r.permitissuedby).replace(/\s+city$/i, "")) || "Collin County";
  const street = plain(r.situsconcat).replace(/\s+/g, " ").trim();
  const sqft = Math.round(Number(r.permitbldgarea) || 0);
  const day = /^\d{4}-\d{2}-\d{2}/.test(r.permitissueddate ?? "") ? (r.permitissueddate as string).slice(0, 10) : null;
  return {
    source: COLLIN_SOURCE, ref, kind: "permit", locality: `${city}, TX`,
    title: kind,
    address: street ? `${titleCase(street.replace(new RegExp(`,?\\s*${city}.*$`, "i"), ""))}, ${city}, TX` : null,
    value, sqft: sqft >= 100 ? sqft : null, status: "Issued",
    appliedAt: null, issuedAt: day,
    ...(owner && WEST_COMPANY.test(owner) && !/\b(trustee|estate of|living trust|family trust|revocable)\b/i.test(owner) ? { owner } : {}),
    ...(co && WEST_COMPANY.test(co) && !/#/.test(co) && !/\b(owner|homeowner|self)\b/i.test(co) ? { contractor: co } : {}),
  };
}

/**
 * Arlington, Texas (owner 2026-12-26: "do those 3"): the city's open "Issued Permits" layer, a
 * three-year view updated every weekday. Commercial permits (folder type CP) of the minimum value
 * or more; carports, fences and other utility structures stay out. It gives the work, the main
 * use, the declared valuation and the address, and names no owner or contractor. These rows join
 * the Dallas market (shown as Dallas-Fort Worth).
 */
export type ArlingtonPermitRow = { FOLDERYEAR?: string | number | null; FOLDERSEQUENCE?: string | number | null; FOLDERTYPE?: string | null; STATUSDESC?: string | null; ISSUEDATE?: number | string | null; InDate?: number | string | null; SUBDESC?: string | null; WORKDESC?: string | null; FOLDERNAME?: string | null; ConstructionValuationDeclared?: number | string | null; MainUse?: string | null };
export const ARLINGTON_SOURCE = "arlington_tx_permits";
export const ARLINGTON_FIELDS = "FOLDERYEAR,FOLDERSEQUENCE,FOLDERTYPE,STATUSDESC,ISSUEDATE,InDate,SUBDESC,WORKDESC,FOLDERNAME,ConstructionValuationDeclared,MainUse";
export function mapArlingtonPermit(r: ArlingtonPermitRow): PrivateLead | null {
  const year = plain(String(r.FOLDERYEAR ?? ""));
  const seq = plain(String(r.FOLDERSEQUENCE ?? ""));
  if (!year || !seq || plain(r.FOLDERTYPE).toUpperCase() !== "CP") return null;
  const value = Math.round(Number(r.ConstructionValuationDeclared) || 0);
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  const sub = plain(r.SUBDESC);
  const work = plain(r.WORKDESC);
  const use = plain(r.MainUse);
  if (/utility|misc/i.test(sub) || /carport|fence|sign|pool|demo|roof|solar|antenna|tower|tent|temporary/i.test(`${work} ${use}`)) return null;
  if (/\b(cancel|void|withdraw|denied|expired|revoked)/i.test(plain(r.STATUSDESC))) return null;
  const street = plain(r.FOLDERNAME).replace(/\s+/g, " ").trim();
  if (isPublicProject(`${use} ${street}`) || /\b(school|government|municipal|fire station|police|library|city hall)\b/i.test(use)) return null;
  const day = (v: number | string | null | undefined): string | null => (Number(v) > 0 ? new Date(Number(v)).toISOString().slice(0, 10) : null);
  return {
    source: ARLINGTON_SOURCE, ref: `${year}-${seq}`, kind: "permit", locality: "Arlington, TX",
    title: [`Commercial ${work.toLowerCase() || "building permit"}`.replace(/\/alterations\/repairs/i, "").trim(), use || sub].filter(Boolean).join(" · "),
    address: street ? `${titleCase(street)}, Arlington, TX` : null,
    value, sqft: null, status: plain(r.STATUSDESC).slice(0, 30) || null,
    appliedAt: day(r.InDate), issuedAt: day(r.ISSUEDATE),
  };
}

/**
 * Baton Rouge, Louisiana (owner 2026-12-26: "yes" to a Baton Rouge reader, with the New Orleans
 * market shown as "Louisiana"). East Baton Rouge Parish's open-data "EBR Building Permits" table,
 * which on 2026-12-26 carried permits issued two days earlier. Commercial new buildings, remodels,
 * additions, shell buildouts and parking lots of the minimum value or more; occupancy, sign, fence,
 * pool and trade-only permits stay out. The owner and the contractor are stored only when the name
 * reads as a company; the applicant column (people) is not read.
 */
export type BatonRougePermitRow = { permitnumber?: string | null; permittype?: string | null; designation?: string | null; projectdescription?: string | null; squarefootage?: string | number | null; projectvalue?: string | number | null; creationdate?: string | null; issueddate?: string | null; streetaddress?: string | null; city1?: string | null; ownername?: string | null; contractorname?: string | null };
export const BATON_ROUGE_SOURCE = "baton_rouge_la_permits";
export const BATON_ROUGE_FIELDS = "permitnumber,permittype,designation,projectdescription,squarefootage,projectvalue,creationdate,issueddate,streetaddress,city1,ownername,contractorname";
const BATON_ROUGE_KEEP = /^(new building permit|existing bldg|interior shell buildout|parking lot permit)/i;
export function mapBatonRougePermit(r: BatonRougePermitRow): PrivateLead | null {
  const ref = plain(r.permitnumber);
  const type = plain(r.permittype);
  if (!ref || !/^commercial$/i.test(plain(r.designation)) || !BATON_ROUGE_KEEP.test(type)) return null;
  const value = Math.round(Number(r.projectvalue) || 0);
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  const desc = plain(r.projectdescription);
  const rawOwner = plain(r.ownername);
  if (isPublicProject(`${desc} ${rawOwner}`) || /\b(city of baton rouge|east baton rouge|ebr parish|city[- ]parish|state of louisiana|louisiana state university|\blsu\b|southern university|school (board|system)|housing authority|recreation and park|\bbrec\b|united states)\b/i.test(`${desc} ${rawOwner}`)) return null;
  const co = plain(r.contractorname);
  const street = plain(r.streetaddress).replace(/\s+/g, " ").trim();
  const city = titleCase(plain(r.city1)) || "Baton Rouge";
  const sqft = Math.round(Number(r.squarefootage) || 0);
  const day = (v: string | null | undefined): string | null => (/^\d{4}-\d{2}-\d{2}/.test(v ?? "") ? (v as string).slice(0, 10) : null);
  return {
    source: BATON_ROUGE_SOURCE, ref, kind: "permit", locality: `${city}, LA`,
    title: [type.replace(/\s*\(C\)\s*$/i, "").replace(/^Existing Bldg - /i, "Existing building: "), desc.slice(0, 160)].filter(Boolean).join(" · "),
    address: street ? `${titleCase(street)}, ${city}, LA` : null,
    value, sqft: sqft >= 100 ? sqft : null, status: "Issued",
    appliedAt: day(r.creationdate), issuedAt: day(r.issueddate),
    ...(rawOwner && WEST_COMPANY.test(rawOwner) ? { owner: rawOwner } : {}),
    ...(co && WEST_COMPANY.test(co) && !/\b(owner|homeowner|self)\b/i.test(co) ? { contractor: co } : {}),
  };
}

/**
 * City of Las Vegas, Nevada (owner 2026-12-26: "yes" to a Las Vegas reader with Henderson folded
 * into one Las Vegas market). The city's open-data "Building Permits" table, which on 2026-12-26
 * carried permits issued that month (it returned nothing current when Henderson was added). It
 * gives the issue date only, the declared valuation, the work type, the occupancy line, the
 * applicant (the contractor's company on the rows checked) and the legal owner. Commercial permits
 * (numbers starting with C) of the minimum value or more; walls, fences, signs, pools and
 * trade-only permits stay out. A person's name is never stored: only names that read as a
 * company. The mailing address and contact columns are not read.
 */
export type LasVegasPermitRow = { APNO?: string | null; APTYPE?: string | null; WORKTYPE?: string | null; APPLICANT?: string | null; BLDGAPPLSTATUS?: string | null; ISSDTTM?: number | string | null; DECLVLTN?: number | string | null; STNO?: number | string | null; PREDIR?: string | null; STNAME?: string | null; SUFFIX?: string | null; POSTDIR?: string | null; LEGALOWNER?: string | null; CODE_ANALYSIS?: string | null };
export const LAS_VEGAS_SOURCE = "las_vegas_nv_permits";
export const LAS_VEGAS_FIELDS = "APNO,APTYPE,WORKTYPE,APPLICANT,BLDGAPPLSTATUS,ISSDTTM,DECLVLTN,STNO,PREDIR,STNAME,SUFFIX,POSTDIR,LEGALOWNER,CODE_ANALYSIS";
const LAS_VEGAS_WORK: Record<string, string> = { ti: "Tenant improvement", building: "Building" };
export function mapLasVegasPermit(r: LasVegasPermitRow): PrivateLead | null {
  const ref = plain(r.APNO);
  if (!/^C\d/i.test(ref) || !/^com/i.test(plain(r.APTYPE))) return null;
  const value = Math.round(Number(r.DECLVLTN) || 0);
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  const status = plain(r.BLDGAPPLSTATUS);
  if (/\b(cancel|void|withdraw|denied|expired|revoked)/i.test(status)) return null;
  const work = plain(r.WORKTYPE);
  if (/wall|fence|sign|pool|spa|demo|solar|photovolt|roof|antenna|cell|tower|temp|grading|mech|elec|plumb|fire|sprinkler|alarm|awning|canopy|trailer|racking|generator|tank/i.test(work)) return null;
  const use = plain(String(r.CODE_ANALYSIS ?? "").replace(/&lt;\s*/g, "under ").replace(/&gt;\s*/g, "over ").replace(/&amp;/g, "and")).replace(/^OCCDESC\s*/i, "").replace(/\s+-\s+TI$/i, "").trim();
  const owner = plain(r.LEGALOWNER);
  if (isPublicProject(`${use} ${owner}`) || /\b(city of las vegas|clark county|school district|\bccsd\b|state of nevada|nevada state|university|college of southern nevada|water (district|authority)|housing authority|redevelopment agency|united states|regional transportation|convention and visitors)\b/i.test(owner)) return null;
  const no = Math.round(Number(r.STNO) || 0);
  const name = plain(r.STNAME);
  const street = no > 0 && name ? [String(no), plain(r.PREDIR), name, plain(r.SUFFIX), plain(r.POSTDIR)].filter(Boolean).join(" ") : "";
  const co = plain(r.APPLICANT);
  const day = Number(r.ISSDTTM) > 0 ? new Date(Number(r.ISSDTTM)).toISOString().slice(0, 10) : null;
  return {
    source: LAS_VEGAS_SOURCE, ref, kind: "permit", locality: "Las Vegas, NV",
    title: [`Commercial ${(LAS_VEGAS_WORK[work.toLowerCase()] ?? work) || "building permit"}`.trim(), use.slice(0, 140)].filter(Boolean).join(" · "),
    address: street ? `${titleCase(street)}, Las Vegas, NV` : null,
    value, sqft: null, status: status.slice(0, 30) || null,
    appliedAt: null, issuedAt: day,
    ...(owner && WEST_COMPANY.test(owner) && !/\b(trustee|estate of|living trust|family trust|revocable)\b/i.test(owner) ? { owner } : {}),
    ...(co && WEST_COMPANY.test(co) ? { contractor: co } : {}),
  };
}

/**
 * Little Rock, Arkansas (owner 2026-12-26: "yes" to adding Little Rock). The city's "Open Permits"
 * layer: building permits with the project description, filing and issue dates, declared
 * valuation, square feet, building use and the contractor. One row per fee line, so the reader
 * keeps one row per permit number. Commercial and multifamily work of the minimum value or more;
 * one- and two-family houses stay out. A person's name is never stored: only contractor names
 * that read as a company. The licence number column is not read.
 */
export type LittleRockPermitRow = { PermitNumber?: string | null; ProjectDesc?: string | null; AppDate?: number | string | null; PermitIssueDate?: number | string | null; PermitStatus?: string | null; PropertyAddress?: string | null; BldUseCode?: string | null; BldUseDesc?: string | null; WorkClassMapped?: string | null; PermitType?: string | null; SquareFeet?: number | string | null; LandUseDesc?: string | null; DECLVLTN?: number | string | null; Contractor?: string | null };
export const LITTLE_ROCK_SOURCE = "little_rock_ar_permits";
export const LITTLE_ROCK_FIELDS = "PermitNumber,ProjectDesc,AppDate,PermitIssueDate,PermitStatus,PropertyAddress,BldUseCode,BldUseDesc,WorkClassMapped,PermitType,SquareFeet,LandUseDesc,DECLVLTN,Contractor";
export function mapLittleRockPermit(r: LittleRockPermitRow): PrivateLead | null {
  const ref = plain(r.PermitNumber);
  if (!ref || !/^bld$/i.test(plain(r.PermitType))) return null;
  const use = plain(r.BldUseDesc);
  const land = plain(r.LandUseDesc);
  if (/^res1/i.test(plain(r.BldUseCode)) || /single family|duplex|one family|two family|residential/i.test(`${use} ${land}`)) return null;
  const value = Math.round(Number(r.DECLVLTN) || 0);
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  const status = plain(r.PermitStatus);
  if (/\b(void|cancel|withdraw|denied|expired|revoked)/i.test(status)) return null;
  const desc = plain(r.ProjectDesc).replace(/^(project )?description\s*[-:—]*\s*/i, "").trim();
  const co = plain(r.Contractor);
  if (isPublicProject(desc) || /\b(city of little rock|pulaski county|school district|\blrsd\b|state of arkansas|university of arkansas|\bualr\b|\buams\b|housing authority|central arkansas water|rock region metro|united states|airport commission)\b/i.test(desc)) return null;
  const work = plain(r.WorkClassMapped);
  if (isTradeOnlyPermit(desc) || /\b(sign|solar|antenna|tower|re-?roof|demolition|fence|pool)\b/i.test(`${work} ${desc.slice(0, 60)}`)) return null;
  const day = (v: number | string | null | undefined): string | null => {
    if (v == null || v === "") return null;
    const d = typeof v === "number" || /^\d+$/.test(String(v)) ? new Date(Number(v)) : new Date(String(v));
    return Number.isNaN(d.getTime()) || d.getTime() <= 0 ? null : d.toISOString().slice(0, 10);
  };
  const street = plain(r.PropertyAddress).replace(/,\s*Little Rock.*$/i, "").trim();
  const sqft = Math.round(Number(r.SquareFeet) || 0);
  return {
    source: LITTLE_ROCK_SOURCE, ref, kind: "permit", locality: "Little Rock, AR",
    title: [...new Set([`Commercial ${titleCase(work) || "building permit"}`.trim(), land && !/^\s*$/.test(land) ? land : "", titleCase(desc).slice(0, 160)].filter(Boolean))].join(" · "),
    address: street ? `${titleCase(street)}, Little Rock, AR` : null,
    value, sqft: sqft >= 100 ? sqft : null, status: status.slice(0, 30) || null,
    appliedAt: day(r.AppDate), issuedAt: day(r.PermitIssueDate),
    ...(co && WEST_COMPANY.test(co) ? { contractor: co } : {}),
  };
}

/**
 * Fort Worth, Texas (owner 2026-12-23: "Look at fort worth too", "we could combine Forth Worth
 * with Dallas"): the city's open-data "Development Permits" layer, refreshed hourly in business
 * hours. Commercial building permits (new, addition, remodel) with the project name, work
 * description, job value, use and status, many still in review. The owner is stored when it reads
 * as a company; the record names no contractor.
 */
export type FortWorthPermitRow = { Permit_No?: string | null; Permit_Type?: string | null; Permit_SubType?: string | null; B1_SPECIAL_TEXT?: string | null; B1_WORK_DESC?: string | null; Address?: string | null; Owner_Full_Name?: string | null; File_Date?: number | null; Current_Status?: string | null; Status_Date?: number | null; JobValue?: number | null; Use_Type?: string | null; Specific_Use?: string | null; SqFt?: number | null };
export const FORT_WORTH_SOURCE = "fort_worth_tx_permits";
export const FORT_WORTH_FIELDS = "Permit_No,Permit_Type,Permit_SubType,B1_SPECIAL_TEXT,B1_WORK_DESC,Address,Owner_Full_Name,File_Date,Current_Status,Status_Date,JobValue,Use_Type,Specific_Use,SqFt";
export function mapFortWorthPermit(r: FortWorthPermitRow): PrivateLead | null {
  const ref = plain(r.Permit_No);
  if (!ref || !/^commercial building permit$/i.test(plain(r.Permit_Type))) return null;
  const value = Math.round(Number(r.JobValue) || 0);
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  const status = plain(r.Current_Status);
  if (/\b(withdrawn|void|denied|expired|cancel|revoked|duplicate)/i.test(status)) return null;
  const name = plain(r.B1_SPECIAL_TEXT).replace(/^x[- ]?team\s*\/+\s*/i, "").trim();
  const desc = plain(r.B1_WORK_DESC);
  const rawOwner = plain(r.Owner_Full_Name);
  const both = `${name} ${desc} ${rawOwner}`;
  if (isPublicProject(both) || /\b(city of fort worth|tarrant county|denton county|\bisd\b|independent school district|state of texas|tarrant regional water|trinity metro|housing authority|united states|dfw airport)\b/i.test(both)) return null;
  const street = plain(r.Address).replace(/\s+/g, " ").trim();
  const sqft = Math.round(Number(r.SqFt) || 0);
  const ms = (v: number | null | undefined): string | null => (Number(v) > 0 ? new Date(Number(v)).toISOString().slice(0, 10) : null);
  const use = [plain(r.Use_Type), plain(r.Specific_Use)].filter((x, i, all) => x && all.indexOf(x) === i).join(", ");
  const issued = /^(issued|finaled|complete|closed|co issued)/i.test(status);
  return {
    source: FORT_WORTH_SOURCE, ref, kind: "permit", locality: "Fort Worth, TX",
    title: [`Commercial building · ${plain(r.Permit_SubType) || "work"}`, use, name.slice(0, 80), desc.slice(0, 160)].filter(Boolean).join(" · "),
    address: street && !/for review only/i.test(street) ? `${titleCase(street)}, Fort Worth, TX` : null,
    value, sqft: sqft >= 100 ? sqft : null, status: status.slice(0, 30) || null,
    appliedAt: ms(r.File_Date), issuedAt: issued ? ms(r.Status_Date) : null,
    ...(rawOwner && WEST_COMPANY.test(rawOwner) && !/\b(trustee|estate of|living trust|family trust|revocable)\b/i.test(rawOwner) ? { owner: rawOwner } : {}),
  };
}

/**
 * Los Angeles County, California (owner 2026-12-23: "what other big city could we use in CA?",
 * "yes"): the county's "LA County Permitting (EPIC-LA Case History)" layer, refreshed each business
 * day. It covers the unincorporated communities and the contract cities the county permits for
 * (East LA, Altadena, Rowland Heights, Westlake Village and so on), which the City of Los Angeles
 * feed does not. Commercial and multifamily building cases with the address, valuation, work class
 * and status, many still in review. The record names no owner and no contractor. A case appears
 * once per geometry, so rows are keyed by case number.
 */
export type LaCountyPermitRow = { CASENUMBER?: string | null; CASENAME?: string | null; WORKCLASS_NAME?: string | null; STATUS?: string | null; DESCRIPTION?: string | null; PROJECT_NAME?: string | null; STAT_CLASS?: string | null; MAIN_ADDRESS?: string | null; APPLY_DATE?: number | null; ISSUANCE_DATE?: number | null; PERMIT_VALUATION?: number | null };
export const LA_COUNTY_SOURCE = "la_county_ca_permits";
export const LA_COUNTY_FIELDS = "CASENUMBER,CASENAME,WORKCLASS_NAME,STATUS,DESCRIPTION,PROJECT_NAME,STAT_CLASS,MAIN_ADDRESS,APPLY_DATE,ISSUANCE_DATE,PERMIT_VALUATION";
export function mapLaCountyPermit(r: LaCountyPermitRow): PrivateLead | null {
  const ref = plain(r.CASENUMBER);
  const kind = plain(r.CASENAME);
  if (!ref || !/building (commercial|multifamily)$/i.test(kind)) return null;
  const value = Math.round(Number(r.PERMIT_VALUATION) || 0);
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  const status = plain(r.STATUS);
  if (/\b(void|denied|withdrawn|expired|cancel|revoked|duplicate)/i.test(status)) return null;
  const desc = plain(r.DESCRIPTION).replace(/\s+/g, " ").trim();
  const name = plain(r.PROJECT_NAME).replace(/\s+/g, " ").trim();
  const both = `${name} ${desc}`;
  // Reroofs, antenna swaps and wireless carrier work are trade jobs, not building projects.
  if (isPublicProject(both) || isTradeOnlyPermit(desc) || /\b(re-?roof|tear off|antenna|wireless|eligible facilities request|chloramine|county of los angeles|la county|school district|unified school|water district|sanitation district|housing authority|metro(politan)? transportation)\b/i.test(both)) return null;
  const m = /^(.*?),\s*([A-Za-z .'-]+?)\s+CA\b/.exec(plain(r.MAIN_ADDRESS).replace(/\s+/g, " "));
  const street = m ? m[1].trim() : "";
  const city = m ? titleCase(m[2].trim()) : "";
  const ms = (v: number | null | undefined): string | null => (Number(v) > 0 ? new Date(Number(v)).toISOString().slice(0, 10) : null);
  const multi = /multifamily/i.test(kind);
  return {
    source: LA_COUNTY_SOURCE, ref, kind: "permit", locality: city ? `${city}, CA (LA County)` : "Los Angeles County, CA",
    title: [`${multi ? "Multifamily" : "Commercial"} building · ${plain(r.WORKCLASS_NAME) || "work"}`, name.slice(0, 80), desc.slice(0, 160)].filter(Boolean).join(" · "),
    address: street && city ? `${titleCase(street)}, ${city}, CA` : null,
    value, sqft: null, status: status.slice(0, 30) || null,
    appliedAt: ms(r.APPLY_DATE), issuedAt: ms(r.ISSUANCE_DATE),
  };
}

/**
 * Sioux Falls, South Dakota (same day, pasted list): the city's "Building Permits" layer. Commercial
 * building permits for new buildings, apartments, additions, build-outs, shells and remodels, with
 * the city's valuation. The trade permits on the same job repeat its valuation and are left out.
 * The contractor is stored when it reads as a company.
 */
export type SiouxFallsPermitRow = { PERMITNUMBER?: string | null; MAINADDRESS?: string | null; PERMITTYPE?: string | null; PERMITSTATUS?: string | null; WORKCLASS?: string | null; APPLYDATE?: number | null; ISSUEDATE?: number | null; VALUATION?: number | null; contractor_name?: string | null };
export const SIOUX_FALLS_SOURCE = "sioux_falls_sd_permits";
export const SIOUX_FALLS_FIELDS = "PERMITNUMBER,MAINADDRESS,PERMITTYPE,PERMITSTATUS,WORKCLASS,APPLYDATE,ISSUEDATE,VALUATION,contractor_name";
export function mapSiouxFallsPermit(r: SiouxFallsPermitRow): PrivateLead | null {
  const ref = plain(r.PERMITNUMBER);
  if (!ref || !/^commercial building$/i.test(plain(r.PERMITTYPE))) return null;
  const value = Math.round(Number(r.VALUATION) || 0);
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  const status = plain(r.PERMITSTATUS);
  if (/\b(void|cancel|withdraw|denied|expired)/i.test(status)) return null;
  const work = plain(r.WORKCLASS).replace(/\s*[\u2013-]\s*/g, " - ");
  if (!/^(new( - (apartment|group home))?|addition|build out|remodel\/renovation|shell|white box|change in use)$/i.test(work)) return null;
  const co = plain(r.contractor_name);
  if (isPublicProject(co) || /\b(city of sioux falls|minnehaha county|lincoln county|school district|state of south dakota)\b/i.test(co)) return null;
  const street = plain(r.MAINADDRESS).split(",")[0].replace(/\s+/g, " ").trim();
  const ms = (v: number | string | null | undefined): string | null => (Number(v) > 0 ? new Date(Number(v)).toISOString().slice(0, 10) : null);
  return {
    source: SIOUX_FALLS_SOURCE, ref, kind: "permit", locality: "Sioux Falls, SD",
    title: `Commercial building · ${work}`,
    address: street ? `${titleCase(street)}, Sioux Falls, SD` : null,
    value, sqft: null, status: status.slice(0, 30) || null,
    appliedAt: ms(r.APPLYDATE), issuedAt: ms(r.ISSUEDATE),
    ...(co && WEST_COMPANY.test(co) ? { contractor: co } : {}),
  };
}

/**
 * Texas project registry (owner 2026-12-27: "Yes" to testing it after the IKEA story). State law has
 * the owner register every commercial project of $50,000 or more with the Texas Department of
 * Licensing and Regulation before work starts, statewide. Each project has its own public page with
 * the address, county, cost, start and finish dates, size, scope, owner and design firm, and a line
 * saying whether the money and land are private. There is no contractor. The reader opens the
 * project pages by number as new ones are registered; the site's file downloads are off limits to
 * automated readers and are not used. People's names and phone numbers on the page (the filer, the
 * accessibility specialist, contacts) are not read into a lead.
 *
 * A project is filed under its county: the Houston, Dallas-Fort Worth and Austin areas join those
 * markets; the rest of Texas is stored under its own source.
 */
export const TABS_HOUSTON_SOURCE = "tx_tabs_houston";
export const TABS_DFW_SOURCE = "tx_tabs_dfw";
export const TABS_AUSTIN_SOURCE = "tx_tabs_austin";
export const TABS_OTHER_SOURCE = "tx_tabs_other";
export const TABS_SOURCES = [TABS_HOUSTON_SOURCE, TABS_DFW_SOURCE, TABS_AUSTIN_SOURCE, TABS_OTHER_SOURCE] as const;
const TABS_COUNTY_SOURCE: Record<string, string> = {
  ...Object.fromEntries(["harris", "montgomery", "fort bend", "brazoria", "galveston", "waller", "liberty", "chambers"].map((c) => [c, TABS_HOUSTON_SOURCE])),
  ...Object.fromEntries(["dallas", "tarrant", "collin", "denton", "rockwall", "ellis", "kaufman", "johnson", "parker"].map((c) => [c, TABS_DFW_SOURCE])),
  ...Object.fromEntries(["travis", "williamson", "hays", "bastrop", "caldwell"].map((c) => [c, TABS_AUSTIN_SOURCE])),
};
const TABS_LABELS = ["Project #:", "Registration Date:", "Project Name:", "Project Number:", "Facility Name:", "Location Address:", "Location County:", "Start Date:", "Completion Date:", "Estimated Cost:", "Type of Work:", "Type of Funds:", "Scope of Work:", "Square Footage:", "Are the private funds provided by the tenant?", "Current Status:", "Contact Name:", "RAS Name:", "RAS #:", "RAS Address:", "RAS Phone:", "Owner Name:", "Owner Address:", "Owner Phone:", "Tenant Name:", "Tenant Phone:", "Design Firm Name:", "Design Firm Address:", "Design Firm Phone:"];
const TABS_SECTIONS = /^(PROJECT|PERSON FILING FORM|RAS|OWNER|TENANT|DESIGN FIRM)$/;
export type TabsPage = { found: boolean; fields: Record<string, string[]> };

/** Reads one registry project page into label -> lines. A page that says the project was not found comes back as found: false. */
export function parseTabsPage(html: string): TabsPage {
  const lines = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, "\n")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .split("\n").map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean);
  if (lines.some((x) => /^Project Not Found/i.test(x))) return { found: false, fields: {} };
  const fields: Record<string, string[]> = {};
  let at: string | null = null;
  for (const line of lines) {
    if (TABS_LABELS.includes(line)) { at = line in fields ? null : line; if (at) fields[at] = []; continue; }
    if (TABS_SECTIONS.test(line) || /^Registered accessibility specialists/i.test(line) || /^https?:\/\//i.test(line)) { at = null; continue; }
    if (at) fields[at].push(line);
  }
  return { found: Boolean(fields["Project #:"]?.[0]), fields };
}

const tabsDay = (v: string | undefined): string | null => {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec((v ?? "").trim());
  return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null;
};
const TABS_WORK: Record<string, string> = { "new construction": "New construction", "renovation/alteration": "Renovation", "addition": "Addition" };

/** One registry page as a lead, or null when it is public money or land, under the minimum, already finished, or missing its place. */
export function mapTabsProject(p: TabsPage, today = new Date().toISOString().slice(0, 10)): PrivateLead | null {
  if (!p.found) return null;
  const f = (k: string): string[] => p.fields[k] ?? [];
  const ref = plain(f("Project #:")[0]);
  if (!/^TABS\d{10}$/.test(ref)) return null;
  if (!/privately funded/i.test(f("Type of Funds:").join(" "))) return null;
  const status = plain(f("Current Status:")[0]);
  if (!/^(project registered|review complete)$/i.test(status)) return null;
  const value = Math.round(Number(plain(f("Estimated Cost:")[0]).replace(/[$,]/g, "")) || 0);
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  const place = f("Location Address:");
  const cityLine = place.find((x) => /,\s*TX\b/i.test(x)) ?? "";
  const city = titleCase(plain(cityLine.replace(/,\s*TX\b.*$/i, "")));
  const street = plain(place.filter((x) => x !== cityLine).join(" "));
  const county = plain(f("Location County:")[0]).toLowerCase();
  if (!city || !county) return null;
  const owner = plain(f("Owner Name:")[0]);
  const names = `${owner} ${f("Project Name:").join(" ")} ${f("Facility Name:").join(" ")}`;
  if (isPublicProject(owner) || /\b(city of|town of|county of|\bisd\b|independent school|school district|community college|university|state of texas|texas department|txdot|housing authority|municipal utility|\bmud\b|united states|u\.s\. |federal|army|air force|navy|veterans affairs)\b/i.test(names)) return null;
  const work = TABS_WORK[plain(f("Type of Work:")[0]).toLowerCase()] ?? "Commercial work";
  const scope = plain(f("Scope of Work:").join(" "));
  const sqft = Math.round(Number(plain(f("Square Footage:")[0]).replace(/[^\d.]/g, "")) || 0);
  const start = tabsDay(f("Start Date:")[0]);
  const firm = plain(f("Design Firm Name:")[0]);
  return {
    source: TABS_COUNTY_SOURCE[county] ?? TABS_OTHER_SOURCE, ref, kind: "plan", locality: `${city}, TX`,
    title: [work, /@|\(\d{3}\)\s*\d{3}/.test(scope) ? "" : scope.slice(0, 160)].filter(Boolean).join(" · "),
    address: street ? `${street}, ${city}, TX` : null,
    value, sqft: sqft >= 100 ? sqft : null,
    status: start && start > today ? `Registered with the state; work starts ${f("Start Date:")[0]}` : "Registered with the state",
    appliedAt: tabsDay(f("Registration Date:")[0]), issuedAt: null,
    ...(owner && WEST_COMPANY.test(owner) && !/\b(trustee|estate of|living trust|family trust|revocable)\b/i.test(owner) ? { owner } : {}),
    ...(firm && !NOT_A_FIRM.test(firm) && !/^not assigned$/i.test(firm) ? { designer: firm } : {}),
  };
}

/**
 * Boise, Idaho (owner 2026-12-27: "yes" to adding it as the first Idaho coverage): the city's
 * "Development Tracker - Open Data" layer of planning applications, updated daily. Only the
 * "Project" records are kept: the planning projects themselves, not the variances, historic
 * reviews, zoning certificates and subdivisions filed under them. Homes, accessory units, fences
 * and signs stay out. The layer names no applicant or owner and gives no value, so these are
 * early-stage rows with the address, what is planned and where it stands. All-Access only.
 */
export type BoisePlanRow = { RecordID?: string | null; RecordName?: string | null; Status?: string | null; AddToTrackerDate?: number | string | null; RecordType?: string | null; PropertyAddress?: string | null; Description?: string | null };
export const BOISE_SOURCE = "boise_id_plans";
export const BOISE_FIELDS = "RecordID,RecordName,Status,AddToTrackerDate,RecordType,PropertyAddress,Description";
const BOISE_SKIP = /\b(adu|accessory dwelling|new home|single[- ]family|house|duplex|residence|residential addition|garage|fence|sign|shed|pool|deck|patio|home occupation|short[- ]term rental|tree|lot line|property line|record of survey)\b/i;
export function mapBoisePlan(r: BoisePlanRow): PrivateLead | null {
  const ref = plain(r.RecordID);
  if (!ref || plain(r.RecordType).toLowerCase() !== "project") return null;
  const what = plain(r.Description);
  if (what.length < 8 || BOISE_SKIP.test(`${what} ${plain(r.RecordName)}`) || isPublicProject(what)) return null;
  const status = plain(r.Status);
  if (/withdrawn|denied|void|expired|closed|complete/i.test(status)) return null;
  const street = plain(r.PropertyAddress);
  const ms = Number(r.AddToTrackerDate);
  const day = Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString().slice(0, 10) : null;
  return {
    source: BOISE_SOURCE, ref, kind: "plan", locality: "Boise, ID",
    title: what.slice(0, 160),
    address: street ? `${titleCase(street)}, Boise, ID` : null,
    value: null, sqft: null, status: status || "Planning application",
    appliedAt: day, issuedAt: null,
  };
}

/**
 * Pittsburgh (owner 2026-12-27: "yes" to lifting his earlier skip): the city's "PLI Permits" table
 * from the Western Pennsylvania Regional Data Center, published daily under CC-BY. The data
 * center's robots file slows search crawlers and says in so many words that it is not a usage
 * policy for people, companies or their scripts, so reading the table is allowed; the source is
 * credited on the list. Commercial building permits of the minimum value or more; trade-only,
 * sign and occupancy permits stay out. Owner and contractor are kept when they are companies
 * (the city already blanks the owner on owner-occupied homes).
 */
export type PittsburghPermitRow = Record<string, string | undefined>;
export const PITTSBURGH_SOURCE = "pittsburgh_pa_permits";
export const PITTSBURGH_FILE = "https://data.wprdc.org/datastore/dump/f4d1177a-f597-4c32-8cbf-7885f56253f6";
export function mapPittsburghPermit(r: PittsburghPermitRow): PrivateLead | null {
  const ref = plain(r.permit_id);
  if (!ref || !/commercial/i.test(plain(r.commercial_or_residential))) return null;
  const value = Math.round(Number(plain(r.total_project_value).replace(/[$,]/g, "")) || 0);
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  const type = plain(r.permit_type);
  const work = plain(r.work_type);
  if (/electric|mechanical|hvac|plumb|sign|fire|sprinkler|alarm|occupancy|elevator|boiler/i.test(`${type} ${work}`)) return null;
  const status = plain(r.status);
  if (/void|withdrawn|denied|cancel|expired|revoked/i.test(status)) return null;
  const owner = plain(r.owner_name);
  const what = plain(r.work_description);
  if (isPublicProject(owner) || isPublicProject(what) || /\b(city of pittsburgh|allegheny county|commonwealth of|school district|public schools|housing authority|port authority|university of pittsburgh|urban redevelopment authority|sports & exhibition authority)\b/i.test(`${owner} ${what}`)) return null;
  const co = plain(r.contractor_name);
  const street = plain(r.address).replace(/,?\s*pittsburgh.*$/i, "").replace(/\s+/g, " ").trim();
  const day = /^\d{4}-\d{2}-\d{2}/.test(r.issue_date ?? "") ? (r.issue_date as string).slice(0, 10) : null;
  return {
    source: PITTSBURGH_SOURCE, ref, kind: "permit", locality: "Pittsburgh, PA",
    title: [titleCase(work || type), what.slice(0, 160)].filter(Boolean).join(" · "),
    address: street ? `${titleCase(street)}, Pittsburgh, PA` : null,
    value, sqft: null, status: status || "Issued",
    appliedAt: null, issuedAt: day,
    ...(owner && WEST_COMPANY.test(owner) && !/\b(trustee|estate of|living trust|family trust|revocable)\b/i.test(owner) ? { owner } : {}),
    ...(co && WEST_COMPANY.test(co) && !/\b(owner|homeowner|self)\b/i.test(co) ? { contractor: co } : {}),
  };
}

/**
 * Fargo, North Dakota (2026-12-28, after "anything from either ND or SD?" and "all"): the city's own
 * "Open Data" page on its permit site, read with no account. Two reports: commercial plans still in
 * review (the early stage, with the city's description of the job) and permits issued in the last
 * 90 days (with the builder and the valuation). Houses, garages, decks, signs and trade permits are
 * left out. A plan and its later permit share one number, so the permit replaces the plan.
 */
export const FARGO_SOURCE = "fargo_nd_permits";
export const FARGO_PAGE = "https://permits.fargond.gov/Dashboard.aspx";
export const FARGO_PLANS_BUTTON = "ctl00$MainContent$reportRptr$ctl00$viewReportBtn";
export const FARGO_PERMITS_BUTTON = "ctl00$MainContent$reportRptr$ctl01$viewReportBtn";
/** The cells of each table row on a Fargo report page, tags and spacing removed. */
export function fargoRows(html: string): string[][] {
  const un = (v: string) => v.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
  return [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((m) => [...m[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => un(c[1])));
}
/** "12/28/26" or "12/28/2026" as 2026-12-28. */
export function fargoDay(v: string | undefined): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec((v ?? "").trim());
  return m ? `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null;
}
const FARGO_KINDS = /^(new building|remodel \/ repair|addition|foundation only|change of use)$/i;
/** One row of "Commercial Plan Reviews": Project, Address, Filed, Type, Description, then the review columns. */
export function mapFargoPlan(c: string[]): PrivateLead | null {
  const ref = plain(c[0]);
  const type = plain(c[3]);
  if (!/^\d{4}-\d{4}-[A-Z]+$/.test(ref) || !FARGO_KINDS.test(type)) return null;
  const what = plain(c[4]).replace(/\(?\d{3}\)?[ .-]?\d{3}[ .-]\d{4}/g, "").replace(/All work to comply[\s\S]*$/i, "").replace(/\s+/g, " ").trim();
  if (isPublicProject(what)) return null;
  const street = plain(c[1]).replace(/\s+/g, " ").trim();
  const reviews = c.slice(5, 10).map((x) => plain(x).toLowerCase());
  const status = reviews.some((x) => x === "pending") ? "In review" : reviews.some((x) => x === "approved") ? "Reviews approved" : null;
  const short = what.length > 110 ? `${what.slice(0, 107).replace(/\s+\S*$/, "")}...` : what;
  return {
    source: FARGO_SOURCE, ref, kind: "plan", locality: "Fargo, ND",
    title: [type.replace(" / ", " or "), short].filter(Boolean).join(" · "),
    address: street ? `${titleCase(street)}, Fargo, ND` : null,
    value: null, sqft: null, status, appliedAt: fargoDay(c[2]), issuedAt: null,
  };
}
/** The city's work classes that are commercial or apartment work: new commercial, new multi-family, commercial remodel, foundation, change of use. */
const FARGO_CLASSES: Record<string, string> = { INC: "commercial", INM: "multi-family", IRC: "commercial", INF: "commercial", IMC: "commercial" };
/** One row of "Building Permits": Permit Number, Type, Parcel Number, Address, Date Issued, Contractors, Valuation, Work Class, Units. */
export function mapFargoPermit(c: string[]): PrivateLead | null {
  const ref = plain(c[0]);
  const type = plain(c[1]);
  const cls = FARGO_CLASSES[plain(c[7]).toUpperCase()];
  if (!/^\d{4}-\d{4}-[A-Z]+$/.test(ref) || !FARGO_KINDS.test(type) || !cls) return null;
  const value = Math.round(Number(plain(c[6]).replace(/[$,]/g, "")) || 0);
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  const co = plain(c[5]).split(",")[0].replace(/\s+/g, " ").trim();
  if (isPublicProject(co) || /\b(city of fargo|cass county|fargo public schools|school district|state of north dakota|ndsu|park district)\b/i.test(co)) return null;
  const street = plain(c[3]).replace(/\s+/g, " ").trim();
  return {
    source: FARGO_SOURCE, ref, kind: "permit", locality: "Fargo, ND",
    title: `${type.replace(" / ", " or ")} · ${cls}`,
    address: street ? `${titleCase(street)}, Fargo, ND` : null,
    value, sqft: null, status: "Issued", appliedAt: null, issuedAt: fargoDay(c[4]),
    ...(co && WEST_COMPANY.test(co) ? { contractor: co } : {}),
  };
}

/**
 * Madison, Wisconsin (2026-12-28, after "what about Wisconsin"): the city's own "Permits Issued
 * Over 500K" report on its public reports site, read with no account by pressing the page's View
 * Report button and taking the report's own CSV export. Each permit gives the builder's business,
 * the property's owner of record, the address, the kind of building, the job, the floor area and
 * the estimated cost. Houses, duplexes, public works and schools are left out. The report's
 * subtotal lines share the columns and are skipped by their permit number.
 */
export type MadisonPermitRow = Record<string, string | undefined>;
export const MADISON_SOURCE = "madison_wi_permits";
export const MADISON_REPORT = "https://cityreports.cityofmadison.com/CityReports/ReportViewer/ReportViewer/?ReportPath=/Web%20Access/Building/Permits/Construction%20Summary";
const MADISON_COMPANY = /\b(llc|l\.l\.c|inc|corp|corporation|company|co\b|lp|llp|ltd|trust|realty|properties|partners|associates|holdings|group|development|ventures|builders?|builds|construction|contractors?|contracting|architects|engineering|design|brothers|bros|roofing|exteriors|homes|sons|club|residences|apartments|church|congreg\w*|clinic|bank|foods?|stores?|investments?|enterprises?|management|capital|restaurants?|services?)\b/i;
export function mapMadisonPermit(r: MadisonPermitRow): PrivateLead | null {
  const get = (...keys: string[]) => { for (const k of keys) { const v = plain(r[k] ?? r[`\ufeff${k}`]); if (v) return v; } return ""; };
  // Two of the city's reports are read the same way: the large-permit one and, since 2026-12-28, the full construction summary (its column names follow the first ones here).
  const ref = get("permitnumber", "b1_alt_id");
  if (!/^BLD(NCC|RPR)-\d{4}-\d+$/.test(ref)) return null;
  const use = get("reportable_data1", "reportable_data");
  if (!use || /\b(single family|two family|three and four family|condominiums?|residential garages?|public works|utilities|schools?|educational|government)\b/i.test(use)) return null;
  const value = Math.round(money(get("estcost", "textbox9")) ?? 0);
  if (value < PRIVATE_LEAD_MIN_VALUE) return null;
  // The summary report splits a company's ending ("LLC", "INC") onto the mailing line; it is put back.
  const tail = /^(LLC|L\.L\.C\.?|INC\.?|CORP\.?|LP|LLP|LTD\.?|CO\.?)\s*,/i.exec(get("owner_address_line"))?.[1];
  const ownerRaw = [get("b1_owner_full_name", "owner_full_name"), tail].filter(Boolean).join(" ");
  if (isPublicProject(ownerRaw) || /\b(city of madison|dane county|state of wisconsin|university of wisconsin|uw[- ]madison|school district|madison metropolitan|board of regents)\b/i.test(ownerRaw)) return null;
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(get("issuance_date"));
  const street = ((r["address"] ?? "").split(/\r?\n/)[0] || (r["address_part_address_line"] ?? "")).replace(/\s+/g, " ").trim();
  const what = get("detailed_description").replace(/\(?\d{3}\)?[ .-]?\d{3}[ .-]\d{4}/g, "").replace(/\s+/g, " ").trim();
  const job = get("job") || (what.length > 110 ? `${what.slice(0, 107).replace(/\s+\S*$/, "")}...` : what);
  const coRaw = get("business_name", "contractorbusiness");
  const co = /^owner$/i.test(coRaw) ? "" : coRaw;
  const useNice = titleCase(use.toLowerCase()).replace(/\bAnd\b/g, "and");
  return {
    source: MADISON_SOURCE, ref, kind: "permit", locality: "Madison, WI",
    title: [job || (ref.startsWith("BLDRPR") ? "Repair or replacement" : "Commercial permit"), useNice].filter(Boolean).join(" · "),
    address: street ? `${titleCase(street)}, Madison, WI` : null,
    value, sqft: money(get("bldg_sqft")), status: "Issued", appliedAt: null,
    issuedAt: m ? `${m[3]}-${m[1]}-${m[2]}` : null,
    ...(co && MADISON_COMPANY.test(co) ? { contractor: co } : {}),
    ...(ownerRaw && MADISON_COMPANY.test(ownerRaw) ? { owner: ownerRaw } : {}),
  };
}
