import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

// Owner-forwarded refusal, 2026-12-17 (state customer care issue 840063): no automated reading of the
// state's listings. The planned-contracts job must not ask the state site at all.
test("the planned-contracts job no longer calls the Virginia reader, and still reads the federal forecast", () => {
  const src = readFileSync(new URL("./planned-bids.ts", import.meta.url), "utf8");
  const main = src.slice(src.indexOf("if (import.meta.main)"));
  expect(main.length).toBeGreaterThan(100);
  expect(main).not.toContain("syncPlannedBids(");
  expect(main).toContain("syncFederalForecast()");
  expect(main).toContain("Virginia not read");
});
