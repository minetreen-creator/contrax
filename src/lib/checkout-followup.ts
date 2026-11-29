import { TRADEMARK_LINE } from "~/lib/trademark";
/**
 * Checkout follow-up (owner 2026-10-28, "someone opened checkout but 0
 * payments"): one short email to a person who reached the Stripe page for a
 * plan and left without paying. PURE: which sessions qualify and what the
 * email says. Sending lives in checkout-followup.server.ts.
 *
 * Rules: plan checkouts only (metadata.plan_tier), unpaid, started between
 * 1 and 48 hours ago; at most one follow-up per address, ever. The email
 * carries the mailing address and an unsubscribe link like outreach does.
 */

export const FOLLOWUP_AFTER_MINUTES = 60;
export const FOLLOWUP_WINDOW_HOURS = 48;

export interface CheckoutSessionLite {
  id: string;
  status: string | null;
  paymentStatus: string | null;
  /** Unix seconds, as Stripe reports it. */
  created: number;
  metadata: Record<string, string> | null;
}

/** An unpaid plan checkout old enough to follow up and not too old to matter. */
export function followupCandidate(s: CheckoutSessionLite, nowMs: number): boolean {
  if (!s.metadata?.plan_tier) return false;
  // The daily money-path check's own session is never a buyer (owner 2026-11-03).
  if (s.metadata?.probe === "path_check") return false;
  if (s.status === "complete" || s.paymentStatus === "paid") return false;
  const ageMin = (nowMs - s.created * 1000) / 60_000;
  return ageMin >= FOLLOWUP_AFTER_MINUTES && ageMin <= FOLLOWUP_WINDOW_HOURS * 60;
}

const PLAN_NAMES: Record<string, string> = {
  starter: "Starter",
  professional: "Professional",
  agency: "Agency",
  savings_premium: "Savings Premium",
};

/** Where the "pick up where you left off" link goes. */
export function returnLink(metadata: Record<string, string> | null): string {
  const tier = metadata?.plan_tier ?? "starter";
  const utm = "utm_source=email&utm_medium=checkout_followup";
  if (metadata?.founding_member === "true") return `https://www.contrax.company/pricing?${utm}`;
  return `https://www.contrax.company/upgrade?plan=${encodeURIComponent(tier)}&${utm}`;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function checkoutFollowupEmail(i: {
  metadata: Record<string, string> | null;
  /** The visitor's last Radar search, when known ("janitorial", "LA"). */
  search?: { trade: string; state: string } | null;
  postalAddress: string;
  unsubscribeUrl: string;
}): { subject: string; text: string; html: string } {
  const founding = i.metadata?.founding_member === "true";
  const plan = founding ? "the Founding Business plan" : `Contrax ${PLAN_NAMES[i.metadata?.plan_tier ?? ""] ?? "Starter"}`;
  const link = returnLink(i.metadata);
  // Owner 2026-11-04: the $5 pass says what it is, and names the search they ran.
  // Owner 2026-11-22: Starter is now $9 a month; a checkout started as the old one-time pass reads the same.
  const pass = i.metadata?.starter_pass === "true" || i.metadata?.starter_monthly === "true";
  const what = i.search ? `new ${i.search.trade} bids in ${i.search.state}` : "new government bids that fit your business";
  const lines = [
    "Hi,",
    "",
    pass
      ? `You started Contrax Starter ($19 a month) but didn't finish. No problem, nothing was charged.`
      : `You started checkout for ${plan} but didn't finish. No problem, nothing was charged.`,
    ...(pass ? ["", `Starter emails you ${what} every morning at 6 AM. It's $19 a month, and you can cancel anytime.`] : []),
    "",
    `If you'd like to pick up where you left off: ${link}`,
    "",
    "If something stopped you, like the price or a question about which bids we cover, just reply to this email. I read every reply myself.",
    "",
    "Nathaniel Minetree",
    "Owner and CEO, Contrax LLC",
  ];
  const footer = [`Contrax LLC, ${i.postalAddress} · ${TRADEMARK_LINE}`, `Don't want emails like this? Unsubscribe: ${i.unsubscribeUrl}`];
  const text = [...lines, "", ...footer].join("\n");
  const html =
    lines
      .map((l) => (l === "" ? "<br>" : l.includes(link) ? `<p style="margin:0">If you'd like to pick up where you left off: <a href="${esc(link)}">${esc(link)}</a></p>` : `<p style="margin:0">${esc(l)}</p>`))
      .join("\n") +
    `\n<p style="margin-top:24px;color:#6b7280;font-size:12px">${esc(footer[0]!)}<br>Don't want emails like this? <a href="${esc(i.unsubscribeUrl)}">Unsubscribe</a></p>`;
  return { subject: pass ? "Contrax Starter is one click away" : "Still deciding on Contrax?", text, html };
}
