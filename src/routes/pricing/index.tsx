import { useEffect, useState, type MouseEvent } from "react";
import { CheckoutTrust } from "~/components/CheckoutTrust";
import { createFileRoute } from "@tanstack/react-router";
import { BidValueCalculator } from "~/components/BidValueCalculator";
import { EmailSample } from "~/components/EmailSample";
import { SiteHeader } from "~/components/SiteHeader";
import { yearlyAlsoText, YEARLY_NO_REFUND } from "~/lib/unlock-plan-choice";
import { holidaySaleOn } from "~/lib/holiday-sale";
import { HolidaySaleBanner } from "~/components/HolidaySaleBanner";
import { PLAN_COPY, upgradeFeatures } from "~/lib/plan-features";
import { redirectToCheckout } from "~/lib/checkout";
import { STARTER_FIRST_MONTH_NOTE, STARTER_FIRST_MONTH_PRICE } from "~/lib/starter-offer";
import {
  PRICING_YEARLY_FIRST,
  YEARLY_FIRST_BADGE,
  YEARLY_FIRST_HERO,
  YEARLY_FIRST_HREF,
  YEARLY_FIRST_LIST_LINE,
  YEARLY_FIRST_MONTHLY_LINK,
  YEARLY_FIRST_NOTE,
  YEARLY_FIRST_PRICE,
  YEARLY_FIRST_PRICE_TAIL,
  starterButtonLabel,
  starterPriceWords,
} from "~/lib/pricing-yearly-first";
import { STATE_NAMES } from "~/lib/contract-map";
import { getNearYou, type NearYou } from "~/lib/near-you";
import { pricingDue, pricingListContext, type PricingListContext } from "~/lib/pricing-context";
import { trackEvent } from "~/lib/track";
import { SERVICES, SERVICES_PATH, servicePath } from "~/lib/services";
import { PRIVATE_LIST_PATH, PRIVATE_LIST_TERMS, PRIVATE_PRICING_LIVE, PRICING_MARKETS_SUMMARY } from "~/lib/private-list";
import { SeaboardLine } from "~/components/SeaboardLine";
import { PrivatePlans } from "~/components/PrivatePlans";
import { JobSample } from "~/components/JobSample";
import { SUPPLIER_LINK_BUTTON, SUPPLIER_LINK_LINE } from "~/lib/home-private";
import { PRIVATE_EARLY_COUNT, PRIVATE_NAMED_COUNT, PRIVATE_STARTING_COUNT, PRIVATE_TOTAL_COUNT, privateNumber } from "~/lib/private-list-sample";
import { getPrivateLiveCounts } from "~/lib/live-counts";
import { HOME_NAMED_LABEL, shownCounts } from "~/lib/private-samples";

// Owner 2026-10-19 (item 6): descriptive title (prices in the title itself);
// og:title / twitter:title read the same string. The meta descriptions are
// unchanged — they already carry the prices.
// Owner 2026-12-21: the browser tab and search result still said government bid alerts at $12.
const PAGE_TITLE = "Pricing: Private Construction Project Lists from $49 a Month";
const META_DESCRIPTION =
  "The Contrax Private Projects List: one market for $49 a month, four for $129, every market for $249. Or see one market's full list for 14 days for $19.";

export const Route = createFileRoute("/pricing/")({
  loader: async () => ({ counts: await getPrivateLiveCounts() }),
  component: PricingPage,
  head: () => ({
    meta: [
      { title: PAGE_TITLE },
      { name: "description", content: META_DESCRIPTION },
      { name: "robots", content: "index, follow" },
      { property: "og:title", content: PAGE_TITLE },
      { property: "og:description", content: META_DESCRIPTION },
      { property: "og:image", content: "https://www.contrax.company/logo-square.png" },
      { property: "og:image:type", content: "image/png" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: PAGE_TITLE },
      { name: "twitter:description", content: META_DESCRIPTION },
      { name: "twitter:image", content: "https://www.contrax.company/logo-square.png" },
    ],
    links: [{ rel: "canonical", href: "https://www.contrax.company/pricing" }],
  }),
});

