/** Sends stored addresses with no map point yet to the Census Bureau's public lookup and keeps the answers. Server only. */
import { sql } from "~/db";
import { ensurePrivateLeadsTable } from "./private-leads.server";
import { CENSUS_BATCH, GEOCODE_BATCH, addressParts, censusAnswer, censusLine } from "./geocode";

/** Places up to `limit` addresses. Every address asked about is marked, so a miss is not asked about again each day. */
export async function geocodePending(limit: number): Promise<{ asked: number; placed: number; skipped: number; failed: number }> {
  await ensurePrivateLeadsTable();
  const out = { asked: 0, placed: 0, skipped: 0, failed: 0 };
  const rows = (await sql()`
    SELECT source, ref, address, locality FROM private_leads
    WHERE lat IS NULL AND geocoded_at IS NULL AND address IS NOT NULL
    ORDER BY first_seen DESC LIMIT ${limit}`) as { source: string; ref: string; address: string; locality: string }[];
  const cant = rows.filter((r) => !addressParts(r.address, r.locality));
  if (cant.length) {
    await sql()`UPDATE private_leads p SET geocoded_at = NOW() FROM unnest(${cant.map((r) => r.source)}::text[], ${cant.map((r) => r.ref)}::text[]) AS u(source, ref) WHERE p.source = u.source AND p.ref = u.ref`;
    out.skipped = cant.length;
  }
  const can = rows.filter((r) => addressParts(r.address, r.locality));
  for (let i = 0; i < can.length; i += GEOCODE_BATCH) {
    const part = can.slice(i, i + GEOCODE_BATCH);
    const form = new FormData();
    form.set("addressFile", new Blob([part.map((r, n) => censusLine(n, addressParts(r.address, r.locality)!)).join("\n")], { type: "text/csv" }), "addresses.csv");
    form.set("benchmark", "Public_AR_Current");
    try {
      const res = await fetch(CENSUS_BATCH, { method: "POST", body: form, signal: AbortSignal.timeout(240000) });
      if (!res.ok) throw new Error(`lookup answered ${res.status}`);
      const got = censusAnswer(await res.text());
      const src: string[] = [], ref: string[] = [], lat: (number | null)[] = [], lon: (number | null)[] = [];
      part.forEach((r, n) => {
        if (!got.has(n)) return;
        const pt = got.get(n);
        src.push(r.source); ref.push(r.ref); lat.push(pt?.lat ?? null); lon.push(pt?.lon ?? null);
        if (pt) out.placed++;
      });
      out.asked += src.length;
      if (src.length) {
        await sql()`
          UPDATE private_leads p SET lat = u.lat, lon = u.lon, geocoded_at = NOW()
          FROM unnest(${src}::text[], ${ref}::text[], ${lat}::float8[], ${lon}::float8[]) AS u(source, ref, lat, lon)
          WHERE p.source = u.source AND p.ref = u.ref`;
      }
    } catch (e) {
      out.failed += part.length;
      console.warn(`  ! address lookup batch not placed this run: ${(e as Error).message}`);
    }
  }
  return out;
}

/** After the address reading learns a new form: lets every address with a house number and no point be asked about once more. */
export async function retryUnplaced(): Promise<number> {
  await ensurePrivateLeadsTable();
  const rows = (await sql()`UPDATE private_leads SET geocoded_at = NULL WHERE lat IS NULL AND geocoded_at IS NOT NULL AND address ~ '^[0-9]' RETURNING 1`) as unknown[];
  return rows.length;
}
