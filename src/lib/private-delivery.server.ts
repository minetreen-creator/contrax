/** Storage and sending for the Private Projects List delivery (see private-delivery.ts). Server only. */
import { INSURANCE_REFERRAL_DEFAULT_URL } from "./insurance-referral";
import { Resend } from "resend";
import { tradeFitOrder } from "./trade-fit";
import { sql } from "~/db";
import { PRIVATE_RENEWAL_NOTICE_DAYS, passActive, privatePlan, privatePlanMarkets, privateRenewalNotice, privateTrade, privateTradeName, tradeFirst } from "./private-list";
import { ensurePrivateLeadsTable } from "./private-leads.server";
import { MARKET_STATE, bestMatches, bigJobLines, listCsv, listEmail, sourcesFor, type Builder, type ListRow, sentToday } from "./private-delivery";

const OWNER = "contrax.companyllc@gmail.com";

export async function ensureSubscribersTable(): Promise<void> {
  await sql()`
    CREATE TABLE IF NOT EXISTS private_subscribers (
      email TEXT NOT NULL,
      stripe_ref TEXT NOT NULL,
      subscription_id TEXT,
      plan TEXT NOT NULL,
      markets TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_sent_at TIMESTAMPTZ,
      PRIMARY KEY (stripe_ref)
    )`;
  // Added 2026-12-20: the trade picked at checkout, month or year billing, and the renewal date last warned about.
  await sql()`ALTER TABLE private_subscribers ADD COLUMN IF NOT EXISTS trade TEXT NOT NULL DEFAULT ''`;
  await sql()`ALTER TABLE private_subscribers ADD COLUMN IF NOT EXISTS billing TEXT NOT NULL DEFAULT 'month'`;
  await sql()`ALTER TABLE private_subscribers ADD COLUMN IF NOT EXISTS renewal_notice_for DATE`;
  // Added 2026-12-21: when a 14-day pass's $19 credit was used on a monthly plan.
  await sql()`ALTER TABLE private_subscribers ADD COLUMN IF NOT EXISTS credit_used_at TIMESTAMPTZ`;
  await sql()`ALTER TABLE private_subscribers ADD COLUMN IF NOT EXISTS visitor_id TEXT`;
}

/** Called when a checkout completes: remember who bought which plan and markets, so their list can be sent. */
export async function recordSubscriber(s: { email: string; ref: string; subscriptionId: string | null; plan: unknown; markets: unknown; trade?: unknown; billing?: unknown; visitor?: unknown }): Promise<void> {
  const plan = privatePlan(s.plan);
  const markets = privatePlanMarkets(plan, s.markets) ?? [];
  await ensureSubscribersTable();
  await sql()`
    INSERT INTO private_subscribers (email, stripe_ref, subscription_id, plan, markets, trade, billing)
    VALUES (${s.email.trim().toLowerCase()}, ${s.ref}, ${s.subscriptionId}, ${plan.id}, ${markets.join("; ")}, ${privateTrade(s.trade)}, ${s.billing === "year" ? "year" : s.billing === "pass" ? "pass" : s.billing === "report" ? "report" : "month"})
    ON CONFLICT (stripe_ref) DO NOTHING`;
  // Owner 2026-12-28 ("First-Customer Intelligence"): keep the buyer's visitor id so Mission Control can show the visit behind the sale.
  if (typeof s.visitor === "string" && /^[A-Za-z0-9-]{8,64}$/.test(s.visitor)) {
    await sql()`UPDATE private_subscribers SET visitor_id = ${s.visitor} WHERE stripe_ref = ${s.ref} AND visitor_id IS NULL`;
  }
}

/** True when this payment reference is a 14-day pass still inside its days whose credit has not been used. */
export async function passCreditOpen(ref: string, now: Date): Promise<boolean> {
  await ensureSubscribersTable();
  const rows = (await sql()`SELECT started_at::text AS started_at FROM private_subscribers WHERE stripe_ref = ${ref} AND billing = 'pass' AND credit_used_at IS NULL LIMIT 1`) as { started_at: string }[];
  return rows.length === 1 && passActive(rows[0].started_at, now);
}

