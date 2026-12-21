import { redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { PRIVATE_LIST_PATH } from "~/lib/private-list";

/**
 * Owner 2026-12-21 ("we need revenue", then "yes" to going through the old pages): government bids were
 * dropped on 2026-12-20, but several public pages still sold them to anyone who arrived from an old
 * link or a search result (Copilot, the scoring tool, Radar, the demo page, contracts ending). A
 * visitor with no account is sent to the private projects list. A signed-in member on an earlier plan
 * keeps the page until their paid time ends.
 */
const visitorHasAccount = createServerFn({ method: "GET" }).handler(async () => {
  const { getCurrentUser } = await import("~/lib/auth");
  return { signedIn: !!(await getCurrentUser()) };
});

export async function sendVisitorsToList(): Promise<void> {
  const { signedIn } = await visitorHasAccount();
  if (!signedIn) throw redirect({ href: PRIVATE_LIST_PATH, statusCode: 302 });
}

/**
 * The public pages that sold or showed government bids, by first path segment. The site had about
 * seventy of them; the sale itself was closed on 2026-12-20 (government-sales.ts) but the pages still
 * opened. Megaprojects, the private list, pricing, the comparison pages and the legal pages are not
 * here. PURE.
 */
export const RETIRED_GOV_SEGMENTS: ReadonlySet<string> = new Set([
  "8a-contracts", "agency", "app", "associations", "awards", "bid-pack", "bid-desk", "bid-scout", "bidding", "bids-in", "checklists",
  "coming-soon", "company", "competitor-xray", "competitors", "consultants", "contracts-by-industry", "contracts-ending",
  "contracts-hvac-mechanical", "contracts-in", "co-op-contracts", "copilot", "demo", "evaluate", "example-brief", "federal-award",
  "federal-construction-by-state", "federal-construction-winners", "find-subcontractors", "forecasts", "gap-map", "get-registered",
  "grants", "guide", "healthcare-contracting", "hubzone-contracts", "industry-days", "leads", "local-bids", "map", "markets",
  "open-bids", "opportunities", "pathway", "prime-finder", "radar", "recompetes", "resellers", "roadmap", "sample-report", "score",
  "sdvosb-contracts", "services", "set-aside-contracts", "small-business-contracts", "state-grants", "sub-finder", "subcontracts",
  "subcontracts-in", "subs-wanted", "tampa-contractors", "teams", "trades", "try-demo", "wosb-contracts",
]);
export function isRetiredGovPath(pathname: string): boolean {
  return RETIRED_GOV_SEGMENTS.has((pathname.split("/")[1] ?? "").toLowerCase());
}
