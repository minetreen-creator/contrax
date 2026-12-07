/**
 * Starter 30-day pass, server side (rules and copy in starter-pass.ts).
 *
 *  - recordCheckoutPass: after a paid plan checkout (webhook and /post-checkout,
 *    both idempotent), a pass sets its end date; a subscription clears any pass
 *    so the expiry job never touches a subscriber.
 *    The first time an account buys a pass, the owner gets a phone push
 *    (Mission Control alerts) and an email.
 *  - starterKindForUser: which monthly Starter checkout an account gets.
 *  - runStarterPassJobs (daily, /api/cron/starter-pass): one reminder email five
 *    days before the end, then the account returns to free Basic once the pass
 *    has ended without a subscription. A pass never charges automatically.
 *  - Starter at $9 a month (owner 2026-11-22): recordCheckoutPass alerts the owner and sends the
 *    buyer the written confirmation; runStarterPassJobs also sends each monthly subscriber one
 *    reminder three days before every charge (never to one who has already cancelled).
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { Resend } from "resend";
import { sql } from "~/db";
import { passContinueTrialEnd,
  PASS_ENDED_STATUS,
  passBoughtOwnerAlert,
  passConfirmationEmail,
  passReminderEmail,
  renewalReminderAmount,
  renewalReminderDue,
  renewalReminderEmail,
  RENEWAL_REMIND_DAYS,
  STARTER_MONTHLY_FLAG,
  planBoughtOwnerAlert,
  starterMonthlyConfirmationEmail,
  starterMonthlyOwnerAlert,
  starterNextChargeAt,
  STARTER_PASS_FLAG,
  STARTER_PASS_REMIND_DAYS,
  starterCheckoutKind,
  starterPassEligibleRequest,
  starterPassEndsAt,
  type PassRecap,
  type StarterCheckoutKind,
} from "~/lib/starter-pass";

// ── One-click renewal link (owner 2026-11-07, "2 only") ─────────────────────
// The reminder's button is a signed link naming one account and an expiry
// (14 days after the pass ends). It only opens a $19/month Starter checkout for
// that account; nothing is charged unless the buyer completes Stripe's page.

export const RENEW_LINK_GRACE_DAYS = 14;
const RENEW_PATH = "https://www.contrax.company/api/renew-pass";

function renewKey(env: Record<string, string | undefined> = process.env): Buffer {
  const secret = env.CRON_SECRET || env.OUTREACH_SECRET || env.RESEND_API_KEY;
  if (!secret) throw new Error("No secret available to sign pass renewal links");
  return createHmac("sha256", "contrax-pass-renew").update(secret).digest();
}

export function passRenewToken(userId: number, endsAt: Date, env?: Record<string, string | undefined>): string {
  const exp = Math.floor(endsAt.getTime() / 1000) + RENEW_LINK_GRACE_DAYS * 86_400;
  const body = `${userId}.${exp}`;
  const sig = createHmac("sha256", renewKey(env)).update(body).digest("base64url").slice(0, 32);
  return `${Buffer.from(body).toString("base64url")}.${sig}`;
}

/** The account id a valid, unexpired token names, or null. */
export function verifyPassRenewToken(token: string, now: number = Date.now(), env?: Record<string, string | undefined>): number | null {
  const [b64, sig] = String(token ?? "").split(".");
  if (!b64 || !sig) return null;
  let body: string;
  try {
    body = Buffer.from(b64, "base64url").toString("utf8");
  } catch {
    return null;
  }
  const m = /^(\d+)\.(\d+)$/.exec(body);
  if (!m) return null;
  const expected = createHmac("sha256", renewKey(env)).update(body).digest("base64url").slice(0, 32);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  if (Number(m[2]) * 1000 < now) return null;
  return Number(m[1]);
}

export function passRenewUrl(userId: number, endsAt: Date, env?: Record<string, string | undefined>): string {
  return `${RENEW_PATH}?t=${encodeURIComponent(passRenewToken(userId, endsAt, env))}`;
}

/** What the pass matched for this account since it started (live bids only); null when unknown. */
async function loadPassRecap(userId: number, since: Date): Promise<PassRecap | null> {
  try {
    const { loadUpgradePitch } = await import("~/lib/upgrade-pitch.server");
    const { tradePlace } = await import("~/lib/upgrade-pitch");
    const pitch = await loadUpgradePitch(userId, since.toISOString());
    if (!pitch) return null;
    return {
      since,
      newMatches: pitch.newMatches,
      examples: pitch.examples.map((b) => ({ id: b.id, title: b.title, agency: b.agency, dueDate: b.dueDate })),
      tradePlace: tradePlace(pitch),
    };
  } catch (e) {
    console.error(`[starter-pass] recap for user ${userId} failed:`, (e as Error).message);
    return null;
  }
}