/** The payment reference of this email's 14-day pass, when it is still inside its days and its credit is unused. */
/** True when this email bought anything from the list in the last 7 days, so a buyer is never chased for a page they left before buying elsewhere on the site. */
export async function boughtRecently(email: string): Promise<boolean> {
  const rows = (await sql()`SELECT 1 FROM private_subscribers WHERE email = ${email.trim().toLowerCase()} AND started_at >= NOW() - INTERVAL '7 days' LIMIT 1`) as unknown[];
  return rows.length > 0;
}

export async function openPassForEmail(email: string, now: Date): Promise<string | null> {
  await ensureSubscribersTable();
  const rows = (await sql()`SELECT stripe_ref, started_at::text AS started_at FROM private_subscribers WHERE email = ${email.trim().toLowerCase()} AND billing = 'pass' AND credit_used_at IS NULL ORDER BY started_at DESC LIMIT 1`) as { stripe_ref: string; started_at: string }[];
  return rows.length === 1 && passActive(rows[0].started_at, now) ? rows[0].stripe_ref : null;
}

export async function markPassCreditUsed(ref: string): Promise<void> {
  await ensureSubscribersTable();
  await sql()`UPDATE private_subscribers SET credit_used_at = COALESCE(credit_used_at, NOW()), status = 'ended' WHERE stripe_ref = ${ref} AND billing = 'pass'`;
}

/** Only the matching private subscription can be suspended/restored; a cancelled row stays cancelled. */
export async function setPrivateSubscriberStatus(subscriptionId: string, status: "active" | "suspended" | "cancelled"): Promise<void> {
  await ensureSubscribersTable();
  await sql()`UPDATE private_subscribers SET status = ${status} WHERE subscription_id = ${subscriptionId} AND status IN ('active', 'suspended')`;
}

export async function endSubscriber(subscriptionId: string): Promise<void> {
  await ensureSubscribersTable();
  await sql()`UPDATE private_subscribers SET status = 'cancelled' WHERE subscription_id = ${subscriptionId}`;
}

type Subscriber = { email: string; stripe_ref: string; plan: string; markets: string; trade: string; last_sent_at: string | null; billing: string; started_at: string };

/**
 * Send every list that is due: a first list to anyone who has not had one, and on Mondays the week's
 * new projects to everyone. Returns counts only; no address or project is ever logged.
 */
