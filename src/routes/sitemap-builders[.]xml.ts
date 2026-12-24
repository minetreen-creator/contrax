import { createFileRoute } from "@tanstack/react-router";
import { builderSitemapXml } from "~/lib/builder-pages";

/** /sitemap-builders.xml: every contractor page (src/lib/builder-pages.ts). Cached at the edge for six hours; a database error returns 503 so crawlers retry. */
async function handler() {
  try {
    const { loadBuilders } = await import("~/lib/builder-pages.server");
    return new Response(builderSitemapXml((await loadBuilders()).map((b) => b.slug)), {
      status: 200,
      headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=0, s-maxage=21600, stale-while-revalidate=3600" },
    });
  } catch (e) {
    console.error("[sitemap-builders] failed:", (e as Error).message);
    return new Response("Sitemap temporarily unavailable", { status: 503, headers: { "retry-after": "3600" } });
  }
}

export const Route = createFileRoute("/sitemap-builders.xml")({ server: { handlers: { GET: handler } } });
