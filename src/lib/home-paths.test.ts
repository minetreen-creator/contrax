import { expect, test } from "bun:test";
import { readFileSync, existsSync } from "node:fs";
import { HOME_PATHS, HOME_WHY, HOME_PASS_BRIDGE } from "./home-private";
import { TRADE_PAGES, tradePath } from "./trade-pages";

test("the three doors on the homepage each lead to a page that exists (owner 2026-12-28)", () => {
  expect(HOME_PATHS.map((p) => p.key)).toEqual(["contractors", "suppliers", "services"]);
  expect(existsSync("src/routes/private-projects.tsx")).toBe(true);
  expect(existsSync("src/routes/for-suppliers.tsx")).toBe(true);
  expect(TRADE_PAGES.map(tradePath)).toContain(HOME_PATHS[2].href);
  const page = readFileSync("src/components/HomePrivate.tsx", "utf8");
  expect(page.indexOf("home-private-paths")).toBeGreaterThan(page.indexOf("<HomeMap"));
  expect(page.indexOf("home-private-paths")).toBeLessThan(page.indexOf('aria-labelledby="home-private-sample"'));
});
test("the why block and the pass line promise nothing the site does not do", () => {
  const all = [...HOME_WHY.map((w) => w.text), ...HOME_PATHS.map((p) => p.text), HOME_PASS_BRIDGE].join(" ");
  expect(all).not.toMatch(/\bfree\b|risk-free|cancel anytime|guarantee|refund/i);
  expect(HOME_PASS_BRIDGE).toContain("$19 14-Day Pass");
  expect(HOME_PASS_BRIDGE).toContain("no renewal");
});
