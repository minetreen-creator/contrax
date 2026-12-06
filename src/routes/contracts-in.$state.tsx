import { rememberListPage } from "~/lib/checkout-resume";
import { useEffect } from "react";
import { PrivateBidsBlock } from "~/components/PrivateBidsBlock";
import { PlannedBids } from "~/components/PlannedBids";
import { createFileRoute } from "@tanstack/react-router";
import {
  AllRegionLinks,
  getRegionData,
  OtherTradeLinks,
  RegionView,
  SeoLanding,
  seoHead, StateAnswers } from "~/lib/seo-landing";
import { StatePlaceLinks } from "~/lib/local-landing";
import { PreparedForYou } from "~/components/PreparedForYou";
import { endingMarket } from "~/lib/ending-pages";
import { openBidsHrefForState } from "~/lib/open-bids-list";

export const Route = createFileRoute("/contracts-in/$state")({
  loader: ({ params }) => getRegionData({ data: { slug: params.state } }),
  head: ({ loaderData }) =>
    seoHead({
      title: loaderData?.name
        ? `Government Contracts in ${loaderData.name} | Contrax`
        : "Government Contracts by State | Contrax",
      description: loaderData?.name
        ? `View real open federal and state contracts in ${loaderData.name} — total open bids, set-asides, closing-soon deadlines and top agencies, straight from live procurement data.`
        : "Browse real open federal and state contracts by state with Contrax — live counts from federal procurement sources.",
      canonical: `https://www.contrax.company/contracts-in/${(loaderData?.slug ?? "").replace(/\s+/g, "-")}`,
    }),
  component: ContractsInState,
});

function ContractsInState() {
  // Remembered so a buyer who pays from here comes back here (owner 2026-12-03).
  useEffect(() => {
    rememberListPage(window.location.pathname);
  }, []);
  const data = Route.useLoaderData();
  const name = data.name ?? "this state";
  return (
    <SeoLanding
      eyebrow={`⚡ LIVE GOVCON DATA — ${name.toUpperCase()}`}
      headline={`Government contracts in ${name}`}
      subhead={`Real open federal and state solicitations in ${name}, counted straight from live procurement data and updated every 4 hours on weekdays. See the totals, set-asides and closing-soon deadlines.`}
      radarHref={data.code ? `/radar?state=${data.code}` : "/radar"}
      radarLabel="Or explore live set-aside bids free with Contract Radar"
      signupState={data.code}
      honesty={
        <>
          Every number is a live query of open solicitations, updated every 4 hours on weekdays.
          Dollar totals only add up bids that list a value, and we say how many do. Most
          set-aside bids are open nationwide, so this page counts only the ones tied to
          this state; check the map for the full picture.
        </>
      }
    >
      <RegionView data={data} />
      {/* Owner 2026-12-06 ("yes"): quick answers an assistant can quote, from the page's own totals. */}
      <StateAnswers data={data} />
      {/* Owner 2026-11-18 ("yes"): most Facebook visitors land here, not on the homepage. */}
      {/* Owner 2026-12-04: bids agencies have announced but not opened yet (members). */}
      {data.code && <PlannedBids stateCode={data.code} stateName={name} />}
      <PrivateBidsBlock variant="page" stateCode={data.code} />
      {/* Owner 2026-11-17: a plain list of every open bid in the state, so each bid page is linked from here. */}
      {openBidsHrefForState(data.name) && (
        <p className="mt-6 text-center text-sm">
          <a href={openBidsHrefForState(data.name)!} className="font-semibold text-blue-700 underline hover:text-blue-600">
            See the full list of open bids in {name} →
          </a>
        </p>
      )}
      {data.name && endingMarket(data.name.toLowerCase().replace(/\s+/g, "-"), "janitorial") && (
        // Owner 2026-11-14: the done-for-you reports, for the 50 states and DC that have ending-contract pages.
        <PreparedForYou stateName={data.name} />
      )}
      {data.code && data.name && (
        <StatePlaceLinks stateCode={data.code} stateName={data.name} />
      )}
      {data.code && data.name && (
        <OtherTradeLinks stateName={data.name} />
      )}
      <AllRegionLinks />
    </SeoLanding>
  );
}
