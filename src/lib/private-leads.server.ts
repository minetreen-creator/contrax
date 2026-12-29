/** Storage for the private-work readers (src/lib/private-leads.ts, src/jobs/private-leads-sync.ts). */
import { sql } from "~/db";
import type { PrivateLead } from "~/lib/private-leads";

export async function ensurePrivateLeadsTable(): Promise<void> {
  await sql()`
    CREATE TABLE IF NOT EXISTS private_leads (
      source TEXT NOT NULL,
      ref TEXT NOT NULL,
      kind TEXT NOT NULL,
      locality TEXT NOT NULL,
      title TEXT NOT NULL,
      address TEXT,
      value NUMERIC,
      sqft NUMERIC,
      status TEXT,
      applied_at DATE,
      issued_at DATE,
      first_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      status_changed_at TIMESTAMPTZ,
      PRIMARY KEY (source, ref)
    )`;
  await sql()`ALTER TABLE private_leads ADD COLUMN IF NOT EXISTS owner TEXT, ADD COLUMN IF NOT EXISTS contractor TEXT, ADD COLUMN IF NOT EXISTS contractor_phone TEXT, ADD COLUMN IF NOT EXISTS designer TEXT`;
  // Owner 2026-12-28 ("yes"): the day a project that was already on the list first gained a contractor name, so the Monday email can say which builders were just picked.
  await sql()`ALTER TABLE private_leads ADD COLUMN IF NOT EXISTS contractor_named_at TIMESTAMPTZ`;
  // 2026-12-28 ("just do the subscriber map with exact pins"): the map point of the address and when it was asked for. Sent only to a subscriber's own map.
  await sql()`ALTER TABLE private_leads ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION, ADD COLUMN IF NOT EXISTS lon DOUBLE PRECISION, ADD COLUMN IF NOT EXISTS geocoded_at TIMESTAMPTZ`;
  // Owner 2026-12-28 ("yes", after an audit found phones on records that name no contractor company): a phone is kept only beside a named contractor company, so no number that may be a person's own stays on the list.
  await sql()`UPDATE private_leads SET contractor_phone = NULL WHERE contractor_phone IS NOT NULL AND (contractor IS NULL OR contractor = '')`;
}

/** Store what a reader found. New rows are added; a row seen before keeps its first_seen and notes a status change. */
export async function upsertPrivateLeads(rows: PrivateLead[]): Promise<{ added: number; changed: number }> {
  rows = [...new Map(rows.map((r) => [`${r.source}|${r.ref}`, r])).values()];
  let added = 0;
  let changed = 0;
  for (let i = 0; i < rows.length; i += 500) {
    const out = (await sql()`
      INSERT INTO private_leads (source, ref, kind, locality, title, address, value, sqft, status, applied_at, issued_at, owner, contractor, contractor_phone, designer)
      SELECT x.source, x.ref, x.kind, x.locality, x.title, x.address, x.value, x.sqft, x.status, x."appliedAt"::date, x."issuedAt"::date, x.owner, x.contractor, CASE WHEN x.contractor IS NULL OR x.contractor = '' THEN NULL ELSE x."contractorPhone" END, x.designer
      FROM jsonb_to_recordset(${JSON.stringify(rows.slice(i, i + 500))}::jsonb)
        AS x(source TEXT, ref TEXT, kind TEXT, locality TEXT, title TEXT, address TEXT, value NUMERIC, sqft NUMERIC, status TEXT, "appliedAt" TEXT, "issuedAt" TEXT, owner TEXT, contractor TEXT, "contractorPhone" TEXT, designer TEXT)
      ON CONFLICT (source, ref) DO UPDATE SET
        title = EXCLUDED.title, address = EXCLUDED.address, value = EXCLUDED.value, sqft = EXCLUDED.sqft,
        applied_at = EXCLUDED.applied_at, issued_at = EXCLUDED.issued_at, last_seen = NOW(),
        owner = EXCLUDED.owner, contractor = EXCLUDED.contractor, contractor_phone = EXCLUDED.contractor_phone, designer = EXCLUDED.designer,
        status_changed_at = CASE WHEN private_leads.status IS DISTINCT FROM EXCLUDED.status THEN NOW() ELSE private_leads.status_changed_at END,
        contractor_named_at = CASE WHEN (private_leads.contractor IS NULL OR private_leads.contractor = '') AND EXCLUDED.contractor IS NOT NULL AND EXCLUDED.contractor <> '' THEN NOW() ELSE private_leads.contractor_named_at END,
        status = EXCLUDED.status
      RETURNING (xmax = 0) AS inserted, (status_changed_at IS NOT NULL AND status_changed_at >= NOW() - INTERVAL '1 minute') AS moved
    `) as { inserted: boolean; moved: boolean }[];
    added += out.filter((o) => o.inserted).length;
    changed += out.filter((o) => !o.inserted && o.moved).length;
  }
  return { added, changed };
}
