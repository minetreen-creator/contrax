import { useEffect, useRef, useState } from "react";
import { AreaMapView } from "~/components/AreaMapView";
import { getAreaMap } from "~/lib/area-map-data";
import { AREA_MAP_NOTE, AREA_MAP_PATH, type AreaMap } from "~/lib/area-map";

/**
 * The project map on the homepage (owner 2026-12-28: "put the map on the section where the ad is on
 * the homepage"). It replaces the insurance row there ("get rid of the ad and replace it with the jobs map"). The numbers are
 * asked for only when the section scrolls near the screen, so the top of the page loads as before.
 * If the numbers cannot be read the section draws nothing.
 */
export function HomeMap() {
  const [data, setData] = useState<AreaMap | null>(null);
  const [asked, setAsked] = useState(false);
  const mark = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (asked || !mark.current) return;
    const go = () => { setAsked(true); getAreaMap().then(setData).catch(() => undefined); };
    if (typeof IntersectionObserver === "undefined") { go(); return; }
    const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { io.disconnect(); go(); } }, { rootMargin: "600px" });
    io.observe(mark.current);
    return () => io.disconnect();
  }, [asked]);
  if (asked && data && !data.spots.length) return null;
  return (
    <section aria-labelledby="home-map" className="mx-auto max-w-7xl px-5 pb-10 sm:px-8">
      <div ref={mark} className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm sm:p-7">
        <p className="text-xs font-extrabold uppercase tracking-wide text-[#3e5478]">Where the work is</p>
        <h2 id="home-map" className="mt-2 text-2xl font-extrabold leading-tight tracking-tight text-[#0a1f44] sm:text-3xl">Private projects by ZIP code</h2>
        <p className="mt-2 max-w-3xl text-base text-[#3e5478]">
          {data ? `${data.projects.toLocaleString("en-US")} projects in ${data.markets} markets are on this map. Tap a circle for the count in that ZIP code.` : "Tap a circle for the count in that ZIP code."}
        </p>
        <div className="mt-4">{data ? <AreaMapView spots={data.spots} height={420} /> : <div style={{ height: 420 }} className="w-full rounded-2xl border border-slate-300 bg-slate-100" />}</div>
        <p className="mt-3 max-w-3xl text-xs text-[#3e5478]">{AREA_MAP_NOTE}</p>
        <a href={AREA_MAP_PATH} className="mt-3 inline-block text-sm font-bold text-blue-700 underline">Open the full map</a>
      </div>
    </section>
  );
}
