import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";
import { PassQuick } from "~/components/PassQuick";
import { getMarketPage } from "~/lib/market-pages-data";
import { MARKET_PAGES, marketPath } from "~/lib/market-pages";
import { marketLabel } from "~/lib/private-list";
import { faqJsonLd } from "~/lib/market-faq";
import { ES_DISCLAIMER, ES_ENGLISH_NOTE, ES_HOME, ES_INTRO, ES_LOCKED, ES_PRICING, ES_WHAT_YOU_GET, esMarketDescription, esMarketFaq, esMarketHeading, esMarketPath, esMarketTitle, esNamed, esStats } from "~/lib/es-pages";
import { seoHead } from "~/lib/seo-landing";

/** /es/proyectos/{market}: a market's page in Spanish (es-pages.ts). The same live counts as the English page; no names. */
export const Route = createFileRoute("/es/proyectos/$market")({
  loader: ({ params }) => getMarketPage({ data: { slug: params.market } }),
  headers: ({ loaderData }) => ({ "cache-control": loaderData ? "public, max-age=0, s-maxage=21600, stale-while-revalidate=86400" : "no-store" }),
  head: ({ loaderData }) => {
    const market = loaderData?.market ?? null;
    const head = seoHead({
      title: market ? esMarketTitle(market) : "Proyectos de construcción privados por mercado | Contrax",
      description: market ? esMarketDescription(market, loaderData?.counts.total ?? 0) : "Proyectos de construcción privados tomados de registros públicos de permisos y planificación.",
      canonical: market ? `https://www.contrax.company${esMarketPath(market)}` : `https://www.contrax.company${ES_HOME}`,
    });
    if (!market) head.meta = head.meta.map((m) => ("name" in m && m.name === "robots" ? { name: "robots", content: "noindex, follow" } : m));
    const links: { rel: string; href: string; hrefLang?: string }[] = [...head.links];
    if (market) links.push({ rel: "alternate", hrefLang: "es", href: `https://www.contrax.company${esMarketPath(market)}` }, { rel: "alternate", hrefLang: "en", href: `https://www.contrax.company${marketPath(market)}` });
    return { ...head, links };
  },
  component: EsMarketPage,
});

const num = (x: number) => x.toLocaleString("es-US");

function EsMarketPage() {
  const data = Route.useLoaderData();
  if (!data) {
    return (
      <div className="min-h-screen bg-slate-50" lang="es">
        <SiteHeader lang="es" />
        <main className="mx-auto max-w-3xl px-4 py-16 text-center">
          <h1 className="text-2xl font-extrabold text-slate-900">Todavía no tenemos una página para ese mercado</h1>
          <a href={ES_HOME} className="mt-6 inline-block rounded-xl bg-amber-500 px-6 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400">Ver todos los mercados →</a>
        </main>
      </div>
    );
  }
  const { market, counts, cards } = data;
  const stats = esStats(market, counts);
  const faq = esMarketFaq(market, counts);
  return (
    <div className="min-h-screen bg-white" lang="es">
      <SiteHeader lang="es" />
      <section className="bg-slate-950 px-4 py-14 text-white">
        <div className="mx-auto max-w-4xl">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-400"><a href={ES_HOME} className="hover:text-amber-300">Contrax · Proyectos privados</a> · {marketLabel(market)}</p>
          <h1 className="mt-3 text-3xl font-extrabold leading-tight sm:text-4xl">{esMarketHeading(market)}</h1>
          <p className="mt-4 max-w-2xl text-slate-300">{ES_INTRO}</p>
          <div className="mt-6 max-w-2xl"><PassQuick where="es_city" market={market} monthly dark lang="es" /></div>
          <p className="mt-3 max-w-2xl text-sm font-semibold text-amber-200">{ES_ENGLISH_NOTE}</p>
          <p className="mt-2 text-sm"><a href={marketPath(market)} lang="en" className="font-bold text-amber-300 underline hover:text-amber-200">Read this page in English →</a></p>
        </div>
      </section>

      {stats.length ? (
        <section className="mx-auto max-w-4xl px-4 py-10">
          <h2 className="text-xl font-bold text-slate-900">{marketLabel(market)} en este momento</h2>
          <dl className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
            {stats.map((s) => (
              <div key={s.label} className="rounded-2xl border border-slate-200 p-4">
                <dd className="text-2xl font-extrabold text-[#0a1f44]">{num(s.value)}</dd>
                <dt className="mt-1 text-sm text-slate-600">{s.label}</dt>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-sm text-slate-700">{esNamed(market, counts)}</p>
        </section>
      ) : null}

      <section className="bg-slate-50 px-4 py-10">
        <div className="mx-auto max-w-4xl">
          <h2 className="text-xl font-bold text-slate-900">Lo que trae cada proyecto en la lista de pago</h2>
          <ul className="mt-4 list-disc space-y-2 pl-6 text-slate-700">{ES_WHAT_YOU_GET.map((x) => <li key={x}>{x}</li>)}</ul>
          {cards.length ? (
            <>
              <h3 className="mt-8 text-lg font-bold text-slate-900">Algunos proyectos de {marketLabel(market)} en la lista</h3>
              <p className="mt-1 text-xs text-slate-500">Las descripciones aparecen en inglés, como en el registro público.</p>
              <ul className="mt-3 space-y-3">
                {cards.map((c) => (
                  <li key={`${c.what}-${c.when}`} className="rounded-2xl border border-slate-200 bg-white p-5">
                    <p className="font-bold text-slate-900" lang="en">{c.path ? <a href={c.path} className="hover:text-blue-700 hover:underline">{c.what}</a> : c.what}</p>
                    <p className="mt-1 text-sm text-slate-600" lang="en">{c.where} · {c.when}</p>
                    <p className="mt-2 text-sm text-slate-500">Dirección y empresas: <span className="rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">{ES_LOCKED}</span></p>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          <a href={ES_PRICING} className="mt-6 inline-block rounded-xl bg-[#0a1f44] px-6 py-3 text-sm font-bold text-white hover:bg-[#12306a]">Ver todos los precios →</a>
        </div>
      </section>

      {faq.length ? (
        <section className="mx-auto max-w-4xl px-4 pt-10" aria-labelledby="es-faq">
          <h2 id="es-faq" className="text-xl font-bold text-slate-900">Preguntas de los contratistas sobre la lista de {marketLabel(market)}</h2>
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
      ) : null}

      <section className="mx-auto max-w-4xl px-4 py-10">
        <h2 className="text-lg font-bold text-slate-900">Otros mercados</h2>
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
          {MARKET_PAGES.filter((p) => p.market !== market).map((p) => (
            <li key={p.slug}><a href={esMarketPath(p.market)} className="font-semibold text-blue-700 hover:text-blue-600">{p.market}</a></li>
          ))}
        </ul>
        <p className="mt-6 text-xs text-slate-500">{ES_DISCLAIMER}</p>
      </section>
    </div>
  );
}
