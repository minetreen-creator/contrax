import { createFileRoute } from "@tanstack/react-router";
import { isAuthorizedCron } from "~/lib/cron-dispatch";

/**
 * GET /api/cron/checkout-followup — every 3 hours from Vercel Cron (owner 2026-11-14, was hourly) (build-vercel.sh
 * `crons`). Emails people who left a plan checkout unpaid an hour or more ago
 * (src/lib/checkout-followup.server.ts). Auth: `Authorization: Bearer
 * $CRON_SECRET` only (fail-closed).
 */
async function handler({ request }: { request: Request }) {
  if (!isAuthorizedCron(request, process.env.CRON_SECRET)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  // Owner 2026-12-31 ("stop ... all follow up notes"): this job sends nothing until he says otherwise.
  if (FOLLOW_UP_NOTES_STOPPED) return Response.json({ stopped: true });
  // Private-list payment pages left unfinished with an email on them (owner 2026-12-31). Its own try, so a failure here never stops the older follow-ups.
  let privateList: unknown = null;
  try {
    const { sweepPrivateRecovery } = await import("~/lib/private-list.server");
    privateList = await sweepPrivateRecovery();
  } catch (err) {
    console.error("[cron/checkout-followup] private-list sweep failed:", err);
  }
  try {
    const { runCheckoutFollowups } = await import("~/lib/checkout-followup.server");
    return Response.json({ ...(await runCheckoutFollowups()), privateList });
  } catch (err) {
    console.error("[cron/checkout-followup] failed:", err);
    return Response.json({ error: "failed" }, { status: 500 });
  }
}

const FOLLOW_UP_NOTES_STOPPED = true;

export const Route = createFileRoute("/api/cron/checkout-followup")({
  server: { handlers: { GET: handler } },
});