let ensured = false;
export async function ensureStarterPassColumns(): Promise<void> {
  if (ensured) return;
  await sql()`ALTER TABLE users
    ADD COLUMN IF NOT EXISTS starter_pass_bought_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS starter_pass_ends_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS starter_pass_reminded_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS renewal_reminded_for TIMESTAMPTZ`;
  ensured = true;
}

export async function recordCheckoutPass(
  userId: number,
  session: { id?: string | null; metadata?: Record<string, string> | null; mode?: string | null; created: number; amount_total?: number | null },
): Promise<void> {
  await ensureStarterPassColumns();
  if (session.metadata?.[STARTER_PASS_FLAG] === "true") {
    const ends = starterPassEndsAt(session.created).toISOString();
    const bought = new Date(session.created * 1000).toISOString();
    // Claim the first purchase atomically: the webhook and /post-checkout both
    // land here, and only the call that sets bought_at alerts the owner.
    const firstPurchase = (await sql()`UPDATE users SET starter_pass_bought_at = ${bought}
      WHERE id = ${userId} AND starter_pass_bought_at IS NULL
      RETURNING email`) as { email: string | null }[];
    await sql()`UPDATE users
      SET starter_pass_bought_at = COALESCE(starter_pass_bought_at, ${bought}),
          starter_pass_ends_at = ${ends},
          starter_pass_reminded_at = NULL
      WHERE id = ${userId}`;
    if (firstPurchase.length) {
      await alertOwnerOfPass(firstPurchase[0].email, new Date(ends));
      await sendPassConfirmation(firstPurchase[0].email, new Date(ends), userId);
    }
  } else if (session.metadata?.[STARTER_MONTHLY_FLAG] === "true") {
    // Starter at $9 a month. The same atomic claim as the pass, so the webhook and /post-checkout
    // between them alert the owner and write to the buyer once.
    const bought = new Date(session.created * 1000).toISOString();
    const first = (await sql()`UPDATE users SET starter_pass_bought_at = ${bought}, starter_pass_ends_at = NULL
      WHERE id = ${userId} AND starter_pass_bought_at IS NULL
      RETURNING email`) as { email: string | null }[];
    await sql()`UPDATE users SET starter_pass_ends_at = NULL WHERE id = ${userId}`;
    if (first.length) {
      const next = starterNextChargeAt(session.created);
      await sendOwnerAlert(starterMonthlyOwnerAlert(first[0].email, next));
      await sendBuyerMail(first[0].email, starterMonthlyConfirmationEmail(next), "monthly confirmation");
    }
  } else if (session.mode === "subscription") {
    await sql()`UPDATE users SET starter_pass_ends_at = NULL WHERE id = ${userId}`;
    await alertOwnerOfPlan(userId, session);
  }
}

/**
 * Every other paid plan (yearly Starter, higher tiers) tells the owner too (owner 2026-11-28: "I also
 * wasnt notified someone bought a plan"). The webhook and /post-checkout both land here, so the
 * checkout's id is claimed once in plan_purchase_alerts and only that call alerts. Never throws.
 */
