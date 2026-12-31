import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const robots = readFileSync("public/robots.txt", "utf8");
const page = readFileSync("src/routes/admin/live.tsx", "utf8");
const liveApi = readFileSync("src/routes/api/admin/live-console.ts", "utf8");
const groups = robots.split(/\r?\n\s*\r?\n/).map(block =>
  block.split(/\r?\n/).filter(line => !line.trimStart().startsWith("#")).join("\n"),
);
const groupFor = (agent: string) => groups.find(g => g.split("\n").includes(`User-agent: ${agent}`)) ?? "";

test("ShapBot is slowed, not blocked, and inherits the subscriber-only path exclusions", () => {
  const shap = groupFor("ShapBot");
  assert.match(shap, /^Crawl-delay: 10$/m);
  assert.doesNotMatch(shap, /^Disallow: \/$/m);
  assert.match(shap, /^Disallow: \/my-map$/m);
  assert.match(shap, /^Disallow: \/api\/private-list\/map$/m);
  const wildcard = groupFor("*");
  assert.match(wildcard, /^Allow: \/$/m);
  assert.match(wildcard, /^Disallow: \/my-map$/m);
  assert.match(wildcard, /^Disallow: \/api\/private-list\/map$/m);
  assert.doesNotMatch(wildcard, /^Crawl-delay:/m);
  for (const agent of ["Googlebot", "Bingbot", "OAI-SearchBot", "meta-webindexer"]) assert.equal(groupFor(agent), "");
  for (const agent of ["Reflectionbot", "ElevenlabsCrawler", "AhrefsBot", "Amazonbot", "meta-externalagent"]) assert.match(groupFor(agent), /^Disallow: \/$/m);
  assert.match(robots, /^Sitemap: https:\/\/www\.contrax\.company\/sitemap-projects\.xml$/m);
});

test("Mission Control reports scanner signals separately without inventing edge counts or polling more", () => {
  const panel = page.slice(page.indexOf('aria-labelledby="bot-watch-heading"'), page.indexOf('<OnlineNow count={data.onlineCount}'));
  assert.match(panel, /data\.scannersHidden == null/);
  assert.match(panel, /data\.tracked == null/);
  assert.match(panel, /last 5 min/);
  assert.match(panel, /App-recorded signals only/);
  assert.match(panel, /https:\/\/vercel\.com\/ch-5fe6\/contrax\/firewall\/traffic/);
  assert.doesNotMatch(panel, /fetch\(/);
  assert.match(page, /<OnlineNow count=\{data\.onlineCount\}/);
  assert.match(page, /<TrackedList tracked=\{data\.tracked \?\? \[\]\}/);
  assert.match(liveApi, /onlineCount: people\.length,/);
  assert.match(liveApi, /scannersHidden: scanners\.size,/);
});
