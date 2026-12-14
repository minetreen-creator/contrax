import { createFileRoute } from "@tanstack/react-router";
import { DAILY_EMAILS_REPO, OUTREACH_SEND_WORKFLOW, dispatchWorkflow, isAuthorizedCron } from "~/lib/cron-dispatch";

/**
 * GET /api/cron/outreach-send — called by Vercel Cron (see build-vercel.sh `crons`) at 14:07 UTC on
 * weekdays, 9:07 AM Eastern in winter (owner 2026-12-14: GitHub's own schedule for this workflow
 * ran 12 to 17 hours late for days, so approved outreach went out around 2 AM). Starts the Outreach
 * Send workflow, which asks the site to send the drafts that are waiting; the daily limit, the
 * do-not-contact list and unsubscribe links are unchanged. A late GitHub schedule run on top finds
 * nothing waiting, and sends nothing outside working hours. Auth: `Authorization: Bearer
 * $CRON_SECRET` only (fail-closed). Needs GH_DISPATCH_TOKEN (Actions read & write on this repo).
 */
async function handler({ request }: { request: Request }) {
  if (!isAuthorizedCron(request, process.env.CRON_SECRET)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const token = process.env.GH_DISPATCH_TOKEN;
  if (!token) {
    console.error("[cron/outreach-send] GH_DISPATCH_TOKEN is not set — cannot start the workflow");
    return Response.json({ error: "GH_DISPATCH_TOKEN not configured" }, { status: 500 });
  }
  const r = await dispatchWorkflow({ token, repo: DAILY_EMAILS_REPO, workflow: OUTREACH_SEND_WORKFLOW });
  if (!r.ok) {
    console.error(`[cron/outreach-send] dispatch failed (${r.status}): ${r.detail}`);
    return Response.json({ error: "dispatch failed", status: r.status }, { status: 502 });
  }
  console.log("[cron/outreach-send] Outreach Send workflow started");
  return Response.json({ started: true });
}

export const Route = createFileRoute("/api/cron/outreach-send")({
  server: { handlers: { GET: handler } },
});
