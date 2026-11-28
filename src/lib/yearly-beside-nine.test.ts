import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { YEARLY_ALSO_LINK, YEARLY_ALSO_PICK, YEARLY_ALSO_TEXT } from "./unlock-plan-choice";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("the yearly lines name $90 and two months free, and never say it ends by itself", () => {
  for (const s of [YEARLY_ALSO_TEXT, YEARLY_ALSO_PICK, YEARLY_ALSO_LINK]) {
    expect(s).toContain("$90");
    expect(s.toLowerCase()).toContain("two months free");
    expect(s.toLowerCase()).not.toContain("never charged");
  }
});

test("the yearly price sits beside the $9 buttons", () => {
  expect(read("../routes/index.tsx")).toContain("{BIG_NUMBER_PRICE_NOTE} {YEARLY_ALSO_TEXT}");
  expect(read("../routes/bid.$bidId.tsx").split("{YEARLY_ALSO_PICK}").length).toBe(3);
  expect(read("./seo-landing.tsx")).toContain('<YearlyOption where="landing_daily_email"');
  expect(read("../components/HomeContractFinder.tsx")).toContain('<YearlyOption where="home_results"');
});

test("the yearly link goes to the yearly checkout", () => {
  expect(read("../components/YearlyOption.tsx")).toContain('redirectToCheckout("starter", { interval: "year" })');
});
