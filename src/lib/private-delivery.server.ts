/** Storage and sending for the Private Projects List delivery (see private-delivery.ts). Server only. */
import { INSURANCE_REFERRAL_DEFAULT_URL } from "./insurance-referral";
import { Resend } from "resend";
import { sql } from "~/db";
import { privatePlan, privatePlanMarkets } from "./private-list";
import { ensurePrivateLeadsTable } from "./private-leads.server";
import { MARKET_STATE, bigJobLines, listCsv, listEmail, sourcesFor, type Builder, type ListRow } from "./private-delivery";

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
}

/** Called when a checkout completes: remember who bought which plan and markets, so their list can be sent. */
export async function recordSubscriber(s: { email: string; ref: string; subscriptionId: string | null; plan: unknown; markets: unknown }): Promise<void> {
  const plan = privatePlan(s.plan);
  const markets = privatePlanMarkets(plan, s.markets) ?? [];
  await ensureSubscribersTable();
  await sql()`
    INSERT INTO private_subscribers (email, stripe_ref, subscription_id, plan, markets)
    VALUES (${s.email.trim().toLowerCase()}, ${s.ref}, ${s.subscriptionId}, ${plan.id}, ${markets.join("; ")})
    ON CONFLICT (stripe_ref) DO NOTHING`;
}

export async function endSubscriber(subscriptionId: string): Promise<void> {
  await ensureSubscribersTable();
  await sql()`UPDATE private_subscribers SET status = 'cancelled' WHERE subscription_id = ${subscriptionId}`;
}

type Subscriber = { email: string; stripe_ref: string; plan: string; markets: string; last_sent_at: string | null };

/**
 * Send every list that is due: a first list to anyone who has not had one, and on Mondays the week's
 * new projects to everyone. Returns counts only; no address or project is ever logged.
 */
export async function sendDueLists(now: Date, monday: boolean): Promise<{ first: number; weekly: number; daily: number; failed: number }> {
  await ensureSubscribersTable();
  // Makes sure every column the list reads exists, whichever job ran first.
  await ensurePrivateLeadsTable();
  if (!process.env.RESEND_API_KEY) throw new Error("Email service unavailable");
  const resend = new Resend(process.env.RESEND_API_KEY);
  const subs = (await sql()`SELECT email, stripe_ref, plan, markets, last_sent_at::text AS last_sent_at FROM private_subscribers WHERE status = 'active'`) as Subscriber[];
  const out = { first: 0, weekly: 0, daily: 0, failed: 0 };
  for (const s of subs) {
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
    const rows = (await sql()`
      SELECT locality, title, address, value::text AS value, sqft::text AS sqft, status, applied_at::text AS applied, issued_at::text AS issued,
             owner, contractor, contractor_phone AS phone, designer
      FROM private_leads
      WHERE source = ANY(${sources}::text[])
        AND (${first} OR first_seen > ${since}::timestamptz)
        AND (NOT ${first} OR COALESCE(applied_at, issued_at, first_seen::date) >= ${since}::timestamptz::date)
      ORDER BY COALESCE(applied_at, issued_at, first_seen::date) DESC, value DESC NULLS LAST
      LIMIT 10000
    `) as ListRow[];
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
             owner, contractor, contractor_phone AS phone, designer
      FROM private_leads
      WHERE source = ANY(${sources}::text[]) AND status_changed_at >= ${since}::timestamptz AND first_seen < ${since}::timestamptz
      ORDER BY status_changed_at DESC
      LIMIT 15
    `) as ListRow[]);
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
    const mail = listEmail({ first, daily, bigJobs, moved, insuranceUrl: INSURANCE_REFERRAL_DEFAULT_URL, planName: plan.name, markets: plan.id === "all" ? "every market" : markets.join(", "), rows, shown: 40, builders });
    const sent = await resend.emails.send(
      {
        from: "Nathaniel at Contrax <hello@contrax.company>",
        to: [s.email],
        replyTo: OWNER,
        subject: mail.subject,
        text: mail.text,
        ...(rows.length ? { attachments: [{ filename: "contrax-private-projects.csv", content: Buffer.from(listCsv(rows), "utf8") }] } : {}),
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
