import { TRADEMARK_LINE } from "~/lib/trademark";
/**
 * One-time product announcements to every signed-up account (owner 2026-10-19:
 * "send email to all signed up accounts about the upgrade"). Each announcement
 * has a key; src/jobs/send-announcement.ts records every address it reaches
 * under that key, so a re-run never emails anyone twice.
 *
 * Recipients: every account email, minus admins, @test.contrax accounts and
 * anyone who unsubscribed from the weekly bid email (email_preferences); the
 * email's unsubscribe link sets that same flag.
 */

export const ANNOUNCEMENT_KEY = "federal-coverage-2026-10";
/** The $5 Starter pass offer (owner 2026-10-31: "send an email to all my signups about the $5 plan"). */
export const STARTER_PASS_ANNOUNCEMENT_KEY = "starter-pass-2026-10";

/** The $90 year, to free accounts made in the last 30 days (owner 2026-11-29, "2": none of 91 free accounts had bought). */
export const STARTER_YEAR_ANNOUNCEMENT_KEY = "starter-year-2026-11";
export const STARTER_YEAR_RECENT_DAYS = 30;

export type AnnouncementName = "federal-coverage" | "starter-pass" | "starter-year";

export interface AnnouncementUserRow {
  email: string | null;
  is_admin?: boolean | null;
  subscription_status?: string | null;
  starter_pass_bought_at?: string | Date | null;
  created_at?: string | Date | null;
}

/** Statuses of an account that is already paying (or about to be billed): a $5 offer would only confuse it. */
const PAYING_STATUSES = new Set(["active", "trialing", "past_due"]);

/** An account the $5 pass offer is for: not paying now and never bought a pass. PURE. */
export function starterPassOfferFits(u: AnnouncementUserRow): boolean {
  if (u.starter_pass_bought_at) return false;
  return !PAYING_STATUSES.has(String(u.subscription_status ?? "").trim().toLowerCase());
}

/** Unique (case-insensitive) addresses to email, in first-seen order. */
export function announcementRecipients(
  users: readonly AnnouncementUserRow[],
  optedOut: ReadonlySet<string>,
  alreadySent: ReadonlySet<string> = new Set(),
  fits: (u: AnnouncementUserRow) => boolean = () => true,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const u of users) {
    const email = String(u.email ?? "").trim();
    const lower = email.toLowerCase();
    if (!email || !email.includes("@")) continue;
    if (u.is_admin) continue;
    if (!fits(u)) continue;
    if (lower.endsWith("@test.contrax")) continue;
    if (optedOut.has(lower) || alreadySent.has(lower) || seen.has(lower)) continue;
    seen.add(lower);
    out.push(email);
  }
  return out;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const SUBJECT = "Contrax now tracks nearly 3× more federal bids";
const URL = "https://www.contrax.company/?utm_source=email&utm_campaign=federal_coverage";

const HIGHLIGHTS = [
  "🇺🇸 Over 5,700 open federal bids nationwide",
  "🏛️ Over 7,300 open state & local bids on top of that",
  "📍 All 50 states + DC. Yes, even Maine.",
];

const PARAGRAPHS = [
  "Every bid we show now has a real, future deadline. No expired listings. No award notices dressed up as bids. No filler.",
  "⚡ Federal bids now update every night straight from SAM.gov, the federal government's official contract source, alongside the state and local boards we already cover.",
  "🔨 Janitorial. HVAC. Roofing. Landscaping. Trucking. IT. Construction. Whatever your trade, there's government work out there with your name on it, and now you'll actually see it.",
];

