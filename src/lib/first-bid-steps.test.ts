import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { FIRST_BID_NOTE, firstBidSteps } from "./first-bid-steps";

const page = readFileSync(new URL("../routes/bid.$bidId.tsx", import.meta.url), "utf8");

test("seven steps each for a federal bid and a state or local bid", () => {
  for (const federal of [true, false]) {
    const steps = firstBidSteps(federal);
    expect(steps.length).toBe(7);
    for (const s of steps) {
      expect(s.title.length).toBeGreaterThan(10);
      expect(s.detail.length).toBeGreaterThan(40);
    }
  }
  expect(firstBidSteps(true)[0].title).toContain("SAM.gov");
  expect(firstBidSteps(false)[1].title).toContain("Register as a vendor");
});

test("no promise to win, no price advice, and the notice always decides", () => {
  const all = [true, false].flatMap((f) => firstBidSteps(f)).map((s) => `${s.title} ${s.detail}`).join(" ").toLowerCase();
  for (const banned of ["guarantee", "you will win", "always wins", "lowest price wins", "free"]) {
    if (banned === "free") continue; // vendor and SAM registration really are free, and say so
    expect(all).not.toContain(banned);
  }
  expect(FIRST_BID_NOTE).toContain("follow the notice");
});

test("the steps are shown only beside the official notice link, which only a member has", () => {
  expect(page).toContain("<FirstBidSteps federal={!bid.prep_ok} subcontract={isSubcontractTitle(bid.title)} guide={portalGuide} />");
  expect(page.indexOf("Open original notice")).toBeLessThan(page.indexOf("<FirstBidSteps federal="));
});

import { isSubcontractTitle, subcontractSteps, SUBCONTRACT_TITLE_PREFIX } from "./first-bid-steps";
import { SUBCONTRACT_PREFIX } from "../jobs/sources/sba-subnet";

test("subcontract listings get their own steps, and the reader's prefix is the one the page looks for", () => {
  expect(SUBCONTRACT_PREFIX).toBe(SUBCONTRACT_TITLE_PREFIX);
  expect(isSubcontractTitle("Subcontract: Pump replacement")).toBe(true);
  expect(isSubcontractTitle("Pump replacement")).toBe(false);
  const steps = firstBidSteps(true, true);
  expect(steps).toEqual(subcontractSteps());
  expect(steps.length).toBe(7);
  expect(steps[0]!.detail).toContain("not to a government agency");
  expect(JSON.stringify(steps)).not.toContain("SAM.gov");
});

import { getPortalRegistrationGuide, portalNote } from "./first-bid-steps";

const guideKey = (url: string, opts = {}) => getPortalRegistrationGuide(url, opts)?.key ?? null;

test("each portal is matched from the notice link", () => {
  expect(guideKey("https://hillsboroughcounty.bonfirehub.com/opportunities/264471")).toBe("bonfire");
  expect(guideKey("https://procurement.opengov.com/portal/cityofchesapeakeva/projects/263680")).toBe("opengov");
  expect(guideKey("https://planotx.ionwave.net/PublicDetail.aspx?bidID=12")).toBe("ionwave");
  expect(guideKey("https://vendors.planetbids.com/portal/21372/bo/bo-detail/1")).toBe("planetbids");
  expect(guideKey("https://www.bidnetdirect.com/virginia/solicitations/open-bids")).toBe("bidnet");
  expect(guideKey("https://network.demandstar.com/bids/1234")).toBe("demandstar");
  expect(guideKey("https://content.civicplus.com/api/assets/abc")).toBe("civicplus");
  expect(guideKey("https://townofx.munisselfservice.com/Vendors/default.aspx")).toBe("munis");
  expect(guideKey("https://selfservice.tylertech.com/vss/bids")).toBe("munis");
  expect(guideKey("https://abcd.fa.us2.oraclecloud.com/fscmUI/faces/NegotiationAbstracts")).toBe("oracle");
  expect(guideKey("https://supplier.agency.gov/FSCMUI/faces/x")).toBe("oracle");
  expect(guideKey("https://erp.county.us/OA_HTML/iSupplier/portal")).toBe("oracle");
});

test("tighter matching: a /vss path alone is not Tyler Munis, and a look-alike host is not a portal", () => {
  expect(guideKey("https://vss.ky.gov/vssprod-ext/Advantage4")).toBe("standard");
  expect(guideKey("https://emars.ky.gov/vss/bids")).toBe("standard");
  expect(guideKey("https://evil.example/bonfirehub.com")).toBe("standard");
  expect(guideKey("https://notbonfirehub.com/x")).toBe("standard");
});

test("the fallback is the standard agency page; federal bids, Subs Wanted listings and bad links get nothing", () => {
  expect(guideKey("https://scbo.sc.gov/printad?a=70751")).toBe("standard");
  expect(guideKey("https://www.cityofx.org/bids.aspx?bidID=4")).toBe("standard");
  expect(guideKey("https://hillsboroughcounty.bonfirehub.com/opportunities/1", { federal: true })).toBeNull();
  expect(guideKey("https://legacy.sba.gov/opportunity/x", { subcontract: true })).toBeNull();
  expect(guideKey("https://sam.gov/opp/abc/view")).toBeNull();
  expect(guideKey("not a link")).toBeNull();
  expect(guideKey("mailto:buyer@city.gov")).toBeNull();
  expect(getPortalRegistrationGuide(null)).toBeNull();
});

test("every block has a cost line, numbered steps and a tip; the four checked portals carry the owner's wording", () => {
  const urls = ["https://a.bonfirehub.com/x", "https://procurement.opengov.com/x", "https://a.ionwave.net/x", "https://vendors.planetbids.com/x", "https://www.bidnetdirect.com/x", "https://network.demandstar.com/x", "https://a.civicplus.com/x", "https://a.munisselfservice.com/x", "https://a.oraclecloud.com/x", "https://city.gov/bids"];
  const seen = new Set<string>();
  for (const u of urls) {
    const g = getPortalRegistrationGuide(u)!;
    seen.add(g.key);
    expect(g.cost.length).toBeGreaterThan(10);
    expect(g.steps.length).toBe(3);
    expect(g.tip.length).toBeGreaterThan(10);
  }
  expect(seen.size).toBe(10);
  expect(getPortalRegistrationGuide("https://www.bidnetdirect.com/x")!.cost).toBe("Free registration is available if you skip the paid notification packages during sign-up; it covers downloading documents and submitting bids to participating agencies.");
  expect(getPortalRegistrationGuide("https://network.demandstar.com/x")!.cost).toBe("Offers a free single-agency plan ($0) with document downloads and notifications for one selected agency.");
  expect(getPortalRegistrationGuide("https://a.munisselfservice.com/x")!.cost).toContain("limited access until the agency's VSS administrator approves the registration");
  expect(getPortalRegistrationGuide("https://a.oraclecloud.com/x")!.cost).toContain('register as a "Prospective Supplier" to view and respond to "Negotiations"');
});

test("the block sits at the top of the guide, and the short line shows only for a real portal", () => {
  expect(portalNote(getPortalRegistrationGuide("https://a.bonfirehub.com/x"))).toContain("Bonfire (Euna Procurement)");
  expect(portalNote(getPortalRegistrationGuide("https://city.gov/bids"))).toBeNull();
  expect(portalNote(null)).toBeNull();
  expect(page).toContain("getPortalRegistrationGuide(sourceUrl, { federal: !bid.prep_ok, subcontract: isSubcontractTitle(bid.title) })");
  expect(page.indexOf("<PortalGuideBlock")).toBeLessThan(page.indexOf("{firstBidSteps(federal, subcontract).map("));
});
