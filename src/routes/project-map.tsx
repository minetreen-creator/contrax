import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { SiteHeader } from "~/components/SiteHeader";
import { getAreaMap } from "~/lib/area-map-data";
import { AREA_MAP_NOTE, AREA_MAP_PATH, AREA_MAP_TITLE, AREA_MIN, areaCoverageLine, areaLabel, type AreaSpot } from "~/lib/area-map";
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

const LEAFLET = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4";
type L = { map: (el: HTMLElement, o: object) => M; tileLayer: (u: string, o: object) => { addTo: (m: M) => void }; circleMarker: (p: [number, number], o: object) => { addTo: (m: M) => { bindPopup: (n: HTMLElement) => void } } };
type M = { remove: () => void };

function ProjectMap() {
  const data = Route.useLoaderData();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!box.current || !data.spots.length) return;
    let map: M | null = null;
    let gone = false;
    const draw = () => {
      const Lf = (window as unknown as { L?: L }).L;
      if (gone || !Lf || !box.current) return;
      map = Lf.map(box.current, { center: [38.5, -96], zoom: 4, minZoom: 3, maxZoom: 12, scrollWheelZoom: false });
      Lf.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap contributors", maxZoom: 12 }).addTo(map);
      for (const s of data.spots as AreaSpot[]) {
        // The popup is built from text nodes, never from HTML strings.
        const pop = document.createElement("div");
        const p = document.createElement("p");
        p.textContent = areaLabel(s);
        const a = document.createElement("a");
        a.href = s.href;
        a.textContent = `See the ${s.market} list`;
        pop.append(p, a);
        Lf.circleMarker([s.lat, s.lon], { radius: s.n ? Math.min(22, 5 + Math.sqrt(s.n) * 2) : 4, color: "#f59e0b", weight: 1, fillColor: "#f59e0b", fillOpacity: s.n ? 0.55 : 0.25 }).addTo(map).bindPopup(pop);
      }
    };
    if (!document.querySelector("link[data-leaflet]")) {
      const css = document.createElement("link");
      css.rel = "stylesheet"; css.href = `${LEAFLET}/leaflet.min.css`; css.setAttribute("data-leaflet", "1");
      document.head.appendChild(css);
    }
    if ((window as unknown as { L?: L }).L) draw();
    else {
      const js = document.createElement("script");
      js.src = `${LEAFLET}/leaflet.min.js`; js.async = true; js.onload = draw;
      document.head.appendChild(js);
    }
    return () => { gone = true; map?.remove(); };
  }, [data]);

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="text-3xl font-extrabold text-[#0a1f44] sm:text-4xl">Where private construction is coming, by ZIP code</h1>
        <p className="mt-3 max-w-3xl text-slate-700">Contrax reads permit filings, site plans and rezonings every day. This map shows how many private projects on the list sit in each ZIP code.</p>
        {data.spots.length ? (
          <>
            <p className="mt-2 text-sm text-slate-600">{areaCoverageLine(data, MARKET_PAGES.length)}</p>
            <div ref={box} className="mt-5 h-[520px] w-full overflow-hidden rounded-2xl border border-slate-300 bg-slate-100" role="img" aria-label="Map of project counts by ZIP code" />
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
                  <span className="text-sm text-slate-600">{c.projects.toLocaleString("en-US")} projects · {c.zips} ZIP codes</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </main>
    </div>
  );
}
