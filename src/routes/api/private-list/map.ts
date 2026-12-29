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

export const Route = createFileRoute("/api/private-list/map")({ server: { handlers: { GET: get } } });
