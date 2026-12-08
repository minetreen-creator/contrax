/**
 * Publishing an agency's post (see ./agency-bid-post). The owner checks a pending post in Mission
 * Control and presses Publish; the post becomes one row in `bids` under the source `agency_direct`,
 * so every page, search and morning email treats it like any other local bid, and the agency is
 * emailed the link. Rejecting only marks the post. Never throws; never logs who posted.
 */
import { sql } from "~/db";
import { deriveInsertLocationColumns } from "~/lib/location-state";
import { STATE_NAMES } from "~/lib/contract-map";
import { agencyPostLiveNotice, AGENCY_DIRECT_SOURCE, type StoredAgencyPost } from "~/lib/agency-bid-post";

export async function ensureAgencyPostTable(): Promise<void> {
  await sql()`CREATE TABLE IF NOT EXISTS agency_bid_posts (
    id SERIAL PRIMARY KEY, agency TEXT NOT NULL, contact_name TEXT NOT NULL, contact_role TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', title TEXT NOT NULL, solicitation_number TEXT NOT NULL DEFAULT '',
    city TEXT NOT NULL DEFAULT '', state TEXT NOT NULL, deadline DATE NOT NULL, documents_url TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', bid_id INTEGER, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
}

/** One-link posts: the pasted link and an optional email, waiting for review. */
export async function ensureAgencyLinkTable(): Promise<void> {
  await sql()`CREATE TABLE IF NOT EXISTS agency_bid_links (
    id SERIAL PRIMARY KEY, url TEXT NOT NULL, email TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
}

export async function listAgencyPosts(): Promise<StoredAgencyPost[]> {
  await ensureAgencyPostTable();
  return (await sql()`
    SELECT id, agency, contact_name, contact_role, email, phone, title, solicitation_number, city, state,
           deadline::text AS deadline, documents_url, details, status, bid_id, created_at
    FROM agency_bid_posts WHERE status = 'pending' OR created_at >= NOW() - INTERVAL '30 days'
    ORDER BY (status = 'pending') DESC, created_at DESC LIMIT 50`) as StoredAgencyPost[];
}

export async function rejectAgencyPost(id: number): Promise<boolean> {
  await ensureAgencyPostTable();
  const rows = (await sql()`UPDATE agency_bid_posts SET status = 'rejected' WHERE id = ${id} AND status = 'pending' RETURNING id`) as unknown[];
  return rows.length > 0;
}

/** Publish one pending post. Returns the bid id, or null when there was nothing to publish. */
export async function publishAgencyPost(id: number): Promise<number | null> {
  await ensureAgencyPostTable();
  const db = sql();
  const rows = (await db`
    SELECT id, agency, contact_name, contact_role, email, phone, title, solicitation_number, city, state,
           deadline::text AS deadline, documents_url, details, status, bid_id, created_at
    FROM agency_bid_posts WHERE id = ${id} AND status = 'pending' LIMIT 1`) as StoredAgencyPost[];
  const p = rows[0];
  if (!p) return null;
  const location = p.city ? `${p.city}, ${p.state}` : (STATE_NAMES[p.state] ?? p.state);
  const loc = deriveInsertLocationColumns({ location, agency: p.agency, title: p.title, description: p.details, sourceName: AGENCY_DIRECT_SOURCE });
  const inserted = (await db`
    INSERT INTO bids (title, agency, description, location, due_date, source_url, source, external_id,
                      source_jurisdiction, raw_location, normalized_state, solicitation_number,
                      contact_name, contact_email, contact_phone)
    VALUES (${p.title}, ${p.agency}, ${p.details}, ${location},
            ((${p.deadline}::date + TIME '17:00') AT TIME ZONE 'America/New_York'),
            ${p.documents_url || null}, ${AGENCY_DIRECT_SOURCE}, ${`post-${p.id}`},
            ${loc.source_jurisdiction ?? p.state}, ${loc.raw_location}, ${loc.normalized_state ?? p.state}, ${p.solicitation_number || null},
            ${p.contact_name}, ${p.email}, ${p.phone || null})
    ON CONFLICT (source, external_id) DO UPDATE SET title = EXCLUDED.title
    RETURNING id`) as { id: number }[];
  const bidId = Number(inserted[0]?.id);
  if (!bidId) return null;
  await db`UPDATE agency_bid_posts SET status = 'published', bid_id = ${bidId} WHERE id = ${p.id}`;
  if (process.env.RESEND_API_KEY) {
    try {
      const { Resend } = await import("resend");
      const m = agencyPostLiveNotice(p, bidId);
      await new Resend(process.env.RESEND_API_KEY).emails.send({
        from: "Contrax <hello@contrax.company>",
        to: [p.email],
        replyTo: "contrax.companyllc@gmail.com",
        subject: m.subject,
        text: m.text,
      });
    } catch (err) {
      console.error("[agency-bid-post] live notice failed:", err instanceof Error ? err.message : "error");
    }
  }
  return bidId;
}
