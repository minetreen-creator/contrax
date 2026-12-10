import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PRICING_YEARLY_FIRST, YEARLY_FIRST_NOTE, YEARLY_FIRST_PRICE, YEARLY_FIRST_PRICE_TAIL, starterButtonLabel, starterPriceWords } from "./pricing-yearly-first";

describe("yearly-first pricing", () => {
  test("is switched off until the owner's price read", () => {
    expect(PRICING_YEARLY_FIRST).toBe(false);
  });
  test("monthly wording is exactly what the page says today", () => {
    expect(starterButtonLabel(false, {})).toBe("Start Starter for $19 a month");
    expect(starterButtonLabel(false, { near: { open: 1234, stateName: "Virginia" } })).toBe("See all 1,234 Virginia bids for $19 a month");
    expect(starterButtonLabel(false, { list: { count: 270, what: "Virginia construction" } })).toBe("Unlock all 270 Virginia construction bids for $19 a month");
  });
  test("yearly wording names the real yearly price and its monthly equivalent", () => {
    expect(starterPriceWords(true)).toBe("$90 a year");
    expect(starterButtonLabel(true, {})).toBe("Start Starter for $90 a year");
    expect(YEARLY_FIRST_PRICE).toBe("$7.50");
    expect(YEARLY_FIRST_PRICE_TAIL).toBe("/month, billed $90 a year");
  });
  test("the yearly note carries the no-refund rule and never says cancel anytime", () => {
    expect(YEARLY_FIRST_NOTE).toContain("Yearly plans are not refunded.");
    expect(YEARLY_FIRST_NOTE).not.toMatch(/cancel (monthly )?anytime/i);
  });
  test("the pricing page reads the switch", () => {
    const src = readFileSync(new URL("../routes/pricing/index.tsx", import.meta.url), "utf8");
    expect(src).toContain("PRICING_YEARLY_FIRST");
    expect(src).toContain('redirectToCheckout("starter", { interval: "year" })');
  });
});
