/**
 * Sends the Private Projects List (src/lib/private-delivery.server.ts). Runs every day: a new
 * subscriber gets their first list on the next run, and on Mondays (New York time) everyone gets the
 * week's new projects. On other days the all-markets plan gets that morning's new projects. THE LOG IS PUBLIC: counts only, never an address or a project.
 */
import { sendDueLists, sendRenewalNotices } from "~/lib/private-delivery.server";
import { sendJobFollowups } from "~/lib/job-sample.server";
import { sendWatchAlerts } from "~/lib/project-watch.server";

async function main() {
  const now = new Date();
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long" }).format(now);
  const monday = weekday === "Monday" || (process.env.FORCE_WEEKLY ?? "") === "1";
  const r = await sendDueLists(now, monday);
  console.log(`private list: ${r.first} first lists, ${r.weekly} weekly lists and ${r.daily} daily emails sent; ${r.failed} not sent (${weekday})`);
  // Yearly subscribers hear two weeks before a renewal (owner 2026-12-20).
  const n = await sendRenewalNotices(now);
  console.log(`private list: ${n.sent} renewal notices sent; ${n.failed} not sent`);
  // The one follow-up to a 3-job sample, two days later (owner 2026-12-26). DRY_FOLLOWUP=1 counts who is due and sends nothing.
  const f = await sendJobFollowups({ dry: (process.env.DRY_FOLLOWUP ?? "") === "1" });
  console.log(`job sample follow-ups: ${f.due} due, ${f.sent} sent; ${f.failed} not sent`);
  // Watched projects that changed since their watcher last heard (owner 2026-12-28). Counts only.
  const w = await sendWatchAlerts(now);
  console.log(`watched projects: ${w.due} changed, ${w.sent} alerts sent, ${w.lapsed} skipped (watcher no longer on a plan for it); ${w.failed} not sent`);
  if (r.failed > 0 || n.failed > 0 || f.failed > 0 || w.failed > 0) process.exit(1);
}

main().then(() => process.exit(0)).catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
