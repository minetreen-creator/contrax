/**
 * Plan-holder outreach: CLI entrypoint (`bun run plan-holder-outreach`), see
 * src/lib/plan-holder-outreach.ts. Reads the companies on Loudoun County's open plan holders lists
 * (already stored by the bid sync from the county's public PDFs) and queues one draft each. The
 * weekday sender (outreach-send) sends drafts at its next run. Counts by default; APPLY=1 queues.
 * It never queues on a Sunday, skips any address already emailed or on Do not contact, and prints
 * business names only, never an address.
 */
import { sql } from "~/db";
import { queuePlanHolder } from "~/lib/outreach.server";
import { PLAN_HOLDER_COUNTY, PLAN_HOLDER_MIN_LIST, PLAN_HOLDER_SOURCE, isSundayEastern, planHolderFloor } from "~/lib/plan-holder-outreach";
import { stateRadarMatches } from "~/lib/radar-candidates";
import { filterBidsToState, mapSeoBid } from "~/lib/seo-landing";
import { SEO_TRADE_BY_SLUG } from "~/lib/seo-trades";
import { primesFromDescription } from "~/lib/subs-board";

async function main() {
  const apply = process.env.APPLY === "1";
  const db = sql();
  const rows = (await db`SELECT description FROM bids WHERE source = ${PLAN_HOLDER_SOURCE} AND closed_at IS NULL`) as { description: string | null }[];
  const byEmail = new Map<string, string>();
  for (const r of rows) for (const p of primesFromDescription(r.description)) if (p.email) byEmail.set(p.email.toLowerCase(), p.name);

  const trade = SEO_TRADE_BY_SLUG.construction!;
  const split = await stateRadarMatches(sql, { trade: trade.radarTerm, state: "VA" });
  const count = filterBidsToState((split.local as never[]).map((r) => mapSeoBid(r)), "VA").length;
  const floor = planHolderFloor(count);
  console.log(`Plan holders: ${rows.length} open list(s), ${byEmail.size} companies with a published email. Virginia construction list: ${count} (email says "more than ${floor}").`);

  if (floor < PLAN_HOLDER_MIN_LIST) { console.log("The list is too short to email about. Nothing queued."); return; }
  if (!apply) { console.log("Count only. Run with APPLY=1 to queue."); return; }
  if (isSundayEastern(Date.now())) { console.log("It is Sunday in Eastern time. Nothing queued."); return; }

  let queued = 0, known = 0;
  for (const [email, business] of byEmail) {
    if (await queuePlanHolder({ email, business, county: PLAN_HOLDER_COUNTY, floor })) { queued += 1; console.log(`  queued: ${business}`); }
    else known += 1;
  }
  console.log(`Queued ${queued}; ${known} already emailed or on Do not contact.`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error("Plan-holder outreach failed:", String((e as Error)?.message ?? e));
    process.exit(1);
  });
