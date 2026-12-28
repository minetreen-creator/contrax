import { useEffect, useRef } from "react";
import { areaLabel, stageCount, type AreaSpot, type AreaStage } from "~/lib/area-map";

/**
 * The public map (owner 2026-12-28). Circles with counts only; the popup is built from text nodes, never
 * from HTML strings. Leaflet and its style sheet are loaded when the map is first drawn. `stage` picks the
 * number a circle shows, `focus` zooms to a set of circles (a state), `onPick` reports a tapped circle.
 */
const LEAFLET = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4";
type Layer = { addTo: (m: M) => Layer; bindPopup: (n: HTMLElement) => Layer; on: (e: string, f: () => void) => Layer; remove: () => void };
type M = { remove: () => void; fitBounds: (b: [[number, number], [number, number]], o: object) => void; setView: (c: [number, number], z: number) => void };
type L = { map: (el: HTMLElement, o: object) => M; tileLayer: (u: string, o: object) => { addTo: (m: M) => void }; circleMarker: (p: [number, number], o: object) => Layer };
const HOME: [number, number] = [38.5, -96];

export function AreaMapView({ spots, height = 520, stage = "all", focus, onPick }: { spots: AreaSpot[]; height?: number; stage?: AreaStage; focus?: AreaSpot[] | null; onPick?: (s: AreaSpot) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<M | null>(null);
  const layers = useRef<Layer[]>([]);
  const pick = useRef(onPick);
  pick.current = onPick;

  const drawSpots = () => {
    const Lf = (window as unknown as { L?: L }).L;
    if (!Lf || !map.current) return;
    for (const l of layers.current) l.remove();
    layers.current = [];
    for (const s of spots) {
      const n = stageCount(s, stage);
      // With a stage picked, a circle with nothing in that stage is left off; under "All" a small ZIP code keeps its faint dot.
      if (stage !== "all" && !n) continue;
      const pop = document.createElement("div");
      const p = document.createElement("p");
      p.textContent = stage === "all" ? areaLabel(s) : `${s.whole ? s.market : `ZIP code ${s.zip}, ${s.market}`}: ${n.toLocaleString("en-US")} ${stage === "early" ? "early plans" : "filed in the last 30 days"}`;
      const a = document.createElement("a");
      a.href = s.href;
      a.textContent = s.extra ? "See the All-Access plan" : `See the ${s.market} list`;
      pop.append(p, a);
      const color = s.whole ? "#2563eb" : "#f59e0b";
      const radius = s.whole ? Math.min(26, 8 + Math.sqrt(n) / 3) : n ? Math.min(22, 5 + Math.sqrt(n) * 2) : 4;
      layers.current.push(Lf.circleMarker([s.lat, s.lon], { radius, color, weight: 1, fillColor: color, fillOpacity: s.whole ? 0.5 : n ? 0.55 : 0.25 }).addTo(map.current).bindPopup(pop).on("click", () => pick.current?.(s)));
    }
  };

  useEffect(() => {
    if (!box.current || !spots.length) return;
    let gone = false;
    const start = () => {
      const Lf = (window as unknown as { L?: L }).L;
      if (gone || !Lf || !box.current || map.current) return;
      map.current = Lf.map(box.current, { center: HOME, zoom: 4, minZoom: 3, maxZoom: 12, scrollWheelZoom: false });
      Lf.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap contributors", maxZoom: 12 }).addTo(map.current);
      drawSpots();
    };
    if (!document.querySelector("link[data-leaflet]")) {
      const css = document.createElement("link");
      css.rel = "stylesheet"; css.href = `${LEAFLET}/leaflet.min.css`; css.setAttribute("data-leaflet", "1");
      document.head.appendChild(css);
    }
    if ((window as unknown as { L?: L }).L) start();
    else {
      const js = document.createElement("script");
      js.src = `${LEAFLET}/leaflet.min.js`; js.async = true; js.onload = start;
      document.head.appendChild(js);
    }
    return () => { gone = true; map.current?.remove(); map.current = null; layers.current = []; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spots]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { drawSpots(); }, [stage]);

  useEffect(() => {
    if (!map.current) return;
    if (!focus || !focus.length) { map.current.setView(HOME, 4); return; }
    const lats = focus.map((s) => s.lat), lons = focus.map((s) => s.lon);
    map.current.fitBounds([[Math.min(...lats), Math.min(...lons)], [Math.max(...lats), Math.max(...lons)]], { maxZoom: 10, padding: [40, 40] });
  }, [focus]);

  return <div ref={box} style={{ height }} className="w-full overflow-hidden rounded-2xl border border-slate-300 bg-slate-100" role="img" aria-label="Map of project counts by ZIP code" />;
}
