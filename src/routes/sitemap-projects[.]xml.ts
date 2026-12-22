import { createFileRoute } from "@tanstack/react-router";
import { projectSitemapXml } from "~/lib/project-pages";

/**
 * /sitemap-projects.xml: every project page (src/lib/project-pages.ts), newest first, built from the
 * stored projects so it is never out of date. Cached at the edge for six hours; a database error
 * returns 503 so crawlers retry.
 */
async function handler() {
  try {
    const { projectSitemapPaths } = await import("~/lib/project-pages.server");
    return new Response(projectSitemapXml(await projectSitemapPaths()), {
      status: 200,
      headers: {
        "content-type": "application/xml; charset=utf-8",
        "cache-control": "public, max-age=0, s-maxage=21600, stale-while-revalidate=3600",
      },
    });
  } catch (e) {
    console.error("[sitemap-projects] failed:", (e as Error).message);
    return new Response("Sitemap temporarily unavailable", { status: 503, headers: { "retry-after": "3600" } });
  }
}

export const Route = createFileRoute("/sitemap-projects.xml")({ server: { handlers: { GET: handler } } });