// Owner 2026-10-19 (item 1): the value anchor printed under the price on the
// Starter and Professional cards, verbatim. It is a price comparison, not a
// feature bullet, so it renders directly under the price, not in the list.
const VALUE_ANCHOR =
  "Paid alert services run $49-149 a month for watching portals. Enterprise intelligence starts around $6,000 a year. Starter is $12 a month.";

/** Yearly = 10 × monthly (2 months free) — mirrors ANNUAL_UNIT_AMOUNTS in src/lib/stripe.ts and /upgrade. */
const plans = [
  {
    name: "Starter",
    price: 12,
    yearly: 90,
    slug: "starter",
    href: "/upgrade?plan=starter",
    headline: "Every new bid in your trade and states, emailed at 6 AM.",
    description: PLAN_COPY.starter.description,
    // The yearly line is dropped here because the Monthly/Yearly switch below
    // carries it now (owner 2026-10-19, item 3) — same helper /upgrade uses.
    features: upgradeFeatures(PLAN_COPY.starter.features),
    cta: "Choose Starter",
    // CEO pricing call 2026-10-21: Starter, with its $5 first month, is the
    // recommended card; Professional stays beside it at $79.
    featured: true,
  },
  {
    name: "Professional",
    price: 79,
    yearly: 790,
    slug: "professional",
    href: `/signup?plan=professional&next=${encodeURIComponent("/upgrade?plan=professional")}`,
    headline: "Everything in Starter, plus who won last time and for how much.",
    description: PLAN_COPY.professional.description,
    features: upgradeFeatures(PLAN_COPY.professional.features),
    cta: "Choose Professional",
    featured: false,
  },
  // Owner 2026-10-20: Agency now ships multi-client workspaces (owner decision
  // 10-20; migration 068 prod-applied) — up to 10 client workspaces each with
  // own matches/saved bids/CRM, CRM Pro across all workspaces (2,500 cap),
  // cross-client dashboard (P2 #801), per-client CSV export (P3 #802). The card
  // claims only shipped features. Deliberately NOT claimed: team seats
  // (workspaces are per-login, not multi-user seats), anything beyond the
  // 10-workspace / 2,500-contact caps.
  {
    name: "Agency",
    price: 199,
    yearly: 1990,
    slug: "agency",
    href: "/signup?plan=agency",
    headline: null,
    description: PLAN_COPY.agency.description,
    // Same shared copy and the same yearly-line strip as Starter/Professional:
    // the Monthly/Yearly switch above carries the yearly price.
    features: upgradeFeatures(PLAN_COPY.agency.features),
    cta: "Choose Agency",
    featured: false,
  },
];

// Every FAQ actually rendered on the page. The render AND the FAQPage
// structured data read this ONE array, so the markup can never drift from what
// visitors read (4 items; owner 2026-11-06: one offer, no plan comparisons).
const FAQS = [
  // Owner 2026-11-30: his own wording for these, after a person looking for a job paid for a yearly plan.
  { q: "Is Contrax a job board for individuals?", a: "No. Contrax is a commercial bidding platform for businesses and contractors looking to bid on government contracts—not a job board for individual employment." },
  { q: "What do I get?", a: "Every new government bid in your trade and states, delivered to your inbox at 6 AM Eastern every morning—plus direct links to the official notice and bid documents for every listing on Contrax. City, county, state, and federal contracts, matched to what your business does." },
  { q: "Is there a free trial?", a: "Instead of a free trial, Starter costs $12 a month. That includes the daily bid email across every state and trade. It renews each month until you cancel, and we email you a reminder three days before each charge." },
  { q: "Can I cancel?", a: "Yes. Cancel in Settings and your access continues until the end of your current billing period. All sales are final—there are no refunds for partial months, and yearly plans ($90/year) are non-refundable." },
  { q: "What payment methods do you accept?", a: "We accept all major credit and debit cards through Stripe." },
];

