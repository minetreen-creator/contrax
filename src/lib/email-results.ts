/**
 * Mission Control's email results (owner 2026-12-01, "yes" to an email results panel): each batch
 * of outreach email with how many were sent, how many people clicked through and how many
 * unsubscribed. Pure definitions; the queries are in src/routes/api/admin/email-results.ts.
 *
 * Opens are not shown because they are not known: the emails are plain text with no tracking image.
 */
export interface EmailBatch {
  kind: string;
  label: string;
  /** The day it was sent, Eastern time, YYYY-MM-DD. */
  day: string;
  firstSentAt: string;
  sent: number;
  failed: number;
  /** People who came to the site from a link in this batch. */
  clicked: number;
  unsubscribed: number;
  /** Who it went to: business names only. */
  recipients: { business: string; place: string | null }[];
}

export const EMAIL_KIND_LABELS: Readonly<Record<string, string>> = {
  bidprep: "Bid Prep: one open bid",
  sponsor: "Sponsor spot",
  supplier: "Supplier report",
  holder: "Contract holder",
  partner: "Reseller",
  teams: "Sales teams",
  warm: "Warm lead note",
  first: "Open bid (contractor)",
  followup: "Follow-up",
  prime: "Prime contractor",
  leads: "Award leads",
  pack: "Paperwork pack",
  buyer: "Purchasing office",
};
export const emailKindLabel = (kind: string): string => EMAIL_KIND_LABELS[kind] ?? kind;

/** The campaign name every tracked link in a batch of this kind carries (src/lib/outreach.ts `link`). */
export const emailCampaign = (kind: string): string => `bid_outreach_${kind}`;
/** The sponsor email links the sponsor page with no tag, so its clicks are that page's visits. */
export const UNTAGGED_KIND_PATHS: Readonly<Record<string, string>> = { sponsor: "/sponsor" };

/** "3 of 47 (6%)", or "0 of 47". PURE. */
export function clickedText(clicked: number, sent: number): string {
  if (sent <= 0) return "0";
  if (clicked <= 0) return `0 of ${sent}`;
  const pct = (clicked / sent) * 100;
  return `${clicked} of ${sent} (${pct >= 10 ? Math.round(pct) : pct.toFixed(1)}%)`;
}

/**
 * Each batch's clicks are counted from its first send until the next batch of the same kind starts
 * (or now), so a click is counted once. Batches arrive newest first. PURE.
 */
export function clickWindows<T extends { kind: string; firstSentAt: string }>(batches: T[], nowIso: string): (T & { until: string })[] {
  const nextStart = new Map<string, string>();
  return batches.map((b) => {
    const until = nextStart.get(b.kind) ?? nowIso;
    nextStart.set(b.kind, b.firstSentAt);
    return { ...b, until };
  });
}
