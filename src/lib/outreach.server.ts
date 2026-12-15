/**
 * Daily bid outreach: storage, sending and unsubscribe (see outreach.ts).
 *
 * Tables
 *   outreach_contacts     one row per queued email (first or follow-up); an
 *                         address gets at most one of each, ever
 *   outreach_suppressions addresses never to email again (unsubscribed,
 *                         "stop", bounced, contacted by hand)
 *   outreach_settings     the postal address printed in every email, set on
 *                         /admin/outreach (kept out of the public repository)
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { Resend } from "resend";
import { sql } from "~/db";
import { PARTNER_SUBJECT } from "~/lib/outreach";
import { qaExternalUserSQL } from "~/lib/qa-exclusion";
import { WARM_SUBJECT, warmFirstName, type WarmLead } from "~/lib/warm-leads";
import {
  AUTO_SEND_BATCH,
  AUTO_SEND_TICKET_MINUTES,
  bidFitsTrade,
  bidIsServiceJob,
  DAILY_OUTREACH_CAP,
  emailFitsSite,
  FOLLOWUP_AFTER_DAYS,
  FOLLOWUP_MIN_DAYS_TO_DUE,
  MAX_SEND_PER_BATCH,
  outreachEmail,
  outreachRoomToday,
  validPostalAddress,
  type OutreachKind,
} from "./outreach";
import { siteHost } from "./prospect-finder";

export const OUTREACH_FROM = "Nathaniel Minetree (Contrax) <hello@contrax.company>";
export const OUTREACH_REPLY_TO = "contrax.companyllc@gmail.com";

export async function ensureOutreach(): Promise<void> {
  const db = sql();
  await db`CREATE TABLE IF NOT EXISTS outreach_contacts (
    id SERIAL PRIMARY KEY,
    email TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'first',
    business TEXT NOT NULL,
    website TEXT,
    bid_id INTEGER NOT NULL,
    bid_title TEXT NOT NULL,
    buyer TEXT,
    due_date DATE NOT NULL,
    trade_label TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    error TEXT,
    resend_id TEXT,
    sent_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`;
  await db`CREATE UNIQUE INDEX IF NOT EXISTS outreach_contacts_email_kind ON outreach_contacts (LOWER(email), kind)`;
  // Prime emails (owner 2026-10-30): the state the awarded work is in.
  await db`ALTER TABLE outreach_contacts ADD COLUMN IF NOT EXISTS place TEXT`;
  await db`CREATE TABLE IF NOT EXISTS outreach_suppressions (
    email TEXT PRIMARY KEY,
    reason TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`;
  await db`CREATE TABLE IF NOT EXISTS outreach_settings (
    id INTEGER PRIMARY KEY DEFAULT 1,
    postal_address TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`;
  // The hand-contacted and not-a-fit addresses are already stored here (see src/lib/outreach.ts).
}

// ── Unsubscribe tokens ───────────────────────────────────────────────────────

function tokenKey(env: Record<string, string | undefined> = process.env): Buffer {
  const secret = env.OUTREACH_SECRET || env.CRON_SECRET || env.RESEND_API_KEY;
  if (!secret) throw new Error("No secret available to sign outreach unsubscribe links");
  return createHmac("sha256", "contrax-outreach-unsubscribe").update(secret).digest();
}

export function unsubscribeToken(email: string, env?: Record<string, string | undefined>): string {
  const e = email.trim().toLowerCase();
  const sig = createHmac("sha256", tokenKey(env)).update(e).digest("base64url").slice(0, 32);
  return `${Buffer.from(e).toString("base64url")}.${sig}`;
}

/** The address a valid token names, or null. */
export function verifyUnsubscribeToken(token: string, env?: Record<string, string | undefined>): string | null {
  const [b64, sig] = token.split(".");
  if (!b64 || !sig) return null;
  let email: string;
  try {
    email = Buffer.from(b64, "base64url").toString("utf8");
  } catch {
    return null;
  }
  if (!email.includes("@")) return null;
  const expected = unsubscribeToken(email, env).split(".")[1]!;
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b) ? email : null;
}

export function unsubscribeUrl(email: string): string {
  return `https://www.contrax.company/api/outreach/unsubscribe?t=${encodeURIComponent(unsubscribeToken(email))}`;
}

export async function suppress(email: string, reason: string): Promise<void> {
  await ensureOutreach();
  const e = email.trim().toLowerCase();
  await sql()`INSERT INTO outreach_suppressions (email, reason) VALUES (${e}, ${reason}) ON CONFLICT (email) DO NOTHING`;
  await sql()`UPDATE outreach_contacts SET status = 'skipped', error = ${`suppressed: ${reason}`} WHERE LOWER(email) = ${e} AND status = 'draft'`;
}

// ── Settings ─────────────────────────────────────────────────────────────────

