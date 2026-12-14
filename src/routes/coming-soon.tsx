import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";
import { STATE_NAMES } from "~/lib/contract-map";
import { getPlannedTotals } from "~/lib/planned-bids-read";
import { COMING_SOON_HONEST, COMING_SOON_PATH, COMING_SOON_REST, COMING_SOON_TAG, ENDING_SOON_PATH, PLANNED_UNLOCK_HREF, type PlannedTotals } from "~/lib/planned-bids";
import { seoHead } from "~/lib/seo-landing";
import { trackEvent } from "~/lib/track";

/**
 * /coming-soon — government contracts agencies have announced but not yet opened for bids (owner
 * 2026-12-14; src/lib/federal-forecast.ts and src/lib/planned-bids.ts). This page shows counts
 * by state, the same for every visitor. The plans themselves are on each state's page, for
 * members (no freebies). Planned bids are never counted as open bids.
 */
export const Route = createFileRoute("/coming-soon")({
  head: () =>
    seoHead({
      title: "Early Warning: Government Contracts Planned and Ending Soon, Before the Bid Opens | Contrax",
      description:
        "Federal agencies announce many contracts months before they post them, and contracts that are about to end are usually bid again. See both for your state, and get ready before the bid opens. Plans can change or be cancelled.",
      canonical: `https://www.contrax.company${COMING_SOON_PATH}`,
    }),
  component: ComingSoonPage,
});

const slug = (name: string) => name.toLowerCase().replace(/\s+/g, "-");

function ComingSoonPage() {
  const [totals, setTotals] = useState<PlannedTotals | null>(null);
  useEffect(() => {
    let alive = true;
    getPlannedTotals()
      .then((t) => alive && setTotals(t))
      .catch(() => alive && setTotals({ total: 0, states: [] }));
    return () => {
      alive = false;
    };
  }, []);
  const states = (totals?.states ?? []).filter((s) => STATE_NAMES[s.code]);
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <SiteHeader />
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <p className="text-xs font-bold uppercase tracking-widest text-amber-600">Early warning · {COMING_SOON_TAG}</p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">
          {totals && totals.total > 0 ? `${totals.total.toLocaleString("en-US")} ${COMING_SOON_REST}` : "Government contracts planned, not yet open for bids"}
        </h1>
        <p className="mt-3 max-w-2xl text-lg text-slate-700">
          Federal agencies publish the contracts they plan to put out, often months ahead. Virginia agencies do the same for some
          state work. We read both every weekday.
        </p>
        <p className="mt-3 max-w-2xl text-slate-700">
          Knowing early is the point. A small contractor who hears about a job the day it posts has a few weeks. One who saw it coming
          has months to register, line up bonding and find partners.
        </p>
        <div className="mt-5 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-slate-800">
          <p className="font-semibold">What these are, and what they are not</p>
          <p className="mt-1">{COMING_SOON_HONEST.replace(" above", "")}</p>
        </div>

        <h2 className="mt-10 text-xl font-bold">Pick your state</h2>
        <p className="mt-1 text-sm text-slate-600">
          Each state&apos;s page shows how many are planned there. The jobs, the agencies, their value ranges and their timing are for
          Contrax Starter members.
        </p>
        {totals === null ? (
          <p className="mt-6 text-sm text-slate-500">Counting…</p>
        ) : states.length === 0 ? (
          <p className="mt-6 text-sm text-slate-600">The list is being refreshed. Please check back shortly.</p>
        ) : (
          <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {states.map((s) => (
              <li key={s.code}>
                <a
                  href={`/contracts-in/${slug(STATE_NAMES[s.code])}#planned`}
                  onClick={() => trackEvent("coming_soon_click", `state:${s.code}`)}
                  className="block rounded-xl border border-slate-200 bg-white p-3 transition hover:border-blue-400 hover:shadow"
                >
                  <span className="block text-sm font-semibold text-slate-900">{STATE_NAMES[s.code]}</span>
                  <span className="block text-2xl font-extrabold text-[#0a1f44]">{s.count.toLocaleString("en-US")}</span>
                  <span className="block text-xs text-slate-500">planned</span>
                </a>
              </li>
            ))}
          </ul>
        )}

        <h2 className="mt-12 text-xl font-bold">Contracts ending soon, coming up for rebid</h2>
        <p className="mt-2 max-w-2xl text-slate-700">
          The other early sign is a contract that is about to end. The agency still needs the work done, so it is usually bid again,
          and the company holding it now is the one to beat. We track federal contracts ending in every state for six trades:
          janitorial, HVAC, construction, landscaping, security guard and IT services.
        </p>
        <a
          href={ENDING_SOON_PATH}
          onClick={() => trackEvent("coming_soon_click", "page_ending")}
          className="mt-4 inline-flex min-h-[48px] items-center justify-center rounded-full border-2 border-[#0a1f44] px-6 py-3 text-sm font-extrabold uppercase tracking-wide text-[#0a1f44] transition hover:bg-[#0a1f44] hover:text-white"
        >
          See contracts ending in your state →
        </a>

        <div className="mt-10 rounded-2xl bg-[#0a1f44] p-6 text-white">
          <p className="text-lg font-bold">See the plans themselves</p>
          <p className="mt-1 text-sm text-slate-200">A Starter membership opens every planned bid in every state, along with every open bid, notice and document.</p>
          <a
            href={PLANNED_UNLOCK_HREF}
            onClick={() => trackEvent("planned_bids_unlock_click", "coming_soon_page")}
            className="mt-4 inline-flex min-h-[48px] items-center justify-center rounded-full bg-amber-400 px-6 py-3 text-sm font-extrabold uppercase tracking-wide text-slate-950"
          >
            See what is coming →
          </a>
        </div>
      </div>
    </main>
  );
}
