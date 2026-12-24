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
  expect(robots).not.toContain("Sitemap: https://www.contrax.company/sitemap-bids.xml");
});

// Owner 2026-11-29 ("Yes"): 1,224 of 1,421 marked bid-page loads in a day were ElevenlabsCrawler.
test("robots.txt turns ElevenLabs' training crawler away, and it is not a known crawler", () => {
  const robots = readFileSync("public/robots.txt", "utf8");
  expect(robots).toContain("User-agent: ElevenlabsCrawler\nDisallow: /\n");
  expect(robots.indexOf("User-agent: ElevenlabsCrawler")).toBeLessThan(robots.indexOf("User-agent: *"));
  expect(robots).not.toContain("User-agent: ElevenlabsBot");
  expect(isDeclaredCrawler("Mozilla/5.0 (compatible; ElevenlabsCrawler/1.0; +https://elevenlabs.io/docs/bots)")).toBe(false);
});

test("robots.txt turns away the three no-visitor crawlers and keeps Meta's previews, search engines and AI search (owner 2026-12-06)", () => {
  const robots = readFileSync("public/robots.txt", "utf8");
  for (const bot of ["AhrefsBot", "Amazonbot", "meta-externalagent"]) {
    expect(robots).toContain(`User-agent: ${bot}\nDisallow: /\n`);
    expect(robots.indexOf(`User-agent: ${bot}`)).toBeLessThan(robots.indexOf("User-agent: *"));
  }
  // Never turned away: these send visitors or draw the link previews on the owner's posts.
  for (const keep of ["Googlebot", "bingbot", "OAI-SearchBot", "ChatGPT-User", "GPTBot", "facebookexternalhit", "meta-webindexer", "ExaSearchBot", "PerplexityBot", "ClaudeBot"]) {
    expect(robots).not.toContain(`User-agent: ${keep}`);
  }
  expect(robots).toContain("User-agent: *\nAllow: /\n");
});