export async function getPostalAddress(): Promise<string | null> {
  await ensureOutreach();
  const rows = (await sql()`SELECT postal_address FROM outreach_settings WHERE id = 1`) as { postal_address: string | null }[];
  return rows[0]?.postal_address ?? null;
}

export async function setPostalAddress(address: string): Promise<void> {
  await ensureOutreach();
  const a = address.trim();
  if (!validPostalAddress(a)) throw new Error("Enter a full mailing address");
  await sql()`INSERT INTO outreach_settings (id, postal_address, updated_at) VALUES (1, ${a}, NOW())
    ON CONFLICT (id) DO UPDATE SET postal_address = EXCLUDED.postal_address, updated_at = NOW()`;
}

// ── Queue ────────────────────────────────────────────────────────────────────

export interface QueuedProspect {
  email: string;
  business: string;
  website: string | null;
  bidId: number;
  bidTitle: string;
  buyer: string | null;
  due: string;
  tradeLabel: string;
}

/** True when this address may get a first email (never contacted, not suppressed). */
export async function isNewAddress(email: string): Promise<boolean> {
  const e = email.trim().toLowerCase();
  const rows = (await sql()`
    SELECT 1 FROM outreach_suppressions WHERE email = ${e}
    UNION ALL SELECT 1 FROM outreach_contacts WHERE LOWER(email) = ${e}
    LIMIT 1`) as unknown[];
  return rows.length === 0;
}

/** Queue a first-email draft; false when the address is already known. */
export async function queueFirst(p: QueuedProspect): Promise<boolean> {
  if (!(await isNewAddress(p.email))) return false;
  const rows = (await sql()`
    INSERT INTO outreach_contacts (email, kind, business, website, bid_id, bid_title, buyer, due_date, trade_label)
    VALUES (${p.email.trim().toLowerCase()}, 'first', ${p.business}, ${p.website}, ${p.bidId}, ${p.bidTitle}, ${p.buyer}, ${p.due}, ${p.tradeLabel})
    ON CONFLICT DO NOTHING RETURNING id`) as unknown[];
  return rows.length > 0;
}

/**
 * Queue a Bid Pack offer draft (owner 2026-11-14): the same bid and business
 * details as a first email, sent as kind 'pack'. False when the address is
 * already known.
 */
export async function queuePack(p: QueuedProspect): Promise<boolean> {
  if (!(await isNewAddress(p.email))) return false;
  const rows = (await sql()`
    INSERT INTO outreach_contacts (email, kind, business, website, bid_id, bid_title, buyer, due_date, trade_label)
    VALUES (${p.email.trim().toLowerCase()}, 'pack', ${p.business}, ${p.website}, ${p.bidId}, ${p.bidTitle}, ${p.buyer}, ${p.due}, ${p.tradeLabel})
    ON CONFLICT DO NOTHING RETURNING id`) as unknown[];
  return rows.length > 0;
}

/** A bid whose contractors have been emailed but whose buyer has not been told (owner 2026-11-14). */
export interface BuyerNoteBid {
  bid_id: number;
  bid_title: string;
  buyer: string | null;
  due: string;
  trade_label: string;
  sent: number;
  description: string | null;
  source_url: string | null;
  state: string | null;
}

/** Days a sent outreach email counts toward a buyer note. */
export const BUYER_NOTE_WINDOW_DAYS = 14;
/** A buyer is told only when at least this many contractors were emailed. */
export const BUYER_NOTE_MIN_SENT = 2;

/**
 * Open bids with at least BUYER_NOTE_MIN_SENT contractor emails actually SENT
 * (never drafts) in the window, and no buyer note yet. The count is what the
 * note states, so it is counted here from sent rows only.
 */
export async function bidsOwedBuyerNote(limit = 120): Promise<BuyerNoteBid[]> {
  await ensureOutreach();
  return (await sql()`
    SELECT c.bid_id, MIN(c.bid_title) AS bid_title, MIN(c.buyer) AS buyer, to_char(MIN(c.due_date), 'YYYY-MM-DD') AS due,
           MIN(c.trade_label) AS trade_label, COUNT(*)::int AS sent, b.description, b.source_url, b.normalized_state AS state
    FROM outreach_contacts c JOIN bids b ON b.id = c.bid_id
    WHERE c.kind IN ('first', 'pack') AND c.status = 'sent'
      AND c.sent_at >= NOW() - ${`${BUYER_NOTE_WINDOW_DAYS} days`}::interval
      AND c.due_date >= CURRENT_DATE + 3
      AND NOT EXISTS (SELECT 1 FROM outreach_contacts x WHERE x.kind = 'buyer' AND x.bid_id = c.bid_id)
    GROUP BY c.bid_id, b.description, b.source_url, b.normalized_state
    HAVING COUNT(*) >= ${BUYER_NOTE_MIN_SENT}
    ORDER BY MIN(c.due_date) ASC
    LIMIT ${limit}
  `) as BuyerNoteBid[];
}

/**
 * Queue one buyer note draft. One note per buyer address, ever (the unique
 * email+kind index), so a purchasing office is told once, not once per bid.
 * False when the address is already known or suppressed.
 */
