import { createFileRoute } from "@tanstack/react-router";
import { checkIpLimit, rateLimitedResponse } from "~/lib/rate-limit";
import { isBlockedIp } from "~/lib/request-ip";

/** GET ?t=token → the pins for one subscriber's private map (src/lib/private-map.server.ts). Never stored by a shared cache. */
async function get({ request }: { request: Request }) {
  if (isBlockedIp(request)) return Response.json({ ok: false }, { status: 403 });
  const ip = await checkIpLimit(request, "private_map_ip", 60, 3600);
  if (!ip.allowed) return rateLimitedResponse(ip);
  const token = (new URL(request.url).searchParams.get("t") ?? "").slice(0, 64);
  const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };
  try {
    const { loadMyMap } = await import("~/lib/private-map.server");
    return Response.json(await loadMyMap(token), { headers });
  } catch (e) {
    console.error("[private-list/map] failed", (e as Error).message);
    return Response.json({ ok: false, error: true }, { status: 503, headers });
  }
}

/** POST: read-only watchlist preview, uses the purchased link in the body (not a new URL parameter). */
async function post({ request }: { request: Request }) {
  const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" };
  if (isBlockedIp(request)) return Response.json({ ok: false }, { status: 403, headers });
  const ip = await checkIpLimit(request, "private_watchlist_preview_ip", 20, 3600);
  if (!ip.allowed) {
    const response = rateLimitedResponse(ip);
    for (const [name,value] of Object.entries(headers)) response.headers.set(name,value);
    return response;
  }
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return Response.json({ ok: false }, { status: 415, headers });
  const body = await request.json().catch(() => null) as { token?: unknown } | null;
  if (typeof body?.token !== "string" || !/^[a-f0-9]{48}$/.test(body.token)) return Response.json({ ok: false }, { status: 403, headers });
  try {
    const { loadWatchlistPreview } = await import("~/lib/watchlist-preview.server");
    const view = await loadWatchlistPreview(body.token);
    return Response.json(view, { status: view.ok ? 200 : 403, headers });
  } catch {
    // Do not log payment identifiers, secrets, addresses or upstream error bodies.
    console.error("[private-list/watchlist-preview] unavailable");
    return Response.json({ ok: false }, { status: 503, headers });
  }
}

export const Route = createFileRoute("/api/private-list/map")({ server: { handlers: { GET: get, POST: post } } });
