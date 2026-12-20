import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";
import { CHECKED, COMPARE_TOOLS, CONTRAX_SIDE } from "~/lib/compare-tools";

const TITLE = "Construction Lead Services Compared: Contrax, ConstructConnect, Dodge and PlanHub | Contrax";
const DESCRIPTION = "How Contrax compares with ConstructConnect, Dodge Construction Network and PlanHub: what each one is, what its own page says about price, and when each is the better buy.";

// Owner 2026-12-20 ("and do comparison pages too"): the government software comparison that lived
// here belonged to the product Contrax no longer sells. This page lists the construction lead
// services buyers already shop, with only what each company's own page says.
export const Route = createFileRoute("/compare/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { name: "robots", content: "index, follow" },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://www.contrax.company/compare" },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:image", content: "https://www.contrax.company/logo-square.png" },
      { property: "og:site_name", content: "Contrax Private Projects" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESCRIPTION },
    ],
    links: [{ rel: "canonical", href: "https://www.contrax.company/compare" }],
  }),
  component: () => (
    <>
      <SiteHeader />
      <ComparePage />
    </>
  ),
});

function ComparePage() {
  return (
    <main className="min-h-screen bg-white">
      <section className="bg-slate-950 px-4 py-14 text-white">
        <div className="mx-auto max-w-4xl">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-400">Construction lead services compared</p>
          <h1 className="mt-3 text-3xl font-extrabold leading-tight sm:text-4xl">The big platforms do everything. Contrax does one thing.</h1>
          <p className="mt-4 max-w-2xl text-slate-300">
            ConstructConnect, Dodge Construction Network and PlanHub are full preconstruction platforms. Contrax is a plain list of private
            construction projects in your market, found early in permits and site plans and emailed every Monday, at a price shown on the page.
          </p>
          <a href="/private-projects" className="mt-6 inline-block rounded-xl bg-amber-500 px-6 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400">
            See this week&rsquo;s projects →
          </a>
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-4 py-12">
        <h2 className="text-xl font-bold text-slate-900">Contrax</h2>
        <table className="mt-3 w-full text-sm text-slate-700">
          <tbody>
            {CONTRAX_SIDE.map((f) => (
              <tr key={f.label} className="border-t border-slate-100">
                <th scope="row" className="w-2/5 py-2 pr-3 text-left align-top font-semibold text-slate-900">{f.label}</th>
                <td className="py-2 align-top">{f.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="bg-slate-50 px-4 py-12">
        <div className="mx-auto max-w-4xl">
          <h2 className="text-xl font-bold text-slate-900">One-to-one comparisons</h2>
          <p className="mt-2 text-sm text-slate-600">What each company&rsquo;s own page says, checked {CHECKED}, beside what Contrax does. Each page says when the other service is the better buy.</p>
          <ul className="mt-6 grid gap-4 md:grid-cols-3">
            {COMPARE_TOOLS.map((t) => (
              <li key={t.slug} className="rounded-2xl border border-slate-200 bg-white p-5">
                <h3 className="font-bold text-slate-900">{t.name}</h3>
                <p className="mt-2 text-sm text-slate-600">{t.what}</p>
                <a href={`/compare/${t.slug}`} className="mt-3 inline-block text-sm font-semibold text-blue-700 hover:text-blue-600">Contrax and {t.name} →</a>
              </li>
            ))}
          </ul>
          <p className="mt-8 text-xs text-slate-600">
            These names are trademarks of their owners. Contrax is not affiliated with or endorsed by any of them. Their prices and plans can change; theirs is the page to trust.
          </p>
          <a href="/pricing" className="mt-6 inline-block rounded-xl bg-slate-900 px-6 py-3 text-sm font-bold text-white hover:bg-slate-800">See the Contrax plans →</a>
        </div>
      </section>
    </main>
  );
}