export async function sendDueLists(now: Date, monday: boolean, onlyRef?: string): Promise<{ first: number; weekly: number; daily: number; failed: number }> {
  await ensureSubscribersTable();
  // Makes sure every column the list reads exists, whichever job ran first.
  await ensurePrivateLeadsTable();
  if (!process.env.RESEND_API_KEY) throw new Error("Email service unavailable");
  const resend = new Resend(process.env.RESEND_API_KEY);
  const every = (await sql()`SELECT email, stripe_ref, plan, markets, trade, last_sent_at::text AS last_sent_at, billing, started_at::text AS started_at FROM private_subscribers WHERE status = 'active'`) as Subscriber[];
  // onlyRef: one buyer's list, sent the moment a 14-day pass is paid for (2026-12-21).
  const subs = onlyRef ? every.filter((s) => s.stripe_ref === onlyRef) : every;
  const out = { first: 0, weekly: 0, daily: 0, failed: 0 };
  for (const s of subs) {
    // A 14-day pass ends on its own: once its days are up it gets no more lists.
    if (s.billing === "pass" && s.last_sent_at != null && !passActive(s.started_at, now)) {
      await sql()`UPDATE private_subscribers SET status = 'ended' WHERE stripe_ref = ${s.stripe_ref}`;
      continue;
    }
    // The all-markets report is sent once: after its one list it is finished (owner 2026-12-22).
    if (s.billing === "report" && s.last_sent_at != null) {
      await sql()`UPDATE private_subscribers SET status = 'ended' WHERE stripe_ref = ${s.stripe_ref}`;
      continue;
    }
    // One list email a day at most: a buyer whose first list went out earlier today is not sent the Monday list as well.
    if (sentToday(s.last_sent_at, now)) continue;
    const first = s.last_sent_at == null;
    const plan = privatePlan(s.plan);
    // Between Mondays only the all-markets plan gets mail: the morning's new projects, and nothing on a morning with none.
    const daily = !first && !monday;
    if (daily && plan.id !== "all") continue;
    const markets = privatePlanMarkets(plan, s.markets) ?? [];
    const sources = sourcesFor(markets, plan.id === "all");
    if (sources.length === 0) {
      out.failed++;
      continue;
    }
    const since = first ? new Date(now.getTime() - 120 * 86400000).toISOString() : s.last_sent_at!;
    const found = (await sql()`
      SELECT locality, title, address, value::text AS value, sqft::text AS sqft, status, applied_at::text AS applied, issued_at::text AS issued,
             owner, contractor, contractor_phone AS phone, designer, kind
      FROM private_leads
      WHERE source = ANY(${sources}::text[])
        AND (${first} OR first_seen > ${since}::timestamptz)
        AND (NOT ${first} OR COALESCE(applied_at, issued_at, first_seen::date) >= ${since}::timestamptz::date)
      ORDER BY COALESCE(applied_at, issued_at, first_seen::date) DESC, value DESC NULLS LAST
      LIMIT ${plan.id === "all" && first ? 60000 : 10000}
    `) as ListRow[];
    // The subscriber's trade, where they picked one: the projects that name it come first.
    // Owner 2026-12-28: then the projects that are the kind that usually includes the trade; each says why.
    const fitted = tradeFitOrder(found, s.trade);
    const ordered = fitted.named + fitted.likely > 0 ? { rows: fitted.rows, matched: fitted.named } : tradeFirst(found, s.trade);
    const rows = ordered.rows;
    const builders = (await sql()`
      SELECT locality, contractor, COUNT(*)::int AS jobs, COALESCE(SUM(value), 0)::text AS total, MAX(contractor_phone) AS phone
      FROM private_leads
      WHERE source = ANY(${sources}::text[]) AND contractor IS NOT NULL AND contractor <> ''
        AND COALESCE(applied_at, issued_at, first_seen::date) >= CURRENT_DATE - 90
      GROUP BY locality, contractor
      ORDER BY COUNT(*) DESC, COALESCE(SUM(value), 0) DESC
      LIMIT 15
    `) as Builder[];
    // Owner 2026-12-20 ("1,2"): on Mondays, the projects a subscriber already has whose status changed since their last list.
    const moved = first || daily ? [] : ((await sql()`
      SELECT locality, title, address, value::text AS value, sqft::text AS sqft, status, applied_at::text AS applied, issued_at::text AS issued,
             owner, contractor, contractor_phone AS phone, designer, kind
      FROM private_leads
      WHERE source = ANY(${sources}::text[]) AND status_changed_at >= ${since}::timestamptz AND first_seen < ${since}::timestamptz
      ORDER BY status_changed_at DESC
      LIMIT 15
    `) as ListRow[]);
    // Owner 2026-12-28 ("yes"): on Mondays, the projects a subscriber already has that gained a contractor name since their last list.
    let named: ListRow[] = [];
    if (!first && !daily) {
      try {
        named = (await sql()`
          SELECT locality, title, address, value::text AS value, sqft::text AS sqft, status, applied_at::text AS applied, issued_at::text AS issued,
                 owner, contractor, contractor_phone AS phone, designer, kind
          FROM private_leads
          WHERE source = ANY(${sources}::text[]) AND contractor_named_at >= ${since}::timestamptz AND first_seen < ${since}::timestamptz
            AND contractor IS NOT NULL AND contractor <> ''
          ORDER BY contractor_named_at DESC
          LIMIT 15
        `) as ListRow[];
      } catch (e) {
        console.error("[private-delivery] newly named builders unavailable:", (e as Error).message);
      }
    }
    if (daily && rows.length === 0) continue;
    // Owner 2026-12-20 ("yes"): every plan's Monday and first list carries the megaprojects in its states, with the
    // builder and the sign-up link. All-Access gets the whole East Coast.
    let bigJobs: string[] = [];
    if (!daily) {
      try {
        const mod = await import("../data/megaprojects.json");
        bigJobs = bigJobLines((mod.default ?? mod) as unknown as Parameters<typeof bigJobLines>[0], plan.id === "all" ? null : [...new Set(markets.map((m) => MARKET_STATE[m]).filter(Boolean))]);
      } catch {
        bigJobs = [];
      }
    }
    // The private map link; a failure to make one never holds the list back.
    const mapUrl = await import("./private-map.server").then((m) => m.mapUrlFor(s.stripe_ref)).catch(() => null);
    const mail = listEmail({ mapUrl, tradeId: s.trade, tradeLikely: fitted.likely, first, daily, bigJobs, moved, named, best: first ? bestMatches(rows, ordered.matched) : [], trade: privateTradeName(s.trade), tradeMatched: ordered.matched, insuranceUrl: INSURANCE_REFERRAL_DEFAULT_URL, planName: plan.name, markets: plan.id === "all" ? "every market" : markets.join(", "), rows, shown: 40, builders });
    const sent = await resend.emails.send(
      {
        from: "Nathaniel at Contrax <hello@contrax.company>",
        to: [s.email],
        // Owner 2026-12-28 ("an email was never sent to the new member"): the first list goes to his inbox too, unseen by the buyer, so he can see it went.
        ...(first ? { bcc: [OWNER] } : {}),
        replyTo: OWNER,
        subject: mail.subject,
        text: mail.text,
        ...(rows.length ? { attachments: [{ filename: "contrax-private-projects.csv", content: Buffer.from(listCsv(rows, s.trade), "utf8") }] } : {}),
      },
      { idempotencyKey: `private-list-${s.stripe_ref}-${now.toISOString().slice(0, 10)}` },
    );
    if (sent.error) {
      out.failed++;
      continue;
    }
    await sql()`UPDATE private_subscribers SET last_sent_at = ${now.toISOString()}::timestamptz WHERE stripe_ref = ${s.stripe_ref}`;
    if (first) out.first++;
    else if (daily) out.daily++;
    else out.weekly++;
  }
  return out;
}

