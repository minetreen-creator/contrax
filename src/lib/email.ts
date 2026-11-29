/**
 * Transactional email module for Contrax.
 *
 * Uses Resend to send welcome emails after successful Stripe checkout
 * and bid-digest emails after each sync run.
 */

import { MEMBER_BID_NUDGE_BODY, MEMBER_BID_NUDGE_HEAD, MEMBER_BID_NUDGE_URL, MEMBER_BIDDING_LINK_TEXT } from "./member-bid-activity";
import { BID_PREP_MIN_DAYS, BID_PREP_PRICE } from "~/lib/bid-prep";
import { digestBidsToList } from "./digest-recipients";
import { OPEN_TO_ALL_EMAIL_MAX } from "./digest-open-to-all";
import { HEAD_START_DAYS } from "./head-start";
import { PAYMENTS_WON_LINE, paymentsHref } from "./payments-upsell";
import { displayCompanyName, formatAwardAmount } from "./award-check";
import { Resend } from "resend";

// ── Types ──────────────────────────────────────────────────────────────────────

export interface NewBidSummary {
  title: string;
  agency: string;
  source_url: string;
  location: string;
  due_date: string | null;
  set_aside?: string | null;
  bid_id?: number;
  /** The member's own "I'm bidding this" link (src/lib/member-notice-link.server.ts); paid morning email only. */
  bidding_url?: string;
  /**
   * The stored `bids.source` label for this row (PR-1 restructure, owner
   * ruling d). Carried so the sync runner can keep AWARD-TYPE sources
   * (Chicago/SF/Austin open-data awards) out of the opportunity surfaces —
   * bid alerts, in-app notifications and this digest e-mail — without
   * re-reading the database. The e-mail templates do not render it.
   */
  source?: string | null;
  /**
   * Owner-exact "Why it matches: CERT · Category · Size" line (Radar match
   * alerts, 2026-09-07). Computed by the sender from the ACTUAL match flags
   * that fired for this bid (whyBidMatchesLeadProfile) — never invented.
   * Null/omitted → the honest "your Radar profile" fallback.
   */
  why_line?: string | null;
  /**
   * Per-bid "View opportunity →" CTA through the PII-safe click redirect
   * (/api/radar/opportunity-click?bid=<id>&token=…). Falls back to source_url
   * when absent (e.g. the legacy bid-digest path, which never sets it).
   */
  click_url?: string | null;
}

// ── Client Initialization ──────────────────────────────────────────────────────

let resendClient: Resend | null = null;

function getResend(): Resend | null {
  if (resendClient) return resendClient;

  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.warn("RESEND_API_KEY is not set — email sending disabled");
    return null;
  }
  resendClient = new Resend(key);
  return resendClient;
}

// ── Welcome Email ──────────────────────────────────────────────────────────────

/**
 * Send a welcome email to a new Contrax user after checkout.
 *
 * This is fire-and-forget — errors are logged but never thrown so they don't
 * block the webhook response.
 */
export async function sendWelcomeEmail(
  to: string,
  opts: { setPasswordToken?: string } = {},
): Promise<void> {
  try {
    const resend = getResend();
    if (!resend) {
      console.warn("Cannot send welcome email — RESEND_API_KEY not set");
      return;
    }

    await resend.emails.send({
      from: "Contrax <hello@contrax.company>",
      replyTo: "contrax.companyllc@gmail.com",
      to: [to],
      subject: "Welcome to Contrax — let's find your first contract",
      html: welcomeEmailHtml(to, opts.setPasswordToken),
    });

    console.log(`Welcome email sent to ${to}`);
  } catch (err) {
    console.error(
      `Failed to send welcome email to ${to}:`,
      (err as Error).message,
    );
    // Never throw — this is non-blocking
  }
}

// ── Password Reset Email ───────────────────────────────────────────────────────

/**
 * Send a password reset link to a user who requested one via /forgot-password.
 *
 * Fire-and-forget — errors are logged but never thrown so they don't break the
 * request handler (which must always return success to avoid user enumeration).
 */
export async function sendPasswordResetEmail(
  to: string,
  token: string,
): Promise<void> {
  try {
    const resend = getResend();
    if (!resend) {
      console.warn("Cannot send password reset email — RESEND_API_KEY not set");
      return;
    }

    await resend.emails.send({
      from: "Contrax <hello@contrax.company>",
      replyTo: "contrax.companyllc@gmail.com",
      to: [to],
      subject: "Reset your Contrax password",
      html: passwordResetEmailHtml(token),
    });

    console.log(`Password reset email sent to ${to}`);
  } catch (err) {
    console.error(
      `Failed to send password reset email to ${to}:`,
      (err as Error).message,
    );
    // Never throw — this is non-blocking
  }
}

// ── Bid Digest Email ───────────────────────────────────────────────────────────


/**
 * The free Basic plan's weekly email (src/lib/weekly-digest.ts). Unlike the
 * daily digest it is addressed to each person separately, because each copy
 * carries that person's own unsubscribe link (also sent as List-Unsubscribe).
 * Sent through Resend's batch API, up to 100 per call. Returns how many were
 * accepted; never throws.
 */
export const WEEKLY_DIGEST_BATCH_SIZE = 100;
/** Bids the free weekly email lists (owner 2026-10-08: top 5; the rest come with the $5 pass). */
export const WEEKLY_DIGEST_LIST_LIMIT = 5;

/** One free account's Monday email (owner 2026-11-04: their trade's bids + the $5 pass). */
export interface WeeklyDigestRecipient {
  email: string;
  unsubscribeUrl: string;
  /** The bids this person gets: matched to their trade and state, or all when they have none set. */
  bids: NewBidSummary[];
  /** Matching bids still in the 7-day paid head start (counted, never listed). */
  headStartCount: number;
  /** "Flooring in WA" when the list was matched to their profile. */
  matchLabel?: string;
  /** The "let primes find you" Sub Finder line, for members with a trade who aren't listed. */
  subFinderHtml?: string;
}

export async function sendWeeklyBidDigest(recipients: WeeklyDigestRecipient[]): Promise<number> {
  recipients = recipients.filter((r) => r.bids.length > 0);
  if (recipients.length === 0) return 0;
  const resend = getResend();
  if (!resend) {
    console.warn("Cannot send weekly bid digest — RESEND_API_KEY not set");
    return 0;
  }
  // Owner 2026-10-08: the free weekly email lists only the top 5; the rest point to the $5 pass.
  let accepted = 0;
  for (let i = 0; i < recipients.length; i += WEEKLY_DIGEST_BATCH_SIZE) {
    const chunk = recipients.slice(i, i + WEEKLY_DIGEST_BATCH_SIZE);
    try {
      const { error } = await resend.batch.send(
        chunk.map((r) => ({
          from: "Contrax <hello@contrax.company>",
          replyTo: "contrax.companyllc@gmail.com",
          to: [r.email],
          subject: `Your weekly bids: ${r.bids.length} new bid${r.bids.length === 1 ? "" : "s"}${r.matchLabel ? ` for ${r.matchLabel}` : ""} — Contrax`,
          html: bidDigestHtml(digestBidsToList(r.bids, WEEKLY_DIGEST_LIST_LIMIT), r.bids.length, {
            unsubscribeUrl: r.unsubscribeUrl,
            headStartCount: r.headStartCount,
            matchLabel: r.matchLabel,
            subFinderHtml: r.subFinderHtml,
          }),
          headers: {
            "List-Unsubscribe": `<${r.unsubscribeUrl}>`,
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
          },
        })),
      );
      if (error) {
        console.error(`Weekly digest batch ${i / WEEKLY_DIGEST_BATCH_SIZE + 1} rejected:`, error.message);
        continue;
      }
      accepted += chunk.length;
    } catch (err) {
      console.error(`Weekly digest batch ${i / WEEKLY_DIGEST_BATCH_SIZE + 1} failed:`, (err as Error).message);
    }
  }
  console.log(`Weekly bid digest accepted for ${accepted} of ${recipients.length} recipient(s)`);
  return accepted;
}

/**
 * The paying members' personal 6 AM emails (src/jobs/send-bid-digest.ts):
 * one email per member, listing the new bids that match their profile.
 * Sent through Resend's batch API, up to 100 per call. Returns how many were
 * accepted; never throws.
 */
