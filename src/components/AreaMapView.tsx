import { useEffect, useRef } from "react";
import { areaLabel, type AreaSpot } from "~/lib/area-map";

/**
 * The public ZIP code map (owner 2026-12-28). Circles with counts only; the popup is built from text
 * nodes, never from HTML strings. Leaflet and its style sheet are loaded when the map is first drawn.
 */
const LEAFLET = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4";
type M = { remove: () => void };
type L = { map: (el: HTMLElement, o: object) => M; tileLayer: (u: string, o: object) => { addTo: (m: M) => void }; circleMarker: (p: [number, number], o: object) => { addTo: (m: M) => { bindPopup: (n: HTMLElement) => void } } };

export function AreaMapView({ spots, height = 520 }: { spots: AreaSpot[]; height?: number }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!box.current || !spots.length) return;
    let map: M | null = null;
    let gone = false;
    const draw = () => {
      const Lf = (window as unknown as { L?: L }).L;
      if (gone || !Lf || !box.current) return;
      map = Lf.map(box.current, { center: [38.5, -96], zoom: 4, minZoom: 3, maxZoom: 12, scrollWheelZoom: false });
      Lf.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap contributors", maxZoom: 12 }).addTo(map);
      for (const s of spots) {
        const pop = document.createElement("div");
        const p = document.createElement("p");
        p.textContent = areaLabel(s);
        const a = document.createElement("a");
        a.href = s.href;
        a.textContent = `See the ${s.market} list`;
        pop.append(p, a);
        Lf.circleMarker([s.lat, s.lon], { radius: s.whole ? Math.min(26, 8 + Math.sqrt(s.n) / 3) : s.n ? Math.min(22, 5 + Math.sqrt(s.n) * 2) : 4, color: s.whole ? "#2563eb" : "#f59e0b", weight: 1, fillColor: s.whole ? "#2563eb" : "#f59e0b", fillOpacity: s.whole ? 0.5 : s.n ? 0.55 : 0.25 }).addTo(map).bindPopup(pop);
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
  }, [spots]);
  return <div ref={box} style={{ height }} className="w-full overflow-hidden rounded-2xl border border-slate-300 bg-slate-100" role="img" aria-label="Map of project counts by ZIP code" />;
}
