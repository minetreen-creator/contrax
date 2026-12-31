import { expect, test } from "bun:test";
import { isLinuxFullBuildChrome, isServerBlockCrawler, LINUX_FULL_BUILD_CRAWLER_SQL, SERVER_BLOCK_CRAWLER_SQL } from "./blocked-user-agents";
import { BOT_EXCLUSION_SQL } from "./bot-exclusion";

test("the Santa Clara one-page crawler's address blocks are counted out, home internet is not", () => {
  for (const ip of ["142.86.118.4", "43.173.76.20", "49.51.48.9", "170.106.195.1"]) expect(isServerBlockCrawler(ip)).toBe(true);
  for (const ip of ["76.31.78.6", "73.40.36.2", "143.86.1.1", "43.13.1.1", null]) expect(isServerBlockCrawler(ip)).toBe(false);
  expect(BOT_EXCLUSION_SQL).toContain(SERVER_BLOCK_CRAWLER_SQL);
});

test("Linux Chrome with a full build number is a tool; ordinary Chrome strings still count", () => {
  expect(isLinuxFullBuildChrome("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.7499.4 Safari/537.36")).toBe(true);
  expect(isLinuxFullBuildChrome("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36")).toBe(false);
  expect(isLinuxFullBuildChrome("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36")).toBe(false);
  expect(BOT_EXCLUSION_SQL).toContain(LINUX_FULL_BUILD_CRAWLER_SQL);
});
