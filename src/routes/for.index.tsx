import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";
import { TRADE_PAGES, tradePath } from "~/lib/trade-pages";
import { seoHead } from "~/lib/seo-landing";

/** /for: every trade page (trade-pages.ts). */
export const Route = createFileRoute("/for/")({
  head: () => seoHead({
    title: "Private Commercial Construction Projects by Trade | Contrax",
    description: "Which private commercial projects mean work for your trade, and when to call: electrical, plumbing, HVAC, roofing, concrete, drywall, painting, flooring, site work and more.",
    canonical: "https://www.contrax.company/for",
  }),
  component: TradeIndex,
});

function TradeIndex() {
  return (
    <div className="min-h-screen bg-white">
      <SiteHeader />
      <main className="mx-auto max-w-4xl px-4 py-12">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-600">Contrax Private Projects</p>
        <h1 className="mt-3 text-3xl font-extrabold leading-tight text-slate-900 sm:text-4xl">Private commercial projects, by trade</h1>
        <p className="mt-4 max-w-2xl text-slate-700">The list is the same for everyone. What changes by trade is which projects matter and when to pick up the phone.</p>
        <ul className="mt-8 grid gap-3 sm:grid-cols-2">
          {TRADE_PAGES.map((t) => (
            <li key={t.slug} className="rounded-2xl border border-slate-200 p-5">
              <a href={tradePath(t)} className="text-lg font-bold text-blue-700 hover:text-blue-600">{t.who}</a>
              <p className="mt-1 text-sm text-slate-600">{t.lead}</p>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