// Structured data (owner 2026-10-19, item 4). Product offers come from the SAME
// `plans` array the cards render, so a price change cannot leave the markup
// stating a stale figure.
const PROD_URL = "https://www.contrax.company";
const pricingJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Product",
      name: "Contrax",
      description:
        "Contract intelligence for small businesses pursuing US government set-aside contracts: Government bid alerts, AI Executive Briefs, incumbent pricing and a bid pipeline.",
      brand: { "@type": "Brand", name: "Contrax" },
      url: `${PROD_URL}/pricing`,
      offers: [
        // Owner 2026-11-29 ("close it"): free accounts are closed, so no $0 Basic offer is listed.
        ...plans.flatMap((p) => [
          {
            "@type": "Offer",
            name: p.name,
            description: PLAN_COPY[p.slug as "starter" | "professional" | "agency"].description,
            price: String(p.price),
            priceCurrency: "USD",
            category: "subscription",
            url: `${PROD_URL}${p.href}`,
            availability: "https://schema.org/InStock",
            priceSpecification: {
              "@type": "UnitPriceSpecification",
              price: String(p.price),
              priceCurrency: "USD",
              unitCode: "MON",
            },
          },
          {
            "@type": "Offer",
            name: `${p.name} (yearly)`,
            description: PLAN_COPY[p.slug as "starter" | "professional" | "agency"].description,
            price: String(p.yearly),
            priceCurrency: "USD",
            category: "subscription",
            url: `${PROD_URL}${p.href}`,
            availability: "https://schema.org/InStock",
            priceSpecification: {
              "@type": "UnitPriceSpecification",
              price: String(p.yearly),
              priceCurrency: "USD",
              unitCode: "ANN",
            },
          },
        ]),
      ],
    },
    {
      "@type": "FAQPage",
      mainEntity: FAQS.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
      })),
    },
  ],
};

/**
 * The list the visitor came from, above everything else on pricing (owner 2026-12-09, "1,2"): its
 * count, a few real titles with place and due date, and the Starter button. Titles, places and due
 * dates are what the list page already shows; nothing locked is shown here.
 */
