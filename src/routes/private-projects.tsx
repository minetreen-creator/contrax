import { useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";
import { trackEvent } from "~/lib/track";

/**
 * /private-projects — a test page for a second list beside the government bids: private commercial
 * projects around Richmond that are still early (owner 2026-12-17: "maybe this is something we can
 * make a business model out of as well"; "yes" to building this page and seeing it first).
 *
 * Open to anyone with the link (owner 2026-12-17: "open the private preview"), so his Facebook post
 * has somewhere to send people. Still not listed by search engines and not linked from the site:
 * it is a test, not yet a product.
 *
 * No freebies (owner 2026-12-17: "I don't think we should GIVE these away!"): each project is
 * described, not named, and the page offers no free copy. The full list is for people who pay. Nothing here is counted
 * as a government bid, and no number on this page is invented: the eight projects are the ones in
 * the 2026-12-17 sample issue.
 */
export const Route = createFileRoute("/private-projects")({
  head: () => ({
    meta: [
      { title: "Private Commercial Projects Around Richmond, Before a Builder Is Picked | Contrax" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: PrivateProjectsPage,
});

const PRIVATE_LIST_PRICE = "$149 a month";
const SAMPLE_EMAIL = "contrax.companyllc@gmail.com";
const SAMPLE_SUBJECT = "I want the private projects list";

/** The 2026-12-17 sample issue, described without naming the owner, tenant or developer. */
const PRIVATE_SAMPLE: { what: string; where: string; stage: string }[] = [
  { what: "14,400 sq ft building converted to a 24-hour childcare center", where: "Eastern Henrico", stage: "Rezoning stage, opening planned for 2028" },
  { what: "Phased interior renovation of a shopping mall", where: "Chesterfield", stage: "First phase starts in January, later phases ahead" },
  { what: "3,500 sq ft cafe and market build-out", where: "Short Pump", stage: "Planning, opening targeted for summer 2027" },
  { what: "Showroom and restaurant build-out for a national retailer", where: "Short Pump", stage: "Planning" },
  { what: "About 10 new buildings plus reuse of older ones, with street-level retail", where: "Richmond, West Broad Street", stage: "Preliminary site plan filed in November" },
  { what: "Four warehouses, 641,000 sq ft in all", where: "Henrico, near the airport", stage: "County board vote expected in January" },
  { what: "Two warehouses, more than 313,000 sq ft", where: "Henrico, off Mechanicsville Turnpike", stage: "Plans under county review" },
  { what: "Grocery-anchored retail center on 23 acres", where: "Hanover", stage: "Zoning amendment requested" },
];

function PrivateProjectsPage() {
  useEffect(() => {
    trackEvent("private_projects_view");
  }, []);
  const mail = `mailto:${SAMPLE_EMAIL}?subject=${encodeURIComponent(SAMPLE_SUBJECT)}`;
  const ask = (where: string) => (
    <a
      href={mail}
      onClick={() => trackEvent("private_projects_sample_click", where)}
      className="mt-5 block w-full rounded-xl bg-amber-400 px-6 py-3 text-center text-base font-bold text-slate-950 hover:bg-amber-300"
    >
      Get the full list · {PRIVATE_LIST_PRICE} →
    </a>
  );
  return (
    <main className="min-h-screen bg-[#f5f7fa] text-[#0f1f38] dark:bg-[#0b1424] dark:text-[#e7edf7]">
      <SiteHeader />
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <p className="text-xs font-bold uppercase tracking-widest text-amber-600">Private work · Richmond area</p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">
          {PRIVATE_SAMPLE.length} private commercial projects that have not picked a builder yet
        </h1>
        <p className="mt-3 text-lg text-slate-700 dark:text-slate-300">
          These are not government bids and they are not out for bid. They are rezonings, site plans and tenant build-outs we
          found early, each one read against the public record or a named report.
        </p>
        {ask("top")}
        <p className="mt-2 text-center text-xs text-slate-500 dark:text-slate-400">
          Opens your email with the request written for you. We reply with how to subscribe.
        </p>

        <h2 className="mt-10 text-xl font-bold">This week's list</h2>
        <ul className="mt-4 space-y-3">
          {PRIVATE_SAMPLE.map((p, i) => (
            <li key={i} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-[#111c30]">
              <p className="font-semibold text-slate-900 dark:text-slate-100">{p.what}</p>
              <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">{p.where}</p>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{p.stage}</p>
              <p className="mt-2 text-xs font-semibold text-amber-700 dark:text-amber-400">Who is behind it and who to call: in the full list</p>
            </li>
          ))}
        </ul>

        <div className="mt-10 rounded-2xl border-2 border-amber-400 bg-white p-6 dark:bg-[#111c30]">
          <h2 className="text-xl font-bold">What the full list gives you</h2>
          <ul className="mt-3 space-y-2 text-slate-700 dark:text-slate-300">
            <li>✓ The project, the address and the size</li>
            <li>✓ Who owns it or who is moving in</li>
            <li>✓ Where it stands and the next date that matters</li>
            <li>✓ Whether a builder looks to be chosen already</li>
          </ul>
          <p className="mt-4 text-slate-700 dark:text-slate-300">
            The full list is <span className="font-semibold">{PRIVATE_LIST_PRICE}</span>, sent every Monday.
          </p>
          {ask("bottom")}
        </div>

        <p className="mt-8 text-sm text-slate-500 dark:text-slate-400">
          What this is not: a guarantee of work. Plans change, get delayed or get cancelled, and some of these owners may already be
          talking to a builder. We report what the record shows and say so when we are not sure.
        </p>
      </div>
    </main>
  );
}
