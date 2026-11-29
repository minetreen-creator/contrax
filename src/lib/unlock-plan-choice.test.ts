import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { UNLOCK_PLANS, unlockButtonLabel } from "./unlock-plan-choice";

const sheet = readFileSync(new URL("../components/UnlockBidSheet.tsx", import.meta.url), "utf8");

test("the unlock box offers the month and the year, month first, and both say they renew", () => {
  expect(UNLOCK_PLANS.map((p) => p.interval)).toEqual(["month", "year"]);
  expect(UNLOCK_PLANS[0].price).toBe("$19 a month");
  expect(UNLOCK_PLANS[1].price).toBe("$90 a year");
  for (const p of UNLOCK_PLANS) expect(p.detail).toContain("until you cancel");
  expect(unlockButtonLabel("month")).toBe("Continue to secure checkout: $19 a month");
  expect(unlockButtonLabel("year")).toBe("Continue to secure checkout: $90 for the year");
  expect(sheet).toContain('useState<UnlockInterval>("month")');
  expect(sheet).toContain('redirectToCheckout("starter", interval === "year" ? { interval: "year" } : undefined)');
});

test("the box no longer says the plan ends by itself or is never charged again", () => {
  expect(/simply ends|never charged again|nothing renews/i.test(sheet.split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(l)).join("\n"))).toBe(false);
});
