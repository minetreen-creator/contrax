import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { isDeclaredCrawler } from "./bid-watermark";

// Owner 2026-11-28 ("yes"): who was reading about 20,000 bid pages a day.
test("the two AI search crawlers are known crawlers; the training crawler and a plain script are not", () => {
  expect(isDeclaredCrawler("Mozilla/5.0 (compatible; ExaSearchBot/1.0; +https://crawler.exa.ai/)")).toBe(true);
  expect(isDeclaredCrawler("Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; KeenableBot/1.0; +https://keenable.ai/bot)")).toBe(true);
  expect(isDeclaredCrawler("Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Reflectionbot/1.0; +https://reflection.ai/bot) Chrome/151.0.0.0 Safari/537.36")).toBe(false);
  expect(isDeclaredCrawler("python-requests/2.32.3")).toBe(false);
});

test("robots.txt turns Reflectionbot away and still lets everyone else in", () => {
  const robots = readFileSync("public/robots.txt", "utf8");
  expect(robots).toContain("User-agent: Reflectionbot\nDisallow: /\n");
  expect(robots).toContain("User-agent: *\nAllow: /\n");
  expect(robots.indexOf("User-agent: Reflectionbot")).toBeLessThan(robots.indexOf("User-agent: *"));
  expect(robots).toContain("Sitemap: https://www.contrax.company/sitemap-bids.xml");
});
