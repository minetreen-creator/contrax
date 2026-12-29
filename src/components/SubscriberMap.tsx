import { useEffect, useMemo, useRef, useState } from "react";
import { MY_MAP_GONE, myMapLine, type MapPin, type MyMap } from "~/lib/geocode";

/**
 * The subscriber's own map (2026-12-28): a pin at each project's address, with the full record in the
 * popup. Opened only through the private link in the list email. Popups are built from text nodes.
 */
const LEAFLET = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4";
type Layer = { addTo: (m: M) => Layer; bindPopup: (n: HTMLElement) => Layer; remove: () => void };
type M = { remove: () => void; fitBounds: (b: [[number, number], [number, number]], o: object) => void };
type L = { map: (el: HTMLElement, o: object) => M; tileLayer: (u: string, o: object) => { addTo: (m: M) => void }; circleMarker: (p: [number, number], o: object) => Layer; canvas: () => object };
type Stage = "all" | "early" | "permit";

const money = (n: number | null) => (n ? `About $${n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(/\.0$/, "")} million` : n.toLocaleString("en-US")}` : null);

function popup(p: MapPin): HTMLElement {
  const box = document.createElement("div");
  const add = (text: string | null, bold = false) => {
    if (!text) return;
    const el = document.createElement("p");
    el.style.margin = "0 0 4px";
    if (bold) el.style.fontWeight = "700";
    el.textContent = text;
    box.append(el);
  };
  add(p.title, true);
  add(p.street ?? p.place);
  add([money(p.value), p.sqft ? `${p.sqft.toLocaleString("en-US")} sq ft` : null].filter(Boolean).join(" · ") || null);
  add([p.early ? "Early plan" : "Permit", p.status, p.day].filter(Boolean).join(" · "));
  add(p.builder ? `Contractor: ${p.builder}${p.builderPhone ? `, ${p.builderPhone}` : ""}` : null);
  add(p.holder ? `Owner: ${p.holder}` : null);
  add(p.designer ? `Architect or engineer: ${p.designer}` : null);
  return box;
}

export function SubscriberMap() {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<M | null>(null);
  const layers = useRef<Layer[]>([]);
  const [data, setData] = useState<MyMap | null>(null);
  const [failed, setFailed] = useState(false);
  const [stage, setStage] = useState<Stage>("all");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("t") ?? "";
    fetch(`/api/private-list/map?t=${encodeURIComponent(t)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d: MyMap) => setData(d))
      .catch(() => setFailed(true));
  }, []);

  const pins = useMemo(() => (data?.pins ?? []).filter((p) => stage === "all" || (stage === "early") === p.early), [data, stage]);

  useEffect(() => {
    if (!data?.ok || !box.current) return;
    let gone = false;
    const start = () => {
      const Lf = (window as unknown as { L?: L }).L;
      if (gone || !Lf || !box.current || map.current) return;
      map.current = Lf.map(box.current, { center: [38.5, -96], zoom: 4, minZoom: 3, maxZoom: 18, preferCanvas: true });
      Lf.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap contributors", maxZoom: 19 }).addTo(map.current);
      const all = data.pins ?? [];
      if (all.length) {
        const lats = all.map((p) => p.lat), lons = all.map((p) => p.lon);
        map.current.fitBounds([[Math.min(...lats), Math.min(...lons)], [Math.max(...lats), Math.max(...lons)]], { maxZoom: 14, padding: [30, 30] });
      }
      setReady(true);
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
    return () => { gone = true; map.current?.remove(); map.current = null; layers.current = []; setReady(false); };
  }, [data]);

  useEffect(() => {
    const Lf = (window as unknown as { L?: L }).L;
    if (!ready || !Lf || !map.current) return;
    for (const l of layers.current) l.remove();
    layers.current = pins.map((p) => {
      const color = p.early ? "#f59e0b" : "#2563eb";
      return Lf.circleMarker([p.lat, p.lon], { radius: 7, color: "#0a1f44", weight: 1, fillColor: color, fillOpacity: 0.85 }).addTo(map.current!).bindPopup(popup(p));
    });
  }, [pins, ready]);

  if (failed) return <p className="rounded-xl border border-slate-300 p-4 text-slate-700">The map could not be loaded right now. Please try the link again in a few minutes.</p>;
  if (!data) return <p className="text-slate-600">Loading your map...</p>;
  if (!data.ok) {
    return (
      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5">
        <p className="text-lg font-bold text-[#0a1f44]">{MY_MAP_GONE}</p>
        <a href="/pricing" className="mt-3 inline-block rounded-lg bg-amber-400 px-5 py-2.5 font-bold text-slate-950">See the plans</a>
      </div>
    );
  }
  const tab = (id: Stage, label: string) => (
    <button type="button" onClick={() => setStage(id)} aria-pressed={stage === id} className={`rounded-lg border px-3 py-1.5 text-sm font-semibold ${stage === id ? "border-[#0a1f44] bg-[#0a1f44] text-white" : "border-slate-300 bg-white text-slate-800"}`}>{label}</button>
  );
  return (
    <div>
      <p className="text-slate-700">Your plan: {data.plan} ({data.markets}).</p>
      <p className="mt-1 text-sm text-slate-600">{myMapLine(data.pins?.length ?? 0, data.total ?? 0)}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {tab("all", "All projects")}
        {tab("early", "Early plans")}
        {tab("permit", "Permits")}
        <span className="text-sm text-slate-600">{pins.length.toLocaleString("en-US")} shown. Orange is an early plan; blue is a permit.</span>
      </div>
      <div ref={box} style={{ height: 620 }} className="mt-3 w-full overflow-hidden rounded-2xl border border-slate-300 bg-slate-100" role="img" aria-label="Map of the projects on your list" />
      <p className="mt-3 text-sm text-slate-600">Tap a pin for the address, the value and the companies named on the record. This link is yours: anyone who has it can open your map, so keep it to your own team.</p>
    </div>
  );
}