export function federalUpgradeEmail(unsubscribeUrl: string): { subject: string; html: string; text: string } {
  const p = (t: string) => `<p style="margin:0 0 16px;color:#4b5563;font-size:15px;line-height:1.6;">${escapeHtml(t)}</p>`;
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${escapeHtml(SUBJECT)}</title></head>
<body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background-color:#f4f4f5;"><tr><td align="center" style="padding:32px 16px;">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;">
      <tr><td style="background:#102342;padding:24px 32px;color:#ffffff;"><h1 style="margin:0;font-size:22px;">Contrax</h1></td></tr>
      <tr><td style="padding:28px 32px;">
        <h2 style="margin:0 0 16px;color:#111827;font-size:20px;line-height:1.3;">🚨 Big upgrade: ${escapeHtml(SUBJECT)}</h2>
        <ul style="margin:0 0 16px;padding-left:20px;color:#111827;font-size:15px;line-height:1.7;font-weight:600;">${HIGHLIGHTS.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>
        ${PARAGRAPHS.map(p).join("\n        ")}
        ${p("💰 Pick your trade and your state, and see what's open near you in seconds.")}
        <p style="margin:0 0 20px;"><a href="${URL}" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:700;font-size:15px;">See what's open near you →</a></p>
        <p style="margin:0;color:#4b5563;font-size:15px;line-height:1.6;">Nathaniel Minetree<br>Owner and CEO, Contrax LLC</p>
      </td></tr>
      <tr><td style="padding:16px 32px 24px;border-top:1px solid #e5e7eb;color:#6b7280;font-size:12px;line-height:1.5;">
        You're getting this one-time update because you have a Contrax account. Live counts change daily as bids open and close. Questions? Reply to this email.
        ${escapeHtml(TRADEMARK_LINE)}
        <a href="${escapeHtml(unsubscribeUrl)}" style="color:#6b7280;">Unsubscribe from Contrax updates and the weekly bid email</a>.
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`;
  const text = [
    `Big upgrade: ${SUBJECT}`,
    HIGHLIGHTS.join("\n"),
    ...PARAGRAPHS,
    "Pick your trade and your state, and see what's open near you in seconds.",
    `See what's open near you: ${URL}`,
    "Nathaniel Minetree\nOwner and CEO, Contrax LLC",
    `You're getting this one-time update because you have a Contrax account. Unsubscribe: ${unsubscribeUrl}`,
    TRADEMARK_LINE,
  ].join("\n\n");
  return { subject: SUBJECT, html, text };
}

const PASS_SUBJECT = "Contrax Starter: $19 a month, cancel anytime";
const PASS_URL = "https://www.contrax.company/pricing?utm_source=email&utm_campaign=starter_pass";

const PASS_HIGHLIGHTS = [
  "📬 New government bids in your trade and states, emailed every morning at 6 AM",
  "💵 $19 a month",
  "🔒 Renews each month until you cancel. Cancel anytime in Settings.",
];

const PASS_PARAGRAPHS = [
  "You signed up for Contrax, so here's the easiest way to try Starter: $19 a month.",
  "It renews at $19 each month until you cancel. We email you a reminder three days before each charge, and you can cancel anytime in Settings: your account then goes back to Basic, and you keep your login.",
  "🔨 Pick your trade and states right after checkout, and your first bid email arrives the next morning at 6 AM.",
];

export function starterPassEmail(unsubscribeUrl: string): { subject: string; html: string; text: string } {
  const p = (t: string) => `<p style="margin:0 0 16px;color:#4b5563;font-size:15px;line-height:1.6;">${escapeHtml(t)}</p>`;
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${escapeHtml(PASS_SUBJECT)}</title></head>
<body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background-color:#f4f4f5;"><tr><td align="center" style="padding:32px 16px;">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;">
      <tr><td style="background:#102342;padding:24px 32px;color:#ffffff;"><h1 style="margin:0;font-size:22px;">Contrax</h1></td></tr>
      <tr><td style="padding:28px 32px;">
        <h2 style="margin:0 0 16px;color:#111827;font-size:20px;line-height:1.3;">⚡ Contrax Starter: $19 a month</h2>
        <ul style="margin:0 0 16px;padding-left:20px;color:#111827;font-size:15px;line-height:1.7;font-weight:600;">${PASS_HIGHLIGHTS.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>
        ${PASS_PARAGRAPHS.map(p).join("\n        ")}
        <p style="margin:0 0 20px;"><a href="${PASS_URL}" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:700;font-size:15px;">Start Starter for $19 a month →</a></p>
        <p style="margin:0;color:#4b5563;font-size:15px;line-height:1.6;">Nathaniel Minetree<br>Owner and CEO, Contrax LLC</p>
      </td></tr>
      <tr><td style="padding:16px 32px 24px;border-top:1px solid #e5e7eb;color:#6b7280;font-size:12px;line-height:1.5;">
        You're getting this one-time offer because you have a Contrax account. Questions? Reply to this email.
        ${escapeHtml(TRADEMARK_LINE)}
        <a href="${escapeHtml(unsubscribeUrl)}" style="color:#6b7280;">Unsubscribe from Contrax updates and the weekly bid email</a>.
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`;
  const text = [
    "Contrax Starter: $19 a month",
    PASS_HIGHLIGHTS.join("\n"),
    ...PASS_PARAGRAPHS,
    `Start Starter for $19 a month: ${PASS_URL}`,
    "Nathaniel Minetree\nOwner and CEO, Contrax LLC",
    `You're getting this one-time offer because you have a Contrax account. Unsubscribe: ${unsubscribeUrl}`,
    TRADEMARK_LINE,
  ].join("\n\n");
  return { subject: PASS_SUBJECT, html, text };
}

