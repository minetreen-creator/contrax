import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { TRADE_YEAR_NOTE, tradeYearLabel, YEARLY_ALSO_LINK, YEARLY_ALSO_PICK, YEARLY_ALSO_TEXT } from "./unlock-plan-choice";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("the yearly lines name $90 and what it works out to a month, and never say it ends by itself", () => {
  for (const s of [YEARLY_ALSO_TEXT, YEARLY_ALSO_PICK, YEARLY_ALSO_LINK]) {
    expect(s).toContain("$90");
    expect(s.toLowerCase()).toContain("that is $7.50 a month");
    expect(s.toLowerCase()).not.toContain("never charged");
  }
});

test("the yearly price sits beside the $9 buttons", () => {
  expect(read("../routes/index.tsx")).toContain("{BIG_NUMBER_PRICE_NOTE} {yearlyAlsoText(holidaySaleOn())}");
  expect(read("../routes/bid.$bidId.tsx").split("{yearlyAlsoPick(holidaySaleOn())}").length).toBe(3);
  expect(read("./seo-landing.tsx")).toContain('where="landing_trade_year"');
  expect(read("../components/HomeContractFinder.tsx")).toContain('<YearlyOption where="home_results"');
});

test("the yearly link goes to the yearly checkout", () => {
  expect(read("../components/YearlyOption.tsx")).toContain('redirectToCheckout("starter", { interval: "year" })');
});

test("a state and trade page offers the year for that trade and state, and says the plan covers the rest", () => {
  expect(tradeYearLabel("security guard", "Illinois")).toBe("Every security guard bid in Illinois for a year: $90");
  expect(TRADE_YEAR_NOTE).toContain("every other trade and state is included");
  expect(TRADE_YEAR_NOTE).toContain("Renews each year");
  expect(read("./seo-landing.tsx")).toContain("label={tradeYearLabel(trade, stateName, holidaySaleOn())}");
});
