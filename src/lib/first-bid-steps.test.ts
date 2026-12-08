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
  expect(page).toContain("{sourceUrl && <FirstBidSteps federal={!bid.prep_ok} subcontract={isSubcontractTitle(bid.title)} portal={agencyPortal(sourceUrl)} />}");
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

import { agencyPortal, portalNote } from "./first-bid-steps";

test("a bid on an agency portal says so and starts with the free vendor account", () => {
  expect(agencyPortal("https://hillsboroughcounty.bonfirehub.com/opportunities/264471")).toBe("Bonfire");
  expect(agencyPortal("https://procurement.opengov.com/portal/x/projects/1")).toBe("OpenGov");
  expect(agencyPortal("https://scbo.sc.gov/printad?a=70751")).toBeNull();
  expect(agencyPortal("not a link")).toBeNull();
  expect(agencyPortal("https://evil.example/bonfirehub.com")).toBeNull();
  expect(portalNote("Bonfire")).toContain("creating a vendor account is free");
  const steps = firstBidSteps(false, false, "Bonfire");
  expect(steps[0]!.title).toBe("Create your free Bonfire vendor account");
  expect(steps.length).toBe(7);
  expect(steps.some((s) => s.title.startsWith("Register as a vendor"))).toBe(false);
  // Federal bids and subcontract listings are unchanged.
  expect(firstBidSteps(true, false, "Bonfire")).toEqual(firstBidSteps(true));
  expect(page).toContain("portal={agencyPortal(sourceUrl)}");
  expect(page).toContain("{portalNote(agencyPortal(sourceUrl)!)}");
});
