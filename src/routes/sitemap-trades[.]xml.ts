import { createFileRoute } from "@tanstack/react-router";
import { tradeCitySitemapXml } from "~/lib/trade-city";

/** /sitemap-trades.xml: every trade-and-market page that exists (src/lib/trade-city.ts). Cached at the edge for six hours; a database error returns 503 so crawlers retry. */
async function handler() {
  try {
    const { loadTradeCity } = await import("~/lib/trade-city.server");
    return new Response(tradeCitySitemapXml((await loadTradeCity()).counts), {
      status: 200,
      headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=0, s-maxage=21600, stale-while-revalidate=3600" },
    });
  } catch (e) {
    console.error("[sitemap-trades] failed:", (e as Error).message);
    return new Response("Sitemap temporarily unavailable", { status: 503, headers: { "retry-after": "3600" } });
  }
}

export const Route = createFileRoute("/sitemap-trades.xml")({ server: { handlers: { GET: handler } } });
