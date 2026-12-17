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
