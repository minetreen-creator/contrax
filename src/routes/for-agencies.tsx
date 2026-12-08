import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";
import { AgencyLinkForm, AgencyPostForm } from "~/components/AgencyPostForm";
import { AGENCY_POST_DESC, AGENCY_POST_HEADING, AGENCY_POST_INTRO, AGENCY_POST_PATH, AGENCY_POST_POINTS, AGENCY_POST_TITLE } from "~/lib/agency-bid-post";

/** /for-agencies — a government agency posts a solicitation free; reviewed before listing (see ~/lib/agency-bid-post). */
const PROD_URL = "https://www.contrax.company";

export const Route = createFileRoute("/for-agencies")({
  head: () => ({
    meta: [{ title: AGENCY_POST_TITLE }, { name: "description", content: AGENCY_POST_DESC }],
    links: [{ rel: "canonical", href: `${PROD_URL}${AGENCY_POST_PATH}` }],
  }),
  component: ForAgenciesPage,
});

function ForAgenciesPage() {
  return (
    <>
      <SiteHeader />
      <main className="bg-white px-4 py-12">
        <div className="mx-auto max-w-2xl">
          <p className="text-sm font-semibold uppercase tracking-wide text-amber-700">For towns, counties, school districts and authorities</p>
          <h1 className="mt-1 text-3xl font-extrabold text-slate-900">{AGENCY_POST_HEADING}</h1>
          <p className="mt-3 text-slate-700">{AGENCY_POST_INTRO}</p>
          <ul className="mt-6 space-y-2 text-sm text-slate-700">
            {AGENCY_POST_POINTS.map((s) => (
              <li key={s} className="flex gap-2">
                <span aria-hidden="true" className="font-bold text-emerald-600">✓</span>
                <span>{s}</span>
              </li>
            ))}
          </ul>
          <div className="mt-8">
            <AgencyLinkForm />
            <details className="mt-6">
              <summary className="cursor-pointer text-sm font-semibold text-blue-700">No public link? Type in the details yourself</summary>
              <div className="mt-3">
                <AgencyPostForm />
              </div>
            </details>
          </div>
        </div>
      </main>
    </>
  );
}
