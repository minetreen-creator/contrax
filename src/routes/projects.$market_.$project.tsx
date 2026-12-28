import { WatchProject } from "~/components/WatchProject";
import { HISTORY_HEAD } from "~/lib/project-watch";
import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";
import { MarketWatchBar } from "~/components/MarketWatchBar";
import { getProjectPage } from "~/lib/project-pages-data";
import { projectLocked, projectLockedHeading, projectLockedNote, projectPassCta, projectMonthlyLine, projectDescription, projectTitle, PROJECT_STEPS } from "~/lib/project-pages";
import { marketPassHref, MARKET_LOCKED, marketPath } from "~/lib/market-pages";
import { seoHead } from "~/lib/seo-landing";

/**
 * /projects/{market}/{project}: one public, indexable page per stored project (owner 2026-12-21). The
 * kind of work, rounded cost, size, place, stage and date; names, addresses and phone numbers are never
 * on the page. An unknown project is noindex and points to its market.
 */
export const Route = createFileRoute("/projects/$market_/$project")({
  loader: ({ params }) => getProjectPage({ data: { market: params.market, project: params.project } }),
  // Owner 2026-12-22 (a Neon spending alert the morning after 23,000 project pages went live): the page is the same for
  // every visitor and its data changes once a day, so the edge keeps a copy for six hours and a crawler reading thousands
  // of pages does not wake the database for each one. A page that found nothing is not kept.
  headers: ({ loaderData }) => ({ "cache-control": loaderData ? "public, max-age=0, s-maxage=21600, stale-while-revalidate=86400" : "no-store" }),
  head: ({ loaderData }) => {
    const head = seoHead({
      title: loaderData ? projectTitle(loaderData.what, loaderData.where) : "Private Construction Project | Contrax",
      description: loaderData ? projectDescription(loaderData.what, loaderData.where, loaderData.when, loaderData.market) : "Private construction projects from public permit and planning records.",
      canonical: loaderData ? `https://www.contrax.company${loaderData.path}` : "https://www.contrax.company/private-projects",
    });
    if (!loaderData) head.meta = head.meta.map((m) => ("name" in m && m.name === "robots" ? { name: "robots", content: "noindex, follow" } : m));
    return head;
  },
  component: ProjectPage,
});

