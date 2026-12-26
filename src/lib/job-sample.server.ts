/**
 * The three-job sample: the table, the pick and the send (see job-sample.ts). One row per email
 * address, written before the send so two quick clicks cannot both get a sample, and removed again
 * if the send fails so the visitor can try once more.
 */
import { Resend } from "resend";
import { sql } from "~/db";
import { marketFromSlug, marketSlug } from "./market-pages";
import { privateTrade, tradeFirst } from "./private-list";
import { JOB_SAMPLE_COUNT, JOB_SAMPLE_DAYS, jobSampleEmail, pickJobSample, type JobSampleRow } from "./job-sample";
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
