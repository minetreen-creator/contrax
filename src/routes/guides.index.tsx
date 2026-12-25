import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";
import { GUIDES, guidePath } from "~/lib/guides";
import { seoHead } from "~/lib/seo-landing";

/** /guides: every how-to article (guides.ts). */
export const Route = createFileRoute("/guides/")({
  head: () => seoHead({
    title: "Guides for Finding Private Construction Work | Contrax",
    description: "Plain how-to guides for subcontractors and suppliers: where private commercial projects show up first, how to read a permit, and how to get on a contractor's bid list.",
    canonical: "https://www.contrax.company/guides",
  }),
  component: GuideIndex,
});

function GuideIndex() {
  return (
    <div className="min-h-screen bg-white">
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-4 py-12">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-600">Contrax guides</p>
        <h1 className="mt-3 text-3xl font-extrabold leading-tight text-slate-900 sm:text-4xl">How to find private construction work</h1>
        <ul className="mt-8 space-y-4">
          {GUIDES.map((g) => (
            <li key={g.slug} className="rounded-2xl border border-slate-200 p-5">
              <a href={guidePath(g)} className="text-lg font-bold text-blue-700 hover:text-blue-600">{g.title}</a>
              <p className="mt-1 text-sm text-slate-600">{g.description}</p>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
