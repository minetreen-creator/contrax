import { describe, expect, test } from "bun:test";
import { automationMarker, isLikelyScraper, medianGapSeconds, scraperSignals, type TrailInput } from "./scraper-watch";

const CHROME = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const base: TrailInput = { country: "US", userAgent: CHROME, hitTimesHour: [], bidPagesHour: 0, searchesHour: 0, signedIn: false, sameIpVisitors: 0 };
const keys = (t: Partial<TrailInput>) => scraperSignals({ ...base, ...t }).map((s) => s.key);

describe("automationMarker", () => {
  test("spots automation user agents", () => {
    expect(automationMarker("Mozilla/5.0 HeadlessChrome/120.0")).toBe("headless");
    expect(automationMarker("python-requests/2.31")).toBe("python");
    expect(automationMarker("curl/8.4")).toBe("curl");
    expect(automationMarker("")).toBe("no user agent");
    expect(automationMarker(null)).toBe("no user agent");
  });
  test("leaves real browsers alone", () => {
    expect(automationMarker(CHROME)).toBeNull();
  });
});

describe("medianGapSeconds", () => {
  test("needs three hits", () => {
    expect(medianGapSeconds([0, 1000])).toBeNull();
  });
  test("median of the gaps, any order", () => {
    expect(medianGapSeconds([4000, 0, 1000])).toBe(2);
    expect(medianGapSeconds([0, 1000, 2000, 12000])).toBe(1);
  });
});

describe("scraperSignals", () => {
  test("a normal US visitor fires nothing", () => {
    expect(keys({ hitTimesHour: [0, 60_000, 180_000] })).toEqual([]);
  });
  test("outside the US", () => {
    expect(keys({ country: "ZW" })).toEqual(["abroad"]);
    // US territories are not abroad (a San Juan visitor, 2026-10-28).
    expect(keys({ country: "PR" })).toEqual([]);
    expect(keys({ country: "GU" })).toEqual([]);
  });
  test("fast clicking: many pages or tiny gaps", () => {
    expect(keys({ hitTimesHour: Array.from({ length: 30 }, (_, i) => i * 60_000) })).toEqual(["fast"]);
    // Four pages in 3 seconds is also the email link scanner (owner 2026-11-03).
    expect(keys({ hitTimesHour: [0, 1000, 2000, 3000] })).toEqual(["fast", "email-scanner"]);
  });
  test("bid sweeps, search bursts, one IP many ids", () => {
    expect(keys({ bidPagesHour: 15, searchesHour: 10, sameIpVisitors: 3 })).toEqual(["bid-sweep", "search-burst", "ip-fanout"]);
  });
  test("signed-in visitors only get the automation signal", () => {
    expect(keys({ signedIn: true, country: "ZW", bidPagesHour: 40 })).toEqual([]);
    expect(keys({ signedIn: true, userAgent: "curl/8" })).toEqual(["automation"]);
  });
});

describe("isLikelyScraper", () => {
  test("automation alone, or two other signals", () => {
    expect(isLikelyScraper(scraperSignals({ ...base, userAgent: "python-requests" }))).toBe(true);
    expect(isLikelyScraper(scraperSignals({ ...base, country: "ZW" }))).toBe(false);
    expect(isLikelyScraper(scraperSignals({ ...base, country: "ZW", bidPagesHour: 20 }))).toBe(true);
  });
});

// Owner 2026-12-03: a Council Bluffs "person" opened one Bid Prep email link on "Chrome/125 ... Edge/12.246".
describe("the Edge 12 email link scanner", () => {
  const SCANNER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.6422.60 Safari/537.36 Edge/12.246";
  const REAL_EDGE = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 Edg/141.0.0.0";
  test("one page is enough to call it a scanner", () => {
    expect(keys({ userAgent: SCANNER })).toEqual(["email-scanner"]);
    expect(isLikelyScraper(scraperSignals({ ...base, userAgent: SCANNER }))).toBe(true);
  });
  test("today's Edge and other real browsers are still people", () => {
    expect(keys({ userAgent: REAL_EDGE })).toEqual([]);
    expect(keys({})).toEqual([]);
  });
});

describe("one-page Linux desktop Chrome crawler (owner 2026-12-04)", () => {
  const LINUX = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";
  test("one page and gone is labeled a likely crawler; a second page or a sign-in clears it", () => {
    const one = scraperSignals({ ...base, userAgent: LINUX, hitTimesHour: [0] });
    expect(one.map((s) => s.key)).toEqual(["crawler"]);
    expect(isLikelyScraper(one)).toBe(true);
    expect(scraperSignals({ ...base, userAgent: LINUX, hitTimesHour: [0, 90_000] })).toEqual([]);
    expect(scraperSignals({ ...base, userAgent: LINUX, hitTimesHour: [0], signedIn: true })).toEqual([]);
    expect(scraperSignals({ ...base, hitTimesHour: [0] })).toEqual([]);
  });
});

describe("cloud-server signal", () => {
  test("is one signal: it does not by itself call the visitor a scraper", () => {
    const one = [{ key: "cloud-server" as const, label: "Address belongs to Amazon cloud servers" }];
    expect(isLikelyScraper(one)).toBe(false);
    expect(isLikelyScraper([...one, { key: "fast" as const, label: "x" }])).toBe(true);
  });
});
