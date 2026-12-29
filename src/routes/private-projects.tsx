import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { getPrivateLiveCounts } from "~/lib/live-counts";
import { HOME_NAMED_LABEL, shownCounts } from "~/lib/private-samples";
import { SiteHeader } from "~/components/SiteHeader";
import { PRIVATE_LIST_PATH, PRIVATE_PLAN_FROM } from "~/lib/private-list";
import { SeaboardLine } from "~/components/SeaboardLine";
import { MarketPreviewLive } from "~/components/MarketPreview";
import { JobSample } from "~/components/JobSample";
import { PassQuick } from "~/components/PassQuick";
import {
  PRIVATE_COUNTS_AS_OF, PRIVATE_DC_COUNT, PRIVATE_MD_COUNT, PRIVATE_EARLY_COUNT, PRIVATE_NAMED_COUNT, PRIVATE_REGIONS, PRIVATE_SAMPLE, PRIVATE_STARTING_COUNT, PRIVATE_STARTING_SAMPLE, PRIVATE_TOTAL_COUNT, privateKind, privateNumber,
} from "~/lib/private-list-sample";
import { seoHead } from "~/lib/seo-landing";
import { trackEvent } from "~/lib/track";
import { MARKET_PAGES, marketPath } from "~/lib/market-pages";

/**
 * /private-projects — the Private Projects List: private building projects across Virginia found
 * early in county records and published reports, $99 a month (owner 2026-12-17: "maybe this is
 * something we can make a business model out of as well"; "lets make it $99"; "lets put this on the
 * homepage"; "let's make it sound like they need to pay for this").
 *
 * No freebies (owner 2026-12-17: "I don't think we should GIVE these away!"): each project is
 * described, not named, and the page offers no copy without payment. The button opens Stripe
 * directly; no account is needed. Nothing here is counted as a government bid. No number on this
 * page is invented and there is no made-up deadline or scarcity: the pitch is what the list is.
 */
export const Route = createFileRoute("/private-projects")({
  loader: async () => ({ counts: await getPrivateLiveCounts() }),
  head: () =>
    seoHead({
      title: "Private Building Projects Coast to Coast, From the Plan to the Permit | Contrax",
      description:
        "Private building projects from state, city and county records in Virginia, Maryland, Washington, DC, New Jersey, New York City, Philadelphia, Raleigh, Miami, Orlando, Boston, Charlotte, Birmingham, AL, Seattle, San Francisco, Los Angeles, San Diego, Sacramento, Portland, OR, Nashville, Louisville, Columbus, OH, Cleveland, Knoxville, Cincinnati, Austin, Dallas, Houston, Chicago, Detroit, Atlanta, Denver, Chattanooga, Phoenix, Minneapolis, Kansas City, Tucson, Las Vegas, San Jose, South Carolina (Charleston and Greenville), Louisiana (New Orleans and Baton Rouge), Little Rock, Pittsburgh, Sioux Falls, Fargo and Madison: plans filed before a builder is picked, and sites starting with the builder named. Every Monday, from $49 a month.",
      canonical: `https://www.contrax.company${PRIVATE_LIST_PATH}`,
    }),
  component: PrivateProjectsPage,
});



