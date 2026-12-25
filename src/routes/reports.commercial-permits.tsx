import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";
import { PassQuick } from "~/components/PassQuick";
import { getPermitReport } from "~/lib/permit-report-data";
import { REPORT_METHOD, REPORT_PATH, changeWords, reportSummary, reportTitle } from "~/lib/permit-report";
import { marketPath } from "~/lib/market-pages";
import { marketLabel } from "~/lib/private-list";
import { seoHead } from "~/lib/seo-landing";

/**
 * /reports/commercial-permits: private commercial permit filings by market, last full month against
 * the month before (permit-report.ts). Counts only; no project, name or address appears.
 */
export const Route = createFileRoute("/reports/commercial-permits")({
  loader: () => getPermitReport(),
  headers: ({ loaderData }) => ({ "cache-control": loaderData ? "public, max-age=0, s-maxage=21600, stale-while-revalidate=86400" : "no-store" }),
  head: ({ loaderData }) => seoHead({
    title: loaderData ? reportTitle(loaderData) : "Commercial Building Permit Filings by City | Contrax",
    description: loaderData ? reportSummary(loaderData).slice(0, 300) : "Private commercial building permit filings by city, month over month, counted from public permit records.",
    canonical: `https://www.contrax.company${REPORT_PATH}`,
  }),
  component: ReportPage,
});

const num = (n: number) => n.toLocaleString("en-US");

function ReportPage() {
  const r = Route.useLoaderData();
  if (!r || r.rows.length === 0) {
    return (
      <div className="min-h-screen bg-slate-50">
        <SiteHeader />
        <main className="mx-auto max-w-3xl px-4 py-16 text-center">
          <h1 className="text-2xl font-extrabold text-slate-900">The permit report is being recounted</h1>
          <p className="mt-3 text-slate-600">Check back shortly.</p>
          <a href="/private-projects" className="mt-6 inline-block rounded-xl bg-amber-500 px-6 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400">See the Private Projects List →</a>
        </main>
      </div>
    );
  }
  const ld = {
    "@context": "https://schema.org", "@type": "Dataset",
    name: `Private commercial building permit filings by market, ${r.label}`,
    description: reportSummary(r),
    url: `https://www.contrax.company${REPORT_PATH}`,
    creator: { "@type": "Organization", name: "Contrax", url: "https://www.contrax.company" },
    temporalCoverage: r.month,
  };
  return (
    <div className="min-h-screen bg-white">
      <SiteHeader />
      <section className="bg-slate-950 px-4 py-14 text-white">
        <div className="mx-auto max-w-4xl">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-400">Contrax monthly permit report</p>
          <h1 className="mt-3 text-3xl font-extrabold leading-tight sm:text-4xl">Commercial building permit filings by city: {r.label}</h1>
          <p className="mt-4 max-w-3xl text-lg text-slate-200">{reportSummary(r)}</p>
          <p className="mt-3 max-w-3xl text-sm text-slate-400">Counted from public permit records. Houses, small jobs and government work are left out.</p>
        </div>
      </section>

      <div className="mx-auto max-w-4xl px-4 py-10">
        <div className="overflow-x-auto rounded-2xl border border-slate-200">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Private commercial permits filed by market, {r.label} and {r.beforeLabel}</caption>
            <thead className="bg-slate-50 text-slate-700">
              <tr>
                <th scope="col" className="px-4 py-3 font-bold">Market</th>
                <th scope="col" className="px-4 py-3 text-right font-bold">{r.label}</th>
                <th scope="col" className="px-4 py-3 text-right font-bold">{r.beforeLabel}</th>
                <th scope="col" className="px-4 py-3 text-right font-bold">Change</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {r.rows.map((row) => (
                <tr key={row.slug}>
                  <th scope="row" className="px-4 py-3 font-semibold"><a href={marketPath(row.market)} className="text-blue-700 hover:text-blue-600">{marketLabel(row.market)}</a></th>
                  <td className="px-4 py-3 text-right tabular-nums text-slate-900">{num(row.now)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-slate-600">{num(row.before)}</td>
                  <td className={`px-4 py-3 text-right font-semibold tabular-nums ${row.change > 0 ? "text-emerald-700" : row.change < 0 ? "text-red-700" : "text-slate-600"}`}>{changeWords(row.change)}</td>
                </tr>
              ))}
              <tr className="bg-slate-50">
                <th scope="row" className="px-4 py-3 font-extrabold text-slate-900">All {r.rows.length} markets</th>
                <td className="px-4 py-3 text-right font-extrabold tabular-nums text-slate-900">{num(r.total.now)}</td>
                <td className="px-4 py-3 text-right font-bold tabular-nums text-slate-700">{num(r.total.before)}</td>
                <td className="px-4 py-3 text-right font-extrabold tabular-nums text-slate-900">{changeWords(r.total.change)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <h2 className="mt-10 text-xl font-bold text-slate-900">How this is counted</h2>
        {REPORT_METHOD.map((p) => <p key={p} className="mt-3 leading-relaxed text-slate-700">{p}</p>)}
        {r.leftOut.length ? (
          <>
            <h3 className="mt-6 text-base font-bold text-slate-900">Left out this month</h3>
            <ul className="mt-2 list-disc space-y-1 pl-6 text-sm text-slate-700">
              {r.leftOut.map((l) => <li key={l.market}>{marketLabel(l.market)}: {l.why}.</li>)}
            </ul>
          </>
        ) : null}

        <h2 className="mt-10 text-xl font-bold text-slate-900">Using these figures</h2>
        <p className="mt-3 leading-relaxed text-slate-700">
          Reporters, associations and newsletter editors may quote these figures with a link to this page. For a market's numbers in more detail,
          write to <a href="mailto:contrax.companyllc@gmail.com" className="font-semibold text-blue-700 hover:text-blue-600">contrax.companyllc@gmail.com</a>.
        </p>

        <div className="mt-10"><PassQuick where="permit_report" /></div>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />
      </div>
    </div>
  );
}
