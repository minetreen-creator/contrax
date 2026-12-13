/**
 * Same-day click alert: CLI entrypoint (`bun run click-alert`), run twice a day by
 * .github/workflows/click-alert.yml. Emails the OWNER the companies that clicked an outreach email
 * since the last alert (src/lib/click-alert.ts). It sends nothing to those companies. A company is
 * reported once per day it clicks (outreach_click_alerts). The log prints business names only.
 */
import { sql } from "~/db";
import { BOT_EXCLUSION_SQL } from "~/lib/bot-exclusion";
import { CLICK_LOOKBACK_HOURS, clickAlertEmail, summarizeClicks, type ClickLead } from "~/lib/click-alert";

const OWNER_EMAIL = "contrax.companyllc@gmail.com";

async function main() {
  const db = sql();
  await db`CREATE TABLE IF NOT EXISTS outreach_click_alerts (contact_id BIGINT NOT NULL, day DATE NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (contact_id, day))`;
  const views = (await db`
    SELECT substring(COALESCE(referrer, '') || ' ' || COALESCE(path, '') from 'oc=([0-9]+)')::bigint AS contact_id, created_at
    FROM page_views
    WHERE created_at > NOW() - make_interval(hours => ${CLICK_LOOKBACK_HOURS})
      AND campaign LIKE 'bid_outreach_%'
      AND (COALESCE(referrer, '') || ' ' || COALESCE(path, '')) ~ 'oc=[0-9]+'
      AND NOT ${db.unsafe(BOT_EXCLUSION_SQL)}`) as { contact_id: number | string; created_at: string | Date }[];
  const summaries = summarizeClicks(views.map((v) => ({ contactId: Number(v.contact_id), at: v.created_at })));
  if (summaries.length === 0) {
    console.log("Click alert: nobody clicked.");
    return;
  }
  const ids = summaries.map((s) => s.contactId);
  const told = (await db`
    SELECT contact_id FROM outreach_click_alerts
    WHERE contact_id = ANY(${ids}) AND day = (NOW() AT TIME ZONE 'America/New_York')::date`) as { contact_id: number | string }[];
  const toldSet = new Set(told.map((r) => Number(r.contact_id)));
  const fresh = summaries.filter((s) => !toldSet.has(s.contactId));
  if (fresh.length === 0) {
    console.log(`Click alert: ${summaries.length} already reported today.`);
    return;
  }
  const rows = (await db`
    SELECT c.id, c.business, c.place, c.trade_label, c.email, c.kind, c.bid_id, c.bid_title,
           to_char(COALESCE(b.due_date, c.due_date), 'YYYY-MM-DD') AS due, (b.id IS NOT NULL AND b.closed_at IS NULL AND (b.due_date IS NULL OR b.due_date >= NOW())) AS bid_open
    FROM outreach_contacts c LEFT JOIN bids b ON b.id = c.bid_id
    WHERE c.id = ANY(${fresh.map((s) => s.contactId)})`) as { id: number | string; business: string | null; place: string | null; trade_label: string | null; email: string | null; kind: string; bid_id: number | string | null; bid_title: string | null; due: string | null; bid_open: boolean }[];
  const byId = new Map(rows.map((r) => [Number(r.id), r]));
  const leads: ClickLead[] = [];
  for (const s of fresh) {
    const r = byId.get(s.contactId);
    if (!r) continue;
    leads.push({ ...s, business: r.business || "A company", place: r.place, trade: r.trade_label, email: r.email, bidId: r.bid_id == null ? null : Number(r.bid_id), bidTitle: r.bid_title, due: r.due, bidOpen: Boolean(r.bid_open), kind: r.kind });
  }
  const msg = clickAlertEmail(leads);
  if (!msg) {
    console.log("Click alert: clicks matched no contact.");
    return;
  }
  if (!process.env.RESEND_API_KEY) throw new Error("RESEND_API_KEY is not set");
  const { Resend } = await import("resend");
  const res = await new Resend(process.env.RESEND_API_KEY).emails.send({ from: "Contrax <hello@contrax.company>", to: OWNER_EMAIL, subject: msg.subject, text: msg.text });
  if ((res as { error?: unknown }).error) throw new Error("The alert could not be sent");
  for (const l of leads) await db`INSERT INTO outreach_click_alerts (contact_id, day) VALUES (${l.contactId}, (NOW() AT TIME ZONE 'America/New_York')::date) ON CONFLICT DO NOTHING`;
  console.log(`Click alert sent to the owner: ${leads.map((l) => `${l.business} (${l.visits})`).join("; ")}`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error("Click alert failed:", String((e as Error)?.message ?? e));
    process.exit(1);
  });
