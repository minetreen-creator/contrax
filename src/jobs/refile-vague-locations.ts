/**
 * One-time re-file of OPEN federal notices stored with the location "United States" (owner
 * 2026-12-11, "yes"): a Richmond restroom renovation was filed that way, so no Virginia search
 * showed it. Each one is given the place its title names, or the notice's own place of performance.
 *
 * Safeguards: only the location is written, and only on a row that still says "United States";
 * dates, open/closed and every other field are never touched. A notice that names no US state is
 * left as it is. Without `--apply` it only counts. Prints counts per state, never a bid.
 */
import { sql } from "~/db";
import { refiledLocation, samNoticeId, VAGUE_LOCATION } from "~/lib/vague-location-refile";
import { fetchOpportunityDetailFull, placeLocation } from "./sources/sam-gov";

async function main() {
  const apply = process.argv.includes("--apply");
  const db = sql();
  const rows = (await db`SELECT id, external_id, title FROM bids WHERE closed_at IS NULL AND due_date >= now() AND location = ${VAGUE_LOCATION}`) as any[];
  const moves: { id: number; to: string }[] = [];
  let noId = 0, noPlace = 0, failed = 0;
  const byState = new Map<string, number>();
  for (const r of rows) {
    let place: string | null = null;
    const noticeId = samNoticeId(r.external_id);
    if (noticeId) {
      try {
        place = placeLocation((await fetchOpportunityDetailFull(noticeId)).placeOfPerformance);
      } catch { failed++; }
      await new Promise((res) => setTimeout(res, 150));
    } else noId++;
    const to = refiledLocation(r.title, place);
    if (!to) { noPlace++; continue; }
    moves.push({ id: Number(r.id), to });
    const st = to.split(",").pop()!.trim();
    byState.set(st, (byState.get(st) ?? 0) + 1);
  }
  console.log(`REFILE| open=${rows.length} wouldMove=${moves.length} noNoticeId=${noId} namesNoState=${noPlace} lookupFailed=${failed} apply=${apply}`);
  console.log(`REFILE| by state: ${[...byState.entries()].sort((a, b) => b[1] - a[1]).map(([s, n]) => `${s} ${n}`).join(", ")}`);
  if (!apply) return;
  let done = 0;
  for (const m of moves) {
    // The stored location is checked again in the WHERE, so a row a sync re-filed meanwhile is left alone.
    const res = (await db`UPDATE bids SET location = ${m.to} WHERE id = ${m.id} AND location = ${VAGUE_LOCATION} AND closed_at IS NULL RETURNING id`) as any[];
    done += res.length;
  }
  console.log(`REFILE| moved=${done}`);
}
main().then(() => process.exit(0)).catch((e) => { console.error("REFILE| ERR", (e as Error).message.slice(0, 300)); process.exit(1); });