export async function queueBuyerNote(p: { email: string; bid: BuyerNoteBid }): Promise<boolean> {
  if (!(await isNewAddress(p.email))) return false;
  const agency = (p.bid.buyer ?? "").trim() || "the buyer";
  const rows = (await sql()`
    INSERT INTO outreach_contacts (email, kind, business, website, bid_id, bid_title, buyer, due_date, trade_label, place)
    VALUES (${p.email.trim().toLowerCase()}, 'buyer', ${agency}, NULL, ${p.bid.bid_id}, ${p.bid.bid_title}, ${p.bid.buyer},
            ${p.bid.due}, ${p.bid.trade_label}, ${String(p.bid.sent)})
    ON CONFLICT DO NOTHING RETURNING id`) as unknown[];
  return rows.length > 0;
}

/**
 * Queue a teams draft (owner 2026-11-14): no bid, so bid_id is 0 like an award
 * leads row and due_date is the day the draft goes stale. `headline` carries
 * the real count; `query` is the Contracts Ending Soon view ("trade=…&state=…").
 */
export async function queueTeams(p: { email: string; business: string; website: string | null; headline: string; query: string; tradeLabel: string; place: string }): Promise<boolean> {
  if (!(await isNewAddress(p.email))) return false;
  const rows = (await sql()`
    INSERT INTO outreach_contacts (email, kind, business, website, bid_id, bid_title, buyer, due_date, trade_label, place)
    VALUES (${p.email.trim().toLowerCase()}, 'teams', ${p.business}, ${p.website}, 0, ${p.headline}, ${p.query},
            CURRENT_DATE + 30, ${p.tradeLabel}, ${p.place})
    ON CONFLICT DO NOTHING RETURNING id`) as unknown[];
  return rows.length > 0;
}

/**
 * Accounts without a paid plan that have opened /upgrade or /pricing, most recent first (owner
 * 2026-11-15). Paying, admin, demo and test accounts are left out. Shared by the admin list and
 * the queue below.
 */
export async function warmLeads(limit = 100): Promise<WarmLead[]> {
  const rows = (await sql()`
    SELECT u.id, u.email, u.company_name, u.created_at, v.looks, v.last_look
    FROM users u
    JOIN (
      SELECT user_id, COUNT(DISTINCT COALESCE(visit_id, created_at::date::text))::int AS looks, MAX(created_at) AS last_look
      FROM page_views
      WHERE user_id IS NOT NULL AND (path LIKE '/upgrade%' OR path LIKE '/pricing%')
      GROUP BY user_id
    ) v ON v.user_id = u.id::text
    WHERE ${sql().unsafe(qaExternalUserSQL())}
      AND COALESCE(u.subscription_status, '') <> 'active'
      AND NOT COALESCE(u.full_access, false)
    ORDER BY v.last_look DESC
    LIMIT ${limit}
  `) as { id: number; email: string; company_name: string | null; created_at: string | null; looks: number; last_look: string | null }[];
  return rows.map((r) => ({
    id: r.id, email: r.email, company: r.company_name, looks: r.looks,
    signedUp: r.created_at ? new Date(r.created_at).toISOString() : null,
    lastLook: r.last_look ? new Date(r.last_look).toISOString() : null,
  }));
}

/**
 * Queue the personal note for every warm lead not already written to (owner 2026-11-15: "you
 * write the emails, not me"). One note per account, ever: an address already on the list, sent
 * or waiting, or on Do not contact, is skipped. Returns how many were queued.
 */
export async function queueWarmLeads(): Promise<number> {
  await ensureOutreach();
  let queued = 0;
  for (const l of await warmLeads()) {
    if (!(await isNewAddress(l.email))) continue;
    const rows = (await sql()`
      INSERT INTO outreach_contacts (email, kind, business, website, bid_id, bid_title, buyer, due_date, trade_label, place)
      VALUES (${l.email.trim().toLowerCase()}, 'warm', ${l.company || l.email}, ${null}, 0, ${WARM_SUBJECT}, ${warmFirstName(l.email)},
              CURRENT_DATE + 30, ${"account"}, ${l.company})
      ON CONFLICT DO NOTHING RETURNING id`) as unknown[];
    if (rows.length) queued++;
  }
  return queued;
}

/** Queue a reseller draft (owner 2026-11-15). False when the address is already known or on Do not contact. */
export async function queuePartner(p: { email: string; business: string; website: string | null; market: string }): Promise<boolean> {
  if (!(await isNewAddress(p.email))) return false;
  const rows = (await sql()`
    INSERT INTO outreach_contacts (email, kind, business, website, bid_id, bid_title, buyer, due_date, trade_label, place)
    VALUES (${p.email.trim().toLowerCase()}, 'partner', ${p.business}, ${p.website}, 0, ${PARTNER_SUBJECT}, ${null},
            CURRENT_DATE + 30, ${"consulting firm"}, ${p.market})
    ON CONFLICT DO NOTHING RETURNING id`) as unknown[];
  return rows.length > 0;
}