/**
 * Yearly subscribers hear two weeks before each renewal, once per renewal date (owner 2026-12-20).
 * Returns how many notes went out; no address is logged.
 */
export async function sendRenewalNotices(now: Date): Promise<{ sent: number; failed: number }> {
  await ensureSubscribersTable();
  if (!process.env.RESEND_API_KEY) throw new Error("Email service unavailable");
  const resend = new Resend(process.env.RESEND_API_KEY);
  const due = (await sql()`
    SELECT email, stripe_ref, plan, started_at::text AS started_at, renewal_notice_for::text AS renewal_notice_for
    FROM private_subscribers WHERE status = 'active' AND billing = 'year'`) as { email: string; stripe_ref: string; plan: string; started_at: string; renewal_notice_for: string | null }[];
  const out = { sent: 0, failed: 0 };
  for (const s of due) {
    const start = new Date(s.started_at);
    const next = new Date(start);
    while (next.getTime() <= now.getTime()) next.setUTCFullYear(next.getUTCFullYear() + 1);
    const daysLeft = (next.getTime() - now.getTime()) / 86400000;
    const iso = next.toISOString().slice(0, 10);
    if (daysLeft > PRIVATE_RENEWAL_NOTICE_DAYS || s.renewal_notice_for === iso) continue;
    const renewsOn = next.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
    const mail = privateRenewalNotice(s.plan, renewsOn);
    const r = await resend.emails.send(
      { from: "Nathaniel at Contrax <hello@contrax.company>", to: [s.email], replyTo: OWNER, subject: mail.subject, text: mail.text },
      { idempotencyKey: `private-renewal-${s.stripe_ref}-${iso}` },
    );
    if (r.error) {
      out.failed++;
      continue;
    }
    await sql()`UPDATE private_subscribers SET renewal_notice_for = ${iso}::date WHERE stripe_ref = ${s.stripe_ref}`;
    out.sent++;
  }
  return out;
}
