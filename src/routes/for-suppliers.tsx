import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";
import { PRIVATE_MARKETS, PRIVATE_PLANS, PRIVATE_SEABOARD_LINE } from "~/lib/private-list";
import { PRIVATE_COUNTS_AS_OF, PRIVATE_EARLY_COUNT, PRIVATE_NAMED_COUNT, PRIVATE_STARTING_COUNT, PRIVATE_TOTAL_COUNT, privateNumber, privateSampleSpread } from "~/lib/private-list-sample";
import { getPrivateLiveCounts } from "~/lib/live-counts";
import { HOME_NAMED_LABEL, shownCounts } from "~/lib/private-samples";
import { PassQuick } from "~/components/PassQuick";
import { SUPPLIER_PASS_LINE, SUPPLIER_PLAN_STEER } from "~/lib/home-private";

/**
 * /for-suppliers — the Private Projects List pitched to the people who sell to contractors
 * (owner 2026-12-20: "yes" to a supplier version, then "do all that is still open"). The same list
 * and the same plans; what changes is the reason to buy. A permit that names a contractor is a
 * customer with a funded job. No names appear here: that is the paid list.
 */
const title = "Private Construction Projects for Suppliers and Rental Yards | Contrax";
const description = "Material suppliers, equipment rental yards and staffing firms: see which contractors have permitted private commercial jobs in your market, from public records, every Monday.";
const url = "https://www.contrax.company/for-suppliers";

export const Route = createFileRoute("/for-suppliers")({
  loader: async () => ({ counts: await getPrivateLiveCounts() }),
  component: ForSuppliersPage,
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
  { who: "Material suppliers", why: "Concrete, lumber, steel, drywall, roofing, electrical and plumbing supply. A permit gives you the job's size and cost, and the contractor buying for it." },
  { who: "Equipment rental yards", why: "Lifts, excavators, compaction, pumps, fencing and trailers. Site work and new buildings on the list are jobs about to need iron." },
  { who: "Staffing and labor firms", why: "A contractor named on several new permits at once is a contractor who needs hands this month." },
  { who: "Bonding and insurance agents", why: "Every new project is an owner asking a contractor for a certificate before work starts." },
];

function ForSuppliersPage() {
  const samples = privateSampleSpread(3);
  // Owner 2026-12-23 ("Only do 4"): the same live counts the homepage shows, and the $19 pass on the page itself.
  const shown = shownCounts(Route.useLoaderData().counts, { total: PRIVATE_TOTAL_COUNT, early: PRIVATE_EARLY_COUNT, starting: PRIVATE_STARTING_COUNT, named: PRIVATE_NAMED_COUNT });
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-white">
      <SiteHeader />
      <main className="mx-auto max-w-[1120px] px-4 py-10 sm:px-6 sm:py-16">
        <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-amber-600">For suppliers, rental yards and staffing firms</p>
        <h1 className="mt-3 max-w-3xl text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">A contractor with a new permit is a customer with a funded job</h1>
        <p className="mt-5 max-w-3xl text-lg text-slate-700 dark:text-slate-300">
          Contrax reads public permit and plan records coast to coast every day and sends you the private commercial projects in your
          market, with the contractor, owner, architect or engineer and phone number wherever the record gives them. You stop cold-calling
          a directory and start calling companies that have work right now.
        </p>

        <div className="mt-8 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-[#111c30]">
            <p className="text-3xl font-extrabold">{privateNumber(shown.starting)}</p>
            <p className="mt-1 font-semibold">sites starting and permits filed</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-[#111c30]">
            <p className="text-3xl font-extrabold">{privateNumber(shown.named)}</p>
            <p className="mt-1 font-semibold">{shown.live ? HOME_NAMED_LABEL : "name who is running the job"}</p>
          </div>
        </div>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{shown.live ? "Counts are read from the list today" : `Counted ${PRIVATE_COUNTS_AS_OF}`}, across every market. Not every record names a contractor, and coverage differs by market.</p>

        <p className="mt-8 max-w-2xl text-base font-bold">{SUPPLIER_PASS_LINE}</p>
        <div className="mt-3 max-w-2xl"><PassQuick where="suppliers" /></div>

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
          <li>Every new private commercial project of $50,000 or more in your market: what it is, where it is, what it costs and where it stands.</li>
          <li>The contractor, the owner and the architect or engineer, with a phone number, wherever the public record gives them.</li>
          <li>Who is building right now: the contractors named on the most projects in the last 90 days.</li>
          <li>On the All-Access plan, a spreadsheet file you can sort by town, cost or contractor and hand to your sales team.</li>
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
        <p className="mt-4 max-w-3xl text-base font-semibold">{SUPPLIER_PLAN_STEER}</p>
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
