import { rememberListPage } from "~/lib/checkout-resume";
import { tradePainLine } from "~/lib/trade-pain";
import { rememberListContext } from "~/lib/pricing-context";
import { useEffect } from "react";
import { PrivateBidsBlock } from "~/components/PrivateBidsBlock";
import { ReturnVisitLine } from "~/components/ReturnVisitLine";
import { createFileRoute } from "@tanstack/react-router";
import { OpenToAllBids } from "~/components/OpenToAllBids";
import {
  getRegionTradeData,
  OtherTradeLinks,
  regionBreadcrumbLd,
  regionTradeIndexable,
  RegionTradeView,
  RegionTradeAnswers,
  SeoLanding,
  seoHead,
  REGION_BIDS_ANCHOR,
  listCtaLabel,
} from "~/lib/seo-landing";
import { LandingSearch } from "~/components/LandingSearch";
import { PlannedBids } from "~/components/PlannedBids";
import { radarHrefFor, SEO_TRADE_BY_SLUG } from "~/lib/seo-trades";
import { FederalTradeFacts } from "~/components/FederalTradeFacts";
import { ENDING_FIRST_TRADES } from "~/lib/ending-pages";
import { findSubsPath, tradeWords } from "~/lib/sub-finder";
import { regionTradeDescription, regionTradeTitle } from "~/lib/region-trade-head";

// /contracts-in/{state}/{trade} — e.g. /contracts-in/virginia/janitorial.
// The trailing underscore on $state_ keeps this route un-nested, so it renders
// on its own rather than inside the /contracts-in/{state} page.
export const Route = createFileRoute("/contracts-in/$state_/$trade")({
  loader: ({ params }) =>
    getRegionTradeData({ data: { state: params.state, trade: params.trade } }),
  head: ({ loaderData }) => {
    const name = loaderData?.name;
    const label = loaderData?.trade?.label;
    const head = seoHead({
      // Owner 2026-11-27: the title leads with the page's own count of open bids and the month
      // (src/lib/region-trade-head.ts), the way the pages that outrank this one do.
      title:
        name && label
          ? regionTradeTitle({ label, name, count: loaderData?.count ?? 0, generatedAt: loaderData?.generatedAt })
          : "Government Contracts by State and Trade | Contrax",
      description:
        name && label
          ? regionTradeDescription({ label, name, count: loaderData?.count ?? 0, generatedAt: loaderData?.generatedAt })
          : "Open government contracts by state and trade, from federal, state and local sources.",
      canonical: `https://www.contrax.company/contracts-in/${(loaderData?.name ?? loaderData?.stateSlug ?? "").toLowerCase().replace(/\s+/g, "-")}/${loaderData?.trade?.slug ?? ""}`,
    });
    // Unknown combos, and pages with no open bids (in the state or nationwide) and no federal
    // facts, stay out of search results (src/lib/seo-landing.tsx regionTradeIndexable).
    if (!regionTradeIndexable(loaderData)) {
      head.meta = head.meta.map((m) =>
        "name" in m && m.name === "robots" ? { name: "robots", content: "noindex, follow" } : m,
      );
    }
    return head;
  },
  component: ContractsInStateTrade,
});

