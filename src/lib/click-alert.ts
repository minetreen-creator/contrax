/**
 * Same-day click alert (owner 2026-12-12: "you take charge"). On Dec 3 one company opened the bid
 * in its outreach email four separate times in three hours and nobody knew: the results panel
 * showed a number, not a name. Twice a day the owner now gets one email naming each company that
 * clicked an outreach email, the bid, when it closes and how many times they came back.
 *
 * It emails the OWNER only. Nothing is sent to the company by this: a note to them is written and
 * approved by hand (owner rule: no automated email sending without approval). PURE wording and
 * counting here; the queries are in src/jobs/click-alert.ts.
 */

/** Views closer together than this are one visit (a phone and its link preview, a reload). */
export const SAME_VISIT_MINUTES = 10;
/** How far back a run looks. Two runs a day, so a day and a bit covers a missed run. */
export const CLICK_LOOKBACK_HOURS = 30;

export interface ClickView {
  /** The recipient number carried by the link (`oc=`). */
  contactId: number;
  at: string | Date;
}

export interface ClickSummary {
  contactId: number;
  views: number;
  /** Separate visits: views at least SAME_VISIT_MINUTES apart. */
  visits: number;
  firstAt: string;
  lastAt: string;
}

/** Views per recipient, with separate visits counted. Most visits first. PURE. */
export function summarizeClicks(views: readonly ClickView[]): ClickSummary[] {
  const by = new Map<number, number[]>();
  for (const v of views) {
    const t = new Date(v.at).getTime();
    if (!Number.isInteger(v.contactId) || v.contactId <= 0 || !Number.isFinite(t)) continue;
    const list = by.get(v.contactId) ?? [];
    list.push(t);
    by.set(v.contactId, list);
  }
  const out: ClickSummary[] = [];
  for (const [contactId, times] of by) {
    times.sort((a, b) => a - b);
    let visits = 0;
    let last = -Infinity;
    for (const t of times) {
      if (t - last >= SAME_VISIT_MINUTES * 60_000) visits += 1;
      last = t;
    }
    out.push({ contactId, views: times.length, visits, firstAt: new Date(times[0]!).toISOString(), lastAt: new Date(times[times.length - 1]!).toISOString() });
  }
  return out.sort((a, b) => b.visits - a.visits || a.contactId - b.contactId);
}

export interface ClickLead extends ClickSummary {
  business: string;
  place: string | null;
  trade: string | null;
  email: string | null;
  bidId: number | null;
  bidTitle: string | null;
  /** YYYY-MM-DD, or null. */
  due: string | null;
  bidOpen: boolean;
  kind: string;
}

const eastern = (iso: string): string =>
  new Date(iso).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "2-digit" });

/** "came back 4 times" for four visits, "opened it once" for one. PURE. */
export function visitsText(visits: number): string {
  return visits <= 1 ? "opened it once" : `opened it ${visits} separate times`;
}

/** The owner's email. Null when nobody clicked. PURE. */
export function clickAlertEmail(leads: readonly ClickLead[]): { subject: string; text: string } | null {
  if (leads.length === 0) return null;
  const top = leads[0]!;
  const subject =
    leads.length === 1
      ? `Contrax: ${top.business} ${visitsText(top.visits)}`
      : `Contrax: ${leads.length} companies clicked your emails (${top.business} ${visitsText(top.visits)})`;
  const blocks = leads.map((l) => {
    const lines = [
      `${l.business}${l.place ? `, ${l.place}` : ""}${l.trade ? ` (${l.trade})` : ""}`,
      `  They ${visitsText(l.visits)}: ${l.visits <= 1 ? eastern(l.firstAt) : `${eastern(l.firstAt)} to ${eastern(l.lastAt)}`} Eastern.`,
    ];
    if (l.bidTitle) lines.push(`  Bid: ${l.bidTitle}`);
    if (l.bidId) lines.push(`  www.contrax.company/bid/${l.bidId}`);
    lines.push(l.due ? `  ${l.bidOpen ? "Closes" : "Closed"} ${l.due}.` : l.bidOpen ? "  Still open." : "  No longer open.");
    if (l.email) lines.push(`  Their address: ${l.email}`);
    return lines.join("\n");
  });
  const text = [
    "These companies clicked a link in an email Contrax sent them. Nothing has been sent to them about it.",
    "",
    blocks.join("\n\n"),
    "",
    "A company that comes back more than once is worth a short personal note. Ask Claude to draft one; it goes only when you approve it.",
  ].join("\n");
  return { subject, text };
}
