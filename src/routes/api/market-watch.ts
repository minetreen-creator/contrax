import { createFileRoute } from "@tanstack/react-router";
import { checkEmailLimit, checkIpLimit, rateLimitedResponse } from "~/lib/rate-limit";
import { isBlockedIp } from "~/lib/request-ip";
import { marketWatchMarket } from "~/lib/market-watch";

/**
 * POST /api/market-watch { email, market, where } — the Monday Market Watch signup on city and project
 * pages (owner 2026-12-23). Saves the email, the market and the time. No email is sent now; the Monday
 * job sends that market's newest projects. Rate-limited; one-click unsubscribe in every email.
 */
async function handler({ request }: { request: Request }) {
  if (isBlockedIp(request)) return Response.json({ error: "Forbidden" }, { status: 403 });
  try {
    const body = ((await request.json().catch(() => null)) ?? {}) as { email?: unknown; market?: unknown; where?: unknown };
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const market = marketWatchMarket(body.market);
    if (!market || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return Response.json({ error: "Please enter a valid email address." }, { status: 400 });
    }
    const ip = await checkIpLimit(request, "market_watch_ip", 20, 3600);
    if (!ip.allowed) return rateLimitedResponse(ip);
    const em = await checkEmailLimit(email, "market_watch_email", 10, 3600);
    if (!em.allowed) return rateLimitedResponse(em);
    const { addMarketWatcher } = await import("~/lib/market-watch.server");
    const status = await addMarketWatcher(email, market, body.where === "project_page" ? "project_page" : "market_page");
    if (status !== "saved") return Response.json({ error: "Please enter a valid email address." }, { status: 400 });
    return Response.json({ success: true });
  } catch (error) {
    console.error("[api/market-watch] error:", (error as Error).message);
    return Response.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}

export const Route = createFileRoute("/api/market-watch")({
  server: { handlers: { POST: handler } },
});
