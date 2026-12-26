import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";
import { JobSample } from "~/components/JobSample";
import { PassQuick } from "~/components/PassQuick";
import { getPrivateLiveCounts } from "~/lib/live-counts";
import { shownCounts } from "~/lib/private-samples";
import { PRIVATE_EARLY_COUNT, PRIVATE_NAMED_COUNT, PRIVATE_STARTING_COUNT, PRIVATE_TOTAL_COUNT, privateNumber } from "~/lib/private-list-sample";
import { MARKET_PAGES, marketPath } from "~/lib/market-pages";
import { TRADE_PAGES, tradeFromSlug, tradePath, tradeTitle, tradeDescription, tradeFaq } from "~/lib/trade-pages";
import { faqJsonLd } from "~/lib/market-faq";
import { getTradeCityPairs } from "~/lib/trade-city-data";
import { tradeCityPath } from "~/lib/trade-city";
import { GUIDES, guidePath } from "~/lib/guides";
import { seoHead } from "~/lib/seo-landing";

/**
 * /for/{trade}: the Private Projects List explained for one trade (trade-pages.ts). The same list and
 * prices as everywhere else. No names, addresses or phone numbers. An unknown trade is noindex.
 */
export const Route = createFileRoute("/for/$trade")({
  loader: async ({ params }) => ({ trade: tradeFromSlug(params.trade), counts: await getPrivateLiveCounts(), pairs: (await getTradeCityPairs()).filter((p) => p.trade === String(params.trade).toLowerCase()).sort((a, b) => b.n - a.n) }),
  headers: () => ({ "cache-control": "public, max-age=0, s-maxage=21600, stale-while-revalidate=86400" }),
  head: ({ loaderData }) => {
    const t = loaderData?.trade ?? null;
    const head = seoHead({
      title: t ? tradeTitle(t) : "Private Construction Projects by Trade | Contrax",
      description: t ? tradeDescription(t) : "Private commercial construction projects from public permit and planning records, explained for each trade.",
      canonical: t ? `https://www.contrax.company${tradePath(t)}` : "https://www.contrax.company/for",
    });
    if (!t) head.meta = head.meta.map((m) => ("name" in m && m.name === "robots" ? { name: "robots", content: "noindex, follow" } : m));
    return head;
  },
  component: TradePageView,
});

function TradePageView() {
  const { trade: t, counts, pairs } = Route.useLoaderData();
  if (!t) {
    return (
      <div className="min-h-screen bg-slate-50">
        <SiteHeader />
        <main className="mx-auto max-w-3xl px-4 py-16 text-center">
          <h1 className="text-2xl font-extrabold text-slate-900">We do not have a page for that trade yet</h1>
          <a href="/for" className="mt-6 inline-block rounded-xl bg-amber-500 px-6 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400">See every trade →</a>
        </main>
      </div>
    );
  }
  const shown = shownCounts(counts, { total: PRIVATE_TOTAL_COUNT, early: PRIVATE_EARLY_COUNT, starting: PRIVATE_STARTING_COUNT, named: PRIVATE_NAMED_COUNT });
  const faq = tradeFaq(t, shown.total);
  return (
    <div className="min-h-screen bg-white">
      <SiteHeader />
      <section className="bg-slate-950 px-4 py-14 text-white">
        <div className="mx-auto max-w-4xl">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-400"><a href="/for" className="hover:text-amber-300">Contrax Private Projects · By trade</a></p>
          <h1 className="mt-3 text-3xl font-extrabold leading-tight sm:text-4xl">Private commercial construction projects for {t.who.toLowerCase()}</h1>
          <p className="mt-4 max-w-2xl text-lg text-slate-300">{t.lead}</p>
          <p className="mt-3 max-w-2xl text-slate-300">
            {privateNumber(shown.total)} private projects in {MARKET_PAGES.length} markets, read every day from public permit and planning records. Not government work.
          </p>
          <div className="mt-6 max-w-2xl"><PassQuick where={`trade_${t.slug}`} trade={t.tradeId} dark /></div>
          <div className="mt-4 max-w-2xl"><JobSample trade={t.tradeId} where={`trade_${t.slug}`} /></div>
        </div>
      </section>

      <div className="mx-auto max-w-4xl px-4 py-10">
        <h2 className="text-xl font-bold text-slate-900">The projects that mean {t.work} work</h2>
        <ul className="mt-4 list-disc space-y-2 pl-6 text-slate-700">
          {t.jobs.map((j) => <li key={j}>{j}</li>)}
        </ul>

        <h2 className="mt-10 text-xl font-bold text-slate-900">When to call</h2>
        <p className="mt-3 text-slate-700">{t.when}</p>

        <h2 className="mt-10 text-xl font-bold text-slate-900">What to look at on each entry</h2>
        <p className="mt-3 text-slate-700">{t.read}</p>
        <p className="mt-3 text-slate-700">
          Every entry on the paid list carries the address, the type of work, the size and cost where the filing gives them, the status and the date.
          Where the public record names the contractor, owner, architect or engineer, the list does too, with a phone number where the record lists one.
        </p>

        {pairs.length ? (
          <>
            <h2 className="mt-10 text-xl font-bold text-slate-900">Where the permit records name {t.work} work</h2>
            <p className="mt-2 text-sm text-slate-600">The number is how many projects on that market's list name it right now.</p>
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
              {pairs.map((p) => (
                <li key={p.market}><a href={tradeCityPath(t, p.market)} className="font-semibold text-blue-700 hover:text-blue-600">{p.market} ({p.n.toLocaleString("en-US")})</a></li>
              ))}
            </ul>
          </>
        ) : null}

        <h2 className="mt-10 text-xl font-bold text-slate-900">Pick your market</h2>
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
          {MARKET_PAGES.map((p) => (
            <li key={p.slug}><a href={marketPath(p.market)} className="font-semibold text-blue-700 hover:text-blue-600">{p.market}</a></li>
          ))}
        </ul>

        <section aria-labelledby="trade-faq" className="mt-10">
          <h2 id="trade-faq" className="text-xl font-bold text-slate-900">Questions {t.who.toLowerCase()} ask</h2>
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

        <h2 className="mt-10 text-lg font-bold text-slate-900">Other trades</h2>
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
          {TRADE_PAGES.filter((o) => o.slug !== t.slug).map((o) => (
            <li key={o.slug}><a href={tradePath(o)} className="font-semibold text-blue-700 hover:text-blue-600">{o.who}</a></li>
          ))}
        </ul>
        <h2 className="mt-8 text-lg font-bold text-slate-900">How-to guides</h2>
        <ul className="mt-3 space-y-1 text-sm">
          {GUIDES.map((g) => (
            <li key={g.slug}><a href={guidePath(g)} className="font-semibold text-blue-700 hover:text-blue-600">{g.title}</a></li>
          ))}
        </ul>
        <p className="mt-8 text-xs text-slate-500">These come from public records. Plans change, get delayed or get cancelled, and a listing is not a promise of work.</p>
      </div>
    </div>
  );
}
