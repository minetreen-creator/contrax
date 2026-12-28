import { createFileRoute } from "@tanstack/react-router";
import { checkIpLimit, rateLimitedResponse } from "~/lib/rate-limit";
import { isBlockedIp } from "~/lib/request-ip";
import { privateBuyerEmail } from "~/lib/private-list";

/**
 * POST { market, key, email } → start watching one project (subscribers only; src/lib/project-watch.ts).
 * GET ?stop=token → stop one watch, from the link in an alert email.
 */
async function post({ request }: { request: Request }) {
  if (isBlockedIp(request)) return Response.json({ error: "Forbidden" }, { status: 403 });
  const ip = await checkIpLimit(request, "private_watch_ip", 20, 3600);
  if (!ip.allowed) return rateLimitedResponse(ip);
  const body = (await request.json().catch(() => ({}))) as { market?: unknown; key?: unknown; email?: unknown };
  const email = privateBuyerEmail(body?.email);
  if (!email) return Response.json({ result: "bad_email" }, { headers: { "Cache-Control": "no-store" } });
  try {
    const { addWatch } = await import("~/lib/project-watch.server");
    const result = await addWatch({ email, marketSlug: String(body?.market ?? "").toLowerCase().slice(0, 60), key: String(body?.key ?? "").toLowerCase().slice(0, 10) });
    return Response.json({ result }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[private-list/watch] failed", (e as Error).message);
    return Response.json({ result: "error" }, { status: 503 });
  }
}

async function get({ request }: { request: Request }) {
  const token = new URL(request.url).searchParams.get("stop") ?? "";
  let gone = false;
  try {
    const { stopWatch } = await import("~/lib/project-watch.server");
    gone = await stopWatch(token);
  } catch (e) {
    console.error("[private-list/watch] stop failed", (e as Error).message);
  }
  const line = gone ? "You are no longer watching that project." : "That watch was already stopped, or the link is not valid.";
  return new Response(`<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Contrax</title><body style="font-family:system-ui;max-width:32rem;margin:4rem auto;padding:0 1rem"><h1 style="font-size:1.4rem">${line}</h1><p><a href="/private-projects">Back to Contrax</a></p></body>`, { headers: { "content-type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

export const Route = createFileRoute("/api/private-list/watch")({ server: { handlers: { POST: post, GET: get } } });
