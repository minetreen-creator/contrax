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
      { title: "Private Building Projects Across Virginia, Found Early | Contrax" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: PrivateProjectsPage,
});

const PRIVATE_LIST_PRICE = "$99 a month";
const SAMPLE_EMAIL = "contrax.companyllc@gmail.com";
const SAMPLE_SUBJECT = "I want the private projects list";

/**
 * The 2026-12-17 list, described without naming the owner, tenant or developer. Every row comes from
 * a county agenda or a named published report read that day (owner 2026-12-17: "we need more than 8").
 * Some of these have plan approval already, so the page says "early", not "no builder yet".
 */
const PRIVATE_SAMPLE: { region: string; what: string; where: string; stage: string }[] = [
  { region: "Richmond area", what: "14,400 sq ft building converted to a 24-hour childcare center", where: "Eastern Henrico", stage: "Rezoning approved in November, opening planned for 2028" },
  { region: "Richmond area", what: "Phased interior renovation of a shopping mall", where: "Chesterfield", stage: "First phase starts in January, later phases ahead" },
  { region: "Richmond area", what: "3,500 sq ft cafe and market build-out", where: "Short Pump", stage: "Planning, opening targeted for summer 2027" },
  { region: "Richmond area", what: "Showroom and restaurant build-out for a national retailer", where: "Short Pump", stage: "Planning" },
  { region: "Richmond area", what: "New 23,200 sq ft retail building, tenants not yet named", where: "Short Pump", stage: "Planned, leasing under way" },
  { region: "Richmond area", what: "About 10 new buildings plus reuse of older ones, with street-level retail", where: "Richmond, West Broad Street", stage: "Preliminary site plan filed in November" },
  { region: "Richmond area", what: "Four warehouses, 641,000 sq ft in all", where: "Henrico, near the airport", stage: "County board vote expected in January" },
  { region: "Richmond area", what: "Two warehouses, more than 313,000 sq ft", where: "Henrico, off Mechanicsville Turnpike", stage: "Plans under county review" },
  { region: "Richmond area", what: "Grocery-anchored retail center on 23 acres, with three outparcels", where: "Hanover", stage: "Zoning amendment requested" },
  { region: "Richmond area", what: "Mixed-use center: a 135,000 sq ft grocery, restaurants, a hospital and up to 1,000 homes", where: "Chesterfield, Hull Street Road", stage: "Rezoning before the county board" },
  { region: "Richmond area", what: "350-unit senior living complex replacing a hotel, about $150 million", where: "Henrico, Virginia Center Parkway", stage: "Rezoning before the county board in December" },
  { region: "Richmond area", what: "New private school campus, kindergarten through 12th grade", where: "Henrico, East Parham Road", stage: "Zoning approved in November" },
  { region: "Richmond area", what: "Outdoor recreation and event venue with pools, courts and a splash pad", where: "Eastern Henrico, Osborne Turnpike", stage: "Rezoning recommended by the planning commission" },
  { region: "Richmond area", what: "Medical office building", where: "Henrico, near West Broad Street", stage: "Plan of development approved in October" },
  { region: "Richmond area", what: "Fitness club building in a new mixed-use district", where: "Western Henrico", stage: "Plan of development approved in October" },
  { region: "Richmond area", what: "Four-story, 110,600 sq ft mixed-use building with shops, plus 250 apartments", where: "Henrico, former church site", stage: "Plan of development on the October agenda" },
  { region: "Richmond area", what: "Seven-story building with 224 apartments, shops and a parking deck", where: "Henrico, Westwood area", stage: "Provisional use permit requested" },
  { region: "Richmond area", what: "Drive-through coffee shop", where: "Henrico, Staples Mill Road", stage: "Plan of development on the October agenda" },
  { region: "Richmond area", what: "New retail building at an existing shopping center, first tenant signed", where: "Henrico", stage: "Under development" },
  { region: "Richmond area", what: "33 for-sale townhomes on a former church site", where: "Richmond, Grove Avenue", stage: "Special use approved in November" },
  { region: "Richmond area", what: "176-unit mid-rise apartment building", where: "Richmond, Manchester", stage: "Planned" },
  { region: "Richmond area", what: "Gas station on 5.57 acres", where: "Chesterfield, Harrowgate Road", stage: "Conditional use heard December 15" },
  { region: "Richmond area", what: "Self-storage facility", where: "Chesterfield, Nature Way", stage: "Zoning case pending" },
  { region: "Richmond area", what: "Contractor yard and offices on 3.43 acres", where: "Chesterfield, Cogbill Road", stage: "Conditional use heard December 15" },
  { region: "Richmond area", what: "Technology park, scaled-down plan in seven development areas", where: "Goochland", stage: "Conditional use application filed December 15" },
  { region: "Richmond area", what: "Two data center buildings on 57 acres", where: "Petersburg", stage: "Rezoning before city council; planning commission recommended against" },
  { region: "Northern Virginia", what: "150,530 sq ft assisted living facility on 5.31 acres", where: "Prince William, Lake Manassas area", stage: "County board hearing January 19" },
  { region: "Northern Virginia", what: "Funeral home on 4.32 acres", where: "Prince William, Potomac district", stage: "Planning commission January 13" },
  { region: "Northern Virginia", what: "256 homes with 20,000 sq ft of retail on 130 acres", where: "Prince William, Nokesville", stage: "Rezoning under review" },
  { region: "Northern Virginia", what: "Fuel station with a drive-through on 4.15 acres", where: "Prince William, Potomac district", stage: "Rezoning under review" },
  { region: "Northern Virginia", what: "5,585 sq ft medical and dental office with a restaurant", where: "Prince William, Dumfries Road", stage: "Rezoning under review" },
  { region: "Northern Virginia", what: "97,925 sq ft self-storage building", where: "Prince William, Occoquan district", stage: "Rezoning under review" },
  { region: "Northern Virginia", what: "Pet care business fitting out an existing shop space", where: "Prince William, Gainesville", stage: "Special use permit under review" },
  { region: "Northern Virginia", what: "Drive-through and carry-out restaurant on 0.79 acres", where: "Prince William, Woodbridge", stage: "Special use permit under review" },
  { region: "Northern Virginia", what: "Small-business industrial space, storage and warehousing on 43 acres", where: "Prince William, Brentsville district", stage: "Rezoning pending" },
  { region: "Northern Virginia", what: "House of worship with warehousing and light industrial on 108 acres", where: "Prince William, Nokesville", stage: "Rezoning pending" },
  { region: "Northern Virginia", what: "150,000 sq ft data center on 4.89 acres", where: "Prince William, Brentsville district", stage: "Rezoning under review" },
  { region: "Northern Virginia", what: "Data center campus on 53 acres", where: "Prince William, Brentsville district", stage: "Rezoning under review" },
  { region: "Northern Virginia", what: "Data centers up to 85 feet with a substation on 42 acres", where: "Prince William, Brentsville district", stage: "Rezoning deferred" },
  { region: "Northern Virginia", what: "Data center space up to 3.8 million sq ft with a substation on 117 acres", where: "Prince William, Brentsville district", stage: "Rezoning pending" },
  { region: "Northern Virginia", what: "Industrial park with data centers on 229 acres", where: "Prince William, Brentsville district", stage: "Rezoning pending" },
  { region: "Northern Virginia", what: "Data centers and a substation on 83 acres", where: "Prince William, Brentsville district", stage: "Rezoning pending" },
  { region: "Northern Virginia", what: "Office complex replaced by up to 1,024 homes with shops on 11 acres", where: "Fairfax, Tysons", stage: "Rezoning approved in December" },
  { region: "Northern Virginia", what: "462 townhouses replacing a hospital campus", where: "Alexandria", stage: "Concept plan with the city" },
  { region: "Northern Virginia", what: "91-unit apartment building replacing three older ones", where: "Alexandria, Arlandria", stage: "City approvals sought late 2026" },
  { region: "Northern Virginia", what: "Indoor sports and events complex at a regional park", where: "Alexandria", stage: "City council vote pending" },
  { region: "Hampton Roads", what: "Childcare center on 2.1 acres beside 661 new homes", where: "Virginia Beach", stage: "Planning commission recommended approval December 9" },
  { region: "Hampton Roads", what: "Six-story mixed-use building", where: "Virginia Beach", stage: "Planning commission recommended approval December 9" },
  { region: "Roanoke and Lynchburg", what: "40,000 sq ft addition to a 25,000 sq ft medical facility", where: "Botetourt, Daleville", stage: "Announced" },
  { region: "Roanoke and Lynchburg", what: "Drive-through restaurant or small shop on two lots", where: "Lynchburg, Old Forest Road", stage: "Rezoning approved December 8" },
];

const REGIONS = ["Richmond area", "Northern Virginia", "Hampton Roads", "Roanoke and Lynchburg"];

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
        <p className="text-xs font-bold uppercase tracking-widest text-amber-600">Private work · Virginia</p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">
          {PRIVATE_SAMPLE.length} private building projects across Virginia, found early
        </h1>
        <p className="mt-3 text-lg text-slate-700 dark:text-slate-300">
          These are not government bids and they are not out for bid. They are rezonings, site plans and tenant build-outs, each
          one read against a county agenda or a named report. Most have not named a builder.
        </p>
        {ask("top")}
        <p className="mt-2 text-center text-xs text-slate-500 dark:text-slate-400">
          Opens your email with the request written for you. We reply with how to subscribe.
        </p>

        {REGIONS.map((region) => {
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
                    <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">{p.where}</p>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{p.stage}</p>
                    <p className="mt-2 text-xs font-semibold text-amber-700 dark:text-amber-400">Who is behind it and who to call: in the full list</p>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}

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