/**
 * Queue a supplier draft (owner 2026-11-18). `packed` is packSupplierPitch(...): the real rows the
 * email quotes. The draft goes stale after 10 days, because the rows do. False when the address is
 * already known or on Do not contact.
 */
export async function queueSupplier(p: { email: string; business: string; website: string | null; subject: string; packed: string; typeLabel: string; place: string }): Promise<boolean> {
  if (!(await isNewAddress(p.email))) return false;
  const rows = (await sql()`
    INSERT INTO outreach_contacts (email, kind, business, website, bid_id, bid_title, buyer, due_date, trade_label, place)
    VALUES (${p.email.trim().toLowerCase()}, 'supplier', ${p.business}, ${p.website}, 0, ${p.subject}, ${p.packed},
            CURRENT_DATE + 10, ${p.typeLabel}, ${p.place})
    ON CONFLICT DO NOTHING RETURNING id`) as unknown[];
  return rows.length > 0;
}

/**
 * Queue a plan-holder draft (owner 2026-12-13). `county` is whose public list the company is on and
 * `floor` the open-bid count rounded down. False when the address is already known or on Do not contact.
 */
export async function queuePlanHolder(p: { email: string; business: string; county: string; floor: number }): Promise<boolean> {
  if (!(await isNewAddress(p.email))) return false;
  const rows = (await sql()`
    INSERT INTO outreach_contacts (email, kind, business, website, bid_id, bid_title, buyer, due_date, trade_label, place)
    VALUES (${p.email.trim().toLowerCase()}, 'planholder', ${p.business}, ${null}, 0, ${"Plan holders"}, ${p.county},
            CURRENT_DATE + 10, ${"construction"}, ${String(p.floor)})
    ON CONFLICT DO NOTHING RETURNING id`) as unknown[];
  return rows.length > 0;
}

/** Queue a sponsor-spot draft (owner 2026-11-30). `place` is the sender's region ("Central Virginia"). */
export async function queueSponsor(p: { email: string; business: string; website: string | null; typeLabel: string; place: string }): Promise<boolean> {
  if (!(await isNewAddress(p.email))) return false;
  const rows = (await sql()`
    INSERT INTO outreach_contacts (email, kind, business, website, bid_id, bid_title, buyer, due_date, trade_label, place)
    VALUES (${p.email.trim().toLowerCase()}, 'sponsor', ${p.business}, ${p.website}, 0, ${"Sponsor spot"}, ${null},
            CURRENT_DATE + 10, ${p.typeLabel}, ${p.place})
    ON CONFLICT DO NOTHING RETURNING id`) as unknown[];
  return rows.length > 0;
}

/** Queue a SAM renewal draft (owner 2026-12-15). `expires` is the day the registration ends, YYYY-MM-DD; `recordMonth` the public file's month. */
export async function queueSamRenewal(p: { email: string; business: string; website: string | null; expires: string; recordMonth: string }): Promise<boolean> {
  if (!(await isNewAddress(p.email))) return false;
  const rows = (await sql()`
    INSERT INTO outreach_contacts (email, kind, business, website, bid_id, bid_title, buyer, due_date, trade_label, place)
    VALUES (${p.email.trim().toLowerCase()}, 'samrenew', ${p.business}, ${p.website}, 0, ${"SAM renewal"}, ${null},
            ${p.expires}::date, ${"SAM renewal"}, ${p.recordMonth})
    ON CONFLICT DO NOTHING RETURNING id`) as unknown[];
  return rows.length > 0;
}

/** Queue a Bid Prep draft about one open bid (owner 2026-12-01). `due` is the bid's own due date, YYYY-MM-DD. */
/** The ending-contract note to a local company in the trade (owner 2026-12-08). buyer = "path|sentence". */
export async function queueRebid(p: { email: string; business: string; website: string | null; subject: string; path: string; sentence: string; endDate: string; tradeLabel: string; place: string }): Promise<boolean> {
  if (!(await isNewAddress(p.email))) return false;
  const rows = (await sql()`
    INSERT INTO outreach_contacts (email, kind, business, website, bid_id, bid_title, buyer, due_date, trade_label, place)
    VALUES (${p.email.trim().toLowerCase()}, 'rebid', ${p.business}, ${p.website}, 0, ${p.subject}, ${`${p.path}|${p.sentence}`},
            ${p.endDate}::date, ${p.tradeLabel}, ${p.place})
    ON CONFLICT DO NOTHING RETURNING id`) as unknown[];
  return rows.length > 0;
}

