import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";
import { GUIDES, guideFromSlug, guidePath, guideTitle } from "~/lib/guides";
import { TRADE_PAGES, tradePath } from "~/lib/trade-pages";
import { seoHead } from "~/lib/seo-landing";

/** /guides/{slug}: one how-to article (guides.ts). An unknown guide is noindex. */
export const Route = createFileRoute("/guides/$slug")({
  loader: ({ params }) => ({ guide: guideFromSlug(params.slug) }),
  head: ({ loaderData }) => {
    const g = loaderData?.guide ?? null;
    const head = seoHead({
      title: g ? guideTitle(g) : "Guides for Finding Private Construction Work | Contrax",
      description: g ? g.description : "Plain how-to guides for contractors and suppliers looking for private commercial work.",
      canonical: g ? `https://www.contrax.company${guidePath(g)}` : "https://www.contrax.company/guides",
    });
    if (!g) head.meta = head.meta.map((m) => ("name" in m && m.name === "robots" ? { name: "robots", content: "noindex, follow" } : m));
    return head;
  },
  component: GuideView,
});

function GuideView() {
  const { guide: g } = Route.useLoaderData();
  if (!g) {
    return (
      <div className="min-h-screen bg-slate-50">
        <SiteHeader />
        <main className="mx-auto max-w-3xl px-4 py-16 text-center">
          <h1 className="text-2xl font-extrabold text-slate-900">We do not have that guide</h1>
          <a href="/guides" className="mt-6 inline-block rounded-xl bg-amber-500 px-6 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400">See every guide →</a>
        </main>
      </div>
    );
  }
  const ld = { "@context": "https://schema.org", "@type": "Article", headline: g.title, description: g.description, datePublished: g.date, author: { "@type": "Organization", name: "Contrax" }, publisher: { "@type": "Organization", name: "Contrax" }, mainEntityOfPage: `https://www.contrax.company${guidePath(g)}` };
  return (
    <div className="min-h-screen bg-white">
      <SiteHeader />
      <article className="mx-auto max-w-3xl px-4 py-12">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-600"><a href="/guides" className="hover:text-amber-500">Contrax guides</a></p>
        <h1 className="mt-3 text-3xl font-extrabold leading-tight text-slate-900 sm:text-4xl">{g.title}</h1>
        <p className="mt-5 text-lg leading-relaxed text-slate-700">{g.intro}</p>
        {g.sections.map((s) => (
          <section key={s.h}>
            <h2 className="mt-10 text-xl font-bold text-slate-900">{s.h}</h2>
            {s.p.map((p) => <p key={p} className="mt-3 leading-relaxed text-slate-700">{p}</p>)}
            {s.list ? <ul className="mt-3 list-disc space-y-2 pl-6 text-slate-700">{s.list.map((i) => <li key={i}>{i}</li>)}</ul> : null}
          </section>
        ))}
        <div className="mt-10 rounded-2xl border-2 border-amber-300 bg-amber-50 p-5">
          <p className="font-bold text-[#0a1f44]">See the private projects in your market</p>
          <p className="mt-1 text-sm text-slate-700">The full list for one market for 7 days is $19, one payment. It does not renew.</p>
          <a href="/private-projects?source=guide" className="mt-4 inline-block rounded-xl bg-[#0a1f44] px-5 py-3 text-sm font-extrabold text-white hover:bg-[#12306a]">See the Private Projects List →</a>
        </div>
        <h2 className="mt-10 text-lg font-bold text-slate-900">More guides</h2>
        <ul className="mt-3 space-y-1 text-sm">
          {GUIDES.filter((o) => o.slug !== g.slug).map((o) => <li key={o.slug}><a href={guidePath(o)} className="font-semibold text-blue-700 hover:text-blue-600">{o.title}</a></li>)}
        </ul>
        <h2 className="mt-8 text-lg font-bold text-slate-900">By trade</h2>
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
          {TRADE_PAGES.map((t) => <li key={t.slug}><a href={tradePath(t)} className="font-semibold text-blue-700 hover:text-blue-600">{t.who}</a></li>)}
        </ul>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />
      </article>
    </div>
  );
}
