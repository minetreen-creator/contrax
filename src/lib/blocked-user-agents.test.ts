import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { STALE_CHROME_SCANNER_SQL, isStaleChromeOutreachScanner, BLOCKED_USER_AGENT_SQL, HIDDEN_AD_CLICK_SQL, blockedUserAgent, isLegacyEdgeScanner, isLinuxDesktopChrome, LINUX_SEARCH_CRAWLER_SQL } from "./blocked-user-agents";
import { BOT_EXCLUSION_SQL } from "./bot-exclusion";
import { automationMarker } from "./scraper-watch";

// The NC "visitors" seen 2026-10-30, as the owner console printed them.
const SEEN = [
  "Mozilla/5.0 (Linux; Android 9; Redmi 5A) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/106.0.0.0 Mobile Safari/537.36",
  "Mozilla/5.0 (Linux; Android 9; Redmi 4A) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/106.0.0.0 Mobile Safari/537.36",
  // The other two variants in the 30-day check.
  "Mozilla/5.0 (Linux; Android 9; Redmi Note 5A) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/106.0.0.0 Mobile Safari/537.36",
  "Mozilla/5.0 (Linux; Android 9; Redmi Note 4) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/106.0.0.0 Mobile Safari/537.36",
];

const REAL = [
  // Current Chrome on Android (reduced UA), an iPhone, desktop Chrome, and a Redmi on current Chrome.
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36",
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Linux; Android 9; Redmi 5A) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.230 Mobile Safari/537.36",
  "Mozilla/5.0 (Linux; Android 11; Redmi Note 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/106.0.0.0 Mobile Safari/537.36",
];

describe("blocked user agents", () => {
  test("the Redmi + Chrome 106 bot is matched", () => {
    for (const ua of SEEN) expect(blockedUserAgent(ua)).toBe("Redmi + Chrome 106 proxy bot");
  });

  test("real phones and browsers are not", () => {
    for (const ua of REAL) expect(blockedUserAgent(ua)).toBeNull();
    expect(blockedUserAgent("")).toBeNull();
    expect(blockedUserAgent(null)).toBeNull();
  });

  test("the SQL twin is part of the bot exclusion and the trail flags it", () => {
    expect(BOT_EXCLUSION_SQL).toContain(BLOCKED_USER_AGENT_SQL);
    // The SQL LIKE pieces are substrings of every matched UA.
    for (const ua of SEEN) {
      expect(ua).toContain("Android 9; Redmi ");
      expect(ua).toContain("Chrome/106.0.0.0 Mobile Safari/");
    }
    expect(automationMarker(SEEN[0])).toBe("Redmi + Chrome 106 proxy bot");
    expect(automationMarker(REAL[0])).toBeNull();
  });

  test("the Visitors board drops them too (its summary rows carry no user agent)", () => {
    const src = readFileSync(new URL("../routes/api/admin/journeys.ts", import.meta.url), "utf8");
    expect(src).toContain("BLOCKED_USER_AGENT_SQL");
    expect(src).toContain("blockedUaVids.has(");
  });

  test("the Houston / Fremont scanner networks are excluded from counts and the Visitors board", () => {
    expect(BOT_EXCLUSION_SQL).toContain("ip LIKE '69.25.91.%'");
    expect(BOT_EXCLUSION_SQL).toContain("ip LIKE '155.103.64.%'");
    expect(BOT_EXCLUSION_SQL).toContain("ip LIKE '72.153.230.%' OR ip LIKE '72.153.231.%'");
    const src = readFileSync(new URL("../routes/api/admin/journeys.ts", import.meta.url), "utf8");
    expect(src).toContain('ip.startsWith("69.25.91.")');
    expect(src).toContain('ip.startsWith("155.103.64.")');
  });

  test("Chrome 138 ad clicks are hidden from counts but never blocked", () => {
    const c138 = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36";
    expect(blockedUserAgent(c138)).toBeNull();
    expect(automationMarker(c138)).toBeNull();
    expect(BOT_EXCLUSION_SQL).toContain(HIDDEN_AD_CLICK_SQL);
    expect(HIDDEN_AD_CLICK_SQL).toContain("medium,'') = 'cpc'");
    const src = readFileSync(new URL("../routes/api/admin/journeys.ts", import.meta.url), "utf8");
    expect(src).toContain("HIDDEN_AD_CLICK_SQL");
  });
});

// The 2026-11-05 bid-page scraper: the ten browser strings it rotated, as page_views recorded them.
const STALE_SEEN = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/118.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36 Edg/119.0.0.0",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:120.0) Gecko/20100101 Firefox/120.0",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:121.0) Gecko/20100101 Firefox/121.0",
];

