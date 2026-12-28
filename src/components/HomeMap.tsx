import { useEffect, useRef, useState, type ReactNode } from "react";
import { AreaMapView } from "~/components/AreaMapView";
import { getAreaMap } from "~/lib/area-map-data";
import { AREA_MAP_NOTE, AREA_MAP_PATH, type AreaMap } from "~/lib/area-map";

/**
 * The project map on the homepage (owner 2026-12-28: "get rid of the ad and replace it with the jobs
 * map"; "not the insurance ad, the commercial video"). It has the commercial's place under the hero,
 * with the same pass button under it. The numbers are asked for when the section scrolls near the
 * screen. If they cannot be read the section draws nothing.
 */
export function HomeMap({ button }: { button?: ReactNode }) {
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
    <section aria-labelledby="home-map" className="bg-[#061230] px-5 py-12 text-white sm:px-8 sm:py-16">
      <div ref={mark} className="mx-auto max-w-5xl">
        <h2 id="home-map" className="text-center text-3xl font-extrabold tracking-tight sm:text-4xl">See where the work is</h2>
        <p className="mx-auto mt-3 max-w-3xl text-center text-base text-slate-200">
          {data ? `${data.projects.toLocaleString("en-US")} private projects in ${data.markets} markets are on this map. Tap a circle for the count in that ZIP code.` : "Private projects by ZIP code. Tap a circle for the count."}
        </p>
        <div className="mt-6">{data ? <AreaMapView spots={data.spots} height={460} /> : <div style={{ height: 460 }} className="w-full rounded-2xl border border-white/20 bg-slate-800" />}</div>
        <p className="mx-auto mt-3 max-w-3xl text-center text-xs text-slate-300">{AREA_MAP_NOTE} <a href={AREA_MAP_PATH} className="font-bold text-amber-300 underline">Open the full map</a></p>
        {button ? <div className="mt-6 flex justify-center">{button}</div> : null}
      </div>
    </section>
  );
}