/** Each announcement's log key, who it is for and its email. */
/** A free account made in the last STARTER_YEAR_RECENT_DAYS days: not paying, never bought. PURE. */
export function starterYearOfferFits(u: AnnouncementUserRow, now: number = Date.now()): boolean {
  if (!starterPassOfferFits(u)) return false;
  const made = u.created_at ? new Date(u.created_at).getTime() : NaN;
  return Number.isFinite(made) && now - made <= STARTER_YEAR_RECENT_DAYS * 24 * 60 * 60 * 1000;
}

const YEAR_SUBJECT = "Contrax for a year: $90";
const YEAR_URL = "https://www.contrax.company/upgrade?plan=starter&interval=year&utm_source=email&utm_campaign=starter_year";
const YEAR_LINK_TEXT = "www.contrax.company/upgrade?plan=starter&interval=year";
const YEAR_HIGHLIGHTS = [
  "📂 Open the official notice and the bid documents on every bid",
  "📬 New bids in your trade and states, emailed every morning at 6 AM",
  "💵 $90 for the year. That is $7.50 a month; paying by the month is $19.",
];
const YEAR_PARAGRAPHS = [
  "You have a free Contrax account. It lets you search, but it does not open the official notice, the documents or the contact for a bid. Starter does.",
  "A year of Starter is $90, one payment. It renews each year until you cancel, and you can cancel anytime in Settings: you then keep Starter to the end of the year you paid for.",
  "Sign in with the account you already have, and the yearly plan is selected for you.",
];

export function starterYearEmail(unsubscribeUrl: string): { subject: string; html: string; text: string } {
  const p = (t: string) => `<p style="margin:0 0 16px;color:#4b5563;font-size:15px;line-height:1.6;">${escapeHtml(t)}</p>`;
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${escapeHtml(YEAR_SUBJECT)}</title></head>
<body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background-color:#f4f4f5;"><tr><td align="center" style="padding:32px 16px;">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;">
      <tr><td style="background:#102342;padding:24px 32px;color:#ffffff;"><h1 style="margin:0;font-size:22px;">Contrax</h1></td></tr>
      <tr><td style="padding:28px 32px;">
        <h2 style="margin:0 0 16px;color:#111827;font-size:20px;line-height:1.3;">Contrax Starter for a year: $90</h2>
        <ul style="margin:0 0 16px;padding-left:20px;color:#111827;font-size:15px;line-height:1.7;font-weight:600;">${YEAR_HIGHLIGHTS.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>
        ${YEAR_PARAGRAPHS.map(p).join("\n        ")}
        <p style="margin:0 0 20px;"><a href="${YEAR_URL}" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:700;font-size:15px;">Get the year for $90 →</a></p>
        <p style="margin:0;color:#4b5563;font-size:15px;line-height:1.6;">Nathaniel Minetree<br>Owner and CEO, Contrax LLC</p>
      </td></tr>
      <tr><td style="padding:16px 32px 24px;border-top:1px solid #e5e7eb;color:#6b7280;font-size:12px;line-height:1.5;">
        You're getting this one-time offer because you have a Contrax account. Questions? Reply to this email.
        ${escapeHtml(TRADEMARK_LINE)}
        <a href="${escapeHtml(unsubscribeUrl)}" style="color:#6b7280;">Unsubscribe from Contrax updates and the weekly bid email</a>.
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`;
  const text = [
    "Contrax Starter for a year: $90",
    YEAR_HIGHLIGHTS.join("\n"),
    ...YEAR_PARAGRAPHS,
    `Get the year for $90: ${YEAR_LINK_TEXT}`,
    "Nathaniel Minetree\nOwner and CEO, Contrax LLC",
    `You're getting this one-time offer because you have a Contrax account. Unsubscribe: ${unsubscribeUrl}`,
    TRADEMARK_LINE,
  ].join("\n\n");
  return { subject: YEAR_SUBJECT, html, text };
}

export const ANNOUNCEMENTS: Record<
  AnnouncementName,
  { key: string; fits: (u: AnnouncementUserRow) => boolean; email: (unsubscribeUrl: string) => { subject: string; html: string; text: string } }
> = {
  "federal-coverage": { key: ANNOUNCEMENT_KEY, fits: () => true, email: federalUpgradeEmail },
  "starter-pass": { key: STARTER_PASS_ANNOUNCEMENT_KEY, fits: starterPassOfferFits, email: starterPassEmail },
  "starter-year": { key: STARTER_YEAR_ANNOUNCEMENT_KEY, fits: (u) => starterYearOfferFits(u), email: starterYearEmail },
};
