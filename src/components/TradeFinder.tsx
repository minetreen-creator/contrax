import { useEffect, useState } from "react";
import { PassQuick } from "~/components/PassQuick";
import { MARKET_LOCKED, MARKET_PAGES } from "~/lib/market-pages";
import { PRIVATE_TRADES } from "~/lib/private-list";
import { getTradeFinder } from "~/lib/trade-finder-data";
import { TRADE_FINDER_LIVE, TRADE_FINDER_PREVIEW, FINDER_BUTTON, FINDER_EVENT, FINDER_HEAD, FINDER_TILES, finderHeadline, finderSplit, finderThinLine, type FinderResult } from "~/lib/trade-finder";
import { trackEvent } from "~/lib/track";

/**
 * The trade finder (owner 2026-12-28, "yes"): two pickers, one button, the count for that market and
 * trade with direct and possible matches shown apart, three masked real projects with the reason each
 * fits, and the pass box with the market and trade already chosen. `market` fixes the market on a city page.
 * Each step is counted: the press, the answer, and (in the pass box) the trip to checkout.
 */
export function TradeFinder({ market: given = "", where = "home" }: { market?: string; where?: string }) {
  const fixed = MARKET_PAGES.find((p) => p.market === given) ?? null;
  const [slug, setSlug] = useState(fixed?.slug ?? "");
  const [trade, setTrade] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [res, setRes] = useState<FinderResult | null>(null);
  const go = async () => {
    if (!slug || !trade) { setNote(!slug ? "Pick your market first." : "Pick your trade first."); return; }
    setNote(""); setBusy(true); setRes(null);
    trackEvent(FINDER_EVENT, `show|${where}|${slug}|${trade}`);
    try {
      const out = await getTradeFinder({ data: { slug, trade } });
      if (!out) setNote("The list could not be read just now. Try again in a minute.");
      else { setRes(out); trackEvent(FINDER_EVENT, `result|${where}|${slug}|${trade}|${out.total}`); }
    } catch {
      setNote("The list could not be read just now. Try again in a minute.");
    } finally {
      setBusy(false);
    }
  };
  const pick = "mt-1 w-full rounded-xl border-2 border-slate-300 bg-white px-4 py-3 text-base font-semibold text-[#0a1f44]";
  const thin = res ? finderThinLine(res) : "";
  return (
    <section aria-labelledby={`trade-finder-${where}`} className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-5 text-[#0a1f44] sm:p-8">
      <h2 id={`trade-finder-${where}`} className="text-2xl font-extrabold tracking-tight sm:text-3xl">{FINDER_HEAD}</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        {fixed ? null : (
          <label className="block text-sm font-bold">Your market
            <select value={slug} onChange={(e) => { setSlug(e.target.value); setRes(null); }} className={pick}>
              <option value="">Choose a market…</option>
              {MARKET_PAGES.filter((p) => p.sources.length > 0).map((p) => <option key={p.slug} value={p.slug}>{p.market}</option>)}
            </select>
          </label>
        )}
        <label className="block text-sm font-bold">Your trade
          <select value={trade} onChange={(e) => { setTrade(e.target.value); setRes(null); }} className={pick}>
            <option value="">Choose a trade…</option>
            {PRIVATE_TRADES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <button type="button" onClick={go} disabled={busy} className="rounded-xl bg-[#0a1f44] px-7 py-3 text-base font-extrabold text-white hover:bg-[#12306a] disabled:opacity-60">{busy ? "Reading the list…" : FINDER_BUTTON}</button>
      </div>
      {note ? <p className="mt-3 text-sm font-semibold text-rose-700" role="alert">{note}</p> : null}
      {res ? (
        <div className="mt-6" aria-live="polite">
          <p className="text-2xl font-extrabold sm:text-3xl">{finderHeadline(res)}</p>
          {res.total > 0 ? <p className="mt-1 text-sm font-medium text-slate-700">{finderSplit(res)}</p> : null}
          {thin ? <p className="mt-3 rounded-xl border border-amber-300 bg-white p-3 text-sm font-semibold text-slate-800">{thin}</p> : null}
          {res.total > 0 ? (
            <dl className="mt-4 grid gap-3 sm:grid-cols-3">
              {FINDER_TILES.map((t) => (
                <div key={t.key} className="rounded-xl border border-amber-200 bg-white p-4">
                  <dt className="text-3xl font-extrabold">{res[t.key].toLocaleString("en-US")}</dt>
                  <dd className="mt-1 text-sm font-medium text-slate-700">{t.label}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          {res.cards.length ? (
            <ul className="mt-5 grid gap-3 lg:grid-cols-3">
              {res.cards.map((c) => (
                <li key={`${c.what}-${c.when}`} className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs font-extrabold uppercase tracking-wide text-[#3e5478]">{c.direct ? "Direct match" : "Possible match"}</p>
                  <p className="mt-1 font-bold text-slate-900">{c.path ? <a href={c.path} className="hover:text-blue-700 hover:underline">{c.what}</a> : c.what}</p>
                  <p className="mt-1 text-sm text-slate-600">{c.where} · {c.when}</p>
                  <p className="mt-2 text-sm text-slate-800"><span className="font-bold">Why it may fit:</span> {c.why}</p>
                  <p className="mt-2 text-xs text-slate-500">Address, owner and contractor: <span className="rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">{MARKET_LOCKED}</span></p>
                </li>
              ))}
            </ul>
          ) : null}
          {res.total > 0 ? (
            <div className="mt-6 max-w-2xl">
              <p className="mb-2 text-base font-extrabold">Get all {res.total.toLocaleString("en-US")}, sorted for {res.tradeName}, with the rest of the {res.market} list:</p>
              <PassQuick key={`${res.market}|${res.trade}`} where={`finder_${where}`} market={res.market} trade={res.trade} />
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/** True when the finder should be drawn: it is live, or the address carries the owner's preview word. Read after load. */
export function useTradeFinderOn(): boolean {
  const [on, setOn] = useState(TRADE_FINDER_LIVE);
  useEffect(() => {
    if (!TRADE_FINDER_LIVE && new URLSearchParams(window.location.search).get("preview") === TRADE_FINDER_PREVIEW) setOn(true);
  }, []);
  return on;
}
