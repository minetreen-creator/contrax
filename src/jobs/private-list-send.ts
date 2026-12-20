/**
 * Sends the Private Projects List (src/lib/private-delivery.server.ts). Runs every day: a new
 * subscriber gets their first list on the next run, and on Mondays (New York time) everyone gets the
 * week's new projects. On other days the all-markets plan gets that morning's new projects. THE LOG IS PUBLIC: counts only, never an address or a project.
 */
import { sendDueLists } from "~/lib/private-delivery.server";

async function main() {
  const now = new Date();
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long" }).format(now);
  const monday = weekday === "Monday" || (process.env.FORCE_WEEKLY ?? "") === "1";
  const r = await sendDueLists(now, monday);
  console.log(`private list: ${r.first} first lists, ${r.weekly} weekly lists and ${r.daily} daily emails sent; ${r.failed} not sent (${weekday})`);
  if (r.failed > 0) process.exit(1);
}

main().then(() => process.exit(0)).catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
