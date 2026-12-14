import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { TRADE_PAIN_LINES, tradePainLine } from "./trade-pain";

test("three trades have a line; the rest are unchanged", () => {
  expect(Object.keys(TRADE_PAIN_LINES).sort()).toEqual(["hvac", "janitorial", "landscaping"]);
  expect(tradePainLine("Janitorial")).toContain("Public cleaning contracts");
  expect(tradePainLine("roofing")).toBeNull();
  expect(tradePainLine(null)).toBeNull();
});

test("the lines make no promise and carry no number, month or price", () => {
  for (const line of Object.values(TRADE_PAIN_LINES)) {
    expect(line).not.toMatch(/\d|\$|guarantee|win |winter|summer|free|cancel anytime/i);
    expect(line.length).toBeLessThan(140);
  }
});

test("the trade page shows the line above the count and keeps its headline", () => {
  const page = readFileSync("src/routes/contracts-in.$state_.$trade.tsx", "utf8");
  expect(page).toContain("tradePainLine(data.trade?.slug)");
  expect(page).toContain("headline={`${name} ${spoken} bids`}");
});
