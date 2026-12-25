/**
 * /for/{trade}: the Private Projects List explained for one trade (2026-12-25, after reading how
 * PlanHub pitches each trade on its own page). The same list at the same prices; what changes is
 * which projects matter to that trade and when to call. Nothing here is a count of matching
 * projects, because the list is not sorted by trade on the public site: subscribers who tell us
 * their trade get the closest matches first in their Monday email. No names appear. PURE.
 */
import type { Faq } from "./market-faq";
import { PRIVATE_MARKETS } from "./private-list";

export type TradePage = {
  slug: string;
  /** The matching choice in the checkout trade list (PRIVATE_TRADES), or "" when none fits. */
  tradeId: string;
  /** "Roofing contractors" */
  who: string;
  /** "roofing" */
  work: string;
  /** One line under the headline. */
  lead: string;
  /** The kinds of filings on the list that mean work for this trade. */
  jobs: readonly string[];
  /** When in a project's life this trade should call. */
  when: string;
  /** What to look at on an entry. */
  read: string;
};

export const TRADE_PAGES: readonly TradePage[] = [
  {
    slug: "electrical-contractors", tradeId: "electrical", who: "Electrical contractors", work: "electrical",
    lead: "Every new building, tenant build-out and change of use needs power, lighting and a panel schedule.",
    jobs: ["New commercial buildings and shells", "Tenant build-outs: offices, restaurants, clinics and shops", "Warehouse and industrial conversions that need new service", "Apartment and mixed-use buildings", "Renovations with a change of use, which usually means new circuits and life-safety work"],
    when: "Call the general contractor as soon as the permit is filed. On a tenant build-out the electrical package is often priced within days of the filing.",
    read: "Look at the type of work and the square footage first. A restaurant or medical build-out carries far more electrical per square foot than a plain office.",
  },
  {
    slug: "plumbing-contractors", tradeId: "plumbing", who: "Plumbing contractors", work: "plumbing",
    lead: "Restaurants, medical space, apartments and hotels are where the plumbing dollars are.",
    jobs: ["Restaurant and food-service build-outs", "Medical and dental offices", "Apartment, hotel and senior-living buildings", "New commercial buildings with underground work", "Tenant spaces adding restrooms or a break room"],
    when: "On new buildings, call while the project is still an early plan, since underground plumbing is priced early. On build-outs, call when the permit is filed.",
    read: "The use of the space tells you most of it. A change from retail to restaurant or clinic means new waste, vent and water lines.",
  },
  {
    slug: "hvac-contractors", tradeId: "hvac", who: "HVAC and mechanical contractors", work: "HVAC and mechanical",
    lead: "New shells need full systems, and every tenant that moves in reworks the ductwork.",
    jobs: ["New commercial and industrial shells", "Tenant build-outs and office reconfigurations", "Restaurants, which need hoods and make-up air", "Medical, lab and clean spaces", "Apartment and mixed-use buildings"],
    when: "Call the general contractor when the permit is filed. For new buildings, the mechanical package is usually let soon after the shell contractor is chosen.",
    read: "Square footage and use set the tonnage. A named contractor on the entry tells you exactly who is buying the mechanical work.",
  },
  {
    slug: "roofing-contractors", tradeId: "roofing", who: "Roofing contractors", work: "roofing",
    lead: "New buildings need a roof, and older buildings being renovated or converted often need a new one.",
    jobs: ["New warehouses, distribution buildings and shells", "Retail centers and standalone stores", "Apartment and mixed-use buildings", "Industrial redevelopments, where the roof is often the first thing replaced", "Re-roof permits on commercial buildings"],
    when: "On new construction, call during early plans or right when the permit is filed. On redevelopments, call the owner or the contractor as soon as the purchase is announced.",
    read: "Size is the number that matters. A 200,000 square foot warehouse is a 200,000 square foot roof.",
  },
  {
    slug: "concrete-contractors", tradeId: "concrete", who: "Concrete contractors", work: "concrete",
    lead: "Foundations, slabs, tilt-up panels, curbs and walks come first on every new building.",
    jobs: ["New commercial and industrial buildings", "Warehouses and distribution centers", "Apartment buildings and parking structures", "Site plans with new paving, curbs and sidewalks", "Additions to existing buildings"],
    when: "Concrete is bought first, so the early plans and rezonings are your leads. By the time a building permit is issued, the foundation is usually already let.",
    read: "Watch the early-stage entries: site plans, rezonings and planning cases. Those are the jobs with no contractor picked yet.",
  },
  {
    slug: "drywall-and-framing-contractors", tradeId: "framing", who: "Drywall and framing contractors", work: "drywall and framing",
    lead: "Every tenant build-out is walls, ceilings and finish, and apartments are thousands of sheets.",
    jobs: ["Office, retail and medical tenant build-outs", "Apartment and hotel buildings", "Industrial buildings being divided into suites", "Restaurant build-outs", "Interior renovations and reconfigurations"],
    when: "Call the general contractor when the permit is filed. Interior work is priced fast and often goes to whoever answers first.",
    read: "Interior build-outs are the bulk of most city lists. Sort by the newest filings and by size.",
  },
  {
    slug: "painting-contractors", tradeId: "painting", who: "Painting contractors", work: "painting",
    lead: "Painting is the last trade in, which means you have more time than anyone to get on the job.",
    jobs: ["Tenant build-outs of every kind", "Apartment and hotel buildings", "New commercial shells and warehouses", "Renovations and repositionings of older buildings", "Retail and restaurant refreshes"],
    when: "You can call weeks after the permit is issued and still be early. A named contractor on an issued permit is a live job that has not bought paint yet.",
    read: "Issued permits with a contractor named are your best entries: the job is real, funded and under way.",
  },
  {
    slug: "flooring-contractors", tradeId: "painting", who: "Flooring contractors", work: "flooring",
    lead: "Offices, clinics, shops, apartments and hotels all need floors near the end of the job.",
    jobs: ["Office and medical build-outs", "Retail and restaurant spaces", "Apartment, hotel and senior-living buildings", "School and daycare build-outs by private owners", "Renovations of older commercial space"],
    when: "Like painting, flooring is bought late. An issued permit that names the contractor is a job you can still get on.",
    read: "Square footage is the takeoff. The use of the space tells you whether it is carpet tile, resilient or polished concrete.",
  },
  {
    slug: "paving-and-site-work-contractors", tradeId: "sitework", who: "Paving and site work contractors", work: "paving and site work",
    lead: "Clearing, grading, utilities and asphalt come before any building, and the early plans are where they show up.",
    jobs: ["Site plans and land development plans", "Rezonings for new commercial and industrial sites", "New retail centers and standalone stores with parking lots", "Warehouses and truck courts", "Apartment communities"],
    when: "Call at the early-plan stage. Site work is the first contract let, often before the building permit is even filed.",
    read: "The early-stage count on each city page is your number. Those are plans and rezonings, before a builder is picked.",
  },
  {
    slug: "fire-protection-contractors", tradeId: "", who: "Fire protection contractors", work: "fire sprinkler and alarm",
    lead: "New buildings need full systems, and every change of layout or use means reworking heads and devices.",
    jobs: ["New warehouses and commercial shells", "Tenant build-outs that move walls and ceilings", "Changes of use, which often trigger sprinkler and alarm upgrades", "Apartment and hotel buildings", "Industrial buildings being divided into suites"],
    when: "Call the general contractor when the building permit is filed. Fire protection is usually let right behind the mechanical and electrical packages.",
    read: "A change of use or a building being split into suites is a strong sign of sprinkler and alarm work.",
  },
  {
    slug: "glass-and-glazing-contractors", tradeId: "", who: "Glass and glazing contractors", work: "glass and glazing",
    lead: "Storefronts, curtain wall and interior glass ride on retail, office and mixed-use work.",
    jobs: ["Retail centers and storefront replacements", "New office and mixed-use buildings", "Office build-outs with glass fronts and partitions", "Restaurant and showroom build-outs", "Facade renovations"],
    when: "On new buildings, call during early plans, since glazing has long lead times. On build-outs, call when the permit is filed.",
    read: "Retail and office entries are where the glass is. A facade renovation is almost all your trade.",
  },
  {
    slug: "post-construction-cleaning", tradeId: "cleaning", who: "Post-construction and commercial cleaning companies", work: "post-construction cleaning",
    lead: "Every finished job needs a final clean before the owner takes the keys, and then someone to keep it clean.",
    jobs: ["Tenant build-outs nearing completion", "New apartment and hotel buildings", "New retail, office and medical buildings", "Renovated commercial space", "Warehouses and industrial suites before a tenant moves in"],
    when: "You are the last call on the job. Issued permits from two to four months back are the projects finishing now.",
    read: "Look at issued permits with a contractor named. The contractor buys the final clean, and the owner or tenant buys the janitorial contract after.",
  },
];

