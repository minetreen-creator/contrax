import { describe, expect, test } from "bun:test";
import {
  HOLIDAY_AMOUNT_OFF, HOLIDAY_BUTTON, HOLIDAY_END_MS, HOLIDAY_ROW_DETAIL, HOLIDAY_SHORT, HOLIDAY_SUBMIT_MESSAGE,
  HOLIDAY_TERMS, HOLIDAY_YEAR_PRICE, holidaySaleApplies, holidaySaleOn,
} from "./holiday-sale";
import { unlockButtonLabel, unlockPlans, UNLOCK_PLANS, yearlyAlsoLink, yearlyAlsoPick, yearlyAlsoText, tradeYearLabel, tradeYearNote, TRADE_YEAR_NOTE, YEARLY_ALSO_TEXT } from "./unlock-plan-choice";

const during = Date.UTC(2026, 11, 20, 15);
const lastMinute = Date.UTC(2027, 0, 3, 4, 59); // 11:59 PM Eastern on January 2
const after = Date.UTC(2027, 0, 3, 5, 0);

describe("holiday sale", () => {
  test("is $21 off the $90 year", () => {
    expect(HOLIDAY_YEAR_PRICE).toBe(69);
    expect(HOLIDAY_AMOUNT_OFF).toBe(2100);
  });
  test("runs through January 2 Eastern and then stops", () => {
    expect(holidaySaleOn(during)).toBe(true);
    expect(holidaySaleOn(lastMinute)).toBe(true);
    expect(holidaySaleOn(after)).toBe(false);
    expect(HOLIDAY_END_MS).toBe(after);
  });
  test("only the yearly Starter subscription is discounted", () => {
    expect(holidaySaleApplies({ planTier: "starter", interval: "year", mode: "subscription" }, during)).toBe(true);
    expect(holidaySaleApplies({ planTier: "starter", interval: "month", mode: "subscription" }, during)).toBe(false);
    expect(holidaySaleApplies({ planTier: "professional", interval: "year", mode: "subscription" }, during)).toBe(false);
    expect(holidaySaleApplies({ planTier: "starter", interval: "year", mode: "payment" }, during)).toBe(false);
    expect(holidaySaleApplies({ planTier: "starter", interval: "year", mode: "subscription" }, after)).toBe(false);
  });
  test("every sale line says what it renews at and never promises a refund or easy exit", () => {
    for (const s of [HOLIDAY_TERMS, HOLIDAY_ROW_DETAIL, HOLIDAY_SUBMIT_MESSAGE]) {
      expect(s).toContain("$90 a year");
      expect(s).toContain("Yearly plans are not refunded.");
      expect(s.toLowerCase()).not.toContain("cancel anytime");
    }
    expect(HOLIDAY_SHORT).toContain("January 2");
    expect(HOLIDAY_BUTTON).toBe("Get the year for $69");
  });
  test("the monthly comparison is worked out from the prices, and the email time names its zone", () => {
    const { HOLIDAY_COMPARE, HOLIDAY_PER_MONTH, HOLIDAY_WHAT } = require("./holiday-sale");
    expect(HOLIDAY_PER_MONTH).toBe("$5.75");
    expect(HOLIDAY_COMPARE).toBe("One payment that works out to $5.75 a month, compared to $19 paid monthly.");
    expect(HOLIDAY_WHAT).toContain("6 AM Eastern");
  });
  test("yearly wording switches with the sale and back", () => {
    expect(unlockPlans(false)).toBe(UNLOCK_PLANS);
    const year = unlockPlans(true).find((p) => p.interval === "year")!;
    expect(year.price).toBe("$69 for the first year");
    expect(unlockPlans(true).find((p) => p.interval === "month")).toEqual(UNLOCK_PLANS[0]);
    expect(unlockButtonLabel("year", true)).toBe("Continue to secure checkout: $69 for the first year");
    expect(unlockButtonLabel("year")).toBe("Continue to secure checkout: $90 for the year");
    expect(unlockButtonLabel("month", true)).toBe(unlockButtonLabel("month"));
    expect(yearlyAlsoText(false)).toBe(YEARLY_ALSO_TEXT);
    expect(yearlyAlsoText(true)).toBe(HOLIDAY_SHORT);
    expect(yearlyAlsoPick(true)).toContain("You pick at the next step.");
    expect(yearlyAlsoLink(true)).toContain("$69");
    expect(tradeYearLabel("roofing", "Ohio", true)).toBe("Every roofing bid in Ohio for a year: $69");
    expect(tradeYearLabel("roofing", "Ohio")).toBe("Every roofing bid in Ohio for a year: $90");
    expect(tradeYearNote(false)).toBe(TRADE_YEAR_NOTE);
    expect(tradeYearNote(true)).toContain("renews at $90 a year");
  });
});
