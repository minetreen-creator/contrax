/**
 * Scraper alarm (owner 2026-11-05: "Do both", after a bid-page scraper read
 * ~460 bid pages in an hour through a rotating proxy pool and was found by eye).
 * Real visitors arrive a few an hour; the scraper was dozens of one-page bid
 * visits a minute, each from a different address. This decides when a burst
 * looks like that, and words the owner's push. PURE.
 */
export const ALARM_WINDOW_MINUTES = 10;
/** Normal traffic is ~3-60 page views an hour in total; 25 one-page bid visitors in 10 minutes is not people. */
export const ALARM_MIN_SINGLE_PAGE_VISITORS = 25;
export const ALARM_MIN_ADDRESSES = 20;
/** Share of the window's bid-only visitors who read exactly one page. */
export const ALARM_MIN_SINGLE_SHARE = 0.8;
/** At most one push per hour; a running scrape is one incident. */
export const ALARM_COOLDOWN_MINUTES = 60;

export interface BurstStats {
  /** Visitors in the window whose every page was a /bid/ page. */
  bidOnlyVisitors: number;
  /** Of those, how many read exactly one page. */
  singlePageVisitors: number;
  /** Distinct addresses among them. */
  addresses: number;
  bidViews: number;
}

export function isScraperBurst(s: BurstStats): boolean {
  if (s.singlePageVisitors < ALARM_MIN_SINGLE_PAGE_VISITORS) return false;
  if (s.addresses < ALARM_MIN_ADDRESSES) return false;
  return s.bidOnlyVisitors > 0 && s.singlePageVisitors / s.bidOnlyVisitors >= ALARM_MIN_SINGLE_SHARE;
}

export function scraperAlarmPush(
  s: BurstStats,
  countries: { country: string; n: number }[],
  browsers: { browser: string; n: number }[],
): { title: string; body: string; tag: string; url: string } {
  const where = countries.slice(0, 4).map((c) => `${c.country} ${c.n}`).join(", ");
  const top = browsers[0] ? ` Top browser: ${browsers[0].browser}.` : "";
  return {
    title: `🚨 Scraper alarm: ${s.bidViews} bid pages in ${ALARM_WINDOW_MINUTES} min`,
    body: `${s.singlePageVisitors} one-page visitors from ${s.addresses} addresses${where ? ` (${where})` : ""}.${top} Details saved; open Live.`,
    tag: "scraper-alarm",
    url: "/admin/live",
  };
}

/**
 * Slow tripwire (owner 2026-12-14: "ok", after one-page visits from rented addresses that the
 * 10-minute alarm cannot see). A careful scraper reads a few pages an hour from fresh addresses and
 * never fills a 10-minute window, and the fast alarm counts bid pages only. This one counts one-page
 * visitors who are not signed in, on any page, across six hours.
 *
 * Thresholds come from the 30 days to 2026-12-14: the busiest six hours had 50 such visitors from 43
 * addresses (99 in 100 windows had 37 or fewer). 80 from 60 is well clear of a normal busy day, and a
 * scrape of 15 pages an hour reaches it. It alerts only; it never blocks anyone.
 */
export const SLOW_WINDOW_MINUTES = 360;
export const SLOW_MIN_SINGLE_PAGE_VISITORS = 80;
export const SLOW_MIN_ADDRESSES = 60;
/** One push per window; a running slow scrape is one incident. */
export const SLOW_COOLDOWN_MINUTES = 360;

export interface SlowStats {
  /** Visitors in the window, not signed in, who read exactly one page (any page). */
  singlePageVisitors: number;
  /** Distinct addresses among them. */
  addresses: number;
}

export function isSlowScrape(s: SlowStats): boolean {
  return s.singlePageVisitors >= SLOW_MIN_SINGLE_PAGE_VISITORS && s.addresses >= SLOW_MIN_ADDRESSES;
}

export function slowScrapePush(
  s: SlowStats,
  sections: { section: string; n: number }[],
  browsers: { browser: string; n: number }[],
): { title: string; body: string; tag: string; url: string } {
  const where = sections.slice(0, 4).map((c) => `${c.section} ${c.n}`).join(", ");
  const top = browsers[0] ? ` Top browser: ${browsers[0].browser}.` : "";
  return {
    title: `Slow scrape watch: ${s.singlePageVisitors} one-page visitors in ${SLOW_WINDOW_MINUTES / 60} hours`,
    body: `From ${s.addresses} addresses${where ? ` (pages: ${where})` : ""}.${top} Nobody is blocked; open Live to look.`,
    tag: "slow-scrape",
    url: "/admin/live",
  };
}
