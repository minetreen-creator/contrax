import { useEffect, useState } from "react";
import { getMarketPreview } from "~/lib/market-preview-data";
import { MARKET_PREVIEW_HEADING, MARKET_PREVIEW_TILES, type MarketPreviewData } from "~/lib/market-preview";
import { PRIVATE_LIST_PATH } from "~/lib/private-list";
import { trackEvent } from "~/lib/track";

/** The live counts, read once after the page is shown; null until they arrive or if the read fails. */
export function useMarketPreview(): MarketPreviewData | null {
  const [data, setData] = useState<MarketPreviewData | null>(null);
  useEffect(() => {
    let on = true;
    getMarketPreview().then((d) => { if (on && d.markets.length > 0) setData(d); }).catch(() => {});
    return () => { on = false; };
  }, []);
  return data;
}

/** Pick a city, see that city's own numbers. Shows nothing until the live counts have arrived. */
export function MarketPreview({ data }: { data: MarketPreviewData | null }) {
  const [slug, setSlug] = useState("");
  if (!data) return null;
  const picked = data.markets.find((m) => m.slug === slug) ?? null;
  return (
    <section aria-labelledby="market-preview-title" className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-5 text-[#0a1f44] sm:p-8">
      <h2 id="market-preview-title" className="text-2xl font-extrabold tracking-tight sm:text-3xl">{MARKET_PREVIEW_HEADING}</h2>
      <label htmlFor="market-preview-pick" className="mt-4 block text-sm font-bold">Pick your market</label>
      <select
        id="market-preview-pick"
        value={slug}
        onChange={(e) => { setSlug(e.target.value); if (e.target.value) trackEvent("market_preview", e.target.value); }}
        className="mt-1 w-full max-w-sm rounded-xl border-2 border-slate-300 bg-white px-4 py-3 text-base font-semibold text-[#0a1f44]"
      >
        <option value="">Choose a market…</option>
        {data.markets.map((m) => <option key={m.slug} value={m.slug}>{m.market}</option>)}
      </select>
      {picked ? (
        <div className="mt-5">
          <p className="text-lg font-bold"><span className="text-3xl font-extrabold sm:text-4xl">{picked.total.toLocaleString("en-US")}</span> private commercial projects on the {picked.market} list today</p>
          <dl className="mt-4 grid gap-3 sm:grid-cols-3">
            {MARKET_PREVIEW_TILES.map((t) => (
              <div key={t.key} className="rounded-xl border border-amber-200 bg-white p-4">
                <dt className="text-3xl font-extrabold">{picked[t.key].toLocaleString("en-US")}</dt>
                <dd className="mt-1 text-sm font-medium text-slate-700">{t.label}</dd>
              </div>
            ))}
          </dl>
          <a
            href={`${PRIVATE_LIST_PATH}?source=market_preview`}
            onClick={() => trackEvent("market_preview_click", picked.slug)}
            className="mt-5 inline-block rounded-xl bg-amber-400 px-6 py-3 text-base font-extrabold text-[#0a1f44] hover:bg-amber-300"
          >
            Get the {picked.market} list →
          </a>
        </div>
      ) : null}
    </section>
  );
}

/** The picker with its own read, for pages that do not already hold the counts. */
export function MarketPreviewLive() {
  return <MarketPreview data={useMarketPreview()} />;
}
