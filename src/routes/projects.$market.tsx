import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";
import { getMarketPage } from "~/lib/market-pages-data";
import { MARKET_LOCKED, MARKET_PAGES, marketCta, marketDescription, marketHeading, marketPath, marketTitle } from "~/lib/market-pages";
import { seoHead } from "~/lib/seo-landing";

/**
 * /projects/{market}: one public, indexable page per market on the Private Projects List (owner
 * 2026-12-20). Live counts and a few described projects; names, addresses and phone numbers are
 * never on the page. An unknown market is noindex and points to the list.
 */
export const Route = createFileRoute("/projects/$market")({
  loader: ({ params }) => getMarketPage({ data: { slug: params.market } }),
  head: ({ loaderData }) => {
    const market = loaderData?.market ?? null;
    const head = seoHead({
      title: market ? marketTitle(market) : "Private Construction Projects by Market | Contrax",
      description: market ? marketDescription(market, loaderData?.counts.total ?? 0) : "Private construction projects from public permit and planning records, by market.",
      canonical: market ? `https://www.contrax.company${marketPath(market)}` : "https://www.contrax.company/private-projects",
    });
    if (!market) head.meta = head.meta.map((m) => ("name" in m && m.name === "robots" ? { name: "robots", content: "noindex, follow" } : m));
    return head;
  },
  component: MarketPage,
});

const num = (n: number) => n.toLocaleString("en-US");

function MarketPage() {
  const data = Route.useLoaderData();
  if (!data) {
    return (
      <div className="min-h-screen bg-slate-50">
        <SiteHeader />
        <main className="mx-auto max-w-3xl px-4 py-16 text-center">
          <h1 className="text-2xl font-extrabold text-slate-900">We do not have a page for that market yet</h1>
          <a href="/private-projects" className="mt-6 inline-block rounded-xl bg-amber-500 px-6 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400">See the Private Projects List →</a>
        </main>
      </div>
    );
  }
  const { market, counts, cards } = data;
  const named = [
    counts.contractor ? `${num(counts.contractor)} name the contractor` : "",
    counts.designer ? `${num(counts.designer)} name the architect or engineer` : "",
    counts.owner ? `${num(counts.owner)} name the owner` : "",
  ].filter(Boolean);
  const stats: { label: string; value: number }[] = [
    { label: `Private projects in ${market}`, value: counts.total },
    { label: "Early plans and rezonings", value: counts.early },
    { label: "Filed or issued permits", value: counts.filed },
    { label: "Filed in the last 30 days", value: counts.month },
  ].filter((s) => s.value > 0);
  return (
    <div className="min-h-screen bg-white">
      <SiteHeader />
      <section className="bg-slate-950 px-4 py-14 text-white">
        <div className="mx-auto max-w-4xl">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-400">Contrax Private Projects · {market}</p>
          <h1 className="mt-3 text-3xl font-extrabold leading-tight sm:text-4xl">{marketHeading(market)}</h1>
          <p className="mt-4 max-w-2xl text-slate-300">
            Offices, retail, restaurants, apartments, warehouses and medical buildings, read every day from public permit and planning records.
            Not government work. The full list comes by email every Monday.
          </p>
          <a href="/private-projects" className="mt-6 inline-block rounded-xl bg-amber-500 px-6 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400">
            {marketCta(market, counts.total)} →
          </a>
        </div>
      </section>

      {stats.length ? (
        <section className="mx-auto max-w-4xl px-4 py-10">
          <h2 className="text-xl font-bold text-slate-900">{market} right now</h2>
          <dl className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
            {stats.map((s) => (
              <div key={s.label} className="rounded-2xl border border-slate-200 p-4">
                <dd className="text-2xl font-extrabold text-[#0a1f44]">{num(s.value)}</dd>
                <dt className="mt-1 text-sm text-slate-600">{s.label}</dt>
              </div>
            ))}
          </dl>
          {named.length ? <p className="mt-4 text-sm text-slate-700">Of these, {named.join(", ")}. Those names and phone numbers are on the paid list, wherever the public record gives them.</p> : null}
        </section>
      ) : null}

      {cards.length ? (
        <section className="bg-slate-50 px-4 py-10">
          <div className="mx-auto max-w-4xl">
            <h2 className="text-xl font-bold text-slate-900">A few {market} projects on the list</h2>
            <ul className="mt-4 space-y-3">
              {cards.map((c) => (
                <li key={`${c.what}-${c.when}`} className="rounded-2xl border border-slate-200 bg-white p-5">
                  <p className="font-bold text-slate-900">{c.path ? <a href={c.path} className="hover:text-blue-700 hover:underline">{c.what}</a> : c.what}</p>
                  <p className="mt-1 text-sm text-slate-600">{c.where} · {c.when}</p>
                  <p className="mt-2 text-sm text-slate-500">Address, owner, contractor, architect and phone: <span className="rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">{MARKET_LOCKED}</span></p>
                </li>
              ))}
            </ul>
            <a href="/private-projects" className="mt-6 inline-block rounded-xl bg-[#0a1f44] px-6 py-3 text-sm font-bold text-white hover:bg-[#12306a]">
              {marketCta(market, counts.total)} →
            </a>
          </div>
        </section>
      ) : null}

      <section className="mx-auto max-w-4xl px-4 py-10">
        <h2 className="text-lg font-bold text-slate-900">Other markets</h2>
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
          {MARKET_PAGES.filter((p) => p.market !== market).map((p) => (
            <li key={p.slug}><a href={marketPath(p.market)} className="font-semibold text-blue-700 hover:text-blue-600">{p.market}</a></li>
          ))}
        </ul>
        <p className="mt-6 text-xs text-slate-500">These come from public records. Plans change, get delayed or get cancelled, and the list is not a promise of work.</p>
      </section>
    </div>
  );
}