export async function queuePrepOffer(p: { email: string; business: string; website: string | null; bidId: number; bidTitle: string; due: string; tradeLabel: string; place: string }): Promise<boolean> {
  if (!(await isNewAddress(p.email))) return false;
  const rows = (await sql()`
    INSERT INTO outreach_contacts (email, kind, business, website, bid_id, bid_title, buyer, due_date, trade_label, place)
    VALUES (${p.email.trim().toLowerCase()}, 'bidprep', ${p.business}, ${p.website}, ${p.bidId}, ${p.bidTitle.slice(0, 200)}, ${null},
            ${p.due}::date, ${p.tradeLabel}, ${p.place})
    ON CONFLICT DO NOTHING RETURNING id`) as unknown[];
  return rows.length > 0;
}

/**
 * Queue a holder draft (owner 2026-11-16). `endDate` is the day the company's own contract ends,
 * kept in due_date: the email states it, and the draft stays on the send list until then.
 */
export async function queueHolder(p: { email: string; business: string; website: string | null; headline: string; packed: string; endDate: string; tradeLabel: string; place: string }): Promise<boolean> {
  if (!(await isNewAddress(p.email))) return false;
  const rows = (await sql()`
    INSERT INTO outreach_contacts (email, kind, business, website, bid_id, bid_title, buyer, due_date, trade_label, place)
    VALUES (${p.email.trim().toLowerCase()}, 'holder', ${p.business}, ${p.website}, 0, ${p.headline}, ${p.packed},
            ${p.endDate}::date, ${p.tradeLabel}, ${p.place})
    ON CONFLICT DO NOTHING RETURNING id`) as unknown[];
  return rows.length > 0;
}

export interface QueuedPrime {
  email: string;
  business: string;
  website: string | null;
  /** award_leads.id (kept in bid_id; prime rows never look up a bid). */
  awardId: number;
  description: string;
  agency: string | null;
  place: string;
  tradeLabel: string;
}

/**
 * Queue a prime-contractor draft (owner 2026-10-30). There is no deadline, so
 * due_date holds the day the draft goes stale (30 days out), which keeps it on
 * the send list until then. False when the address is already known.
 */
export async function queuePrime(p: QueuedPrime): Promise<boolean> {
  if (!(await isNewAddress(p.email))) return false;
  const rows = (await sql()`
    INSERT INTO outreach_contacts (email, kind, business, website, bid_id, bid_title, buyer, due_date, trade_label, place)
    VALUES (${p.email.trim().toLowerCase()}, 'prime', ${p.business}, ${p.website}, ${p.awardId}, ${p.description}, ${p.agency},
            CURRENT_DATE + 30, ${p.tradeLabel}, ${p.place})
    ON CONFLICT DO NOTHING RETURNING id`) as unknown[];
  return rows.length > 0;
}

export interface QueuedLeadsBuyer {
  email: string;
  business: string;
  website: string | null;
  /** leadsHeadline(...) for the state. */
  headline: string;
  place: string;
  /** LEADS_BUYERS label. */
  tradeLabel: string;
}

/**
 * Queue an Award Leads draft (owner 2026-10-30). No bid and no deadline: bid_id
 * is 0 and due_date is the day the draft goes stale. False when the address is
 * already known.
 */
export async function queueLeadsBuyer(p: QueuedLeadsBuyer): Promise<boolean> {
  if (!(await isNewAddress(p.email))) return false;
  const rows = (await sql()`
    INSERT INTO outreach_contacts (email, kind, business, website, bid_id, bid_title, buyer, due_date, trade_label, place)
    VALUES (${p.email.trim().toLowerCase()}, 'leads', ${p.business}, ${p.website}, 0, ${p.headline}, NULL,
            CURRENT_DATE + 30, ${p.tradeLabel}, ${p.place})
    ON CONFLICT DO NOTHING RETURNING id`) as unknown[];
  return rows.length > 0;
}

/** Queue follow-up drafts for first emails sent FOLLOWUP_AFTER_DAYS ago whose bid is still open. */
export async function queueFollowups(): Promise<number> {
  await ensureOutreach();
  const rows = (await sql().query(
    `INSERT INTO outreach_contacts (email, kind, business, website, bid_id, bid_title, buyer, due_date, trade_label)
     SELECT c.email, 'followup', c.business, c.website, c.bid_id, c.bid_title, c.buyer, c.due_date, c.trade_label
     FROM outreach_contacts c
     WHERE c.kind = 'first' AND c.status = 'sent'
       AND c.sent_at <= NOW() - ($1 || ' days')::interval
       AND c.due_date >= CURRENT_DATE + $2::int
       AND NOT EXISTS (SELECT 1 FROM outreach_suppressions s WHERE s.email = LOWER(c.email))
     ON CONFLICT DO NOTHING
     RETURNING id`,
    [String(FOLLOWUP_AFTER_DAYS), FOLLOWUP_MIN_DAYS_TO_DUE],
  )) as unknown[];
  return rows.length;
}

export interface ContactRow {
  id: number;
  email: string;
  kind: OutreachKind;
  business: string;
  website: string | null;
  bid_id: number;
  bid_title: string;
  buyer: string | null;
  due_date: string;
  trade_label: string;
  place?: string | null;
  status: string;
  error: string | null;
  sent_at: string | null;
  created_at: string;
}

