import { expect, test } from "bun:test";
import { tradeHubHeadline, tradeHubStatePath, tradeHubSubhead, tradeHubTitle } from "./trade-hub";

test("the country-wide trade page states its own count, or says plainly there are none", () => {
  const h = { slug: "security-guard", label: "Security guard", count: 94 };
  expect(tradeHubHeadline(h)).toBe("94 open security guard bids across the U.S.");
  expect(tradeHubTitle(h)).toBe("94 Open Security guard Bids in the U.S. | Contrax");
  expect(tradeHubHeadline({ ...h, count: 1 })).toBe("1 open security guard bid across the U.S.");
  expect(tradeHubHeadline({ ...h, count: 0 })).toBe("Security guard bids across the U.S.");
  expect(tradeHubSubhead({ ...h, count: 0 })).toContain("No security guard solicitations match right now");
  expect(tradeHubStatePath("New York", "security-guard")).toBe("/contracts-in/new-york/security-guard");
});
