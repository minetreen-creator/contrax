import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";
import { AreaExplorer } from "~/components/AreaExplorer";
import { getAreaMap } from "~/lib/area-map-data";
import { AREA_MAP_NOTE, AREA_MAP_PATH, AREA_MAP_TITLE, AREA_MIN, areaCoverageLine } from "~/lib/area-map";
import { MARKET_PAGES } from "~/lib/market-pages";

/**
 * /project-map: the public map (owner 2026-12-28). Circles by ZIP code with counts; no address, no
 * name, no pin on a building. The exact map is for subscribers and is a separate build.
 */
export const Route = createFileRoute("/project-map")({
  loader: () => getAreaMap(),
  headers: () => ({ "cache-control": "public, max-age=0, s-maxage=21600, stale-while-revalidate=86400" }),
  head: () => ({
    meta: [
      { title: AREA_MAP_TITLE },
      { name: "description", content: "See where private commercial construction is being planned and permitted, by ZIP code, in the markets Contrax reads every day." },
    ],
    links: [{ rel: "canonical", href: `https://www.contrax.company${AREA_MAP_PATH}` }],
  }),
  component: ProjectMap,
});

function ProjectMap() {
  const data = Route.useLoaderData();

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="text-3xl font-extrabold text-[#0a1f44] sm:text-4xl">Where private construction is coming, by ZIP code</h1>
        <p className="mt-3 max-w-3xl text-slate-700">Contrax reads permit filings, site plans and rezonings every day. This map shows how many private projects on the list sit in each ZIP code.</p>
        {data.spots.length ? (
          <>
            <p className="mt-2 text-sm text-slate-600">{areaCoverageLine(data, MARKET_PAGES.length)}</p>
            <div className="mt-5"><AreaExplorer spots={data.spots} /></div>
            <p className="mt-3 text-sm text-slate-600">{AREA_MAP_NOTE} A ZIP code with fewer than {AREA_MIN} projects shows no number.</p>
          </>
        ) : (
          <p className="mt-5 rounded-xl border border-slate-300 p-4 text-slate-700">The map could not be drawn right now. The markets are listed on the Private Projects page.</p>
        )}
        <div className="mt-6 rounded-2xl border border-amber-300 bg-amber-50 p-5">
          <p className="text-lg font-bold text-[#0a1f44]">Want the addresses, owners and contractors?</p>
          <p className="mt-1 text-slate-800">One city for 14 days is $19. One payment, no renewal. The list arrives by email within minutes.</p>
          <a href="/pricing" className="mt-3 inline-block rounded-lg bg-amber-400 px-5 py-2.5 font-bold text-slate-950">Get the 14-Day Pass</a>
        </div>
        {data.cities.length ? (
          <section className="mt-8">
            <h2 className="text-xl font-bold text-[#0a1f44]">Markets on this map</h2>
            <ul className="mt-3 grid gap-x-8 gap-y-1 text-slate-800 sm:grid-cols-2 lg:grid-cols-3">
              {data.cities.map((c) => (
                <li key={c.market} className="flex justify-between gap-3 border-t border-slate-200 py-1.5">
                  <a className="underline" href={c.href}>{c.market}</a>
                  <span className="text-sm text-slate-600">{c.projects.toLocaleString("en-US")} projects · {c.zips ? `${c.zips} ZIP codes` : "whole market"}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </main>
    </div>
  );
}
