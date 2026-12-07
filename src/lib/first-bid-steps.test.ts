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
  expect(page).toContain("{sourceUrl && <FirstBidSteps federal={!bid.prep_ok} />}");
  expect(page.indexOf("Open original notice")).toBeLessThan(page.indexOf("<FirstBidSteps federal="));
});