describe("stale desktop browser scraper (owner 2026-11-05)", () => {
  test("every build it used is blocked", () => {
    for (const ua of STALE_SEEN) expect(blockedUserAgent(ua)).toMatch(/^Stale desktop (Chrome 118-121|Firefox 120-121) scraper$/);
  });

  test("current desktop browsers, Android Chrome 120 and newer Firefox are not", () => {
    for (const ua of [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36 Edg/142.0.0.0",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:145.0) Gecko/20100101 Firefox/145.0",
      "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/109.0.0.0 Safari/537.36",
    ]) expect(blockedUserAgent(ua)).toBeNull();
  });

  test("the SQL twin carries the same two patterns", () => {
    expect(BLOCKED_USER_AGENT_SQL).toContain("Chrome/1(1[89]|2[01])\\.0\\.0\\.0 Safari/537\\.36( Edg/1(1[89]|2[01])\\.0\\.0\\.0)?$");
    expect(BLOCKED_USER_AGENT_SQL).toContain("Gecko/20100101 Firefox/12[01]\\.0$");
    expect(BOT_EXCLUSION_SQL).toContain(BLOCKED_USER_AGENT_SQL);
  });
});

describe("Edge 12 email link scanner (owner 2026-12-03)", () => {
  test("is left out of visitor counts by its browser string, and is not a blocked signature", () => {
    const ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.6422.60 Safari/537.36 Edge/12.246";
    expect(isLegacyEdgeScanner(ua)).toBe(true);
    expect(isLegacyEdgeScanner(ua.replace("Edge/12.246", "Edg/141.0.0.0"))).toBe(false);
    expect(BOT_EXCLUSION_SQL).toContain("LIKE '%Safari/537.36 Edge/12.%'");
    expect(blockedUserAgent(ua)).toBeNull();
  });
});

describe("one-page Linux desktop Chrome crawler (owner 2026-12-04)", () => {
  const ua = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";
  test("matches the bare Linux desktop Chrome string at any Chrome number, and nothing else", () => {
    expect(isLinuxDesktopChrome(ua)).toBe(true);
    expect(isLinuxDesktopChrome(ua.replace("158", "161"))).toBe(true);
    expect(isLinuxDesktopChrome(ua.replace("X11; Linux x86_64", "Windows NT 10.0; Win64; x64"))).toBe(false);
    expect(isLinuxDesktopChrome(ua.replace("X11; Linux x86_64", "Linux; Android 10; K").replace("Safari", "Mobile Safari"))).toBe(false);
    expect(isLinuxDesktopChrome(ua + " Edg/158.0.0.0")).toBe(false);
    expect(isLinuxDesktopChrome(null)).toBe(false);
  });
  test("is counted out only with a Google referrer, and is never blocked", () => {
    expect(LINUX_SEARCH_CRAWLER_SQL).toContain("user_agent");
    expect(LINUX_SEARCH_CRAWLER_SQL).toContain("referrer");
    expect(LINUX_SEARCH_CRAWLER_SQL).toContain("google");
    // Owner 2026-12-16: the same browser naming our own site, with no campaign tag, is counted out too.
    expect(LINUX_SEARCH_CRAWLER_SQL).toContain("contrax");
    expect(LINUX_SEARCH_CRAWLER_SQL).toContain("COALESCE(medium,'') IN ('', '(none)')");
    expect(LINUX_SEARCH_CRAWLER_SQL).not.toContain("COALESCE(referrer,'') = ''");
    expect(blockedUserAgent(ua)).toBeNull();
  });
});

test("the Claude desktop app's browser pane is not counted, and Claude's crawlers are untouched by that rule", async () => {
  const { BOT_EXCLUSION_SQL } = await import("./bot-exclusion");
  expect(BOT_EXCLUSION_SQL).toContain("user_agent LIKE '%Claude/%'");
  const pane = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Claude/19.9903.1 Chrome/156.0.8078.129 Safari/537.36 MSIX";
  expect(pane.includes("Claude/")).toBe(true);
  for (const other of ["ClaudeBot/1.0", "Claude-User/1.0", "Claude-SearchBot/1.0", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) Safari/604.1"]) {
    expect(other.includes("Claude/")).toBe(false);
  }
});

describe("mail scanner on an old desktop Chrome (owner 2026-12-14)", () => {
  const ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Safari/537.36";
  test("counted out only on an outreach link and only when the Chrome is that old", () => {
    expect(isStaleChromeOutreachScanner(ua, "outreach")).toBe(true);
    expect(isStaleChromeOutreachScanner(ua.replace("153", "141"), "outreach")).toBe(true);
    expect(isStaleChromeOutreachScanner(ua.replace("153", "159"), "outreach")).toBe(false); // a recipient on a current browser
    expect(isStaleChromeOutreachScanner(ua.replace("153", "154"), "outreach")).toBe(false);
    expect(isStaleChromeOutreachScanner(ua, "cpc")).toBe(false); // the same old Chrome from an ad is a person
    expect(isStaleChromeOutreachScanner(ua, null)).toBe(false);
    expect(isStaleChromeOutreachScanner("Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Mobile Safari/537.36", "outreach")).toBe(false);
  });
  test("the SQL says the same thing", () => {
    expect(STALE_CHROME_SCANNER_SQL).toContain("COALESCE(medium,'') = 'outreach'");
    expect(STALE_CHROME_SCANNER_SQL).toContain("Chrome/(1[0-4][0-9]|15[0-3])");
    expect(STALE_CHROME_SCANNER_SQL).toContain("Windows NT 10");
  });
});

