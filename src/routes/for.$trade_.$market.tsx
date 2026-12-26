import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";
import { PassQuick } from "~/components/PassQuick";
import { JobSample } from "~/components/JobSample";
import { getTradeCity } from "~/lib/trade-city-data";
import { marketPath } from "~/lib/market-pages";
import { marketLabel } from "~/lib/private-list";
import { tradeFromSlug, tradePath } from "~/lib/trade-pages";
import { faqJsonLd } from "~/lib/market-faq";
import { TRADE_CITY_OTHERS_NOTE, TRADE_CITY_ROWS_NOTE, tradeCityDescription, tradeCityFaq, tradeCityHeading, tradeCityLead, tradeCityPath, tradeCityTitle, tradeCityTrade } from "~/lib/trade-city";
import { seoHead } from "~/lib/seo-landing";

/**
 * /for/{trade}/{market}: one trade in one market (trade-city.ts). Exists only where the market's
 * records name that work at least five times; anything else is a noindex pointer to the trade page.
 * Masked cards only: no names, addresses, phone numbers or permit wording.
 */
export const Route = createFileRoute("/for/$trade_/$market")({
  loader: ({ params }) => getTradeCity({ data: { trade: params.trade, market: params.market } }),
  headers: ({ loaderData }) => ({ "cache-control": loaderData ? "public, max-age=0, s-maxage=21600, stale-while-revalidate=86400" : "no-store" }),
  head: ({ loaderData, params }) => {
    const t = loaderData ? tradeCityTrade(loaderData.trade) : null;
    const head = seoHead({
      title: loaderData && t ? tradeCityTitle(t, loaderData.market) : "Private Construction Projects by Trade and City | Contrax",
      description: loaderData && t ? tradeCityDescription(t, loaderData.market, loaderData.matched, loaderData.total) : "Private commercial construction projects by trade and city, from public permit and planning records.",
      canonical: loaderData && t ? `https://www.contrax.company${tradeCityPath(t, loaderData.market)}` : `https://www.contrax.company/for/${params.trade}`,
    });
    if (!loaderData) head.meta = head.meta.map((m) => ("name" in m && m.name === "robots" ? { name: "robots", content: "noindex, follow" } : m));
    return head;
  },
  component: TradeCityPage,
});

function TradeCityPage() {
  const data = Route.useLoaderData();
  const params = Route.useParams();
  const t = data ? tradeCityTrade(data.trade) : null;
  if (!data || !t) {
    const known = tradeFromSlug(params.trade);
    return (
      <div className="min-h-screen bg-slate-50">
        <SiteHeader />
        <main className="mx-auto max-w-3xl px-4 py-16 text-center">
          <h1 className="text-2xl font-extrabold text-slate-900">We do not have a page for that trade in that market</h1>
          <p className="mt-3 text-slate-600">A page appears once a market's permit records name the work at least five times.</p>
          <a href={known ? tradePath(known) : "/for"} className="mt-6 inline-block rounded-xl bg-amber-500 px-6 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400">{known ? `See ${known.who.toLowerCase()} →` : "See every trade →"}</a>
        </main>
      </div>
    );
  }
  const faq = tradeCityFaq(t, data.market, data.matched, data.total);
  return (
    <div className="min-h-screen bg-white">
      <SiteHeader />
      <section className="bg-slate-950 px-4 py-14 text-white">
        <div className="mx-auto max-w-4xl">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-400">
            <a href={tradePath(t)} className="hover:text-amber-300">{t.who}</a> · <a href={marketPath(data.market)} className="hover:text-amber-300">{marketLabel(data.market)}</a>
          </p>
          <h1 className="mt-3 text-3xl font-extrabold leading-tight sm:text-4xl">{tradeCityHeading(t, data.market)}</h1>
          <p className="mt-4 max-w-2xl text-lg text-slate-200">{tradeCityLead(t, data.market, data.matched, data.total)}</p>
          <p className="mt-3 max-w-2xl text-slate-300">{t.lead}</p>
          <div className="mt-6 max-w-2xl"><PassQuick where={`trade_city_${t.slug}`} market={data.market} trade={t.tradeId} monthly dark /></div>
        </div>
      </section>

      <div className="mx-auto max-w-4xl px-4 py-10">
        <div className="mb-10"><JobSample market={data.market} trade={t.tradeId} where={`trade_city_${t.slug}`} /></div>
        {data.cards.length ? (
          <>
            <h2 className="text-xl font-bold text-slate-900">The newest {t.work} projects in {marketLabel(data.market)}</h2>
            <p className="mt-2 text-sm text-slate-600">{TRADE_CITY_ROWS_NOTE}</p>
            <ul className="mt-4 space-y-3">
              {data.cards.map((c) => (
                <li key={`${c.what}-${c.when}-${c.path ?? ""}`} className="rounded-2xl border border-slate-200 p-5">
                  <p className="font-bold text-slate-900">{c.path ? <a href={c.path} className="hover:text-blue-700 hover:underline">{c.what}</a> : c.what}</p>
                  <p className="mt-1 text-sm text-slate-600">{c.where} · {c.when}</p>
                  <p className="mt-2 text-sm text-slate-500">Work description, address and companies: <span className="rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">On the paid list</span></p>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        <p className="mt-6 text-sm text-slate-700">{TRADE_CITY_OTHERS_NOTE}</p>

        <h2 className="mt-10 text-xl font-bold text-slate-900">When to call</h2>
        <p className="mt-3 text-slate-700">{t.when}</p>
        <p className="mt-3 text-slate-700">{t.read}</p>

        <section aria-labelledby="tc-faq" className="mt-10">
          <h2 id="tc-faq" className="text-xl font-bold text-slate-900">Questions about {t.work} work in {marketLabel(data.market)}</h2>
          <dl className="mt-4 divide-y divide-slate-200 rounded-2xl border border-slate-200">
            {faq.map((f) => (
              <div key={f.q} className="px-5 py-4">
                <dt className="font-bold text-slate-900">{f.q}</dt>
                <dd className="mt-1 text-sm leading-relaxed text-slate-700">{f.a}</dd>
              </div>
            ))}
          </dl>
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd(faq)) }} />
        </section>

        {data.trades.length ? (
          <>
            <h2 className="mt-10 text-lg font-bold text-slate-900">Other trades in {marketLabel(data.market)}</h2>
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
              {data.trades.map((o) => { const ot = tradeCityTrade(o.slug); return ot ? <li key={o.slug}><a href={tradeCityPath(ot, data.market)} className="font-semibold text-blue-700 hover:text-blue-600">{ot.who} ({o.n.toLocaleString("en-US")})</a></li> : null; })}
            </ul>
          </>
        ) : null}
        {data.cities.length ? (
          <>
            <h2 className="mt-8 text-lg font-bold text-slate-900">{t.who} in other markets</h2>
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
              {data.cities.map((o) => <li key={o.market}><a href={tradeCityPath(t, o.market)} className="font-semibold text-blue-700 hover:text-blue-600">{o.market} ({o.n.toLocaleString("en-US")})</a></li>)}
            </ul>
          </>
        ) : null}
        <p className="mt-8 text-sm"><a href={marketPath(data.market)} className="font-bold text-blue-700 hover:text-blue-600">Every private project in {marketLabel(data.market)} →</a></p>
        <p className="mt-6 text-xs text-slate-500">These come from public records. Plans change, get delayed or get cancelled, and a listing is not a promise of work.</p>
      </div>
    </div>
  );
}
