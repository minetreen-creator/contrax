/**
 * Sends the Monday Market Watch (src/lib/market-watch.server.ts): each signed-up address gets its
 * market's newest projects, described as the public page describes them. Set DRY=1 to count what
 * would go out without sending. THE LOG IS PUBLIC: counts only, never an address or a project.
 */
import { sendMarketWatch } from "~/lib/market-watch.server";

async function main() {
  const dry = (process.env.DRY ?? "") === "1";
  const r = await sendMarketWatch(new Date(), { dry });
  console.log(`market watch${dry ? " (dry run, nothing sent)" : ""}: ${r.sent} emails across ${r.markets} markets; ${r.quiet} markets had nothing new; ${r.skippedBuyers} paying customers skipped; ${r.failed} not sent`);
  if (r.failed > 0) process.exit(1);
}

main().then(() => process.exit(0)).catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
