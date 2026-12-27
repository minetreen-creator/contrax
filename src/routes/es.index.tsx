import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";
import { PassQuick } from "~/components/PassQuick";
import { MARKET_PAGES } from "~/lib/market-pages";
import { ES_DISCLAIMER, ES_ENGLISH_NOTE, ES_HOME, ES_INTRO, ES_PRICING, ES_WHAT_YOU_GET, esMarketPath } from "~/lib/es-pages";
import { seoHead } from "~/lib/seo-landing";

/** /es: the Spanish front door (es-pages.ts). */
export const Route = createFileRoute("/es/")({
  head: () => {
    const head = seoHead({
      title: "Proyectos de construcción privados para contratistas y subcontratistas | Contrax",
      description: `Proyectos de construcción comerciales privados, tomados de los registros públicos de permisos y planificación en ${MARKET_PAGES.length} mercados de Estados Unidos. La lista completa de su ciudad por $19 durante 14 días.`,
      canonical: `https://www.contrax.company${ES_HOME}`,
    });
    return { ...head, links: [...head.links, { rel: "alternate", hrefLang: "es", href: `https://www.contrax.company${ES_HOME}` }, { rel: "alternate", hrefLang: "en", href: "https://www.contrax.company/" }] };
  },
  component: EsHome,
});

function EsHome() {
  return (
    <div className="min-h-screen bg-white" lang="es">
      <SiteHeader lang="es" />
      <section className="bg-slate-950 px-4 py-14 text-white">
        <div className="mx-auto max-w-4xl">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-400">Contrax · Proyectos privados</p>
          <h1 className="mt-3 text-3xl font-extrabold leading-tight sm:text-4xl">Sea el primero en llegar a la obra</h1>
          <p className="mt-4 max-w-2xl text-lg text-slate-200">Proyectos de construcción comerciales privados en su ciudad, antes de que lleguen a una lista de licitación.</p>
          <p className="mt-3 max-w-2xl text-slate-300">{ES_INTRO}</p>
          <div className="mt-6 max-w-2xl"><PassQuick where="es_home" dark lang="es" /></div>
          <p className="mt-3 max-w-2xl text-sm font-semibold text-amber-200">{ES_ENGLISH_NOTE}</p>
          <p className="mt-2 text-sm"><a href="/" lang="en" className="font-bold text-amber-300 underline hover:text-amber-200">Read this site in English →</a></p>
        </div>
      </section>
      <div className="mx-auto max-w-4xl px-4 py-10">
        <h2 className="text-xl font-bold text-slate-900">Lo que trae cada proyecto</h2>
        <ul className="mt-4 list-disc space-y-2 pl-6 text-slate-700">{ES_WHAT_YOU_GET.map((x) => <li key={x}>{x}</li>)}</ul>
        <h2 className="mt-10 text-xl font-bold text-slate-900">Elija su mercado</h2>
        <ul className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
          {MARKET_PAGES.map((p) => <li key={p.slug}><a href={esMarketPath(p.market)} className="font-semibold text-blue-700 hover:text-blue-600">{p.market}</a></li>)}
        </ul>
        <a href={ES_PRICING} className="mt-8 inline-block rounded-xl bg-[#0a1f44] px-6 py-3 text-sm font-bold text-white hover:bg-[#12306a]">Ver los precios →</a>
        <p className="mt-8 text-xs text-slate-500">{ES_DISCLAIMER}</p>
      </div>
    </div>
  );
}