const iso = (d: unknown) => (d instanceof Date ? d.toISOString() : d == null ? null : String(d));
const day = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10));

function normalize(r: Record<string, unknown>): ContactRow {
  return {
    ...(r as unknown as ContactRow),
    due_date: day(r.due_date),
    sent_at: iso(r.sent_at),
    created_at: iso(r.created_at)!,
  };
}

export async function outreachOverview(): Promise<{
  postalAddress: string | null;
  drafts: ContactRow[];
  recent: ContactRow[];
  stats: { sentFirst: number; sentFollowup: number; sentToday: number; suppressed: number; drafts: number };
  /** Every address never to email (admin only; the list lives in the database, not in the public code). */
  doNotContact: { email: string; reason: string; created_at: string }[];
}> {
  await ensureOutreach();
  const db = sql();
  const drafts = ((await db`
    SELECT * FROM outreach_contacts WHERE status = 'draft' AND due_date >= CURRENT_DATE + 2
    ORDER BY kind DESC, due_date ASC, id ASC LIMIT 200`) as Record<string, unknown>[]).map(normalize);
  const recent = ((await db`
    SELECT * FROM outreach_contacts WHERE status IN ('sent', 'failed') ORDER BY COALESCE(sent_at, created_at) DESC LIMIT 50`) as Record<string, unknown>[]).map(normalize);
  const [s] = (await db`
    SELECT
      COUNT(*) FILTER (WHERE kind = 'first' AND status = 'sent')::int AS sent_first,
      COUNT(*) FILTER (WHERE kind = 'followup' AND status = 'sent')::int AS sent_followup,
      COUNT(*) FILTER (WHERE status = 'sent' AND sent_at >= CURRENT_DATE)::int AS sent_today,
      COUNT(*) FILTER (WHERE status = 'draft')::int AS drafts
    FROM outreach_contacts`) as { sent_first: number; sent_followup: number; sent_today: number; drafts: number }[];
  const [sup] = (await db`SELECT COUNT(*)::int AS n FROM outreach_suppressions WHERE reason <> 'contacted_by_hand'`) as { n: number }[];
  const doNotContact = ((await db`SELECT email, reason, created_at FROM outreach_suppressions ORDER BY created_at DESC, email ASC LIMIT 1000`) as { email: string; reason: string; created_at: string | Date }[]).map(
    (r) => ({ email: r.email, reason: r.reason, created_at: new Date(r.created_at).toISOString() }),
  );
  return {
    postalAddress: await getPostalAddress(),
    drafts,
    recent,
    doNotContact,
    stats: {
      sentFirst: s?.sent_first ?? 0,
      sentFollowup: s?.sent_followup ?? 0,
      sentToday: s?.sent_today ?? 0,
      suppressed: sup?.n ?? 0,
      drafts: s?.drafts ?? 0,
    },
  };
}

/** Skip every waiting draft (they can be re-queued later; skipped rows never send). */
export async function skipAllDrafts(reason: string): Promise<number> {
  await ensureOutreach();
  const rows = (await sql()`UPDATE outreach_contacts SET status = 'skipped', error = ${reason} WHERE status = 'draft' RETURNING id`) as unknown[];
  return rows.length;
}

export async function skipDraft(id: number): Promise<void> {
  await ensureOutreach();
  await sql()`UPDATE outreach_contacts SET status = 'skipped' WHERE id = ${id} AND status = 'draft'`;
}

/** Outreach emails sent so far today (UTC day, the day Resend counts). */
export async function sentToday(): Promise<number> {
  const [r] = (await sql()`SELECT COUNT(*)::int AS n FROM outreach_contacts WHERE status = 'sent' AND sent_at >= CURRENT_DATE`) as { n: number }[];
  return r?.n ?? 0;
}

/**
 * Check waiting drafts against today's rules (owner 2026-10-29), so a draft
 * queued before a rule existed never reaches the send list: first emails must
 * still be hands-on work in their trade with an address from the business's own
 * site, and no draft may go to a suppressed address. Returns how many were skipped.
 */
export async function recheckWaitingDrafts(log: (line: string) => void = () => {}): Promise<number> {
  await ensureOutreach();
  const suppressed = (await sql()`
    UPDATE outreach_contacts c SET status = 'skipped', error = 'suppressed'
    WHERE c.status = 'draft' AND EXISTS (SELECT 1 FROM outreach_suppressions s WHERE s.email = LOWER(c.email))
    RETURNING id, business, email`) as { id: number; business: string; email: string }[];
  for (const d of suppressed) log(`Skipped waiting draft #${d.id}: ${d.business} <${d.email}> (suppressed)`);
  const waiting = (await sql()`
    SELECT id, email, website, business, bid_title, trade_label FROM outreach_contacts
    WHERE status = 'draft' AND kind = 'first'
  `) as { id: number; email: string; website: string | null; business: string; bid_title: string; trade_label: string }[];
  let dropped = suppressed.length;
  for (const d of waiting) {
    const host = d.website ? siteHost(d.website) : null;
    if (bidIsServiceJob(d.bid_title) && bidFitsTrade(d.trade_label, d.bid_title) && emailFitsSite(d.email, host, d.business)) continue;
    await skipDraft(d.id);
    dropped++;
    log(`Skipped waiting draft #${d.id}: ${d.business} <${d.email}> — ${d.bid_title}`);
  }
  return dropped;
}