export async function sendPersonalBidDigests(
  emails: { to: string; bids: NewBidSummary[]; options: DailyDigestHtmlOptions }[],
): Promise<number> {
  const openCount = (e: { options: DailyDigestHtmlOptions }) => e.options.openToAll?.length ?? 0;
  const ready = emails.filter((e) => e.bids.length + openCount(e) > 0);
  if (ready.length === 0) return 0;
  const resend = getResend();
  if (!resend) {
    console.warn("Cannot send bid digest — RESEND_API_KEY not set");
    return 0;
  }
  let accepted = 0;
  for (let i = 0; i < ready.length; i += WEEKLY_DIGEST_BATCH_SIZE) {
    const chunk = ready.slice(i, i + WEEKLY_DIGEST_BATCH_SIZE);
    try {
      const { error } = await resend.batch.send(
        chunk.map((e) => ({
          from: "Contrax <hello@contrax.company>",
          replyTo: "contrax.companyllc@gmail.com",
          to: [e.to],
          subject: `Your morning bid digest: ${e.options.autopilotPicks ? `⭐ ${e.options.autopilotPicks} strong fit${e.options.autopilotPicks === 1 ? "" : "s"}, ` : ""}${e.bids.length + openCount(e)} new ${e.options.matchLabel ? "matching " : ""}government bid${e.bids.length + openCount(e) === 1 ? "" : "s"} — Contrax`,
          html: bidDigestHtml(digestBidsToList(e.bids), e.bids.length, null, {
            ...e.options,
            openToAllTotal: openCount(e),
            openToAll: digestBidsToList(e.options.openToAll ?? [], OPEN_TO_ALL_EMAIL_MAX),
          }),
        })),
      );
      if (error) {
        console.error(`Daily digest batch ${i / WEEKLY_DIGEST_BATCH_SIZE + 1} rejected:`, error.message);
        continue;
      }
      accepted += chunk.length;
    } catch (err) {
      console.error(`Daily digest batch ${i / WEEKLY_DIGEST_BATCH_SIZE + 1} failed:`, (err as Error).message);
    }
  }
  console.log(`Personal bid digests accepted for ${accepted} of ${ready.length} member(s)`);
  return accepted;
}

// ── Radar Match-Alert Confirmation Email ──────────────────────────────────────

/**
 * Send the ONE confirmation email for a new anonymous Radar match-alert lead
 * (owner 2026-09-06). Goes ONLY to the address that just submitted it — the
 * opt-in capture is personal and never cold. Protects deliverability + verifies
 * a real address before the (separately queued) periodic sender ever touches
 * this lead. The confirmation link is the only link in the email; the same
 * token powers the one-click unsubscribe so one email carries both promises
 * ("unsubscribe anytime").
 *
 * Fire-and-forget + fail-open: errors are logged (never the raw address — the
 * generic confirmation path omits the email from the log line to stay PII-safe)
 * and never thrown, so the capture endpoint can never be blocked by email-send
 * failure.
 */
export async function sendRadarLeadConfirmationEmail(
  to: string,
  token: string,
): Promise<void> {
  try {
    const resend = getResend();
    if (!resend) {
      console.warn("Cannot send radar lead confirmation — RESEND_API_KEY not set");
      return;
    }
    const confirmUrl = `https://www.contrax.company/api/radar/lead-confirm?token=${encodeURIComponent(token)}`;
    const unsubscribeUrl = `https://www.contrax.company/api/radar/lead-unsubscribe?token=${encodeURIComponent(token)}`;

    await resend.emails.send({
      from: "Contrax <hello@contrax.company>",
      replyTo: "contrax.companyllc@gmail.com",
      to: [to],
      // 14 of 20 never confirmed (2026-11-23): the subject now says what the one tap gets them.
      subject: "One tap to get your matching bids by email",
      html: radarLeadConfirmationHtml(confirmUrl, unsubscribeUrl),
    });

    // PII-safe: log the outcome WITHOUT the address.
    console.log("Radar lead confirmation email sent (1 lead)");
  } catch (err) {
    // PII-safe: never include the target address in the log line.
    console.error(
      "Failed to send radar lead confirmation email:",
      (err as Error).message,
    );
    // Never throw — this is non-blocking
  }
}

/**
 * One plain transactional email (Sub Finder, owner 2026-11-09): a quote response to the prime who
 * asked, or a quote request to a member who listed their business for primes. Returns false on any
 * failure (logged without the address); never throws.
 */
export async function sendBasicEmail(m: { to: string; subject: string; html: string; text: string; replyTo?: string }): Promise<boolean> {
  try {
    const resend = getResend();
    if (!resend) {
      console.warn("Cannot send email — RESEND_API_KEY not set");
      return false;
    }
    await resend.emails.send({
      from: "Contrax <hello@contrax.company>",
      replyTo: m.replyTo ?? "contrax.companyllc@gmail.com",
      to: [m.to],
      subject: m.subject,
      html: m.html,
      text: m.text,
    });
    return true;
  } catch (err) {
    console.error("Failed to send email:", (err as Error).message);
    return false;
  }
}

/**
 * Trial-ending notice (owner 2026-10-19): one of the two per-trial emails built
 * by ~/lib/trial-emails. Returns false on any failure (logged without the
 * address) so the job records nothing and retries the next morning.
 */
export async function sendTrialEmail(to: string, content: { subject: string; html: string; text: string }): Promise<boolean> {
  try {
    const resend = getResend();
    if (!resend) {
      console.warn("Cannot send trial email — RESEND_API_KEY not set");
      return false;
    }
    await resend.emails.send({
      from: "Contrax <hello@contrax.company>",
      replyTo: "contrax.companyllc@gmail.com",
      to: [to],
      subject: content.subject,
      html: content.html,
      text: content.text,
    });
    return true;
  } catch (err) {
    console.error("Failed to send trial email:", (err as Error).message);
    return false;
  }
}

/**
 * One-time product announcement (owner 2026-10-19; src/jobs/send-announcement.ts).
 * Carries the address's unsubscribe link as List-Unsubscribe. Returns false on
 * any failure (logged without the address) so the job records nothing and a
 * re-run retries it.
 */
