/**
 * Monday Market Watch: the table, the signup, the unsubscribe and the Monday send (see market-watch.ts).
 * Nothing here selects a name, an address or a phone number: the projects are described by marketCard,
 * the same function the public city page uses.
 */
import { randomBytes } from "node:crypto";
import { Resend } from "resend";
import { sql } from "~/db";
import { MARKET_PAGES, marketCard, type MarketCard, type MarketCounts } from "./market-pages";
import type { LiveSampleRow } from "./private-samples";
import { MARKET_WATCH_TOP, marketWatchEmail, marketWatchMarket, marketWatchTokenOk } from "./market-watch";

let ready: Promise<void> | null = null;
function ensureTable(): Promise<void> {
  ready ??= (async () => {
    await sql()`
      CREATE TABLE IF NOT EXISTS market_watch (
        id SERIAL PRIMARY KEY,
        email TEXT NOT NULL,
        market TEXT NOT NULL,
        token TEXT NOT NULL UNIQUE,
        source TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        last_sent_at TIMESTAMPTZ,
        sent_count INT NOT NULL DEFAULT 0,
        unsubscribed_at TIMESTAMPTZ,
        UNIQUE (email, market)
      )`;
    await sql()`CREATE INDEX IF NOT EXISTS market_watch_due ON market_watch (market) WHERE unsubscribed_at IS NULL`;
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

/** Save a signup. Signing up again after unsubscribing turns the emails back on; it never makes a second row. */
export async function addMarketWatcher(email: string, market: string, source: string): Promise<"saved" | "invalid"> {
  const m = marketWatchMarket(market);
  const e = email.trim().toLowerCase();
  if (!m || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || e.length > 254) return "invalid";
  await ensureTable();
  await sql()`
    INSERT INTO market_watch (email, market, token, source) VALUES (${e}, ${m}, ${randomBytes(24).toString("hex")}, ${source.slice(0, 40)})
    ON CONFLICT (email, market) DO UPDATE SET unsubscribed_at = NULL`;
  return "saved";
}

export async function unsubscribeMarketWatcher(token: string): Promise<"done" | "missing"> {
  if (!marketWatchTokenOk(token)) return "missing";
  await ensureTable();
  const rows = (await sql()`UPDATE market_watch SET unsubscribed_at = COALESCE(unsubscribed_at, NOW()) WHERE token = ${token} RETURNING id`) as unknown[];
  return rows.length ? "done" : "missing";
}

/** This week's projects for one market, biggest first, described as the public page describes them. */
async function weekCards(sources: readonly string[]): Promise<MarketCard[]> {
  const rows = (await sql()`
    SELECT source, kind, locality, title, value::text AS value, sqft::text AS sqft, status, applied_at::text AS applied, issued_at::text AS issued
    FROM private_leads
    WHERE source = ANY(${[...sources]}::text[])
      AND (first_seen >= NOW() - INTERVAL '7 days' OR COALESCE(applied_at, issued_at) >= CURRENT_DATE - 7)
      AND COALESCE(applied_at, issued_at) <= NOW() + INTERVAL '1 day'
    ORDER BY value DESC NULLS LAST, COALESCE(applied_at, issued_at) DESC NULLS LAST
    LIMIT 60`) as LiveSampleRow[];
  const cards: MarketCard[] = [];
  for (const r of rows) {
    const card = marketCard(r);
    if (card && !cards.some((x) => x.what === card.what && x.when === card.when)) cards.push(card);
    if (cards.length >= MARKET_WATCH_TOP) break;
  }
  return cards;
}

export type MarketWatchRun = { markets: number; quiet: number; sent: number; failed: number; skippedBuyers: number };

/**
 * The Monday send. A market with nothing new that week is skipped, so nobody gets an empty email.
 * Anyone with an active paid list is skipped. `dry` counts what would go out and sends nothing.
 */
export async function sendMarketWatch(now: Date, opts: { dry?: boolean } = {}): Promise<MarketWatchRun> {
  await ensureTable();
  const run: MarketWatchRun = { markets: 0, quiet: 0, sent: 0, failed: 0, skippedBuyers: 0 };
  const due = (await sql()`
    SELECT w.id, w.email, w.market, w.token, w.created_at::text AS created_at,
           EXISTS (SELECT 1 FROM private_subscribers s WHERE s.email = w.email AND s.status = 'active') AS buyer
    FROM market_watch w
    WHERE w.unsubscribed_at IS NULL AND (w.last_sent_at IS NULL OR w.last_sent_at < ${now.toISOString()}::timestamptz - INTERVAL '5 days')
    ORDER BY w.market, w.id`) as { id: number; email: string; market: string; token: string; created_at: string; buyer: boolean }[];
  const week = now.toISOString().slice(0, 10);
  const byMarket = new Map<string, typeof due>();
  for (const w of due) byMarket.set(w.market, [...(byMarket.get(w.market) ?? []), w]);
  const resend = !opts.dry && process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;
  for (const [market, watchers] of byMarket) {
    const page = MARKET_PAGES.find((p) => p.market === market);
    if (!page || page.sources.length === 0) continue;
    run.markets += 1;
    const cards = await weekCards(page.sources);
    if (cards.length === 0) {
      run.quiet += 1;
      continue;
    }
    const c = (await sql()`
      SELECT COUNT(*)::int AS total,
             COUNT(*) FILTER (WHERE owner IS NOT NULL AND owner <> '')::int AS owner,
             COUNT(*) FILTER (WHERE contractor IS NOT NULL AND contractor <> '')::int AS contractor
      FROM private_leads WHERE source = ANY(${[...page.sources]}::text[])`) as Pick<MarketCounts, "total" | "owner" | "contractor">[];
    const counts = c[0] ?? { total: 0, owner: 0, contractor: 0 };
    for (const w of watchers) {
      if (w.buyer) {
        run.skippedBuyers += 1;
        continue;
      }
      const mail = marketWatchEmail({ market, cards, counts, token: w.token, signedUp: w.created_at });
      if (opts.dry) {
        run.sent += 1;
        continue;
      }
      try {
        if (!resend) throw new Error("Email service unavailable");
        const result = await resend.emails.send(
          {
            from: "Nathaniel at Contrax <hello@contrax.company>",
            to: [w.email],
            replyTo: "contrax.companyllc@gmail.com",
            subject: mail.subject,
            text: mail.text,
            headers: { "List-Unsubscribe": `<${mail.unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
          },
          { idempotencyKey: `market-watch-${w.id}-${week}` },
        );
        if (result.error) throw result.error;
        await sql()`UPDATE market_watch SET last_sent_at = NOW(), sent_count = sent_count + 1 WHERE id = ${w.id}`;
        run.sent += 1;
      } catch (e) {
        run.failed += 1;
        console.error("[market-watch] one email not sent:", (e as Error).message);
      }
    }
  }
  return run;
}