function PricingListBox({ list, onStart, href, yearlyFirst }: { list: PricingListContext; onStart: (e: MouseEvent) => void; href: string; yearlyFirst: boolean }) {
  const what = `${list.name} ${list.label.toLowerCase()}`;
  return (
    <div className="mx-auto mb-10 max-w-2xl overflow-hidden rounded-2xl border-2 border-amber-400 bg-white text-left shadow-md">
      <div className="bg-[#0a1f44] px-5 py-4 text-white">
        <p className="text-xs font-bold uppercase tracking-widest text-amber-300">You were just looking at</p>
        <p className="mt-1 text-xl font-bold leading-tight sm:text-2xl">
          {list.count.toLocaleString("en-US")} {what} bids open right now
        </p>
        <p className="mt-1 text-sm text-slate-200">{yearlyFirst ? YEARLY_FIRST_LIST_LINE : `$${STARTER_FIRST_MONTH_PRICE} a month unlocks every one, with the official notice and bid documents.`}</p>
      </div>
      {list.rows.length > 0 ? (
        <ul className="divide-y divide-slate-200">
          {list.rows.map((r) => (
            <li key={`${r.title}|${r.due ?? ""}`} className="flex items-center justify-between gap-3 px-5 py-3">
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold text-slate-900">{r.title}</span>
                {r.place ? <span className="block truncate text-xs text-slate-600">{r.place}</span> : null}
              </span>
              {pricingDue(r.due) ? (
                <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">Due {pricingDue(r.due)}</span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="border-t border-slate-200 bg-slate-50 px-5 py-4">
        <a
          href={href}
          onClick={onStart}
          className="block w-full rounded-xl bg-amber-400 px-6 py-3.5 text-center text-base font-bold text-slate-950 shadow hover:bg-amber-300 active:scale-[0.98]"
        >
          Unlock all {list.count.toLocaleString("en-US")} for {starterPriceWords(yearlyFirst)} →
        </a>
        <a href={list.path} className="mt-2 block text-center text-xs font-semibold text-blue-700 underline underline-offset-2">
          Back to the {what} list
        </a>
      </div>
    </div>
  );
}

function PricingPage() {
  const shown = shownCounts(Route.useLoaderData().counts, { total: PRIVATE_TOTAL_COUNT, early: PRIVATE_EARLY_COUNT, starting: PRIVATE_STARTING_COUNT, named: PRIVATE_NAMED_COUNT });
  // Owner 2026-10-19 (item 3): same Monthly/Yearly switch as /upgrade. The
  // displayed price swaps in place; monthly is the default.
  // Owner 2026-11-06 ("simplify the offer"): one price, monthly; no yearly toggle.
  const interval = "month" as "month" | "year";
  // Owner 2026-10-29 ("The New York visitor visited pricing and left"): half of
  // pricing visitors left from it within seconds, and on a phone the first
  // screen had no price and no button. The hero now carries the visitor's own
  // state's live open-bid count and the Starter button; client-fetched so the
  // page stays cacheable, and nothing renders until there is a real count.
  const [near, setNear] = useState<NearYou | null>(null);
  useEffect(() => {
    let alive = true;
    getNearYou()
      .then((d) => {
        if (alive && d.state && d.open > 0) setNear(d);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  // Owner 2026-12-09 ("1,2"): the state-and-trade list this visitor was just reading, if any.
  const [list, setList] = useState<PricingListContext | null>(null);
  useEffect(() => {
    setList(pricingListContext());
  }, []);
  // Owner 2026-12-10 ("2,3"): the yearly plan leads once the switch is on (off until the price read).
  const yearlyFirst = PRICING_YEARLY_FIRST;
  const starterHref = yearlyFirst ? YEARLY_FIRST_HREF : plans.find((p) => p.slug === "starter")?.href ?? "/upgrade?plan=starter";
  // Owner 2026-10-30 ("3"): the button says what $5 opens in the visitor's own
  // state, using the same live count as the line above it.
  const starterLabel = starterButtonLabel(yearlyFirst, {
    list: list ? { count: list.count, what: `${list.name} ${list.label.toLowerCase()}` } : null,
    near: near ? { open: near.open, stateName: STATE_NAMES[near.state] ?? near.state } : null,
  });
  const startStarter = (where: string) => (e: MouseEvent) => {
    trackEvent("pricing_starter_click", yearlyFirst ? `${where}:year` : where);
    e.preventDefault();
    if (yearlyFirst) void redirectToCheckout("starter", { interval: "year" });
    else void redirectToCheckout("starter");
  };
  // Owner 2026-12-20: no government bids from this day forward, so the page sells the three Private
  // Projects List plans and nothing else. Members who already paid keep their access until it runs out.
  if (PRIVATE_PRICING_LIVE) {
    return (
      <div className="min-h-screen bg-[#f3f6fb] text-[#0f1f38]">
        <SiteHeader />
        <section className="mx-auto max-w-6xl px-5 py-14 sm:px-8 sm:py-20">
          <p className="text-center text-xs font-extrabold uppercase tracking-widest text-amber-600">Contrax Private Projects List</p>
          <h1 className="mt-3 text-center text-3xl font-extrabold tracking-tight text-[#0a1f44] sm:text-5xl">Pick how much of the list you want</h1>
          <p className="mx-auto mt-4 max-w-2xl text-center text-base text-slate-600 sm:text-lg">
            {privateNumber(shown.total)} private building projects coast to coast, read from state, city and county records.{" "}
            {privateNumber(shown.named)} of them {shown.live ? HOME_NAMED_LABEL : "name who is running the job"}.{" "}
            <a href={`${PRIVATE_LIST_PATH}?source=pricing`} className="font-bold text-blue-700 underline">See what is on the list</a>
          </p>
          {/* Owner 2026-12-23 ("yes"): the six-line market list pushed the $19 box down the page. One line here; the full list opens on a tap. */}
          <details className="mx-auto mt-3 max-w-2xl text-center text-sm text-amber-700 sm:text-base">
            <summary className="cursor-pointer font-extrabold">{PRICING_MARKETS_SUMMARY}</summary>
            <p className="mt-2"><SeaboardLine /></p>
          </details>
          <div className="mt-10">
            <PrivatePlans where="pricing" />
            <div className="mx-auto mt-8 max-w-3xl"><JobSample where="pricing" /></div>
            <p className="mx-auto mt-6 max-w-3xl text-center text-sm text-slate-600 dark:text-slate-300">
              {SUPPLIER_LINK_LINE}. <a href="/for-suppliers" className="font-extrabold underline">{SUPPLIER_LINK_BUTTON}</a>
            </p>
          </div>
          <p className="mx-auto mt-8 max-w-2xl text-center text-sm text-slate-500">
            These come from public records and published reports. Plans change, get delayed or get cancelled, and the list is not a promise of work.
            Already a Contrax member? Your access runs until the time you paid for ends.
          </p>
        </section>
      </div>
    );
  }
  return (
    <div className="min-h-screen bg-white">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(pricingJsonLd) }}
      />
      <SiteHeader />
      <HolidaySaleBanner where="pricing" />

      {/* Hero */}
      <section className="pricing-section py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-6">
          {list ? <PricingListBox list={list} onStart={startStarter("list_box")} href={starterHref} yearlyFirst={yearlyFirst} /> : null}
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-bold uppercase tracking-widest text-slate-500">For contractors</p>
            <h1 className="mt-1 text-sm font-semibold uppercase tracking-widest text-amber-600">Pricing</h1>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
              Never miss a bid in your trade again
            </h2>
            <p className="mt-4 text-lg text-gray-600">
              {yearlyFirst ? YEARLY_FIRST_HERO : "Most businesses start with Starter: every new bid in your trade and states, in your inbox at 6 AM. It is $12 a month."}
            </p>
            {near && (
              <p className="mt-5 text-base font-semibold text-slate-900">
                📍 {near.open.toLocaleString("en-US")} government bids open right now in {STATE_NAMES[near.state] ?? near.state}
                {near.newToday > 0 && (
                  <span className="text-emerald-700"> · {near.newToday.toLocaleString("en-US")} new today</span>
                )}
              </p>
            )}
            <div className="mt-6 flex flex-col items-center gap-3">
              <a
                href={starterHref}
                onClick={startStarter("hero")}
                className="inline-block w-full max-w-sm rounded-xl bg-amber-400 px-6 py-4 text-center text-base font-bold text-slate-950 shadow-md transition hover:bg-amber-300 active:scale-[0.98]"
              >
                {starterLabel} →
              </a>
            </div>
            {/* Owner 2026-10-30 (item 4): the merchandise before the plan cards. */}
            <EmailSample />
          </div>

          {/* Plan cards. Owner 2026-11-01 ("do all"): ONE card, Starter, so the
              page leads with one choice. Professional, Agency and the other
              products stay in `plans` (structured data, checkout) and are
              listed under "Other plans" below. */}
          <div className="mx-auto mt-10 grid max-w-md gap-8">
            {plans.filter((plan) => plan.slug === "starter").map((plan) => (
              <div
                key={plan.name}
                className={`relative flex flex-col rounded-2xl border bg-white p-8 shadow-sm transition-all hover:shadow-lg ${
                  plan.featured
                    ? "border-blue-500 ring-2 ring-blue-500/20 scale-[1.02] lg:scale-105"
                    : "border-gray-200"
                }`}
              >
                {plan.featured && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-blue-600 px-4 py-1 text-xs font-semibold uppercase tracking-wider text-white shadow-md">
                    {plan.slug === "starter" && yearlyFirst ? YEARLY_FIRST_BADGE : plan.slug === "starter" && interval === "month" ? "$12 a month" : "Recommended"}
                  </div>
                )}
                <div className="mb-6">
                  <h3 className="text-xl font-bold text-slate-900">
                    {plan.name}
                    {plan.slug === "agency" && (
                      <span className="font-medium text-gray-500"> — for teams and consultants</span>
                    )}
                  </h3>
                  {plan.headline && (
                    <p className="mt-2 text-base font-semibold text-slate-800">{plan.headline}</p>
                  )}
                  {plan.description && <p className="mt-1 text-sm text-gray-500">{plan.description}</p>}
                </div>
                <div className={plan.slug === "agency" ? "mb-6" : "mb-2"}>
                  {plan.slug === "starter" && yearlyFirst ? (
                    <>
                      <span className="text-4xl font-extrabold text-slate-900">{YEARLY_FIRST_PRICE}</span>
                      <span className="text-gray-500">{YEARLY_FIRST_PRICE_TAIL}</span>
                      <p className="mt-1 text-sm font-semibold text-emerald-700">{YEARLY_FIRST_NOTE}</p>
                      <p className="mt-2 text-sm text-slate-700">
                        <a
                          href="/upgrade?plan=starter"
                          onClick={(e) => {
                            trackEvent("pricing_monthly_click", "card");
                            e.preventDefault();
                            void redirectToCheckout("starter");
                          }}
                          className="font-semibold text-blue-700 underline underline-offset-4 hover:text-blue-600"
                        >
                          {YEARLY_FIRST_MONTHLY_LINK}
                        </a>
                      </p>
                    </>
                  ) : (
                    <>
                  <span className="text-4xl font-extrabold text-slate-900">
                    ${interval === "month" ? plan.price : plan.yearly.toLocaleString("en-US")}
                  </span>
                  <span className="text-gray-500">{interval === "month" ? "/month" : "/year"}</span>
                  {interval === "month" && plan.slug === "starter" && (
                    <p className="mt-1 text-sm font-semibold text-emerald-700">{STARTER_FIRST_MONTH_NOTE}</p>
                  )}
                  {/* Owner 2026-11-30 ("yes"): the yearly price and its no-refund line, as on the homepage. */}
                  {plan.slug === "starter" && (
                    <p className="mt-2 text-sm text-slate-700">
                      <a
                        href="/upgrade?plan=starter&interval=year"
                        onClick={() => trackEvent("pricing_yearly_click", "card")}
                        className="font-semibold text-blue-700 underline underline-offset-4 hover:text-blue-600"
                      >
                        {yearlyAlsoText(holidaySaleOn())}
                      </a>{" "}
                      <span className="text-slate-500">{YEARLY_NO_REFUND}</span>
                    </p>
                  )}
                    </>
                  )}
                  {interval === "year" && (
                    <p className="mt-1 text-sm text-emerald-700">
                      ${(plan.price * 12).toLocaleString("en-US")} if paid monthly. You save $
                      {(plan.price * 12 - plan.yearly).toLocaleString("en-US")}.
                    </p>
                  )}
                </div>
                {/* Phones: the Starter button right under the price, so buying
                    never means scrolling past the whole feature list. */}
                {plan.slug === "starter" && interval === "month" && (
                  <a
                    href={plan.slug === "starter" ? starterHref : plan.href}
                    onClick={startStarter("card_top")}
                    className="mb-4 block w-full rounded-xl bg-amber-500 px-6 py-3 text-center text-sm font-semibold text-white transition-all active:scale-[0.98] md:hidden"
                  >
                    {starterLabel}
                  </a>
                )}
                {/* Owner 2026-10-19 (item 1): value anchor, directly under the price. */}
                {plan.slug !== "agency" && (
                  <p className="mb-6 text-xs leading-relaxed text-gray-500">{VALUE_ANCHOR}</p>
                )}
                <ul className="mb-8 flex-1 space-y-3">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-3">
                      <svg
                        className={`mt-0.5 h-5 w-5 flex-shrink-0 ${plan.featured ? "text-blue-600" : "text-green-500"}`}
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2}
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                      <span className="text-sm text-gray-700">{feature}</span>
                    </li>
                  ))}
                </ul>
                <a
                  href={plan.slug === "starter" ? starterHref : plan.href}
                  onClick={(e) => {
                    // Pay first, account after (CEO 2026-10-22): monthly Starter
                    // opens Stripe directly; the link stays as the no-script path.
                    if (plan.slug !== "starter" || interval !== "month") return;
                    e.preventDefault();
                    if (yearlyFirst) {
                      trackEvent("pricing_starter_click", "card_bottom:year");
                      void redirectToCheckout("starter", { interval: "year" });
                    } else void redirectToCheckout("starter");
                  }}
                  className={`block w-full rounded-xl px-6 py-3 text-center text-sm font-semibold transition-all active:scale-[0.98] ${
                    plan.featured
                      ? "bg-amber-400 text-slate-950 hover:bg-amber-300"
                      : "border-2 border-slate-900 text-slate-900 hover:bg-slate-900 hover:text-white"
                  }`}
                >
                  {plan.slug === "starter" && interval === "month" ? starterButtonLabel(yearlyFirst, {}) : plan.cta}
                </a>
                {plan.slug === "starter" && interval === "month" ? <CheckoutTrust className="mt-2 text-center" /> : null}
              </div>
            ))}
          </div>

          {/* Owner 2026-10-27: the visitor's own numbers, next to the Starter price. */}
          <BidValueCalculator />

          {/* Owner 2026-12-18 ("put it on the pricing page"): the Private Projects List, right under the plans.
              Same honest counts as the homepage card and the list's own page; no project detail here. */}
          <div className="mx-auto mt-12 max-w-3xl rounded-2xl border-2 border-amber-400 bg-white p-6 text-left shadow-sm sm:p-8">
            <p className="text-xs font-bold uppercase tracking-widest text-amber-700">Private jobs · Virginia, Maryland and Washington, DC</p>
            <p className="mt-2 text-2xl font-bold text-slate-900">The Private Projects List: $99 a month</p>
            <p className="mt-2 text-sm text-slate-700">
              {privateNumber(PRIVATE_TOTAL_COUNT)} private building projects, not government work. {privateNumber(PRIVATE_EARLY_COUNT)} are plans filed before a builder is
              picked. {privateNumber(PRIVATE_STARTING_COUNT)} are sites starting or permits filed, and {privateNumber(PRIVATE_NAMED_COUNT)} of those name who is running the job. A new list
              arrives by email every Monday.
            </p>
            <p className="mt-2 text-xs text-slate-500">{PRIVATE_LIST_TERMS} Separate from the Starter plan.</p>
            <a
              href={`${PRIVATE_LIST_PATH}?source=pricing`}
              onClick={() => trackEvent("pricing_private_list_click", "card")}
              className="mt-4 inline-block rounded-xl bg-[#0a1f44] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#12306a]"
            >
              See the private jobs →
            </a>
          </div>

          {/* Owner 2026-12-09 ("1,2"): the $19 contractor offer leads; the supplier report (first since 2026-11-18) follows it. */}
          <div className="mx-auto mt-12 max-w-3xl rounded-2xl border-2 border-amber-500 bg-amber-50 p-6 text-left sm:p-8">
            <p className="text-xs font-bold uppercase tracking-widest text-amber-700">For businesses that sell to contractors</p>
            <p className="mt-2 text-2xl font-bold text-slate-900">The weekly supplier report: $199 a month</p>
            <p className="mt-2 text-sm text-slate-700">
              The public construction jobs opening in your state, federal awards and who won them, and contracts about to end. The paid step is the Territory plan, month to month (billed as the Contrax Agency plan).
            </p>
            <a href="/suppliers" className="mt-4 inline-block rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400">
              See this week's sample →
            </a>
          </div>

          {/* Owner 2026-12-15 ("yes"): the one-time done-for-you services, listed under the plans. */}
          <div className="mx-auto mt-10 max-w-3xl rounded-2xl border border-slate-200 bg-white p-6">
            <p className="text-xs font-bold uppercase tracking-widest text-amber-700">Done for you, one payment each</p>
            <p className="mt-2 text-2xl font-bold text-slate-900">We do the paperwork around the bid</p>
            <ul className="mt-4 divide-y divide-slate-100">
              {SERVICES.map((s) => (
                <li key={s.slug}>
                  <a
                    href={`${servicePath(s)}?source=pricing`}
                    onClick={() => trackEvent("pricing_service_click", s.slug)}
                    className="flex items-baseline justify-between gap-4 py-3 no-underline hover:bg-slate-50"
                  >
                    <span>
                      <span className="block font-semibold text-slate-900">{s.name}</span>
                      <span className="block text-sm text-slate-600">{s.short}</span>
                    </span>
                    <span className="shrink-0 font-bold text-slate-900">{s.price}</span>
                  </a>
                </li>
              ))}
            </ul>
            <a href={`${SERVICES_PATH}?source=pricing`} className="mt-4 inline-block text-sm font-bold text-blue-700 hover:text-blue-800">
              See what each one includes →
            </a>
          </div>

          {/* Footer notes */}
          
          {/* Owner 2026-11-03 ("do 2 and 3"): one product until there are
              paying customers. The other plans and products stay reachable by
              their own links but are no longer listed here. */}
        </div>
      </section>

      {/* FAQ */}
      <section className="bg-gray-50 py-16 sm:py-20">
        <div className="mx-auto max-w-3xl px-6">
          <h2 className="text-2xl font-bold text-slate-900 text-center">Frequently asked questions</h2>
          <div className="mt-10 space-y-6">
            {FAQS.map((faq) => (
              <div key={faq.q} className="rounded-xl bg-white border border-gray-200 p-5">
                <h3 className="font-semibold text-slate-900">{faq.q}</h3>
                <p className="mt-2 text-sm text-gray-600">{faq.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