/**
 * Keep the waiting drafts under today's outreach room (owner 2026-11-02, Resend
 * sends 100 a day): first emails, then Award Leads, then prime, then
 * follow-ups, soonest deadline first. The rest are deleted, not skipped, so the
 * same business or follow-up can be queued again on a later day. Returns how
 * many were removed.
 */
export async function trimDraftsToCap(cap: number = DAILY_OUTREACH_CAP): Promise<number> {
  await ensureOutreach();
  const room = outreachRoomToday(await sentToday(), cap);
  const rows = (await sql()`
    WITH ranked AS (
      SELECT id, ROW_NUMBER() OVER (ORDER BY
        (due_date < CURRENT_DATE + 2) ASC,
        CASE kind WHEN 'first' THEN 0 WHEN 'pack' THEN 0 WHEN 'buyer' THEN 1 WHEN 'teams' THEN 1 WHEN 'holder' THEN 1 WHEN 'supplier' THEN 1 WHEN 'sponsor' THEN 1 WHEN 'bidprep' THEN 1 WHEN 'rebid' THEN 1 WHEN 'planholder' THEN 1 WHEN 'samrenew' THEN 1 WHEN 'leads' THEN 1 WHEN 'prime' THEN 2 ELSE 3 END,
        due_date ASC, id ASC) AS rn
      FROM outreach_contacts WHERE status = 'draft'
    )
    DELETE FROM outreach_contacts c USING ranked r
    WHERE c.id = r.id AND r.rn > ${room}
    RETURNING c.id`) as unknown[];
  return rows.length;
}

/** The email a draft row would send (for the admin preview and for sending). */
export function renderContact(row: ContactRow, postalAddress: string, sourceUrl: string | null = null) {
  return outreachEmail({
    sourceUrl,
    kind: row.kind,
    business: row.business,
    bidId: row.bid_id,
    bidTitle: row.bid_title,
    buyer: row.buyer,
    due: row.due_date,
    tradeLabel: row.trade_label,
    place: row.place ?? null,
    postalAddress,
    unsubscribeUrl: unsubscribeUrl(row.email),
    contactId: row.id,
  });
}

/** Each bid's official posting link, for the drafts that point at it. Fail-open: empty map. */
export async function postingUrls(bidIds: number[]): Promise<Map<number, string>> {
  const ids = [...new Set(bidIds.filter((n) => Number.isSafeInteger(n) && n > 0))];
  if (!ids.length) return new Map();
  try {
    const rows = (await sql()`SELECT id, source_url FROM bids WHERE id = ANY(${ids}) AND source_url IS NOT NULL`) as { id: number; source_url: string }[];
    return new Map(rows.map((r) => [Number(r.id), String(r.source_url)]));
  } catch (err) {
    console.error("[outreach] posting links lookup failed (emails link the Contrax summary):", (err as Error)?.message);
    return new Map();
  }
}

/**
 * Send the given drafts (at most MAX_SEND_PER_BATCH, and never past today's
 * DAILY_OUTREACH_CAP). Refuses to send without
 * a postal address. Each row is claimed (draft → sending) before it is sent,
 * so a double click cannot send twice.
 */
const RATE_RETRIES = 3;
/** Resend's per-second refusal ("Too many requests…"), which is worth waiting out. PURE. */
export function isRateLimitError(message: string | null | undefined): boolean {
  return /too many requests|rate limit/i.test(String(message ?? ""));
}