function PrivateProjectsPage() {
  const shown = shownCounts(Route.useLoaderData().counts, { total: PRIVATE_TOTAL_COUNT, early: PRIVATE_EARLY_COUNT, starting: PRIVATE_STARTING_COUNT, named: PRIVATE_NAMED_COUNT });
  const [state, setState] = useState<"" | "started" | "cancelled">("");
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setState(q.get("started") === "1" ? "started" : q.get("order") === "cancelled" ? "cancelled" : "");
    trackEvent("private_projects_view");
  }, []);
  // Owner 2026-12-20: the list is sold by market (one, up to four, or all), so the button leads to
  // the plans instead of opening one fixed checkout.
  const button = (where: string) => (
    <div>
      <p className="mt-5 text-center text-3xl font-extrabold text-[#0f1f38] dark:text-white">
        {PRIVATE_PLAN_FROM}
        <span className="ml-2 align-middle text-sm font-semibold text-slate-500 dark:text-slate-400">
          new list every Monday
        </span>
      </p>
      <a
        href={`/pricing?source=private_projects_${where}`}
        onClick={() => trackEvent("private_projects_pay_click", where)}
        className="mt-3 block w-full rounded-xl bg-amber-400 px-6 py-4 text-center text-lg font-extrabold text-slate-950 no-underline hover:bg-amber-300"
      >
        Pick your markets: one, up to four, or all of them →
      </a>
      <p className="mt-2 text-center text-xs text-slate-500 dark:text-slate-400">
        Secure checkout by Stripe. No account needed. Monthly payments are not refunded.
      </p>
    </div>
  );
  return (
    <main className="min-h-screen bg-[#f5f7fa] text-[#0f1f38] dark:bg-[#0b1424] dark:text-[#e7edf7]">
      <SiteHeader />
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        {state === "started" && (
          <p role="status" className="mb-6 rounded-xl border border-emerald-300 bg-emerald-50 px-5 py-4 text-sm font-semibold text-emerald-900">
            You are in. Your first list arrives by email within one business day, then every Monday. Check your inbox for a welcome note.
          </p>
        )}
        {state === "cancelled" && (
          <p role="status" className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900">
            Checkout was canceled. No payment was made.
          </p>
        )}
        <p className="text-xs uppercase tracking-widest text-amber-600"><span className="font-extrabold">Private work</span> <SeaboardLine /></p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">
          {privateNumber(shown.total)} private building projects coast to coast, from the plan to the permit.
        </h1>
        <div className="mt-5"><PassQuick where="list_top" /></div>
        <div className="mt-5"><MarketPreviewLive /></div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-[#111c30]">
            <p className="text-3xl font-extrabold">{privateNumber(shown.early)}</p>
            <p className="mt-1 font-semibold">before the builder is picked</p>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Rezonings, site plans and announcements. For general contractors who want on the bid list.</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-[#111c30]">
            <p className="text-3xl font-extrabold">{privateNumber(shown.starting)}</p>
            <p className="mt-1 font-semibold">sites starting and permits filed</p>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              State site filings and commercial permits, {privateNumber(PRIVATE_DC_COUNT)} of them in Washington, DC and {privateNumber(PRIVATE_MD_COUNT)} in Maryland (Montgomery County, Baltimore County and Baltimore City). {privateNumber(shown.named)} {shown.live ? `projects on the list ${HOME_NAMED_LABEL}` : "name who is running the job"}, and some filings carry a phone number. For subcontractors.
            </p>
          </div>
        </div>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{shown.live ? "Counted from the list today." : `Counted ${PRIVATE_COUNTS_AS_OF}.`} Read from state, city and county records every morning.</p>
        <p className="mt-4 text-lg text-slate-700 dark:text-slate-300">
          By the time a job has a sign in the ground, the builder and most of the subs are already chosen. The list catches jobs at
          two earlier points: when the plan is filed, and when the site is about to start.
        </p>
        <p className="mt-3 text-lg font-semibold text-slate-900 dark:text-slate-100">
          The contractor who calls first gets on the bid list. The one who waits for the permit is asking for leftovers.
        </p>
        {button("top")}

        <div className="mt-10"><JobSample where="list_mid" /></div>

        <div className="mt-10 rounded-2xl border-2 border-amber-400 bg-white p-6 dark:bg-[#111c30]">
          <h2 className="text-xl font-bold">What you are missing without the full list</h2>
          <ul className="mt-3 space-y-2 text-slate-700 dark:text-slate-300">
            <li>✓ <span className="font-semibold">Who is behind each project</span>: the owner, the developer or the tenant moving in</li>
            <li>✓ <span className="font-semibold">The exact address and size</span>, so you can price it</li>
            <li>✓ <span className="font-semibold">Where it stands</span> and the next date that matters</li>
            <li>✓ <span className="font-semibold">Whether a builder is already named</span>, so subs know exactly who to call</li>
          </ul>
          <p className="mt-4 text-slate-700 dark:text-slate-300">
            Below is this week's list with the names taken out. One job from it pays for years of the list.
          </p>
        </div>

        <section>
          <h2 className="mt-10 text-xl font-bold">
            Sites starting now: Northern Virginia <span className="font-normal text-slate-500 dark:text-slate-400">· {PRIVATE_STARTING_SAMPLE.length} of {privateNumber(shown.starting)}</span>
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            From the state's construction site filings. On the full list each one comes with who filed and the phone number on the filing.
          </p>
          <ul className="mt-4 space-y-3">
            {PRIVATE_STARTING_SAMPLE.map((p, i) => (
              <li key={i} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-[#111c30]">
                <p className="font-semibold text-slate-900 dark:text-slate-100">{p.what}</p>
                <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">{p.where}</p>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{p.stage}</p>
                <p className="mt-2 text-xs font-semibold text-amber-700 dark:text-amber-400">🔒 Who filed, their phone number and the exact address: full list only</p>
              </li>
            ))}
          </ul>
        </section>

        {PRIVATE_REGIONS.map((region) => {
          const rows = PRIVATE_SAMPLE.filter((p) => p.region === region);
          return (
            <section key={region}>
              <h2 className="mt-10 text-xl font-bold">
                {region} <span className="font-normal text-slate-500 dark:text-slate-400">· {rows.length}</span>
              </h2>
              <ul className="mt-4 space-y-3">
                {rows.map((p, i) => (
                  <li key={i} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-[#111c30]">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">{p.what}</p>
                    {privateKind(p.what) && (
                      <p className="mt-1 inline-block rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-700 dark:text-slate-100">
                        {privateKind(p.what)}
                      </p>
                    )}
                    <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">{p.where}</p>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{p.stage}</p>
                    <p className="mt-2 text-xs font-semibold text-amber-700 dark:text-amber-400">🔒 Who is behind it and the exact address: full list only</p>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}

        <div className="mt-10 rounded-2xl border-2 border-amber-400 bg-white p-6 dark:bg-[#111c30]">
          <h2 className="text-xl font-bold">Every Monday, before your competitors see it</h2>
          <p className="mt-3 text-slate-700 dark:text-slate-300">
            All {privateNumber(shown.total)} projects with their addresses, and the names and phone numbers wherever the record gives them, by email, with a new list every Monday.
            Tell us your trade and where you work and the closest matches go at the top of yours.
          </p>
          {button("bottom")}
        </div>

        <p className="mt-8 text-sm text-slate-500 dark:text-slate-400">
          What this is not: a guarantee of work. Plans change, get delayed or get cancelled, and some of these owners may already be
          talking to a builder. We report what the record shows and say so when we are not sure.
        </p>
      </div>
      {/* Owner 2026-12-20: a public page per market, linked here so visitors and search engines find them. */}
      <section className="mx-auto max-w-4xl px-4 py-10">
        <h2 className="text-lg font-bold text-slate-900">Projects by market</h2>
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
          {MARKET_PAGES.map((p) => (
            <li key={p.slug}><a href={marketPath(p.market)} className="font-semibold text-blue-700 hover:text-blue-600">{p.market}</a></li>
          ))}
        </ul>
      </section>
    </main>
  );
}
