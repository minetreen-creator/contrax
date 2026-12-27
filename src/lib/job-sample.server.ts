/**
 * The three-job sample: the table, the pick and the send (see job-sample.ts). One row per email
 * address, written before the send so two quick clicks cannot both get a sample, and removed again
 * if the send fails so the visitor can try once more.
 */
import { Resend } from "resend";
import { sql } from "~/db";
import { marketFromSlug, marketSlug } from "./market-pages";
import { privateTrade, tradeFirst } from "./private-list";
import { JOB_FOLLOWUP_AFTER_DAYS, JOB_FOLLOWUP_MAX_DAYS, JOB_SAMPLE_COUNT, JOB_SAMPLE_DAYS, jobFollowupEmail, jobSampleEmail, pickJobSample, type JobSampleRow } from "./job-sample";
import { addMarketWatcher } from "./market-watch.server";

let ready: Promise<void> | null = null;
function ensureTable(): Promise<void> {
  ready ??= (async () => {
    await sql()`
      CREATE TABLE IF NOT EXISTS job_samples (
        id SERIAL PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        market TEXT NOT NULL,
        trade TEXT NOT NULL DEFAULT '',
        sent INT NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`;
    // Added 2026-12-26: when the one follow-up went out.
    await sql()`ALTER TABLE job_samples ADD COLUMN IF NOT EXISTS followup_at TIMESTAMPTZ`;
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

export type JobSampleResult = "sent" | "used" | "none" | "invalid" | "failed";

export async function sendJobSample(emailIn: string, marketIn: string, tradeIn: unknown): Promise<JobSampleResult> {
  const page = marketFromSlug(marketSlug(String(marketIn ?? "")));
  const email = String(emailIn ?? "").trim().toLowerCase();
  if (!page || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return "invalid";
  const trade = privateTrade(tradeIn);
  await ensureTable();
  const sources = [...page.sources];
  const found = (await sql()`
    SELECT locality, title, address, value::text AS value, status, applied_at::text AS applied, issued_at::text AS issued,
           owner, contractor, contractor_phone AS phone, designer
    FROM private_leads
    WHERE source = ANY(${sources}::text[])
      AND COALESCE(applied_at, issued_at, first_seen::date) >= CURRENT_DATE - ${JOB_SAMPLE_DAYS}::int
      AND COALESCE(applied_at, issued_at, first_seen::date) <= CURRENT_DATE + 1
    ORDER BY COALESCE(applied_at, issued_at, first_seen::date) DESC, value DESC NULLS LAST
    LIMIT 400`) as JobSampleRow[];
  if (found.length === 0) return "none";
  const ordered = tradeFirst(found, trade);
  const rows = pickJobSample(ordered.matched > 0 ? ordered.rows.slice(0, ordered.matched) : ordered.rows, JOB_SAMPLE_COUNT);
  const counts = (await sql()`
    SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE COALESCE(applied_at, issued_at, first_seen::date) >= CURRENT_DATE - 30)::int AS month
    FROM private_leads WHERE source = ANY(${sources}::text[])`) as { total: number; month: number }[];
  const claimed = (await sql()`INSERT INTO job_samples (email, market, trade, sent) VALUES (${email}, ${page.market}, ${trade}, ${rows.length}) ON CONFLICT (email) DO NOTHING RETURNING id`) as { id: number }[];
  if (claimed.length === 0) return "used";
  try {
    if (!process.env.RESEND_API_KEY) throw new Error("Email service unavailable");
    const mail = jobSampleEmail({ market: page.market, trade, matched: ordered.matched, rows, more: Math.max(0, (counts[0]?.month ?? 0) - rows.length), total: counts[0]?.total ?? rows.length });
    const result = await new Resend(process.env.RESEND_API_KEY).emails.send(
      { from: "Nathaniel at Contrax <hello@contrax.company>", to: [email], replyTo: "contrax.companyllc@gmail.com", subject: mail.subject, text: mail.text },
      { idempotencyKey: `job-sample-${claimed[0].id}` },
    );
    if (result.error) throw result.error;
  } catch (e) {
    console.error("[job-sample] send failed:", (e as Error).message);
    await sql()`DELETE FROM job_samples WHERE id = ${claimed[0].id}`;
    return "failed";
  }
  // The Monday Market Watch keeps working on them (masked, with its own one-click unsubscribe).
  await addMarketWatcher(email, page.market, "job_sample").catch(() => undefined);
  return "sent";
}

export type JobFollowupRun = { due: number; sent: number; failed: number };

/**
 * The one follow-up (job-sample.ts). Due: a sample between JOB_FOLLOWUP_AFTER_DAYS and
 * JOB_FOLLOWUP_MAX_DAYS old with no follow-up yet, whose address is still on the Monday list (not
 * unsubscribed) and has not bought. The row is claimed before the send and released if it fails.
 */
export async function sendJobFollowups(opts: { dry?: boolean } = {}): Promise<JobFollowupRun> {
  await ensureTable();
  const run: JobFollowupRun = { due: 0, sent: 0, failed: 0 };
  let due: { id: number; email: string; market: string; trade: string; created_at: string; token: string }[] = [];
  try {
    due = (await sql()`
      SELECT j.id, j.email, j.market, j.trade, j.created_at::text AS created_at, w.token
      FROM job_samples j JOIN market_watch w ON lower(w.email) = j.email AND w.market = j.market AND w.unsubscribed_at IS NULL
      WHERE j.followup_at IS NULL
        AND j.created_at <= NOW() - make_interval(days => ${JOB_FOLLOWUP_AFTER_DAYS}::int)
        AND j.created_at >= NOW() - make_interval(days => ${JOB_FOLLOWUP_MAX_DAYS}::int)
        AND NOT EXISTS (SELECT 1 FROM private_subscribers p WHERE lower(p.email) = j.email)
      ORDER BY j.created_at LIMIT 100`) as typeof due;
  } catch (e) {
    // No Monday list or subscriber table yet means nobody is due.
    console.error("[job-sample] follow-up lookup failed:", (e as Error).message);
    return run;
  }
  run.due = due.length;
  if (opts.dry || due.length === 0) return run;
  if (!process.env.RESEND_API_KEY) throw new Error("Email service unavailable");
  const resend = new Resend(process.env.RESEND_API_KEY);
  for (const d of due) {
    const page = marketFromSlug(marketSlug(d.market));
    if (!page) continue;
    const sources = [...page.sources];
    const claimed = (await sql()`UPDATE job_samples SET followup_at = NOW() WHERE id = ${d.id} AND followup_at IS NULL RETURNING id`) as unknown[];
    if (claimed.length === 0) continue;
    try {
      const fresh = (await sql()`
        SELECT locality, title, address, value::text AS value, status, applied_at::text AS applied, issued_at::text AS issued,
               owner, contractor, contractor_phone AS phone, designer
        FROM private_leads WHERE source = ANY(${sources}::text[]) AND first_seen > ${d.created_at}::timestamptz LIMIT 2000`) as JobSampleRow[];
      const counts = (await sql()`
        SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE COALESCE(applied_at, issued_at, first_seen::date) >= CURRENT_DATE - 30)::int AS month
        FROM private_leads WHERE source = ANY(${sources}::text[])`) as { total: number; month: number }[];
      const mail = jobFollowupEmail({ market: page.market, trade: d.trade, fresh: fresh.length, freshTrade: d.trade ? tradeFirst(fresh, privateTrade(d.trade)).matched : 0, month: counts[0]?.month ?? 0, total: counts[0]?.total ?? 0, token: d.token });
      const result = await resend.emails.send(
        { from: "Nathaniel at Contrax <hello@contrax.company>", to: [d.email], replyTo: "contrax.companyllc@gmail.com", subject: mail.subject, text: mail.text,
          headers: { "List-Unsubscribe": `<${mail.unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } },
        { idempotencyKey: `job-sample-followup-${d.id}` },
      );
      if (result.error) throw result.error;
      run.sent++;
    } catch (e) {
      console.error("[job-sample] follow-up not sent:", (e as Error).message);
      await sql()`UPDATE job_samples SET followup_at = NULL WHERE id = ${d.id}`;
      run.failed++;
    }
  }
  return run;
}