export async function sendDrafts(ids: number[]): Promise<{ sent: number; failed: number; skipped: number }> {
  await ensureOutreach();
  const postal = await getPostalAddress();
  if (!validPostalAddress(postal)) throw new Error("Set the mailing address first");
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("RESEND_API_KEY is not set");
  const resend = new Resend(key);
  // Owner 2026-11-02: never past the daily outreach cap (Resend's 100 a day).
  const room = outreachRoomToday(await sentToday());
  if (room === 0) throw new Error(`Today's outreach limit (${DAILY_OUTREACH_CAP}) is reached. The rest can go tomorrow.`);
  const want = [...new Set(ids.filter((n) => Number.isSafeInteger(n) && n > 0))].slice(0, Math.min(MAX_SEND_PER_BATCH, room));
  let sent = 0;
  let failed = 0;
  let skipped = 0;
  for (const id of want) {
    const claimed = (await sql()`
      UPDATE outreach_contacts c SET status = 'sending'
      WHERE c.id = ${id} AND c.status = 'draft'
        AND NOT EXISTS (SELECT 1 FROM outreach_suppressions s WHERE s.email = LOWER(c.email))
      RETURNING *`) as Record<string, unknown>[];
    if (!claimed.length) {
      skipped++;
      continue;
    }
    const row = normalize(claimed[0]!);
    // Prime and Award Leads rows have no bid behind bid_id: no posting lookup.
    const posting = row.kind === "prime" || row.kind === "leads" || row.kind === "teams" || row.kind === "warm" || row.kind === "partner" || row.kind === "holder" || row.kind === "supplier" || row.kind === "sponsor" || row.kind === "bidprep" || row.kind === "rebid" || row.kind === "planholder" || row.kind === "samrenew" ? null : (await postingUrls([row.bid_id])).get(row.bid_id) ?? null;
    const mail = renderContact(row, postal!, posting);
    const unsub = unsubscribeUrl(row.email);
    try {
      // Owner 2026-11-19: 94 outreach emails in four days were marked failed with Resend's "Too many
      // requests. You can only make 10 requests per second." The account's other mail shares that
      // limit, so a refused send waits and tries again instead of being lost.
      let data: { id?: string } | null = null;
      for (let attempt = 0; ; attempt++) {
        const res = await resend.emails.send({
          from: OUTREACH_FROM,
          to: row.email,
          replyTo: OUTREACH_REPLY_TO,
          subject: mail.subject,
          text: mail.text,
          html: mail.html,
          headers: { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
        });
        if (!res.error) {
          data = res.data;
          break;
        }
        if (attempt < RATE_RETRIES && isRateLimitError(res.error.message)) {
          await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
          continue;
        }
        throw new Error(res.error.message);
      }
      // A short pause keeps this loop well under the per-second limit on its own.
      await new Promise((r) => setTimeout(r, 250));
      await sql()`UPDATE outreach_contacts SET status = 'sent', sent_at = NOW(), resend_id = ${data?.id ?? null}, error = NULL WHERE id = ${id}`;
      sent++;
    } catch (e) {
      await sql()`UPDATE outreach_contacts SET status = 'failed', error = ${(e instanceof Error ? e.message : String(e)).slice(0, 400)} WHERE id = ${id}`;
      failed++;
    }
  }
  return { sent, failed, skipped };
}

// ── Automatic sending (owner 2026-11-17) ─────────────────────────────────────
// The weekday job (src/jobs/outreach-send.ts) cannot sign unsubscribe links the way the site does,
// so it does not send. It writes a one-use ticket here and asks the site to send; the site checks
// the ticket against the database and sends through sendDrafts like the admin page does.

async function ensureTickets(): Promise<void> {
  await sql()`CREATE TABLE IF NOT EXISTS outreach_send_tickets (
    ticket TEXT PRIMARY KEY,
    expires_at TIMESTAMPTZ NOT NULL
  )`;
}

/** A fresh one-use ticket (job side). */
export async function issueSendTicket(): Promise<string> {
  await ensureTickets();
  const ticket = randomBytes(32).toString("base64url");
  await sql()`DELETE FROM outreach_send_tickets WHERE expires_at < NOW()`;
  await sql()`INSERT INTO outreach_send_tickets (ticket, expires_at) VALUES (${ticket}, NOW() + ${`${AUTO_SEND_TICKET_MINUTES} minutes`}::interval)`;
  return ticket;
}

/** True once for a ticket that exists and has not run out (site side). */
export async function redeemSendTicket(ticket: string): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(ticket)) return false;
  await ensureTickets();
  const rows = (await sql()`DELETE FROM outreach_send_tickets WHERE ticket = ${ticket} AND expires_at > NOW() RETURNING ticket`) as unknown[];
  return rows.length === 1;
}

/** Sends the next few waiting drafts, in the order the admin page lists them. */
export async function autoSendNext(batch: number = AUTO_SEND_BATCH): Promise<{ sent: number; failed: number; skipped: number; left: number; room: number }> {
  await ensureOutreach();
  const room = outreachRoomToday(await sentToday());
  const waiting = (await sql()`
    SELECT id FROM outreach_contacts WHERE status = 'draft' AND due_date >= CURRENT_DATE + 2
    ORDER BY kind DESC, due_date ASC, id ASC LIMIT ${Math.max(1, Math.min(batch, MAX_SEND_PER_BATCH))}`) as { id: number }[];
  if (room === 0 || waiting.length === 0) return { sent: 0, failed: 0, skipped: 0, left: waiting.length, room };
  const r = await sendDrafts(waiting.map((w) => Number(w.id)));
  const [left] = (await sql()`SELECT COUNT(*)::int AS n FROM outreach_contacts WHERE status = 'draft' AND due_date >= CURRENT_DATE + 2`) as { n: number }[];
  return { ...r, left: left?.n ?? 0, room: outreachRoomToday(await sentToday()) };
}