function ProjectPage() {
  const data = Route.useLoaderData();
  const { market: marketParam } = Route.useParams();
  if (!data) {
    return (
      <div className="min-h-screen bg-slate-50">
        <SiteHeader />
        <main className="mx-auto max-w-3xl px-4 py-16 text-center">
          <h1 className="text-2xl font-extrabold text-slate-900">That project is no longer on the list</h1>
          <p className="mt-3 text-slate-600">Projects come off once they are more than four months old.</p>
          <a href={`/projects/${marketParam}`} className="mt-6 inline-block rounded-xl bg-amber-500 px-6 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400">See this market&rsquo;s projects →</a>
        </main>
      </div>
    );
  }
  const specs: { label: string; value: string }[] = [
    { label: "Project", value: data.what },
    { label: "Location", value: `${data.where} (${data.market} market)` },
    { label: "Estimated cost", value: data.cost },
    { label: "Size", value: data.size },
    { label: "Stage", value: data.status ? `${data.stage} (${data.status})` : data.stage },
    { label: "Date on the record", value: data.when },
    { label: "Source", value: "Public permit and planning records" },
  ];
  const listHref = "/private-projects?source=project_page";
  return (
    <div className="min-h-screen bg-white">
      <SiteHeader />
      <section className="bg-slate-950 px-4 py-10 text-white">
        <div className="mx-auto max-w-4xl">
          <nav aria-label="Breadcrumb" className="text-sm text-slate-300">
            <a href="/private-projects" className="hover:text-white">Contrax Private Projects</a> ›{" "}
            <a href={marketPath(data.market)} className="hover:text-white">{data.market} ({data.total.toLocaleString("en-US")} projects)</a>
          </nav>
          <p className="mt-5 inline-block rounded-full bg-amber-400 px-3 py-1 text-xs font-extrabold uppercase tracking-wide text-slate-950">{data.stage}</p>
          <h1 className="mt-3 text-3xl font-extrabold leading-tight sm:text-4xl">{data.what}</h1>
          <p className="mt-2 text-lg text-slate-300">{data.where} · {data.when}</p>
        </div>
      </section>

      <div className="mx-auto grid max-w-4xl gap-8 px-4 py-10 md:grid-cols-5">
        <section className="md:col-span-3">
          <h2 className="text-xl font-bold text-slate-900">What the public record says</h2>
          <dl className="mt-4 divide-y divide-slate-200 rounded-2xl border border-slate-200">
            {specs.map((s) => (
              <div key={s.label} className="grid grid-cols-3 gap-3 px-4 py-3">
                <dt className="text-sm font-semibold text-slate-600">{s.label}</dt>
                <dd className="col-span-2 text-sm font-medium text-slate-900">{s.value}</dd>
              </div>
            ))}
          </dl>

          <h2 className="mt-8 text-xl font-bold text-slate-900">Where this project stands</h2>
          <ol className="mt-4 space-y-2">
            {PROJECT_STEPS.map((st, i) => (
              <li key={st.name} className={`rounded-xl border px-4 py-3 ${i === data.step ? "border-amber-400 bg-amber-50" : "border-slate-200"}`} aria-current={i === data.step ? "step" : undefined}>
                <p className={`text-sm font-bold ${i === data.step ? "text-[#0a1f44]" : i < data.step ? "text-slate-500" : "text-slate-700"}`}>
                  {i + 1}. {st.name}{i === data.step ? " · this project is here" : i < data.step ? " · done" : ""}
                </p>
                {i === data.step ? <p className="mt-1 text-sm text-slate-700">{st.buys}</p> : null}
              </li>
            ))}
          </ol>
          {data.history && data.history.length ? (
            <>
              <h2 className="mt-8 text-xl font-bold text-slate-900">{HISTORY_HEAD}</h2>
              <ol className="mt-4 divide-y divide-slate-200 rounded-2xl border border-slate-200">
                {data.history.map((h) => (
                  <li key={`${h.what}-${h.when}`} className="grid grid-cols-3 gap-3 px-4 py-3">
                    <span className="text-sm font-semibold text-slate-600">{h.when}</span>
                    <span className="col-span-2 text-sm font-medium text-slate-900">{h.what}</span>
                  </li>
                ))}
              </ol>
            </>
          ) : null}
          {data.key ? <WatchProject market={data.market} marketSlug={data.marketSlug} projectKey={data.key} /> : null}
          {data.month > 0 ? (
            <p className="mt-4 text-sm text-slate-700">
              {data.month.toLocaleString("en-US")} private projects were filed in {data.market} in the last 30 days, out of {data.total.toLocaleString("en-US")} on the list.
            </p>
          ) : null}
        </section>

        <section aria-labelledby="project-locked" className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-5 md:col-span-2">
          <h2 id="project-locked" className="text-xl font-extrabold text-[#0a1f44]">{projectLockedHeading(data.market)}</h2>
          <p className="mt-2 text-sm text-slate-700">{projectLockedNote(data.market)}</p>
          <ul className="mt-4 space-y-2 text-sm">
            {projectLocked(data.market).map((f) => (
              <li key={f} className="flex items-center justify-between gap-3">
                <span className="font-semibold text-slate-800">{f}</span>
                <span className="shrink-0 rounded bg-amber-200 px-2 py-0.5 text-xs font-bold text-amber-900">{MARKET_LOCKED}</span>
              </li>
            ))}
          </ul>
          <a href={marketPassHref(data.market)} className="mt-5 block rounded-xl bg-[#0a1f44] px-5 py-3 text-center text-sm font-extrabold text-white hover:bg-[#12306a]">{projectPassCta(data.market)} →</a>
          <p className="mt-3 text-xs text-slate-600">All {data.total.toLocaleString("en-US")} {data.market} projects are on it. <a href={listHref} className="font-bold text-[#0a1f44] underline hover:text-blue-700">{projectMonthlyLine(data.market)} →</a></p>
        </section>
      </div>

      <section className="mx-auto max-w-4xl px-4 pb-10">
        <MarketWatchBar market={data.market} where="project_page" />
      </section>

      {data.more.length ? (
        <section className="bg-slate-50 px-4 py-10">
          <div className="mx-auto max-w-4xl">
            <h2 className="text-xl font-bold text-slate-900">More private commercial projects in {data.market}</h2>
            <ul className="mt-4 space-y-2">
              {data.more.map((m) => (
                <li key={m.path}><a href={m.path} className="font-semibold text-blue-700 hover:text-blue-600">{m.what}</a> <span className="text-sm text-slate-600">· {m.when}</span></li>
              ))}
            </ul>
            <a href={marketPath(data.market)} className="mt-5 inline-block text-sm font-bold text-blue-700 hover:text-blue-600">See all {data.total.toLocaleString("en-US")} {data.market} projects →</a>
          </div>
        </section>
      ) : null}
      <p className="mx-auto max-w-4xl px-4 py-8 text-xs text-slate-500">This comes from public records. Plans change, get delayed or get cancelled, and a listing is not a promise of work.</p>
    </div>
  );
}
