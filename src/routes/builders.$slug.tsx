import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";
import { PassQuick } from "~/components/PassQuick";
import { MarketWatchBar } from "~/components/MarketWatchBar";
import { getBuilderPage } from "~/lib/builder-pages-data";
import { BUILDER_LOCKED_LINE, BUILDER_SOURCE_LINE, builderDescription, builderPath, builderTitle, type Tally } from "~/lib/builder-pages";
import { marketPath } from "~/lib/market-pages";
import { marketLabel } from "~/lib/private-list";
import { seoHead } from "~/lib/seo-landing";

/**
 * /builders/{company}: what the public record shows one contractor has been filing (builder-pages.ts).
 * Counts only. No project, address, owner or phone is on the page.
 */
export const Route = createFileRoute("/builders/$slug")({
  loader: ({ params }) => getBuilderPage({ data: { slug: params.slug } }),
  headers: ({ loaderData }) => ({ "cache-control": loaderData ? "public, max-age=0, s-maxage=21600, stale-while-revalidate=86400" : "no-store" }),
  head: ({ loaderData }) => {
    const head = seoHead({
      title: loaderData ? builderTitle(loaderData.name) : "Active Commercial Contractors | Contrax",
      description: loaderData ? builderDescription(loaderData) : "Contractors named on private commercial permits, from public records.",
      canonical: `https://www.contrax.company${loaderData ? builderPath(loaderData.slug) : "/builders"}`,
    });
    if (!loaderData) head.meta = head.meta.map((m) => ("name" in m && m.name === "robots" ? { name: "robots", content: "noindex, follow" } : m));
    return head;
  },
  component: BuilderPageView,
});

function Bars({ title, rows }: { title: string; rows: Tally[] }) {
  if (!rows.length) return null;
  const max = Math.max(...rows.map((r) => r.n));
  return (
    <section className="mt-10">
      <h2 className="text-xl font-bold text-slate-900">{title}</h2>
      <ul className="mt-4 space-y-2">
        {rows.map((r) => (
          <li key={r.label} className="grid grid-cols-[minmax(0,14rem)_1fr_auto] items-center gap-3 text-sm">
            <span className="font-semibold text-slate-800">{r.label}</span>
            <span className="h-3 rounded bg-slate-100"><span className="block h-3 rounded bg-[#0a1f44]" style={{ width: `${Math.max(4, Math.round((r.n / max) * 100))}%` }} /></span>
            <span className="tabular-nums font-bold text-slate-900">{r.n}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function BuilderPageView() {
  const p = Route.useLoaderData();
  if (!p) {
    return (
      <div className="min-h-screen bg-white">
        <SiteHeader />
        <section className="mx-auto max-w-3xl px-4 py-20 text-center">
          <h1 className="text-3xl font-extrabold text-slate-900">No page for that company</h1>
          <p className="mt-3 text-slate-600">A contractor gets a page once it is named on three or more private commercial projects in twelve months.</p>
          <a href="/builders" className="mt-6 inline-block rounded-xl bg-amber-500 px-6 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400">See active contractors →</a>
        </section>
      </div>
    );
  }
  const stats = [
    { label: "Private commercial projects, last 12 months", value: String(p.projects) },
    { label: "Markets on the Contrax list", value: String(p.markets.length || 1) },
    { label: "Most recent filing", value: p.latest || "This year" },
  ];
  return (
    <div className="min-h-screen bg-white">
      <SiteHeader />
      <section className="bg-slate-950 px-4 py-14 text-white">
        <div className="mx-auto max-w-4xl">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-400"><a href="/builders" className="hover:text-amber-300">Active contractors</a> · from public permit records</p>
          <h1 className="mt-3 text-3xl font-extrabold leading-tight sm:text-4xl">{p.name}</h1>
          <p className="mt-4 max-w-2xl text-slate-300">
            {p.name} is named as the contractor on {p.projects} private commercial projects filed in the last 12 months
            {p.markets.length ? <> in {p.markets.slice(0, 4).map((m) => marketLabel(m.market)).join(", ")}</> : null}. {BUILDER_LOCKED_LINE}
          </p>
          <dl className="mt-8 grid gap-4 sm:grid-cols-3">
            {stats.map((s) => (
              <div key={s.label} className="rounded-2xl border border-white/20 p-4">
                <dd className="text-2xl font-extrabold">{s.value}</dd>
                <dt className="mt-1 text-sm text-slate-300">{s.label}</dt>
              </div>
            ))}
          </dl>
          <div className="mt-8 max-w-2xl"><PassQuick where="builder" market={p.topMarket ?? ""} monthly dark /></div>
        </div>
      </section>

      <div className="mx-auto max-w-4xl px-4 pb-12">
        {p.markets.length ? (
          <section className="mt-10">
            <h2 className="text-xl font-bold text-slate-900">Where {p.name} is filing</h2>
            <ul className="mt-4 flex flex-wrap gap-2 text-sm">
              {p.markets.map((m) => (
                <li key={m.market}><a href={marketPath(m.market)} className="inline-block rounded-full border border-slate-300 px-3 py-1 font-semibold text-blue-700 hover:bg-slate-50">{marketLabel(m.market)} · {m.projects}</a></li>
              ))}
            </ul>
            {p.towns.length ? <p className="mt-3 text-sm text-slate-600">Towns and neighborhoods on those records: {p.towns.join(", ")}.</p> : null}
          </section>
        ) : null}
        <Bars title="Kinds of work" rows={p.categories} />
        <Bars title="Project size, where the record gives a cost" rows={p.sizes} />
        <Bars title="Filings by month" rows={p.months} />
        <section className="mt-10 rounded-2xl border-2 border-amber-400 bg-amber-50 p-5">
          <h2 className="text-lg font-extrabold text-[#0a1f44]">Want the projects themselves?</h2>
          <p className="mt-2 text-sm text-slate-700">{BUILDER_LOCKED_LINE} {p.permits > 0 ? `${p.permits} of these are permits filed or issued` : ""}{p.permits > 0 && p.plans > 0 ? " and " : ""}{p.plans > 0 ? `${p.plans} are early plans` : ""}{p.permits > 0 || p.plans > 0 ? "." : ""}</p>
          <a href="/pricing?source=builder_page" className="mt-4 inline-block rounded-xl bg-[#0a1f44] px-5 py-3 text-sm font-extrabold text-white hover:bg-[#12306a]">See the plans →</a>
        </section>
        {p.topMarket ? <div className="mt-8"><MarketWatchBar market={p.topMarket} where="market_page" /></div> : null}
        <p className="mt-8 text-xs text-slate-500">{BUILDER_SOURCE_LINE}</p>
      </div>
    </div>
  );
}