function ContractsInStateTrade() {
  // Remembered so a buyer who pays from here comes back here (owner 2026-12-03).
  useEffect(() => {
    rememberListPage(window.location.pathname);
  }, []);
  const data = Route.useLoaderData();
  // Owner 2026-12-09 ("1,2"): pricing shows this list's own name, count and a few titles.
  useEffect(() => {
    rememberListContext({ path: window.location.pathname, name: data.name, label: data.trade?.label, count: data.count, bids: data.bids });
  }, [data]);
  const trade = data.trade ? SEO_TRADE_BY_SLUG[data.trade.slug] : undefined;
  const name = data.name ?? "your state";
  const label = data.trade?.label ?? "Government";
  const radarHref = trade ? radarHrefFor(trade, data.code) : "/radar";
  // Owner 2026-11-03 ("do 2 and 3"): speak the trade's own words (a lawn crew
  // says mowing) and lead with what is open now and what comes next.
  const spoken = data.trade?.slug === "landscaping" ? "mowing & landscaping" : label.toLowerCase();
  // Trades where long contracts make open bids thin (src/lib/ending-pages.ts ENDING_FIRST_TRADES).
  // Owner 2026-12-14: on three trades the page opens with the contractor's own problem (src/lib/trade-pain.ts).
  const pain = tradePainLine(data.trade?.slug);
  const endingFirst = Boolean(data.trade && (ENDING_FIRST_TRADES as readonly string[]).includes(data.trade.slug) && data.federal?.ending?.count);
  const federalFacts = data.code && data.trade ? (
    <FederalTradeFacts data={data.federal} tradeSlug={data.trade.slug} tradeLabel={data.trade.label} stateCode={data.code} stateName={name} />
  ) : null;
  return (
    <SeoLanding
      eyebrow={`Live government bids · ${name}`}
      headline={`${name} ${spoken} bids`}
      subhead={<>
        {pain ? <span className="mb-2 block font-semibold text-white">{pain}</span> : null}
        {data.count === 0 && data.nationwideCount > 0
          ? `None posted in ${name} today, and ${data.nationwideCount.toLocaleString("en-US")} nationwide ${data.nationwideCount === 1 ? "one" : "ones"} open to ${name} businesses. New bids every weekday morning from cities, counties, school districts, the state and federal agencies.`
          : `${data.count > 0 ? `${data.count.toLocaleString("en-US")} open now` : "New bids post every week"} from cities, counties, school districts, the state and federal agencies in ${name}. New ones every weekday morning.`
      }</>}
      radarHref={radarHref}
      listCta={data.count > 0 && !endingFirst ? { href: `#${REGION_BIDS_ANCHOR}`, label: listCtaLabel(data.count) } : null}
      signupState={data.code}
      unlockBar={data.count > 0 ? { count: data.count, what: `${name} ${label.toLowerCase()}` } : null}
      radarLabel={`Search ${label.toLowerCase()} contracts in ${name} with Contract Radar`}
      honesty={
        <>
          Every listing is a live open solicitation matched with the same trade search Contract Radar
          uses. Location comes from the notice's place of performance, or the buying agency when none
          is listed. Nothing here is an award or guaranteed work.
        </>
      }
    >
      {data.name && data.trade && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(regionBreadcrumbLd(data.name, { slug: data.trade.slug, label: data.trade.label })) }} />
      )}
      {endingFirst && (
        // Owner 2026-11-15 ("yes to both"): guard contracts run for years, so few are open at once.
        // The contracts about to end are the fuller picture for this trade, so they come first.
        <p className="mx-auto mt-6 max-w-3xl px-4 text-sm text-slate-700">
          Guard contracts usually run for several years, so only a few are open for bids at any time. The contracts ending soon show
          where the next ones will come from: who holds the work now, and when it ends.
        </p>
      )}
      {endingFirst && federalFacts}
      {/* Owner 2026-12-01 ("sales line, yes"): a direct offer from the third visit to this list. */}
      {data.count > 0 && <ReturnVisitLine label={`${name} ${label.toLowerCase()}`} />}
      <RegionTradeView data={data} radarHref={radarHref} />
      {/* Owner 2026-12-04 ("1,2"): the questions people ask an AI assistant, answered from this page. */}
      <RegionTradeAnswers data={data} />
      {/* Owner 2026-12-04: bids agencies have announced but not opened yet (members). */}
      {data.code && <PlannedBids stateCode={data.code} stateName={name} />}
      {/* Owner 2026-11-18 ("yes"): most Facebook visitors land here, not on the homepage. */}
      <PrivateBidsBlock variant="page" stateCode={data.code} />
      {data.code && (
        // Owner 2026-11-16: a visitor from a post about one trade can search their own in one step.
        <LandingSearch stateCode={data.code} tradeLabel={data.trade?.label} />
      )}
      {data.code && data.trade && (
        // Loaded after the page renders, so the page itself stays fast (owner 2026-11-09).
        <OpenToAllBids trade={data.trade.radarTerm} state={data.code} where="state_page" tone="light" />
      )}
      {!endingFirst && federalFacts}
      {data.code && data.trade && (
        // Owner 2026-11-09: primes bidding these jobs can find local subs here.
        <p className="mx-auto mt-6 max-w-3xl px-4 text-sm text-slate-700">
          Bidding one of these as the prime?{" "}
          <a href={findSubsPath(name, data.trade.slug)} className="font-semibold text-blue-700 hover:underline">
            Find {tradeWords(data.trade.label)} subcontractors in {name} →
          </a>
        </p>
      )}
      {data.code && (
        <OtherTradeLinks stateName={name} currentTrade={data.trade?.slug} />
      )}
    </SeoLanding>
  );
}
