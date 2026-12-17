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

export type PrivateLead = {
  source: string;
  ref: string;
  kind: "permit";
  locality: string;
  title: string;
  address: string | null;
  value: number | null;
  sqft: number | null;
  status: string | null;
  appliedAt: string | null;
  issuedAt: string | null;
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
