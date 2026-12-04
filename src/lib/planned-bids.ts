/**
 * Planned bids (owner 2026-12-04, "sure"): Virginia agencies announce some bids before they open
 * them, in eVA's "Future Procurement (FPR)" section. It is the same public listing the site already
 * reads for open bids (src/jobs/sources/va-eva.ts), under a different document code.
 *
 * Data honesty: a planned bid is NOT an open bid. It is kept in its own table, never in `bids`,
 * never counted in any open-bid number, and always shown as planned. The date eVA lists is shown
 * as "the agency's listed date": the listing does not say whether it is when the bid is expected
 * or when the notice ends, so it is never called a deadline. Members only (no freebies): a visitor
 * without a paid plan sees how many there are and nothing else.
 *
 * PURE and client-safe. The fetch is src/jobs/planned-bids.ts; the read is planned-bids.server.ts.
 */

export const PLANNED_SOURCE = "va_eva_fpr";
/** Planned notices in eVA's current app. Closed and cancelled ones are dropped in mapEvaPlanned. */
export const EVA_PLANNED_QUERY = "app:IV AND doccd:FPR AND closedate:[NOW TO *]";

export interface PlannedDoc {
  id?: string;
  app?: string;
  doccd?: string;
  internalid?: string;
  externalid?: string;
  version?: string;
  agencyname?: string;
  shortdesc?: string;
  longdesc?: string;
  workloc?: string;
  closedate?: string;
  pubdate?: string;
  status?: string;
  category?: string;
}

export interface PlannedBid {
  externalId: string;
  state: string;
  title: string;
  agency: string;
  category: string | null;
  place: string | null;
  /** The date eVA lists on the notice (ISO). */
  listedDate: string;
  description: string | null;
  postedAt: string | null;
  sourceUrl: string | null;
}

const clean = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Titles often carry the words themselves ("CVS-27-035 Future Procurement"); they add nothing to a list of planned bids. */
export function plannedTitle(raw: string): string {
  const t = clean(raw, 200)
    .replace(/^future procurement\s*[-–:]\s*/i, "")
    .replace(/\s*[-–:]\s*future procurement$/i, "")
    .replace(/\s+future procurement$/i, "")
    .trim();
  return t || clean(raw, 200);
}

/**
 * One eVA document as a planned bid, or null when it is not one we show: not a Future Procurement,
 * closed or cancelled, no title or agency, or a listed date that is missing or already past. PURE.
 */
export function mapEvaPlanned(doc: PlannedDoc, now: number, detailUrl: (d: PlannedDoc) => string | null = () => null): PlannedBid | null {
  if (doc.app !== "IV" || doc.doccd !== "FPR") return null;
  if (/closed|cancel|award/i.test(String(doc.status ?? ""))) return null;
  const externalId = clean(doc.id || doc.internalid || doc.externalid, 120);
  const title = plannedTitle(String(doc.shortdesc ?? ""));
  const agency = clean(doc.agencyname, 160);
  const listed = doc.closedate ? new Date(doc.closedate).getTime() : NaN;
  if (!externalId || !title || !agency || !Number.isFinite(listed) || listed <= now) return null;
  const description = clean(doc.longdesc, 600);
  const posted = doc.pubdate ? new Date(doc.pubdate) : null;
  return {
    externalId,
    state: "VA",
    title,
    agency,
    category: clean(doc.category, 80) || null,
    place: clean(doc.workloc, 120) || null,
    listedDate: new Date(listed).toISOString(),
    // A description that only repeats the title or says "Future Procurement" is no description.
    description: description && !/^future procurement\.?$/i.test(description) && description.toLowerCase() !== clean(doc.shortdesc, 600).toLowerCase() ? description : null,
    postedAt: posted && !Number.isNaN(posted.getTime()) ? posted.toISOString() : null,
    sourceUrl: detailUrl(doc),
  };
}

export interface PlannedBidsView {
  state: string;
  count: number;
  /** True for a visitor without a paid plan: `items` is then empty. */
  locked: boolean;
  items: PlannedBid[];
}

/** What a visitor may see: the whole list for a member, the count alone for everyone else. PURE. */
export function plannedForViewer(state: string, rows: readonly PlannedBid[], member: boolean): PlannedBidsView {
  return { state, count: rows.length, locked: !member, items: member ? [...rows] : [] };
}

export const PLANNED_HEADING = "Planned bids, not yet posted";
export const PLANNED_NOTE = "Agencies announce these before opening them for bids. Nothing here is open yet, and an agency can change or cancel a planned bid.";
export const PLANNED_UNLOCK_HREF = "/upgrade?plan=starter&from=planned_bids";
