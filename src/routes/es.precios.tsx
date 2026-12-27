import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";
import { PassQuick } from "~/components/PassQuick";
import { ES_DISCLAIMER, ES_ENGLISH_NOTE, ES_HOME, ES_PLANS, ES_PLANS_NOTE, ES_PRICING } from "~/lib/es-pages";
import { seoHead } from "~/lib/seo-landing";

/** /es/precios: the plans and prices in Spanish (es-pages.ts). The pass and the one-market plan are bought here; the rest on /pricing. */
export const Route = createFileRoute("/es/precios")({
  head: () => {
    const head = seoHead({
      title: "Precios de la lista de proyectos privados | Contrax",
      description: "Pase de 14 días por $19, un mercado por $49 al mes, hasta cuatro mercados por $129, todos los mercados por $249, o un informe único por $149.",
      canonical: `https://www.contrax.company${ES_PRICING}`,
    });
    return { ...head, links: [...head.links, { rel: "alternate", hrefLang: "es", href: `https://www.contrax.company${ES_PRICING}` }, { rel: "alternate", hrefLang: "en", href: "https://www.contrax.company/pricing" }] };
  },
  component: EsPricing,
});

function EsPricing() {
  return (
    <div className="min-h-screen bg-white" lang="es">
      <SiteHeader lang="es" />
      <main className="mx-auto max-w-4xl px-4 py-12">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-600"><a href={ES_HOME} className="hover:text-amber-500">Contrax · Proyectos privados</a></p>
        <h1 className="mt-3 text-3xl font-extrabold leading-tight text-slate-900 sm:text-4xl">Precios</h1>
        <p className="mt-3 max-w-2xl text-slate-700">{ES_ENGLISH_NOTE}</p>
        <div className="mt-8 max-w-2xl"><PassQuick where="es_pricing" monthly lang="es" /></div>
        <ul className="mt-10 grid gap-4 sm:grid-cols-2">
          {ES_PLANS.map((p) => (
            <li key={p.name} className="rounded-2xl border border-slate-200 p-5">
              <p className="text-lg font-extrabold text-[#0a1f44]">{p.name}</p>
              <p className="mt-1 font-bold text-slate-900">{p.price}</p>
              <p className="mt-2 text-sm text-slate-700">{p.what}</p>
            </li>
          ))}
        </ul>
        <p className="mt-6 text-sm text-slate-700">{ES_PLANS_NOTE}</p>
        <a href="/pricing" lang="en" className="mt-4 inline-block rounded-xl border-2 border-[#0a1f44] px-6 py-3 text-sm font-bold text-[#0a1f44] hover:bg-slate-50">See all plans in English →</a>
        <p className="mt-8 text-xs text-slate-500">{ES_DISCLAIMER}</p>
      </main>
    </div>
  );
}
