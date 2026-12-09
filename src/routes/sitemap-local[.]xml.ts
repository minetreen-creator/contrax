import { createFileRoute } from "@tanstack/react-router";
import { RESOLVED_AGENCIES, LOCAL_PLACES, agencyHref, placeHref } from "~/lib/local-agencies";
import { buildLocalSitemapXml } from "~/lib/local-sitemap";
import { NATIONWIDE_SLUG, OPEN_BIDS_STATES, openBidsHref } from "~/lib/open-bids-list";
import { MEGA_PROJECTS, megaProjectHref } from "~/lib/mega-projects";

/**
 * /sitemap-local.xml — the city/county and agency pages that have at least one
 * open bid right now (empty pages are noindex, so they stay out). Cached at the
 * edge for an hour; a database error returns 503 so crawlers retry.
 */
async function handler() {
  try {
    const { openCountsByAgency } = await import("~/lib/local-landing");
    const counts = await openCountsByAgency(RESOLVED_AGENCIES);
    const paths = [
      "/local-bids",
      // The full list of open bids per state (owner 2026-11-17): the pages that link to every bid page.
      ...OPEN_BIDS_STATES.map((s) => openBidsHref(s.slug)),
      openBidsHref(NATIONWIDE_SLUG),
      ...LOCAL_PLACES.filter((p) => p.agencies.some((a) => (counts[a.slug] ?? 0) > 0)).map(placeHref),
      ...RESOLVED_AGENCIES.filter((a) => (counts[a.slug] ?? 0) > 0).map(agencyHref),
      // The Subs Wanted board and one page per state with enough open listings (src/lib/subs-board-seo.ts).
      "/subs-wanted",
      ...(await (async () => {
        const { subWorkStateCounts } = await import("~/lib/subs-board.server");
        const { subsStateLinks } = await import("~/lib/subs-board-seo");
        return subsStateLinks(await subWorkStateCounts()).map((l) => l.href);
      })()),
      "/mega-projects",
      ...MEGA_PROJECTS.map(megaProjectHref),
      // Private megaprojects: the list, one page per state and per project (owner 2026-11-08).
      ...(await (await import("~/lib/megaprojects-pages")).megaprojectSitemapPaths()),
    ];
    return new Response(buildLocalSitemapXml(paths), {
      status: 200,
      headers: {
        "content-type": "application/xml; charset=utf-8",
        "cache-control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=600",
      },
    });
  } catch (e) {
    console.error("[sitemap-local] failed:", (e as Error).message);
    return new Response("Sitemap temporarily unavailable", { status: 503, headers: { "retry-after": "3600" } });
  }
}

export const Route = createFileRoute("/sitemap-local.xml")({ server: { handlers: { GET: handler } } });
