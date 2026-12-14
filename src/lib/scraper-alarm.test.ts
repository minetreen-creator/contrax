import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { isScraperBurst, isSlowScrape, scraperAlarmPush, slowScrapePush, SLOW_MIN_ADDRESSES, SLOW_MIN_SINGLE_PAGE_VISITORS } from "./scraper-alarm";

describe("scraper alarm (owner 2026-11-05: Do both)", () => {
  test("the Nov 5 scrape would have fired it (273 bid views in 10 minutes from as many addresses)", () => {
    expect(isScraperBurst({ bidOnlyVisitors: 270, singlePageVisitors: 268, addresses: 268, bidViews: 273 })).toBe(true);
  });

  test("normal traffic, a busy hour of real readers or one person reading many bids does not", () => {
    expect(isScraperBurst({ bidOnlyVisitors: 6, singlePageVisitors: 5, addresses: 6, bidViews: 7 })).toBe(false);
    expect(isScraperBurst({ bidOnlyVisitors: 30, singlePageVisitors: 12, addresses: 28, bidViews: 80 })).toBe(false);
    expect(isScraperBurst({ bidOnlyVisitors: 1, singlePageVisitors: 0, addresses: 1, bidViews: 60 })).toBe(false);
    // Many one-page visits but from a handful of addresses (an office, a school lab): not a proxy pool.
    expect(isScraperBurst({ bidOnlyVisitors: 30, singlePageVisitors: 30, addresses: 5, bidViews: 30 })).toBe(false);
  });

  test("the push names the size, where it came from and the top browser, and opens Live", () => {
    const push = scraperAlarmPush(
      { bidOnlyVisitors: 270, singlePageVisitors: 268, addresses: 268, bidViews: 273 },
      [{ country: "PK", n: 48 }, { country: "BR", n: 38 }],
      [{ browser: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) … Chrome/120.0.0.0", n: 57 }],
    );
    expect(push.title).toBe("🚨 Scraper alarm: 273 bid pages in 10 min");
    expect(push.body).toContain("268 one-page visitors from 268 addresses (PK 48, BR 38)");
    expect(push.url).toBe("/admin/live");
  });

  test("bid page views run the check, and the snapshot stores no addresses", () => {
    const intake = readFileSync("src/lib/tracking-intake.ts", "utf8");
    expect(intake).toContain('pagePath.startsWith("/bid/")');
    expect(intake).toContain("checkScraperBurst()");
    const server = readFileSync("src/lib/scraper-alarm.server.ts", "utf8");
    expect(server).not.toMatch(/scraper_alarms \([^)]*\bip\b/);
  });
});

describe("slow tripwire (owner 2026-12-14)", () => {
  test("the busiest six hours of the last 30 days (50 one-page visitors, 43 addresses) does not fire it", () => {
    expect(isSlowScrape({ singlePageVisitors: 50, addresses: 43 })).toBe(false);
    expect(isSlowScrape({ singlePageVisitors: 37, addresses: 34 })).toBe(false);
  });

  test("a scrape of 15 pages an hour from fresh addresses fires it within six hours", () => {
    expect(isSlowScrape({ singlePageVisitors: 90, addresses: 90 })).toBe(true);
    expect(isSlowScrape({ singlePageVisitors: SLOW_MIN_SINGLE_PAGE_VISITORS, addresses: SLOW_MIN_ADDRESSES })).toBe(true);
  });

  test("many one-page views from a few shared addresses (an office, a phone carrier) do not", () => {
    expect(isSlowScrape({ singlePageVisitors: 120, addresses: 12 })).toBe(false);
  });

  test("the push says nobody is blocked, and the check runs on every page view without storing addresses", () => {
    const push = slowScrapePush({ singlePageVisitors: 90, addresses: 88 }, [{ section: "/bid", n: 70 }, { section: "/clauses", n: 20 }], []);
    expect(push.title).toContain("90 one-page visitors in 6 hours");
    expect(push.body).toContain("Nobody is blocked");
    expect(push.body).toContain("/bid 70");
    const intake = readFileSync("src/lib/tracking-intake.ts", "utf8");
    expect(intake).toContain("checkSlowScrape()");
  });
});