export const tradeFromSlug = (slug: string): TradePage | null => TRADE_PAGES.find((t) => t.slug === String(slug || "").toLowerCase()) ?? null;
export const tradePath = (t: TradePage): string => `/for/${t.slug}`;
export const tradeTitle = (t: TradePage): string => `Private Commercial Construction Projects for ${t.who} | Contrax`;
export const tradeDescription = (t: TradePage, markets = PRIVATE_MARKETS.length): string => `${t.lead} See private commercial projects from public permit and planning records in ${markets} markets, and when ${t.work} work gets bought.`.slice(0, 300);

export function tradeFaq(t: TradePage, total: number): Faq[] {
  return [
    { q: `Does the list show only ${t.work} work?`, a: `No. It is every private commercial project in a market, from public permit and planning records. Subscribers who tell us their trade get the projects that name it at the top of their Monday email.` },
    { q: `How many projects are on the list?`, a: `${total.toLocaleString("en-US")} across all markets right now. Each market's page shows its own count and how many were filed in the last 30 days.` },
    { q: "Does it tell me who to call?", a: "Where the public record names the contractor, the owner or the architect, the paid list does too, with a phone number where the record gives one. Some cities' records name nobody, and each city page says so before you buy." },
    { q: "Which projects are still taking bids?", a: "The record does not say. You get the filing date, the stage and the size, so you start with the newest and call. " + t.when },
    { q: "What does it cost?", a: "$19 for one market for 7 days, one payment, and it does not renew. $49 a month for one market, $129 for up to four, $249 for every market, or $149 once for a report of every market." },
  ];
}