async function alertOwnerOfPlan(
  userId: number,
  session: { id?: string | null; metadata?: Record<string, string> | null; amount_total?: number | null },
): Promise<void> {
  try {
    if (!session.id) return;
    await sql()`CREATE TABLE IF NOT EXISTS plan_purchase_alerts (session_id TEXT PRIMARY KEY, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
    const claimed = (await sql()`INSERT INTO plan_purchase_alerts (session_id) VALUES (${session.id}) ON CONFLICT DO NOTHING RETURNING session_id`) as unknown[];
    if (!claimed.length) return;
    const who = (await sql()`SELECT email FROM users WHERE id = ${userId}`) as { email: string | null }[];
    await sendOwnerAlert(planBoughtOwnerAlert(who[0]?.email ?? null, {
      tier: session.metadata?.plan_tier,
      interval: session.metadata?.billing_interval,
      amountCents: session.amount_total,
    }));
  } catch (e) {
    console.error("[starter-pass] plan purchase alert failed:", (e as Error).message);
  }
}

/** Push and email to the owner. Never throws. */
async function sendOwnerAlert(alert: { subject: string; text: string; push: { title: string; body: string; tag: string; url: string } }): Promise<void> {
  try {
    const { alertOwner } = await import("~/lib/live-push.server");
    await alertOwner(alert.push);
  } catch (e) {
    console.error("[starter-pass] owner push failed:", (e as Error).message);
  }
  if (!process.env.RESEND_API_KEY) return;
  try {
    await new Resend(process.env.RESEND_API_KEY).emails.send({ from: "Contrax <hello@contrax.company>", to: OWNER_EMAIL, subject: alert.subject, text: alert.text });
  } catch (e) {
    console.error("[starter-pass] owner email failed:", (e as Error).message);
  }
}

/** One email to a buyer. Returns whether it went out. Never throws. */
async function sendBuyerMail(to: string | null, mail: { subject: string; text: string; html: string }, what: string): Promise<boolean> {
  if (!to || !process.env.RESEND_API_KEY) return false;
  try {
    const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: "Contrax <hello@contrax.company>",
      replyTo: "contrax.companyllc@gmail.com",
      to,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
    });
    if (error) throw new Error(error.message);
    return true;
  } catch (e) {
    console.error(`[starter-pass] ${what} failed:`, (e as Error).message);
    return false;
  }
}

/**
 * One reminder before each monthly charge (owner 2026-11-22). Stripe is asked about every
 * subscription first: a subscriber who has cancelled, or whose plan is not monthly, gets nothing.
 */
export async function sendRenewalReminders(): Promise<{ renewalReminded: number; renewalFailed: number }> {
  await ensureStarterPassColumns();
  let renewalReminded = 0;
  let renewalFailed = 0;
  const rows = (await sql()`
    SELECT id, email, stripe_subscription_id, subscription_current_period_end, renewal_reminded_for FROM users
    WHERE plan_tier = 'starter' AND subscription_status = 'active' AND stripe_subscription_id IS NOT NULL
      AND subscription_current_period_end > NOW()
      AND subscription_current_period_end <= NOW() + ${`${RENEWAL_REMIND_DAYS} days`}::interval
  `) as { id: number; email: string; stripe_subscription_id: string; subscription_current_period_end: string | Date; renewal_reminded_for: string | Date | null }[];
  const due = rows.filter((r) => renewalReminderDue({ periodEnd: r.subscription_current_period_end, remindedFor: r.renewal_reminded_for }));
  if (!due.length) return { renewalReminded, renewalFailed };
  const { getStripe } = await import("~/lib/stripe");
  for (const u of due) {
    try {
      const subscription = await getStripe().subscriptions.retrieve(u.stripe_subscription_id);
      const amount = renewalReminderAmount(subscription as unknown as Parameters<typeof renewalReminderAmount>[0]);
      const periodEnd = new Date(u.subscription_current_period_end);
      if (amount == null) {
        // Cancelled or not monthly: mark the period so Stripe is not asked again every day.
        await sql()`UPDATE users SET renewal_reminded_for = ${periodEnd.toISOString()} WHERE id = ${u.id}`;
        continue;
      }
      if (await sendBuyerMail(u.email, renewalReminderEmail(periodEnd, amount), `renewal reminder to user ${u.id}`)) {
        await sql()`UPDATE users SET renewal_reminded_for = ${periodEnd.toISOString()} WHERE id = ${u.id}`;
        renewalReminded++;
      } else {
        renewalFailed++;
      }
    } catch (e) {
      renewalFailed++;
      console.error(`[starter-pass] renewal check for user ${u.id} failed:`, (e as Error).message);
    }
  }
  return { renewalReminded, renewalFailed };
}

export const OWNER_EMAIL = "contrax.companyllc@gmail.com";

/** Phone push and email to the owner for a new pass. Never throws: a failed alert must not fail the checkout. */
async function alertOwnerOfPass(buyerEmail: string | null, endsAt: Date): Promise<void> {
  const alert = passBoughtOwnerAlert(buyerEmail, endsAt);
  try {
    const { alertOwner } = await import("~/lib/live-push.server");
    await alertOwner(alert.push);
  } catch (e) {
    console.error("[starter-pass] owner push failed:", (e as Error).message);
  }
  if (!process.env.RESEND_API_KEY) return;
  try {
    await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: "Contrax <hello@contrax.company>",
      to: OWNER_EMAIL,
      subject: alert.subject,
      text: alert.text,
    });
  } catch (e) {
    console.error("[starter-pass] owner email failed:", (e as Error).message);
  }
}

/** The buyer's written confirmation: end date, nothing renews. Never throws. */
async function sendPassConfirmation(buyerEmail: string | null, endsAt: Date, userId?: number): Promise<void> {
  if (!buyerEmail || !process.env.RESEND_API_KEY) return;
  let continueUrl: string | undefined;
  try {
    if (userId != null) continueUrl = passRenewUrl(userId, endsAt);
  } catch (e) {
    console.error("[starter-pass] continue link unavailable:", (e as Error).message);
  }
  const mail = passConfirmationEmail(endsAt, { continueUrl });
  try {
    await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: "Contrax <hello@contrax.company>",
      replyTo: "contrax.companyllc@gmail.com",
      to: buyerEmail,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
    });
  } catch (e) {
    console.error("[starter-pass] buyer confirmation failed:", (e as Error).message);
  }
}

export async function starterKindForUser(userId: number | null): Promise<StarterCheckoutKind> {
  if (userId == null) return starterCheckoutKind({ signedIn: false });
  await ensureStarterPassColumns();
  const [u] = (await sql()`SELECT subscription_status, starter_pass_bought_at FROM users WHERE id = ${userId}`) as {
    subscription_status: string | null;
    starter_pass_bought_at: string | Date | null;
  }[];
  return starterCheckoutKind({ signedIn: true, subscriptionStatus: u?.subscription_status, passBoughtAt: u?.starter_pass_bought_at });
}

export async function runStarterPassJobs(): Promise<{ reminded: number; failed: number; ended: number; renewalReminded: number; renewalFailed: number }> {
  await ensureStarterPassColumns();
  let reminded = 0;
  let failed = 0;
  const key = process.env.RESEND_API_KEY;
  const due = (await sql()`
    SELECT id, email, starter_pass_ends_at, starter_pass_bought_at FROM users
    WHERE starter_pass_ends_at IS NOT NULL
      AND starter_pass_reminded_at IS NULL
      AND starter_pass_ends_at > NOW()
      AND starter_pass_ends_at <= NOW() + ${`${STARTER_PASS_REMIND_DAYS} days`}::interval
  `) as { id: number; email: string; starter_pass_ends_at: string | Date; starter_pass_bought_at: string | Date | null }[];
  if (due.length && !key) console.warn("[starter-pass] RESEND_API_KEY not set; reminders not sent");
  if (key) {
    const resend = new Resend(key);
    for (const u of due) {
      const endsAt = new Date(u.starter_pass_ends_at);
      const since = u.starter_pass_bought_at ? new Date(u.starter_pass_bought_at) : new Date(endsAt.getTime() - 30 * 86_400_000);
      let renewUrl: string | undefined;
      try {
        renewUrl = passRenewUrl(u.id, endsAt);
      } catch (e) {
        console.error("[starter-pass] renew link unavailable:", (e as Error).message);
      }
      const mail = passReminderEmail(endsAt, { recap: await loadPassRecap(u.id, since), renewUrl });
      try {
        const { error } = await resend.emails.send({
          from: "Contrax <hello@contrax.company>",
          replyTo: "contrax.companyllc@gmail.com",
          to: [u.email],
          subject: mail.subject,
          html: mail.html,
          text: mail.text,
        });
        if (error) throw new Error(error.message);
        await sql()`UPDATE users SET starter_pass_reminded_at = NOW() WHERE id = ${u.id}`;
        reminded++;
      } catch (e) {
        failed++;
        console.error(`[starter-pass] reminder to user ${u.id} failed:`, (e as Error).message);
      }
    }
  }
  // Passes that ran out without a subscription go back to free Basic.
  const ended = (await sql()`
    UPDATE users
    SET plan_tier = 'basic', subscription_status = ${PASS_ENDED_STATUS}, starter_pass_ends_at = NULL
    WHERE starter_pass_ends_at IS NOT NULL AND starter_pass_ends_at <= NOW()
    RETURNING id
  `) as unknown[];
  let renewals = { renewalReminded: 0, renewalFailed: 0 };
  try {
    renewals = await sendRenewalReminders();
  } catch (e) {
    console.error("[starter-pass] renewal reminders failed:", (e as Error).message);
  }
  return { reminded, failed, ended: ended.length, ...renewals };
}

/**
 * Extra createCheckoutSession options for a plan checkout request: the $5 pass
 * for a first-time monthly Starter buyer, full price for a returning pass
 * buyer, nothing for every other checkout.
 */
export async function starterCheckoutOptions(
  body: Parameters<typeof starterPassEligibleRequest>[0],
  userId: number | null,
): Promise<{ starterPass?: true; fullPrice?: true; passContinue?: true; trialEndSec?: number | null }> {
  if (!starterPassEligibleRequest(body)) return {};
  const kind = await starterKindForUser(userId);
  if (kind === "pass") return { starterPass: true };
  // Owner 2026-11-22: someone who bought a pass continues at the same $9 a month, first charged the
  // day the pass ends when it is still running.
  if (kind === "subscription_full_price") {
    let endsAt: string | Date | null = null;
    if (userId != null) {
      const [u] = (await sql()`SELECT starter_pass_ends_at FROM users WHERE id = ${userId}`) as { starter_pass_ends_at: string | Date | null }[];
      endsAt = u?.starter_pass_ends_at ?? null;
    }
    return { passContinue: true, trialEndSec: passContinueTrialEnd(endsAt) };
  }
  return {};
}