describe("the network behind a visit (owner 2026-12-16)", () => {
  test("the visit recorder saves Vercel's network number with each page view", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("./tracking-intake.ts", import.meta.url), "utf8");
    expect(src).toContain("ALTER TABLE page_views ADD COLUMN IF NOT EXISTS asn TEXT");
    expect(src).toContain('networkNumber(request.headers.get("x-vercel-ip-as-number"))');
    expect(src).toContain("browser_label, lat, lon, asn)");
  });
});

test("old bid replay: counted out by behaviour on the two boards, never by browser string (owner 2026-12-23)", async () => {
  const { readFileSync } = await import("node:fs");
  const m = await import("./blocked-user-agents");
  expect(m.OLD_BID_REPLAY_SQL).toContain("path ~ '^/bid/[0-9]+' AND COALESCE(referrer, '') = ''");
  expect(m.OLD_BID_REPLAY_SQL).toContain("bool_and(user_id IS NULL)");
  expect(m.OLD_BID_REPLAY_SQL).toContain("^/(bid/[0-9]+|private-projects)$");
  expect(m.OLD_BID_REPLAY_SQL).not.toMatch(/user_agent/);
  expect(readFileSync("src/routes/api/admin/overview-board.ts", "utf8").match(/\$\{cleanViews\}/g)?.length).toBe(3);
  expect(readFileSync("src/routes/api/admin/private-board.ts", "utf8")).toContain("AND NOT ${db.unsafe(OLD_BID_REPLAY_SQL)}");
});

test("old bid link checkers stay off the live visitor list, today's count and the chart (owner 2026-12-23)", () => {
  const live = readFileSync("src/routes/api/admin/live-console.ts", "utf8");
  expect(live.match(/NOT \$\{(db\.unsafe\()?OLD_BID_REPLAY_SQL\)?\}/g)?.length).toBe(3);
});

test("a checker that opens one page from the same place day after day is counted out by its pattern (owner 2026-12-25)", () => {
  const m = require("./blocked-user-agents") as typeof import("./blocked-user-agents");
  // 2026-12-26: a referrer that is this site itself counts as none (the Santa Clara checker sends it on every view).
  expect(m.ONE_PAGE_REPEAT_SQL).toContain("HAVING COUNT(*) = 1 AND bool_and(COALESCE(referrer, '') = '' OR referrer ~* '^https?://(www\\.)?contrax\\.company(/|$)') AND bool_and(user_id IS NULL)");
  // 2026-12-26: same city and /16 network on any page, and same city with only-view-from-this-site, six visitors on three days.
  expect(m.ONE_PAGE_REPEAT_SQL).toContain("(c, r, net16) IN (");
  expect(m.ONE_PAGE_REPEAT_SQL).toContain("OR (own AND c <> '' AND (c, r) IN (");
  expect(m.ONE_PAGE_REPEAT_SQL.match(/HAVING COUNT\(\*\) >= 6 AND COUNT\(DISTINCT d\) >= 3/g)?.length).toBe(2);
  expect([m.ONE_PAGE_NETWORK_MIN_VISITORS, m.ONE_PAGE_NETWORK_MIN_DAYS]).toEqual([6, 3]);
  expect(m.ONE_PAGE_REPEAT_SQL).toContain("HAVING COUNT(*) >= 3 AND COUNT(DISTINCT d) >= 2");
  expect(m.ONE_PAGE_REPEAT_SQL).toContain("INTERVAL '14 days'");
  // The checker rotates its browser string and its address inside one network, so the network is a key too.
  expect(m.ONE_PAGE_REPEAT_SQL).toContain("substring(ip from '^[0-9]+\\.[0-9]+\\.[0-9]+')");
  expect(m.ONE_PAGE_REPEAT_SQL).toContain("(net, p) IN (");
  expect(m.ONE_PAGE_REPEAT_SQL).toContain("lower(COALESCE(source, '')) IN ('', 'direct')");
  expect(m.ONE_PAGE_REPEAT_SQL.match(/HAVING COUNT\(\*\) >= 3 AND COUNT\(DISTINCT d\) >= 2/g)?.length).toBe(2);
  expect(m.ONE_PAGE_REPEAT_SQL.startsWith("COALESCE((")).toBe(true);
  for (const f of ["private-board", "live-console", "overview-board"]) expect(readFileSync(`src/routes/api/admin/${f}.ts`, "utf8")).toContain("ONE_PAGE_REPEAT_SQL");
});
