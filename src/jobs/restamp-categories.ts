/**
 * Re-file OPEN bids under today's category rules (owner 2026-12-06, "yes to all").
 *
 * Safeguards: only the category is written; open/closed, dates and every other field are never
 * touched. The category a bid had before is kept in `category_before_restamp` the first time it
 * moves. A source's own label is left alone (restampMove). Without `--apply` it only counts.
 * Prints counts, never a bid.
 */
import { sql } from "~/db";
import { restampMove } from "~/lib/category-restamp";

async function main() {
  const apply = process.argv.includes("--apply");
  const db = sql();
  const rows = (await db`SELECT id, source, category, title, description FROM bids WHERE closed_at IS NULL AND due_date >= now()`) as any[];
  const moves = new Map<string, number[]>();
  const tally = new Map<string, number>();
  for (const r of rows) {
    const next = restampMove(r.category, r.title, r.description);
    if (!next) continue;
    const key = `${r.category}\u0000${next}`;
    (moves.get(key) ?? moves.set(key, []).get(key)!).push(Number(r.id));
    const scope = /^sam/i.test(String(r.source)) ? "federal" : "state_local";
    tally.set(`${r.category}->${next} ${scope}`, (tally.get(`${r.category}->${next} ${scope}`) ?? 0) + 1);
  }
  const total = [...moves.values()].reduce((n, a) => n + a.length, 0);
  console.log(`RESTAMP| open=${rows.length} wouldMove=${total} apply=${apply}`);
  for (const [k, n] of [...tally.entries()].sort((a, b) => b[1] - a[1])) console.log(`RESTAMP| ${k}: ${n}`);
  if (!apply) return;
  await db`ALTER TABLE bids ADD COLUMN IF NOT EXISTS category_before_restamp text`;
  let done = 0;
  for (const [key, ids] of moves) {
    const [old, next] = key.split("\u0000");
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      // The stored category is checked again in the WHERE, so a bid a sync re-filed meanwhile is left alone.
      const res = (await db`
        UPDATE bids SET category_before_restamp = COALESCE(category_before_restamp, category), category = ${next}
        WHERE id = ANY(${chunk}::bigint[]) AND category = ${old} AND closed_at IS NULL
        RETURNING id`) as any[];
      done += res.length;
    }
  }
  console.log(`RESTAMP| moved=${done}`);
}
main().then(() => process.exit(0)).catch((e) => { console.error("RESTAMP| ERR", (e as Error).message.slice(0, 300)); process.exit(1); });
