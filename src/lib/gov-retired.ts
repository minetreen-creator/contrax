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
