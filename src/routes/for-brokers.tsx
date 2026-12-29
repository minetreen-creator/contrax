import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";
import { PRIVATE_MARKETS, PRIVATE_PLANS, PRIVATE_SEABOARD_LINE } from "~/lib/private-list";
import { PRIVATE_COUNTS_AS_OF, PRIVATE_EARLY_COUNT, PRIVATE_NAMED_COUNT, PRIVATE_STARTING_COUNT, PRIVATE_TOTAL_COUNT, privateNumber, privateSampleSpread } from "~/lib/private-list-sample";
import { getPrivateLiveCounts } from "~/lib/live-counts";
import { shownCounts } from "~/lib/private-samples";
import { PassQuick } from "~/components/PassQuick";
import { BROKER_PASS_LINE, BROKER_PLAN_STEER } from "~/lib/home-private";

/**
 * /for-brokers: the Private Projects List pitched to commercial real estate brokers (owner
 * 2026-12-28: "maybe we can reach out to more realtors", then "1,2": association pitches and a page
 * of their own). The same list and plans; the reason to buy is knowing about a building before it
 * is built. Commercial work only: the list leaves houses out. No names appear here.
 */
const title = "Early Commercial Development Plans for Brokers | Contrax";
const description = "Commercial real estate brokers: see site plans, rezonings and commercial permits in your market before the building exists, from public records, every Monday.";
const url = "https://www.contrax.company/for-brokers";

export const Route = createFileRoute("/for-brokers")({
  loader: async () => ({ counts: await getPrivateLiveCounts() }),
  component: ForBrokersPage,
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:url", content: url },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: description },
    ],
    links: [{ rel: "canonical", href: url }],
  }),
});

const WHO = [
  { who: "Leasing and tenant-rep brokers", why: "A site plan or rezoning is a building that will need tenants. You see it while it is still paper, with its size and where it stands." },
  { who: "Investment sales and land brokers", why: "Rezonings and early plans show where money is moving in your market, months before a sign goes up." },
  { who: "Property managers", why: "New buildings and large build-outs become management contracts. The record names the company behind the project where the city records it." },
  { who: "Lenders, appraisers and title firms", why: "A filed plan is a deal in motion. The list shows what is planned near a property you are working on." },
];

function ForBrokersPage() {
  const samples = privateSampleSpread(3);
  // Owner 2026-12-23 ("Only do 4"): the same live counts the homepage shows, and the $19 pass on the page itself.
  const shown = shownCounts(Route.useLoaderData().counts, { total: PRIVATE_TOTAL_COUNT, early: PRIVATE_EARLY_COUNT, starting: PRIVATE_STARTING_COUNT, named: PRIVATE_NAMED_COUNT });
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-white">
      <SiteHeader />
      <main className="mx-auto max-w-[1120px] px-4 py-10 sm:px-6 sm:py-16">
        <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-amber-600">For commercial real estate brokers</p>
        <h1 className="mt-3 max-w-3xl text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">Know about the building before it is built</h1>
        <p className="mt-5 max-w-3xl text-lg text-slate-700 dark:text-slate-300">
          Contrax reads public site plans, rezonings and commercial permits coast to coast every day and sends you the private
          commercial projects in your market: what is planned, where, how big, and the companies named on the record where the record
          gives them. Commercial work only. Houses are left out.
        </p>

        <div className="mt-8 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-[#111c30]">
            <p className="text-3xl font-extrabold">{privateNumber(shown.early)}</p>
            <p className="mt-1 font-semibold">early plans and rezonings, before a permit</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-[#111c30]">
            <p className="text-3xl font-extrabold">{privateNumber(shown.starting)}</p>
            <p className="mt-1 font-semibold">sites starting and permits filed</p>
          </div>
        </div>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{shown.live ? "Counts are read from the list today" : `Counted ${PRIVATE_COUNTS_AS_OF}`}, across every market. Early plans are strongest in some markets and thin in others, so check the page for your city before you buy.</p>

        <p className="mt-8 max-w-2xl text-base font-bold">{BROKER_PASS_LINE}</p>
        <div className="mt-3 max-w-2xl"><PassQuick where="brokers" /></div>

        <h2 className="mt-12 text-2xl font-extrabold">Who uses it</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {WHO.map((w) => (
            <div key={w.who} className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-[#111c30]">
              <h3 className="text-lg font-bold">{w.who}</h3>
              <p className="mt-2 text-sm text-slate-700 dark:text-slate-300">{w.why}</p>
            </div>
          ))}
        </div>

        <h2 className="mt-12 text-2xl font-extrabold">What you get every Monday</h2>
        <ul className="mt-4 list-disc space-y-2 pl-5 text-slate-700 dark:text-slate-300">
          <li>Every new private commercial project of $50,000 or more in your market: what it is, where it is, its size and cost where the record gives them, and where it stands.</li>
          <li>Early plans and rezonings first, in the markets whose records carry them: projects filed before any permit.</li>
          <li>The owner, the contractor and the architect or engineer wherever the public record names a company.</li>
          <li>What moved this week: projects from earlier lists whose status changed.</li>
        </ul>

        <h2 className="mt-12 text-2xl font-extrabold">Three projects from the list, names left off</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {samples.map((s) => (
            <div key={`${s.what}-${s.where}`} className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-[#111c30]">
              <p className="text-xs font-bold uppercase tracking-wide text-amber-600">{s.region}</p>
              <p className="mt-2 font-semibold">{s.what}</p>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{s.where}</p>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{s.stage}</p>
            </div>
          ))}
        </div>

        <h2 className="mt-12 text-2xl font-extrabold">Plans</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {PRIVATE_PLANS.map((p) => (
            <div key={p.id} className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-[#111c30]">
              <p className="text-lg font-bold">{p.name}</p>
              <p className="mt-1 text-2xl font-extrabold">{p.price}</p>
              <p className="mt-2 text-sm text-slate-700 dark:text-slate-300">{p.covers}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 max-w-3xl text-base font-semibold">{BROKER_PLAN_STEER}</p>
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">Markets: {PRIVATE_MARKETS.join(", ")}. {PRIVATE_SEABOARD_LINE}</p>
        <a href="/pricing" className="mt-6 inline-flex min-h-[52px] items-center justify-center rounded-full bg-amber-400 px-8 py-3 text-base font-extrabold uppercase tracking-wide text-slate-950 hover:bg-amber-300">
          Pick your markets →
        </a>
        <p className="mt-6 max-w-3xl text-sm text-slate-600 dark:text-slate-400">
          Month to month until you cancel. Monthly payments are not refunded. The list comes from public records: plans change, get delayed
          or get cancelled, and a project on the list is not a promise of work. Contrax does not verify the companies named in a record.
        </p>
      </main>
    </div>
  );
}
