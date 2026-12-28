import { useMemo, useState } from "react";
import { AreaMapView } from "~/components/AreaMapView";
import { getAreaCards } from "~/lib/area-map-data";
import { AREA_MIN, AREA_STAGES, areaCardsHeading, areaStates, type AreaCard, type AreaSpot, type AreaStage } from "~/lib/area-map";
import { MARKET_LOCKED } from "~/lib/market-pages";

/**
 * The map with its controls (owner 2026-12-28, "all 3"): stage buttons, a state picker, and masked cards
 * for the circle a visitor taps. `dark` is the homepage's dark band; the full page is light.
 */
export function AreaExplorer({ spots, height, dark = false }: { spots: AreaSpot[]; height?: number; dark?: boolean }) {
  const [stage, setStage] = useState<AreaStage>("all");
  const [state, setState] = useState("");
  const [picked, setPicked] = useState<AreaSpot | null>(null);
  const [cards, setCards] = useState<AreaCard[] | null>(null);
  const states = useMemo(() => areaStates(spots), [spots]);
  const focus = useMemo(() => (state ? spots.filter((s) => s.state === state) : null), [spots, state]);
  const onPick = (s: AreaSpot) => {
    setPicked(s);
    setCards(null);
    if (!s.n || s.extra) { setCards([]); return; }
    getAreaCards({ data: { market: s.market, zip: s.zip } }).then(setCards).catch(() => setCards([]));
  };
  const text = dark ? "text-slate-200" : "text-slate-700";
  const off = dark ? "border-white/30 text-white hover:bg-white/10" : "border-slate-300 text-slate-800 hover:bg-slate-100";
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        {AREA_STAGES.map((b) => (
          <button key={b.id} type="button" aria-pressed={stage === b.id} onClick={() => setStage(b.id)} className={`rounded-full border px-4 py-2 text-sm font-bold ${stage === b.id ? "border-amber-400 bg-amber-400 text-slate-950" : off}`}>
            {b.label}
          </button>
        ))}
        <label className={`ml-auto flex items-center gap-2 text-sm font-bold ${text}`}>
          State
          <select value={state} onChange={(e) => setState(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900">
            <option value="">All states</option>
            {states.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
      </div>
      <div className="mt-3"><AreaMapView spots={spots} height={height} stage={stage} focus={focus} onPick={onPick} /></div>
      {picked ? (
        <div className={`mt-4 rounded-2xl border p-4 ${dark ? "border-white/20 bg-white/5" : "border-slate-200 bg-slate-50"}`} aria-live="polite">
          <h3 className={`text-lg font-extrabold ${dark ? "text-white" : "text-[#0a1f44]"}`}>{areaCardsHeading(picked)}</h3>
          {cards === null ? <p className={`mt-2 text-sm ${text}`}>Reading the list…</p> : !cards.length ? (
            <p className={`mt-2 text-sm ${text}`}>{picked.extra ? "" : picked.n ? "No project cards to show for this area right now." : `This ZIP code has fewer than ${AREA_MIN} projects, so nothing is shown for it.`} <a href={picked.href} className="font-bold underline">{picked.extra ? "This place is on the All-Access plan. See the plans" : `See the ${picked.market} list`}</a></p>
          ) : (
            <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {cards.map((c) => (
                <li key={`${c.what}-${c.when}`} className="rounded-xl border border-slate-200 bg-white p-4 text-left">
                  <p className="font-bold text-slate-900">{c.path ? <a href={c.path} className="hover:text-blue-700 hover:underline">{c.what}</a> : c.what}</p>
                  <p className="mt-1 text-sm text-slate-600">{c.where} · {c.when}</p>
                  <p className="mt-2 text-xs text-slate-500">Address, owner and contractor: <span className="rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">{MARKET_LOCKED}</span></p>
                </li>
              ))}
            </ul>
          )}
          {cards && cards.length ? <a href="/pricing#pass" className="mt-4 inline-block rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-extrabold text-slate-950">Get the {picked.market} list for 14 days: $19</a> : null}
        </div>
      ) : (
        <p className={`mt-3 text-sm ${text}`}>Tap a circle to see a few of the projects in it.</p>
      )}
    </div>
  );
}
