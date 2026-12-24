import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";
import { getBuilderIndex } from "~/lib/builder-pages-data";
import { BUILDER_SOURCE_LINE, builderPath } from "~/lib/builder-pages";
import { seoHead } from "~/lib/seo-landing";

/** /builders: every contractor page, in alphabetical order. Names only, no counts, so it is a directory and not a ranking. */
export const Route = createFileRoute("/builders/")({
  loader: () => getBuilderIndex(),
  headers: ({ loaderData }) => ({ "cache-control": loaderData?.length ? "public, max-age=0, s-maxage=21600, stale-while-revalidate=86400" : "no-store" }),
  head: () =>
    seoHead({
      title: "Active Commercial Contractors, From Public Permit Records | Contrax",
      description: "Contractors named on three or more private commercial projects in the last 12 months, from public permit and planning records in 40 U.S. markets.",
      canonical: "https://www.contrax.company/builders",
    }),
  component: BuildersIndex,
});

function BuildersIndex() {
  const list = Route.useLoaderData();
  const letters = [...new Set(list.map((b) => (/^[A-Za-z]/.test(b.name) ? b.name[0].toUpperCase() : "#")))];
  return (
    <div className="min-h-screen bg-white">
      <SiteHeader />
      <section className="bg-slate-950 px-4 py-14 text-white">
        <div className="mx-auto max-w-4xl">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-400">Contrax Private Projects</p>
          <h1 className="mt-3 text-3xl font-extrabold leading-tight sm:text-4xl">Active commercial contractors</h1>
          <p className="mt-4 max-w-2xl text-slate-300">{list.length.toLocaleString("en-US")} contractors named on three or more private commercial projects in the last 12 months, read from public permit records. Each page shows what that contractor has been filing: how many projects, where, and what kind.</p>
          <a href="/private-projects?source=builders" className="mt-6 inline-block rounded-xl bg-amber-500 px-6 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400">See the Private Projects List →</a>
        </div>
      </section>
      <section className="mx-auto max-w-4xl px-4 py-10">
        {letters.map((l) => (
          <div key={l} className="mt-6 first:mt-0">
            <h2 className="text-lg font-extrabold text-[#0a1f44]">{l}</h2>
            <ul className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
              {list.filter((b) => (/^[A-Za-z]/.test(b.name) ? b.name[0].toUpperCase() : "#") === l).map((b) => (
                <li key={b.slug}><a href={builderPath(b.slug)} className="font-semibold text-blue-700 hover:text-blue-600">{b.name}</a></li>
              ))}
            </ul>
          </div>
        ))}
        <p className="mt-10 text-xs text-slate-500">{BUILDER_SOURCE_LINE}</p>
      </section>
    </div>
  );
}