export async function sendAnnouncementEmail(
  to: string,
  content: { subject: string; html: string; text: string },
  unsubscribeUrl: string,
): Promise<boolean> {
  try {
    const resend = getResend();
    if (!resend) {
      console.warn("Cannot send announcement — RESEND_API_KEY not set");
      return false;
    }
    await resend.emails.send({
      from: "Contrax <hello@contrax.company>",
      replyTo: "contrax.companyllc@gmail.com",
      to: [to],
      subject: content.subject,
      html: content.html,
      text: content.text,
      headers: {
        "List-Unsubscribe": `<${unsubscribeUrl}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
    });
    return true;
  } catch (err) {
    console.error("Failed to send announcement:", (err as Error).message);
    return false;
  }
}

/**
 * Launchpad: the visitor's own capability statement, sent only to the business
 * email they entered (owner 2026-10-17). Returns false on any failure (logged
 * without the address) so the caller can tell the visitor it didn't send.
 */
export async function sendLaunchpadStatementEmail(to: string, subject: string, html: string): Promise<boolean> {
  try {
    const resend = getResend();
    if (!resend) {
      console.warn("Cannot send Launchpad statement — RESEND_API_KEY not set");
      return false;
    }
    await resend.emails.send({
      from: "Contrax <hello@contrax.company>",
      replyTo: "contrax.companyllc@gmail.com",
      to: [to],
      subject,
      html,
    });
    console.log("Launchpad statement email sent (1 statement)");
    return true;
  } catch (err) {
    console.error("Failed to send Launchpad statement email:", (err as Error).message);
    return false;
  }
}

function radarLeadConfirmationHtml(confirmUrl: string, unsubscribeUrl: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Confirm your Contrax match alerts</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background-color:#f4f4f5;">
    <tr>
      <td align="center" style="padding:40px 16px;">
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.08);">
          <!-- Header -->
          <tr>
            <td style="background:linear-gradient(135deg,#2563eb,#1d4ed8);padding:32px 32px 24px;text-align:center;">
              <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:700;letter-spacing:-0.5px;">Contrax</h1>
              <p style="margin:8px 0 0;color:rgba(255,255,255,0.85);font-size:14px;">Confirm your match alerts</p>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="padding:32px;">
              <h2 style="margin:0 0 12px;color:#111827;font-size:20px;font-weight:600;">Please confirm your subscription</h2>
              <p style="margin:0 0 16px;color:#4b5563;font-size:15px;line-height:1.6;">
                You asked us to email you once a week with new government contract
                matches for your business — no account required. Tap the button below to
                confirm your address. Until you confirm, we won't send match alerts
                to this inbox.
              </p>

              <!-- CTA -->
              <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:24px 0;">
                <tr>
                  <td align="center">
                    <a href="${confirmUrl}"
                       style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;padding:12px 32px;border-radius:8px;font-size:15px;font-weight:600;text-align:center;">
                      Confirm my match alerts
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin:0 0 8px;color:#6b7280;font-size:13px;line-height:1.5;">
                If the button doesn't work, copy and paste this link into your browser:
              </p>
              <p style="margin:0 0 16px;color:#2563eb;font-size:13px;line-height:1.5;word-break:break-all;">
                ${confirmUrl}
              </p>

              <!-- Divider -->
              <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0;">

              <p style="margin:0 0 8px;color:#374151;font-size:15px;font-weight:600;">Unsubscribe anytime</p>
              <p style="margin:0 0 8px;color:#4b5563;font-size:13px;line-height:1.5;">
                Don't want alerts anymore? One click removes you:
                <a href="${unsubscribeUrl}" style="color:#2563eb;">unsubscribe from Contrax match alerts</a>.
              </p>
              <p style="margin:0;color:#9ca3af;font-size:12px;">If you didn't request this, you can safely ignore this email.</p>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="background:#f9fafb;padding:20px 32px;text-align:center;border-top:1px solid #e5e7eb;">
              <p style="margin:0 0 4px;color:#9ca3af;font-size:12px;">
                Contrax — AI-powered government contract discovery
              </p>
              <p style="margin:0 0 4px;color:#9ca3af;font-size:12px;">
                Contrax LLC · contrax.company
              </p>
              <p style="margin:0;color:#9ca3af;font-size:12px;">
                &copy; ${new Date().getFullYear()} Contrax LLC. All rights reserved. CONTRAX&trade; is a trademark of Contrax LLC.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

// ── Radar Match-Alert Email (periodic sender) ───────────────────────────────── ──

/**
 * Send the periodic "new matching opportunities" email to ONE confirmed Radar
 * lead (owner 2026-09-06). Goes ONLY to confirmed, not-unsubscribed, consenting
 * leads who opted in at capture — the useful follow-up, never cold. Each bid is
 * a real NEW match against the lead's own Radar profile; no newsletters, no
 * company news, no generic re-engagement copy. One-click unsubscribe always.
 *
 * Returns TRUE only when Resend accepted the send — the sender advances its
 * per-lead dedupe ONLY on TRUE, so a failed email retries next run. Fire and
 * forget, fail-open, PII-safe (never logs the address).
 */
export async function sendRadarMatchAlertEmail(
  to: string,
  token: string,
  bids: NewBidSummary[],
  truncatedCount: number,
  foundingSpots: number | null = null,
): Promise<boolean> {
  try {
    const resend = getResend();
    if (!resend) {
      console.warn("Cannot send radar match alert — RESEND_API_KEY not set");
      return false;
    }
    const unsubscribeUrl = `https://www.contrax.company/api/radar/lead-unsubscribe?token=${encodeURIComponent(token)}`;

    await resend.emails.send({
      from: "Contrax <hello@contrax.company>",
      replyTo: "contrax.companyllc@gmail.com",
      to: [to],
      subject: `Contrax found ${bids.length} new opportunit${bids.length === 1 ? "y" : "ies"} matching your Radar profile`,
      html: radarMatchAlertHtml(bids, truncatedCount, unsubscribeUrl, foundingSpots),
    });

    console.log(`Radar match alert sent (${bids.length} bid${bids.length === 1 ? "" : "s"}, +${truncatedCount} truncated, 1 lead)`);
    return true;
  } catch (err) {
    // PII-safe: never include the target address in the log line.
    console.error("Failed to send radar match alert:", (err as Error).message);
    return false;
  }
}

/** Owner-exact V1 layout: header + per-bid cards + "See all my matches →", nothing else. */
export function radarMatchAlertHtml(
  bids: NewBidSummary[],
  truncatedCount: number,
  unsubscribeUrl: string,
  _foundingSpots: number | null = null,
): string {
  const bidCards = bids
    .map((bid) => {
      // "View opportunity →" goes through the PII-safe click redirect (logs the
      // opportunity_clicked funnel event, then 302s to the real source_url).
      // Legacy callers (bid digest) never set click_url → source_url fallback.
      const primaryUrl = bid.click_url || bid.source_url;
      // "Why it matches" shows ONLY reasons that actually fired (computed by
      // the sender); the honest "your Radar profile" fallback covers the rare
      // state-only match where no concrete flag fired. Escaped — never raw.
      const whyLine = bid.why_line?.trim() ? bid.why_line.trim() : "your Radar profile";
      return `
<tr>
  <td style="padding:0 32px 24px;">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;margin-bottom:12px;">
      <tr>
        <td style="padding:16px 20px;">
          <a href="${primaryUrl}"
             style="color:#2563eb;font-size:16px;font-weight:600;text-decoration:none;display:block;margin-bottom:8px;line-height:1.4;">
            ${escapeHtml(bid.title)}
          </a>
          <p style="margin:0 0 8px;color:#6b7280;font-size:13px;line-height:1.5;">
            ${escapeHtml(bid.agency)} · ${escapeHtml(bid.location)} · ${escapeHtml(bid.set_aside ?? "Not set aside")} · Due ${bid.due_date ? new Date(bid.due_date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "TBA"}
          </p>
          <p style="margin:0;color:#374151;font-size:13px;line-height:1.5;">
            <strong>Why it matches:</strong> ${escapeHtml(whyLine)}
          </p>
          <p style="margin:12px 0 0;">
            <a href="${primaryUrl}"
               style="color:#2563eb;font-size:13px;font-weight:600;text-decoration:none;">
              View opportunity →
            </a>
          </p>
        </td>
      </tr>
    </table>
  </td>
</tr>`;
    })
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>New matching opportunities — Contrax</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background-color:#f4f4f5;">
<tr>
  <td align="center" style="padding:40px 16px;">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.08);">
      <!-- Header -->
      <tr>
        <td style="background:linear-gradient(135deg,#2563eb,#1d4ed8);padding:32px 32px 24px;text-align:center;">
          <h1 style="margin:0;color:#ffffff;font-size:22px;font-weight:700;letter-spacing:-0.5px;">
            Contrax found ${bids.length} new opportunit${bids.length === 1 ? "y" : "ies"} matching your Radar profile
          </h1>
        </td>
      </tr>
      <!-- Bids -->
      <tr>
        <td style="padding:24px 0 8px;">
          ${bidCards}
          ${truncatedCount > 0 ? `<p style="margin:0 32px 16px;color:#6b7280;font-size:13px;line-height:1.5;">…plus ${truncatedCount} more</p>` : ""}
        </td>
      </tr>
      <!-- See all my matches -->
      <tr>
        <td style="padding:8px 32px 24px;text-align:center;">
          <a href="https://www.contrax.company/radar"
             style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;padding:12px 32px;border-radius:8px;font-size:15px;font-weight:600;text-align:center;">
            See all my matches →
          </a>
          <p style="margin:16px 0 0;color:#6b7280;font-size:13px;line-height:1.5;">
            Free match alerts arrive once a week. <strong>Starter</strong> sends every new matching bid at 6 AM Eastern, every morning, with the official notices and documents. $19 a month, cancel anytime.
            <a href="${RADAR_ALERT_PASS_URL}" style="color:#2563eb;font-weight:600;">Get Starter: $19 a month →</a>
          </p>
        </td>
      </tr>
      <!-- Footer -->
      <tr>
        <td style="background:#f9fafb;padding:20px 32px;text-align:center;border-top:1px solid #e5e7eb;">
          <p style="margin:0 0 8px;color:#9ca3af;font-size:12px;">
            We only send you new opportunities that match your Radar profile.
          </p>
          <p style="margin:0;color:#9ca3af;font-size:12px;">
            <a href="${unsubscribeUrl}" style="color:#9ca3af;">Unsubscribe from match alerts</a>
          </p>
        </td>
      </tr>
    </table>
  </td>
</tr>
</table>
</body>
</html>`;
}

// ── HTML Template ──────────────────────────────────────────────────────────────

/**
 * `setPasswordToken`: the account was just created by a paid checkout and has
 * no password the buyer knows, so the CTA sets one (/reset-password redeems
 * the token). Without it the buyer already has a password and just logs in.
 */
export function welcomeEmailHtml(email: string, setPasswordToken?: string): string {
  const setPasswordUrl = setPasswordToken
    ? `https://www.contrax.company/reset-password?token=${encodeURIComponent(setPasswordToken)}`
    : null;
  const ctaHref = setPasswordUrl ?? "https://www.contrax.company/login";
  const ctaLabel = setPasswordUrl ? "Set your password" : "Log in to Contrax";
  const ctaNote = setPasswordUrl
    ? `Choose a password so you can log in from any device. This link works for 7 days; after that, use
                <a href="https://www.contrax.company/forgot-password" style="color:#2563eb;">Forgot password</a>
                to get a new one.`
    : `Log in with your email and password. Forgot it? Reset it at
                <a href="https://www.contrax.company/forgot-password" style="color:#2563eb;">www.contrax.company/forgot-password</a>.`;
  const firstStep = setPasswordUrl
    ? `<li>Set your password with the button above</li>`
    : `<li>Log in at <a href="https://www.contrax.company/login" style="color:#2563eb;">www.contrax.company/login</a></li>`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Welcome to Contrax</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background-color:#f4f4f5;">
    <tr>
      <td align="center" style="padding:40px 16px;">
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.08);">
          <!-- Header -->
          <tr>
            <td style="background:linear-gradient(135deg,#2563eb,#1d4ed8);padding:32px 32px 24px;text-align:center;">
              <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:700;letter-spacing:-0.5px;">Contrax</h1>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="padding:32px;">
              <h2 style="margin:0 0 12px;color:#111827;font-size:20px;font-weight:600;">Welcome aboard!</h2>
              <p style="margin:0 0 16px;color:#4b5563;font-size:15px;line-height:1.6;">
                Your Contrax account for <strong>${email}</strong> is ready to go.
              </p>
              <p style="margin:0 0 16px;color:#4b5563;font-size:15px;line-height:1.6;">
                Contrax is your AI-powered government contract discovery platform. We monitor
                procurement sites, summarize each opportunity, and draft proposals so you can
                find and win government contracts faster than ever.
              </p>

              <!-- CTA -->
              <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:24px 0;">
                <tr>
                  <td align="center">
                    <a href="${ctaHref}"
                       style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;padding:12px 32px;border-radius:8px;font-size:15px;font-weight:600;text-align:center;">
                      ${ctaLabel}
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin:0 0 8px;color:#6b7280;font-size:13px;line-height:1.5;">
                ${ctaNote}
              </p>

              <!-- Divider -->
              <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0;">

              <p style="margin:0 0 8px;color:#374151;font-size:15px;font-weight:600;">What's next?</p>
              <ol style="margin:0;padding:0 0 0 20px;color:#4b5563;font-size:14px;line-height:1.7;">
                ${firstStep}
                <li>Complete your onboarding — tell us about your services and locations</li>
                <li>Browse live government contracts matched to your profile</li>
                <li>Use AI to summarize bids and draft proposals in seconds</li>
                <li>Put Contrax on your phone at <a href="https://www.contrax.company/app?source=welcome_email" style="color:#2563eb;">www.contrax.company/app</a>. Members get an alert when a new matching bid posts.</li>
              </ol>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="background:#f9fafb;padding:20px 32px;text-align:center;border-top:1px solid #e5e7eb;">
              <p style="margin:0 0 4px;color:#9ca3af;font-size:12px;">
                Contrax — AI-powered government contract discovery
              </p>
              <p style="margin:0 0 4px;color:#9ca3af;font-size:12px;">
                Contrax LLC · contrax.company
              </p>
              <p style="margin:0;color:#9ca3af;font-size:12px;">
                &copy; ${new Date().getFullYear()} Contrax LLC. All rights reserved. CONTRAX&trade; is a trademark of Contrax LLC.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

// ── Password Reset HTML Template ───────────────────────────────────────────────

function passwordResetEmailHtml(token: string): string {
  const resetUrl = `https://www.contrax.company/reset-password?token=${encodeURIComponent(token)}`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Reset Your Contrax Password</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background-color:#f4f4f5;">
    <tr>
      <td align="center" style="padding:40px 16px;">
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.08);">
          <!-- Header -->
          <tr>
            <td style="background:linear-gradient(135deg,#2563eb,#1d4ed8);padding:32px 32px 24px;text-align:center;">
              <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:700;letter-spacing:-0.5px;">Contrax</h1>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="padding:32px;">
              <h2 style="margin:0 0 12px;color:#111827;font-size:20px;font-weight:600;">Reset your password</h2>
              <p style="margin:0 0 16px;color:#4b5563;font-size:15px;line-height:1.6;">
                We received a request to reset the password for your Contrax account.
                Click the button below to choose a new password. This link expires in 1 hour.
              </p>

              <!-- CTA -->
              <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:24px 0;">
                <tr>
                  <td align="center">
                    <a href="${resetUrl}"
                       style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;padding:12px 32px;border-radius:8px;font-size:15px;font-weight:600;text-align:center;">
                      Reset Password
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin:0 0 8px;color:#6b7280;font-size:13px;line-height:1.5;">
                If the button doesn't work, copy and paste this link into your browser:
              </p>
              <p style="margin:0 0 16px;color:#2563eb;font-size:13px;line-height:1.5;word-break:break-all;">
                ${resetUrl}
              </p>
              <p style="margin:0;color:#6b7280;font-size:13px;line-height:1.5;">
                If you didn't request a password reset, you can safely ignore this email.
              </p>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="background:#f9fafb;padding:20px 32px;text-align:center;border-top:1px solid #e5e7eb;">
              <p style="margin:0 0 4px;color:#9ca3af;font-size:12px;">
                Contrax — AI-powered government contract discovery
              </p>
              <p style="margin:0 0 4px;color:#9ca3af;font-size:12px;">
                Contrax LLC · contrax.company
              </p>
              <p style="margin:0;color:#9ca3af;font-size:12px;">
                &copy; ${new Date().getFullYear()} Contrax LLC. All rights reserved. CONTRAX&trade; is a trademark of Contrax LLC.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

// ── "Did I win?" award results (owner 2026-10-03) ──────────────────────────────
// One email per member listing the awards posted on bids in their pipeline
// (src/jobs/check-awards.ts). Pure HTML builder below, unit-tested.

export interface AwardEmailItem {
  bidId: number;
  title: string;
  agency: string;
  awardeeName: string;
  amount: number | null;
  awardDate: string | null;
  /** won = awardee UEI is theirs; lost = they bid, someone else won; submitted = they bid, can't tell; saved = only saved it. */
  outcome: "won" | "lost" | "submitted" | "saved";
}

export function awardResultsSubject(items: AwardEmailItem[]): string {
  if (items.some((i) => i.outcome === "won")) return "You won a government contract 🎉 — Contrax";
  if (items.length === 1) return `Award posted: ${items[0].title.slice(0, 80)}`;
  return `${items.length} bids in your pipeline were awarded — Contrax`;
}

/** One Contrax Payments line under the results when a member won (owner 2026-11-08). */
function awardWonPaymentsRow(): string {
  return `
<tr>
  <td style="padding:0 32px 16px;">
    <p style="margin:0;padding:14px 18px;background:#eff6ff;border-radius:8px;color:#1e3a8a;font-size:14px;line-height:1.5;">
      ${escapeHtml(PAYMENTS_WON_LINE)}
      <a href="${paymentsHref("won_email", true)}" style="color:#1d4ed8;font-weight:600;text-decoration:none;">See Contrax Payments →</a>
    </p>
  </td>
</tr>`;
}

export function awardResultsHtml(items: AwardEmailItem[]): string {
  const rows = items
    .map((i) => {
      const amount = formatAwardAmount(i.amount);
      const date = i.awardDate
        ? new Date(`${i.awardDate}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
        : null;
      const winner = escapeHtml(displayCompanyName(i.awardeeName));
      const headline =
        i.outcome === "won"
          ? `<strong style="color:#15803d;">You won.</strong> Awarded to ${winner}${amount ? ` for <strong>${amount}</strong>` : ""}.`
          : `Awarded to <strong>${winner}</strong>${amount ? ` for <strong>${amount}</strong>` : ""}.`;
      const note =
        i.outcome === "won"
          ? "Congratulations. Mark it Won in your pipeline so we can track your wins."
          : i.outcome === "lost"
            ? `Not this time. ${amount ? `The winning price, ${amount}, is your benchmark for the next one like it. ` : ""}Log it as a loss to get a short debrief on what to change.`
            : i.outcome === "submitted"
              ? `If that's you, congratulations: mark it Won in your pipeline. If not, ${amount ? `the winning price, ${amount}, is your benchmark for next time, and ` : ""}logging it as a loss gets you a short debrief. Add your UEI in Settings and we'll tell you outright next time.`
            : `${amount ? `${amount} is what this agency paid. ` : ""}A useful benchmark if a bid like this comes up again.`;
      const link =
        i.outcome === "lost" || i.outcome === "submitted"
          ? `<a href="https://www.contrax.company/losses" style="color:#2563eb;font-weight:600;text-decoration:none;">Get a debrief →</a>`
          : `<a href="https://www.contrax.company/pipeline" style="color:#2563eb;font-weight:600;text-decoration:none;">Open my pipeline →</a>`;
      return `
<tr>
  <td style="padding:0 32px 16px;">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border:1px solid #e5e7eb;border-radius:8px;">
      <tr>
        <td style="padding:16px 20px;">
          <p style="margin:0 0 4px;color:#111827;font-size:16px;font-weight:600;line-height:1.4;">${escapeHtml(i.title)}</p>
          <p style="margin:0 0 10px;color:#6b7280;font-size:13px;">${escapeHtml(i.agency)}${date ? ` · Awarded ${date}` : ""}</p>
          <p style="margin:0 0 6px;color:#111827;font-size:15px;line-height:1.5;">${headline}</p>
          <p style="margin:0 0 10px;color:#374151;font-size:13px;line-height:1.5;">${escapeHtml(note)}</p>
          ${link}
        </td>
      </tr>
    </table>
  </td>
</tr>`;
    })
    .join("\n");
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Award results — Contrax</title></head>
<body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background-color:#f4f4f5;">
<tr>
  <td align="center" style="padding:40px 16px;">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;">
      <tr>
        <td style="background:#0f1f38;padding:28px 32px;text-align:center;">
          <h1 style="margin:0;color:#ffffff;font-size:21px;font-weight:700;">Award results for bids you saved</h1>
        </td>
      </tr>
      <tr>
        <td style="padding:24px 32px 12px;color:#374151;font-size:14px;line-height:1.6;">
          The government posted the award${items.length === 1 ? "" : "s"} below on SAM.gov. Contrax checks every federal bid in your pipeline after its deadline, so you don't have to.
        </td>
      </tr>
      ${rows}
      ${items.some((i) => i.outcome === "won") ? awardWonPaymentsRow() : ""}
      <tr>
        <td style="background:#f9fafb;padding:20px 32px;text-align:center;border-top:1px solid #e5e7eb;">
          <p style="margin:0 0 4px;color:#9ca3af;font-size:12px;">You get this because these bids are saved in your Contrax pipeline. Remove a bid from your pipeline to stop updates on it.</p>
          <p style="margin:0;color:#9ca3af;font-size:12px;">Contrax LLC · contrax.company</p>
        </td>
      </tr>
    </table>
  </td>
</tr>
</table>
</body>
</html>`;
}

/** Sends the award results email; true only when Resend accepted. Never throws. */
export async function sendAwardResultsEmail(to: string, items: AwardEmailItem[]): Promise<boolean> {
  if (items.length === 0) return false;
  try {
    const resend = getResend();
    if (!resend) {
      console.warn("Cannot send award results — RESEND_API_KEY not set");
      return false;
    }
    const { error } = await resend.emails.send({
      from: "Contrax <hello@contrax.company>",
      replyTo: "contrax.companyllc@gmail.com",
      to: [to],
      subject: awardResultsSubject(items),
      html: awardResultsHtml(items),
    });
    if (error) {
      console.error("Award results email rejected:", error.message);
      return false;
    }
    return true;
  } catch (err) {
    // PII-safe: never log the address.
    console.error("Failed to send award results:", (err as Error).message);
    return false;
  }
}

// ── Founding Business launch offer (owner 2026-10-17) ──────────────────────────────
// The free emails pitch the $99 Founding Business bundle while places remain.
// The caller passes live Founding Business inventory: null or 0 falls
// back to the regular $19/month line, so a full or unknown offer is never sold.

/** True when the founding price should be shown. */
export function foundingOfferOpen(spots: number | null | undefined): spots is number {
  return typeof spots === "number" && Number.isFinite(spots) && spots > 0;
}

/** First-year bundle and renewal terms, or the ordinary Starter monthly price. */
export function starterPriceHtml(spots: number | null | undefined): string {
  if (!foundingOfferOpen(spots)) return "$19/month";
  // No "10 spots left" while none are taken (owner 2026-10-04): it reads as "nobody bought".
  const left = spots >= 10 ? "" : ` (only ${spots} spot${spots === 1 ? "" : "s"} left)`;
  return `<strong>$99 for your first year</strong> of Starter, with a 12-month company feature and one Facebook spotlight${left}. Renews at $140/year unless canceled; the feature does not renew automatically`
}

// ── Bid Digest HTML Template ───────────────────────────────────────────────────

/** The free accounts' weekly variant: weekly wording, the $5 pass line and an unsubscribe link. */
export interface WeeklyDigestHtmlOptions {
  unsubscribeUrl: string;
  /** Open bids added in the last HEAD_START_DAYS days, still in their paid head start (not listed). */
  headStartCount?: number;
  /** Founding-member spots left (unused since 2026-11-04: the weekly email offers the $5 pass). */
  foundingSpots?: number | null;
  /** "Flooring in WA" when the list was matched to the reader's trade and state. */
  matchLabel?: string;
  /** The "let primes find you" Sub Finder line (src/lib/sub-finder.ts subFinderPromptHtml). */
  subFinderHtml?: string;
}

/** Where the free Radar match-alert email's offer sends people (owner 2026-11-08: it still offered $19/month). */
export const RADAR_ALERT_PASS_URL = "https://www.contrax.company/upgrade?plan=starter&source=radar_alert";

/** Where the weekly email's offer sends people (the $5 30-day pass). */
export const WEEKLY_PASS_URL = "https://www.contrax.company/upgrade?plan=starter&source=weekly_email";

/** The paying member's personal daily variant (src/lib/digest-match.ts). */
export interface DailyDigestHtmlOptions {
  /** "janitorial in VA, MD": the profile the list was filtered to. */
  matchLabel?: string;
  /** True when the member has no trade/states set: suggest setting them. */
  setupHint?: boolean;
  /**
   * Federal bids that name no set-aside, listed in their own block (owner 2026-11-09,
   * src/lib/digest-open-to-all.ts), soonest due first; `openToAllTotal` is how many there were.
   */
  openToAll?: NewBidSummary[];
  openToAllTotal?: number;
  /** Auto-Pilot's picks, ready-made (src/lib/autopilot.ts autopilotEmailHtml), shown first. */
  autopilotHtml?: string;
  /** How many Auto-Pilot picks there are (named in the subject line). */
  autopilotPicks?: number;
  /** The "let primes find you" Sub Finder line (src/lib/sub-finder.ts subFinderPromptHtml). */
  subFinderHtml?: string;
}

export function bidDigestHtml(
  bids: NewBidSummary[],
  totalNew: number = bids.length,
  weekly: WeeklyDigestHtmlOptions | null = null,
  daily: DailyDigestHtmlOptions | null = null,
): string {
  const moreCount = Math.max(0, totalNew - bids.length);
  const openToAll = daily?.openToAll ?? [];
  const openTotal = openToAll.length ? Math.max(daily?.openToAllTotal ?? 0, openToAll.length) : 0;
  const headerTotal = totalNew + openTotal;
  const now = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const bidRow = (bid: NewBidSummary) => `
<tr>
  <td style="padding:16px;border-bottom:1px solid #e5e7eb;">
    <a href="${bid.source_url}"
       style="color:#2563eb;font-size:16px;font-weight:600;text-decoration:none;display:block;margin-bottom:6px;">
      ${escapeHtml(bid.title)}
    </a>
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%">
      <tr>
        <td style="color:#6b7280;font-size:13px;padding-right:16px;">
          <strong>Agency:</strong> ${escapeHtml(bid.agency)}
        </td>
        <td style="color:#6b7280;font-size:13px;padding-right:16px;">
          <strong>Location:</strong> ${escapeHtml(bid.location)}
        </td>
        <td style="color:#6b7280;font-size:13px;">
          <strong>Due:</strong> ${bid.due_date ? new Date(bid.due_date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "N/A"}
        </td>
      </tr>
    </table>
    ${bid.bidding_url ? `<p style="margin:8px 0 0;font-size:13px;"><a href="${bid.bidding_url}" style="color:#047857;font-weight:600;text-decoration:none;">${MEMBER_BIDDING_LINK_TEXT}</a></p>` : ""}
  </td>
</tr>`;
  const bidRows = bids.map(bidRow).join("\n");
  const openRows = openToAll.map(bidRow).join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>New Government Bids — Contrax</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background-color:#f4f4f5;">
<tr>
  <td align="center" style="padding:40px 16px;">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.08);">
      <!-- Header -->
      <tr>
        <td style="background:linear-gradient(135deg,#2563eb,#1d4ed8);padding:32px 32px 24px;text-align:center;">
          <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:700;letter-spacing:-0.5px;">
            🆕 ${headerTotal} New Bid${headerTotal === 1 ? "" : "s"} Found
          </h1>
          <p style="margin:8px 0 0;color:rgba(255,255,255,0.85);font-size:14px;">
            ${now}
          </p>
        </td>
      </tr>
      <!-- Summary -->
      <tr>
        <td style="padding:24px 32px 8px;">
          <p style="margin:0;color:#374151;font-size:15px;line-height:1.6;">
            Contrax found <strong>${headerTotal} new government contract${headerTotal === 1 ? "" : "s"}</strong> ${weekly ? "this past week" : "since your last digest"}${(daily?.matchLabel ?? weekly?.matchLabel) ? ` that match your profile (${escapeHtml(String(daily?.matchLabel ?? weekly?.matchLabel))})` : ""}.${openTotal > 0 ? ` ${openTotal} ${openTotal === 1 ? "is a federal bid" : "are federal bids"} open to all businesses, listed separately below.` : ""} ${bids.length === 0 ? "" : moreCount > 0 ? `Here are the ${bids.length} closing soonest:` : "Here's what's new:"}
          </p>
        </td>
      </tr>
      ${daily?.autopilotHtml ?? ""}
      <!-- Bid List -->
      ${bids.length > 0 ? `<tr>
        <td style="padding:8px 32px 16px;">
          <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;">
            ${bidRows}
          </table>
          ${moreCount > 0 ? `<p style="margin:12px 0 0;color:#374151;font-size:14px;text-align:center;">${weekly ? `<strong>+ ${moreCount} more new ${weekly.matchLabel ? "matching " : ""}bid${moreCount === 1 ? "" : "s"} with Starter, $19 a month.</strong> <a href="${WEEKLY_PASS_URL}" style="color:#2563eb;font-weight:600;text-decoration:none;">See them all →</a>` : `+ ${moreCount} more new bid${moreCount === 1 ? "" : "s"} on Contrax.`}</p>` : ""}
        </td>
      </tr>` : ""}
      ${openToAll.length > 0 ? `<!-- Open to all businesses (owner 2026-11-09) -->
      <tr>
        <td style="padding:8px 32px 16px;">
          <p style="margin:0 0 4px;color:#075985;font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;">
            🏛️ Open to all businesses (no set-aside)
          </p>
          <p style="margin:0 0 10px;color:#374151;font-size:13px;line-height:1.5;">
            Federal bids that name no set-aside are open to every company, small businesses included. Larger firms can bid too, so some are big jobs, and the companies that win them often hire local subcontractors.
          </p>
          <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border:1px solid #bae6fd;border-radius:8px;overflow:hidden;">
            ${openRows}
          </table>
          ${openTotal > openToAll.length ? `<p style="margin:12px 0 0;color:#374151;font-size:14px;text-align:center;">+ ${openTotal - openToAll.length} more open to all businesses on Contrax.</p>` : ""}
        </td>
      </tr>` : ""}
      <!-- CTA -->
      <tr>
        <td style="padding:8px 32px 24px;text-align:center;">
          <a href="https://www.contrax.company/dashboard"
             style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;padding:12px 32px;border-radius:8px;font-size:15px;font-weight:600;text-align:center;">
            View All Bids in Contrax
          </a>
        </td>
      </tr>
      ${daily?.setupHint ? `<!-- Profile hint -->
      <tr>
        <td style="padding:0 32px 24px;text-align:center;">
          <p style="margin:0;color:#374151;font-size:14px;line-height:1.6;">
            This is every new bid nationwide. Add your trade and states and this email will list only the bids that fit you.
            <a href="https://www.contrax.company/settings" style="color:#2563eb;font-weight:600;text-decoration:none;">Set your trade and states →</a>
          </p>
        </td>
      </tr>` : ""}
      ${weekly ? `<!-- Starter -->
      <tr>
        <td style="padding:0 32px 24px;text-align:center;">
          <p style="margin:0;color:#374151;font-size:14px;line-height:1.6;">
            ${weekly.headStartCount ? `<strong>+ ${weekly.headStartCount} newer ${weekly.matchLabel ? "matching " : ""}bid${weekly.headStartCount === 1 ? " was" : "s were"} posted in the last ${HEAD_START_DAYS} days.</strong> Starter members already have ${weekly.headStartCount === 1 ? "it" : "them"}; free accounts see new bids after a ${HEAD_START_DAYS}-day head start.<br>` : ""}
            You get this once a week on a free account. <strong>Starter</strong> sends every new bid ${weekly.matchLabel ? `for ${escapeHtml(weekly.matchLabel)} ` : ""}at 6 AM Eastern, every morning. $19 a month, cancel anytime.
            <a href="${WEEKLY_PASS_URL}" style="color:#2563eb;font-weight:600;text-decoration:none;">Get Starter: $19 a month →</a>
          </p>
        </td>
      </tr>` : ""}
      ${daily?.subFinderHtml ?? weekly?.subFinderHtml ?? ""}
      ${daily ? `<!-- Owner 2026-11-23: ask members to mark what they bid on (member-bid-activity.ts). -->
      <tr>
        <td style="padding:0 32px 20px;text-align:center;">
          <p style="margin:0;color:#374151;font-size:14px;line-height:1.6;">
            <strong>${MEMBER_BID_NUDGE_HEAD}</strong> ${MEMBER_BID_NUDGE_BODY}
            <a href="${MEMBER_BID_NUDGE_URL}" style="color:#2563eb;font-weight:600;text-decoration:none;">Open my pipeline →</a>
          </p>
        </td>
      </tr>` : ""}
      <!-- Bid Prep (owner 2026-11-17): one line under the bids, in every bid email. -->
      <tr>
        <td style="padding:0 32px 24px;text-align:center;">
          <p style="margin:0;padding:14px 16px;background:#ecfdf5;border:1px solid #10b981;border-radius:10px;color:#064e3b;font-size:14px;line-height:1.6;">
            <strong>Hate the paperwork? We prepare the bid for you: ${BID_PREP_PRICE}, one time.</strong>
            You set your prices and sign. For state and local bids with ${BID_PREP_MIN_DAYS} or more days left.
            <a href="https://www.contrax.company/prep?source=bid_email" style="color:#047857;font-weight:700;text-decoration:none;">See how it works →</a>
          </p>
        </td>
      </tr>
      <!-- Footer -->
      <tr>
        <td style="background:#f9fafb;padding:20px 32px;text-align:center;border-top:1px solid #e5e7eb;">
          <p style="margin:0 0 4px;color:#9ca3af;font-size:12px;">
            Contrax — AI-powered government contract discovery
          </p>
          <p style="margin:0 0 4px;color:#9ca3af;font-size:12px;">
            Contrax LLC · contrax.company
          </p>
          <p style="margin:0;color:#9ca3af;font-size:12px;">
            &copy; ${new Date().getFullYear()} Contrax LLC. All rights reserved. CONTRAX&trade; is a trademark of Contrax LLC.
          </p>
          ${weekly ? `<p style="margin:8px 0 0;color:#9ca3af;font-size:12px;">
            <a href="${escapeHtml(weekly.unsubscribeUrl)}" style="color:#6b7280;">Unsubscribe from the weekly bid email</a>
          </p>` : ""}
        </td>
      </tr>
    </table>
  </td>
</tr>
</table>
</body>
</html>`;
}

// ── Nonprofit Free applicant emails (owner decision 4, phase 2) ────────────────
/**
 * ONE plain email on `approved`, ONE neutral email on `denied`. Nothing is sent on
 * request-info in this unit.
 *
 * Both are transactional answers to an application the recipient submitted, both are
 * fail-open (no RESEND_API_KEY → a warning and `false`, never a thrown error that would
 * change the stored outcome), and both return `true` ONLY when Resend accepted the send
 * — so a caller can log a real send rather than an attempt.
 *
 * The verification sentence is passed in, already built from the IRS mirror's posting
 * date by `verificationWording()`. When it is null (the mirror has never been imported,
 * which is also when nothing can be auto-approved) the line is omitted entirely — a
 * verification badge with no date is never shown.
 */
export async function sendNonprofitApprovedEmail(
  to: string,
  input: { orgName: string; verificationWording: string | null },
): Promise<boolean> {
  try {
    const resend = getResend();
    if (!resend) {
      console.warn("Cannot send nonprofit approval email — RESEND_API_KEY not set");
      return false;
    }
    const wordingLine = input.verificationWording
      ? `<p style="margin:0 0 16px;color:#6b7280;font-size:13px;">${escapeHtml(input.verificationWording)}</p>`
      : "";
    const html = `<body style="margin:0;padding:0;background:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#f3f4f6;padding:32px 0;"><tr><td align="center">
<table role="presentation" cellpadding="0" cellspacing="0" width="600" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;">
  <tr><td style="padding:32px 32px 8px;"><h1 style="margin:0 0 12px;color:#111827;font-size:22px;">Nonprofit Free access is active</h1>
    <p style="margin:0 0 12px;color:#374151;font-size:15px;">We verified ${escapeHtml(input.orgName)} against IRS tax-exempt records, and free government grant search is now active on your account.</p>
    ${wordingLine}
    <p style="margin:0 0 12px;color:#374151;font-size:15px;">You can search federal grants and the state grant sources Contrax covers, open the official application links, and save up to 10 grants. There is no card on file and nothing to renew — basic searching stays free for a verified nonprofit.</p>
  </td></tr>
  <tr><td style="padding:8px 32px 24px;text-align:center;">
    <a href="https://www.contrax.company/grants" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;padding:12px 32px;border-radius:8px;font-size:15px;font-weight:600;">Open Contrax Grants</a>
  </td></tr>
  <tr><td style="background:#f9fafb;padding:20px 32px;text-align:center;border-top:1px solid #e5e7eb;">
    <p style="margin:0 0 4px;color:#9ca3af;font-size:12px;">Questions? Write to contrax.companyllc@gmail.com.</p>
    <p style="margin:0 0 4px;color:#9ca3af;font-size:12px;">Contrax LLC · contrax.company</p>
    <p style="margin:0;color:#9ca3af;font-size:12px;">&copy; ${new Date().getFullYear()} Contrax LLC · CONTRAX&trade; is a trademark of Contrax LLC.</p>
  </td></tr>
</table></td></tr></table></body>`;
    const result = await resend.emails.send({
      from: "Contrax <hello@contrax.company>",
      replyTo: "contrax.companyllc@gmail.com",
      to: [to],
      subject: "Your Contrax nonprofit access is active",
      html,
    });
    return !result.error;
  } catch (error) {
    console.error("Failed to send nonprofit approval email:", error);
    return false;
  }
}

/**
 * The not-granted email. Neutral and non-accusatory by rule (build plan §6): it never
 * uses the deny-lane vocabulary, never states the reason class, and always carries the
 * appeal path.
 */
export async function sendNonprofitDeniedEmail(to: string, orgName: string): Promise<boolean> {
  try {
    const resend = getResend();
    if (!resend) {
      console.warn("Cannot send nonprofit decision email — RESEND_API_KEY not set");
      return false;
    }
    const html = `<body style="margin:0;padding:0;background:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#f3f4f6;padding:32px 0;"><tr><td align="center">
<table role="presentation" cellpadding="0" cellspacing="0" width="600" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;">
  <tr><td style="padding:32px 32px 24px;">
    <h1 style="margin:0 0 12px;color:#111827;font-size:22px;">About your Nonprofit Free application</h1>
    <p style="margin:0 0 12px;color:#374151;font-size:15px;">We reviewed the application for ${escapeHtml(orgName)} and could not verify it against IRS tax-exempt records, so free nonprofit access was not granted.</p>
    <p style="margin:0 0 12px;color:#374151;font-size:15px;">If you believe this is a mistake, write to contrax.companyllc@gmail.com and we will take another look — many organizations are simply not in the IRS records yet, and we can review supporting documentation.</p>
    <p style="margin:0;color:#6b7280;font-size:13px;">Your Contrax account is unchanged, and anything you had saved is still there.</p>
  </td></tr>
  <tr><td style="background:#f9fafb;padding:20px 32px;text-align:center;border-top:1px solid #e5e7eb;">
    <p style="margin:0 0 4px;color:#9ca3af;font-size:12px;">Contrax LLC · contrax.company</p>
    <p style="margin:0;color:#9ca3af;font-size:12px;">&copy; ${new Date().getFullYear()} Contrax LLC · CONTRAX&trade; is a trademark of Contrax LLC.</p>
  </td></tr>
</table></td></tr></table></body>`;
    const result = await resend.emails.send({
      from: "Contrax <hello@contrax.company>",
      replyTo: "contrax.companyllc@gmail.com",
      to: [to],
      subject: "Your Contrax nonprofit application",
      html,
    });
    return !result.error;
  } catch (error) {
    console.error("Failed to send nonprofit decision email:", error);
    return false;
  }
}

// ── Data feed access request (owner 2026-10-06) ─────────────────────────────

/** Tell the owner a business asked for data feed access. Fire-and-forget. */
export async function sendDataAccessRequestNotice(r: {
  id: number;
  name: string;
  email: string;
  company: string;
  useCase: string | null;
  states: string | null;
  message: string | null;
}): Promise<boolean> {
  try {
    const resend = getResend();
    if (!resend) {
      console.warn("Cannot send data access request notice — RESEND_API_KEY not set");
      return false;
    }
    const row = (k: string, v: string | null) =>
      `<tr><td style="padding:4px 12px 4px 0;color:#6b7280;font-size:14px;vertical-align:top;">${k}</td><td style="padding:4px 0;color:#111827;font-size:14px;">${escapeHtml(v || "—")}</td></tr>`;
    const html = `<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">
<h2 style="color:#111827;">New data feed access request #${r.id}</h2>
<table>${row("Name", r.name)}${row("Email", r.email)}${row("Company", r.company)}${row("Use", r.useCase)}${row("States", r.states)}${row("Message", r.message)}</table>
<p style="color:#374151;font-size:14px;">Review and grant at <a href="https://www.contrax.company/admin/data-access">contrax.company/admin/data-access</a>.</p>
</body>`;
    const result = await resend.emails.send({
      from: "Contrax <hello@contrax.company>",
      replyTo: r.email,
      to: ["contrax.companyllc@gmail.com"],
      subject: `Data feed request: ${r.company}`,
      html,
    });
    return !result.error;
  } catch (error) {
    console.error("Failed to send data access request notice:", error);
    return false;
  }
}

/** Welcome a self-serve data feed customer with their API key (shown only here). */
export async function sendDataFeedWelcomeEmail(to: string, key: string, plan: string, states: string | null): Promise<boolean> {
  try {
    const resend = getResend();
    if (!resend) {
      console.warn("Cannot send data feed welcome email — RESEND_API_KEY not set");
      return false;
    }
    const leadsOnly = plan === "Award Leads";
    const coverage = leadsOnly
      ? "Download new federal contract winners as a spreadsheet any time at contrax.company/leads (signed in), or pull them with the API key below."
      : states
        ? `Your plan covers: ${escapeHtml(states.split(",").join(", "))}.`
        : "Your plan covers every state plus federal.";
    const tryPath = leadsOnly ? "/api/v1/awards?limit=5" : "/api/v1/feed?limit=5";
    const docsPath = leadsOnly ? "/leads" : "/data";
    const html = `<body style="margin:0;padding:0;background:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#f3f4f6;padding:32px 0;"><tr><td align="center">
<table role="presentation" cellpadding="0" cellspacing="0" width="600" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;">
  <tr><td style="padding:32px;">
    <h1 style="margin:0 0 12px;color:#111827;font-size:22px;">Your Contrax ${leadsOnly ? "Award Leads plan" : "bid data feed"} is ready</h1>
    <p style="margin:0 0 12px;color:#374151;font-size:15px;">Thanks for choosing the ${escapeHtml(plan)} plan. ${coverage}</p>
    <p style="margin:0 0 6px;color:#374151;font-size:15px;">Your API key (keep it secret; this is the only time we send it):</p>
    <p style="margin:0 0 16px;padding:12px;background:#0f172a;color:#f8fafc;font-family:Menlo,Consolas,monospace;font-size:13px;word-break:break-all;border-radius:8px;">${escapeHtml(key)}</p>
    <p style="margin:0 0 6px;color:#374151;font-size:15px;">Try it:</p>
    <p style="margin:0 0 16px;padding:12px;background:#f1f5f9;color:#0f172a;font-family:Menlo,Consolas,monospace;font-size:12px;word-break:break-all;border-radius:8px;">curl -H "Authorization: Bearer YOUR_KEY" "https://www.contrax.company${tryPath}"</p>
    <p style="margin:0 0 12px;color:#374151;font-size:15px;">Docs: <a href="https://www.contrax.company${docsPath}" style="color:#1d4ed8;">contrax.company${docsPath}</a> · Manage or cancel billing: <a href="https://www.contrax.company/api/data-feed/portal" style="color:#1d4ed8;">billing portal</a> (sign in first).</p>
    <p style="margin:0;color:#6b7280;font-size:13px;">Questions? Reply to this email.</p>
  </td></tr>
</table></td></tr></table></body>`;
    const result = await resend.emails.send({
      from: "Contrax <hello@contrax.company>",
      replyTo: "contrax.companyllc@gmail.com",
      to: [to],
      subject: "Your Contrax bid data feed API key",
      html,
    });
    return !result.error;
  } catch (error) {
    console.error("Failed to send data feed welcome email:", error);
    return false;
  }
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/** Welcome a prime contractor who bought Prime Access to the supplier directory (owner 2026-10-06, idea #8). */
export async function sendPrimeAccessWelcomeEmail(to: string): Promise<boolean> {
  try {
    const resend = getResend();
    if (!resend) {
      console.warn("Cannot send Prime Access welcome email — RESEND_API_KEY not set");
      return false;
    }
    const html = `<body style="margin:0;padding:0;background:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#f3f4f6;padding:32px 0;"><tr><td align="center">
<table role="presentation" cellpadding="0" cellspacing="0" width="600" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;">
  <tr><td style="padding:32px;">
    <h1 style="margin:0 0 12px;color:#111827;font-size:22px;">Your Prime Access is active</h1>
    <p style="margin:0 0 12px;color:#374151;font-size:15px;">Sign in and open the small-business supplier directory to see every listed company's contact name, email, phone, website and UEI. Filter by NAICS, state and certification (SDVOSB, WOSB, HUBZone, 8(a) and more).</p>
    <p style="margin:0 0 20px;"><a href="https://www.contrax.company/suppliers" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;padding:12px 28px;border-radius:8px;font-size:15px;font-weight:600;">Open the directory</a></p>
    <p style="margin:0 0 12px;color:#374151;font-size:15px;">Manage or cancel billing: <a href="https://www.contrax.company/api/data-feed/portal" style="color:#1d4ed8;">billing portal</a> (sign in first).</p>
    <p style="margin:0;color:#6b7280;font-size:13px;">Questions? Reply to this email.</p>
  </td></tr>
</table></td></tr></table></body>`;
    const result = await resend.emails.send({
      from: "Contrax <hello@contrax.company>",
      replyTo: "contrax.companyllc@gmail.com",
      to: [to],
      subject: "Your Contrax Prime Access is active",
      html,
    });
    return !result.error;
  } catch (error) {
    console.error("failed to send Prime Access welcome email:", error);
    return false;
  }
}

// ── CRM follow-up reminders (owner handoff 2026-10-10, item 4 / CRM phase 3a) ──

/** One saved bid whose follow-up date is due, as the reminder email renders it. */
export interface CrmReminderEmailItem {
  /** The saved bid's title (never invented — the row's own value). */
  title: string;
  /** The follow-up calendar date the reminder is about (`YYYY-MM-DD`). */
  follow_up_date: string;
  /** The user's own "next action" text, or "" when they left it blank. */
  next_action: string;
  /** The bid's official page, when the saved row has one. */
  source_url?: string | null;
}

/**
 * The ONE email the CRM reminder feature produces: "these follow-ups are due".
 *
 * Follows the module's existing transactional shape (getResend(), a plain HTML
 * template, a boolean result that never throws) so the scheduled worker can treat a
 * transport failure as a retryable outcome rather than a crash. It sends nothing
 * else: this function is called only by the reminder worker, which has already
 * rechecked the recipient's entitlement AND their explicit opt-in.
 */
export async function sendCrmFollowUpReminderEmail(
  to: string,
  items: CrmReminderEmailItem[],
): Promise<boolean> {
  try {
    const resend = getResend();
    if (!resend) {
      console.warn("Cannot send follow-up reminder — RESEND_API_KEY not set");
      return false;
    }
    if (items.length === 0) {
      console.warn("Cannot send follow-up reminder — no due follow-ups");
      return false;
    }
    const rows = items
      .map((item) => {
        const link = item.source_url
          ? `<a href="${item.source_url}" style="color:#1d4ed8;text-decoration:none;">${item.title}</a>`
          : item.title;
        return `<tr><td style="padding:12px 0;border-bottom:1px solid #e5e7eb;">
  <p style="margin:0 0 4px;color:#111827;font-size:15px;font-weight:600;">${link}</p>
  <p style="margin:0;color:#374151;font-size:14px;">Follow-up date: <strong>${item.follow_up_date}</strong></p>
  ${item.next_action ? `<p style="margin:4px 0 0;color:#6b7280;font-size:14px;">Next action: ${item.next_action}</p>` : ""}
</td></tr>`;
      })
      .join("\n");
    const html = `<body style="margin:0;padding:0;background:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#f3f4f6;padding:32px 0;"><tr><td align="center">
<table role="presentation" cellpadding="0" cellspacing="0" width="600" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;">
  <tr><td style="padding:32px;">
    <h1 style="margin:0 0 12px;color:#111827;font-size:22px;">Follow-ups due on your saved bids</h1>
    <p style="margin:0 0 12px;color:#374151;font-size:15px;">These follow-up dates have come due (measured in your timezone).</p>
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:0 0 20px;">
${rows}
    </table>
    <p style="margin:0 0 20px;"><a href="https://www.contrax.company/pipeline" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;padding:12px 28px;border-radius:8px;font-size:15px;font-weight:600;">Open My Pipeline</a></p>
    <p style="margin:0;color:#6b7280;font-size:13px;">You are receiving this because email reminders are switched on for your account. Turn them off any time in My Pipeline → Follow-up reminders. CONTRAX&trade; is a trademark of Contrax LLC.</p>
  </td></tr>
</table></td></tr></table></body>`;
    const result = await resend.emails.send({
      from: "Contrax <hello@contrax.company>",
      replyTo: "contrax.companyllc@gmail.com",
      to: [to],
      subject: "Contrax follow-ups due on your saved bids",
      html,
    });
    return !result.error;
  } catch (error) {
    console.error("failed to send follow-up reminder email:", error);
    return false;
  }
}

/**
 * Max deadline reminder (owner 2026-10-25, "remind me before it closes"): one
 * email per reminder the visitor asked Max for, only to a CONFIRMED Radar lead
 * (src/lib/max-reminders.server.ts). Returns false on any failure (logged
 * without the address) so the job leaves it unsent and retries next morning.
 */
export async function sendBidReminderEmail(
  to: string,
  bid: { id: number; title: string; agency: string | null; due: string },
  unsubscribeUrl: string,
): Promise<boolean> {
  try {
    const resend = getResend();
    if (!resend) {
      console.warn("Cannot send bid reminder — RESEND_API_KEY not set");
      return false;
    }
    const url = `https://www.contrax.company/bid/${bid.id}`;
    const title = escapeHtml(bid.title);
    const agency = bid.agency ? escapeHtml(bid.agency) : "";
    await resend.emails.send({
      from: "Max at Contrax <hello@contrax.company>",
      replyTo: "contrax.companyllc@gmail.com",
      to: [to],
      subject: `⏰ Closes ${bid.due}: ${bid.title.slice(0, 80)}`,
      html: `<div style="background:#050d1f;padding:32px 16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <div style="max-width:560px;margin:0 auto;background:#0b1730;border:1px solid rgba(34,211,238,.3);border-radius:16px;padding:28px;color:#e2e8f0;">
    <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:.3em;color:#67e8f9;text-transform:uppercase;">Max · Contrax AI</p>
    <h1 style="margin:0 0 14px;font-size:22px;color:#fff;">Heads up: this bid closes ${escapeHtml(bid.due)}</h1>
    <p style="margin:0 0 4px;font-size:16px;font-weight:700;color:#fff;">${title}</p>
    ${agency ? `<p style="margin:0 0 18px;font-size:14px;color:#94a3b8;">${agency}</p>` : ""}
    <p style="margin:0 0 22px;font-size:15px;line-height:1.6;">You asked me to remind you before the deadline. Check the official notice for the exact submission time and any amendments.</p>
    <a href="${url}" style="display:inline-block;background:#22d3ee;color:#020617;text-decoration:none;padding:12px 24px;border-radius:10px;font-weight:700;">Open the bid →</a>
    <p style="margin:28px 0 0;font-size:12px;color:#64748b;">You're getting this because you asked Max for a reminder on contrax.company. <a href="${unsubscribeUrl}" style="color:#94a3b8;">Unsubscribe</a><br>CONTRAX&trade; is a trademark of Contrax LLC.</p>
  </div>
</div>`,
      text: `Heads up: this bid closes ${bid.due}.\n\n${bid.title}${bid.agency ? `\n${bid.agency}` : ""}\n\nYou asked Max to remind you before the deadline. Check the official notice for the exact submission time and any amendments.\n\n${url}\n\nUnsubscribe: ${unsubscribeUrl}\n\nCONTRAX™ is a trademark of Contrax LLC.`,
      headers: { "List-Unsubscribe": `<${unsubscribeUrl}>` },
    });
    return true;
  } catch (err) {
    console.error("Failed to send bid reminder:", (err as Error).message);
    return false;
  }
}
