/**
 * Blocked browser signatures (owner 2026-10-30: "should we block them?" → "do
 * that"). Three "visitors" in Charlotte, Greensboro and Fayetteville, NC, at
 * midnight all ran an Android 9 Xiaomi Redmi 4A/5A with Chrome 106 (2022), on
 * different home and phone IPs, opened the same bid page, and went for /signup
 * and /login. That is one automated tool rotating proxies, so IP blocks can't
 * hold it; the browser string is the only handle.
 *
 * Read-only check the same night (30 days): 64 visitor ids, 202 page views,
 * Redmi 4A / 5A / Note 4 / Note 5A, all on Chrome 106, IPs from New York to
 * Indonesia and Argentina, every one arriving on a Google Ads click (64 with a
 * youtube.com referrer). 8 started a signup, none finished, no account exists.
 *
 * PURE and client-safe. vercel-entry.ts refuses a matching request with a 403;
 * BOT_EXCLUSION_SQL keeps the same signature out of every visitor count; the
 * owner console's trail flags it as automation.
 */

/** Android 9 on a Xiaomi Redmi, with exactly Chrome 106.0.0.0 Mobile. */
const REDMI_CHROME_106 = /\bAndroid 9; Redmi [^;)]*\).*\bChrome\/106\.0\.0\.0 Mobile Safari\//;

/**
 * The 2026-11-05 bid-page scraper (owner: "Track the source" → "Do all"). 458
 * one-page visits to 348 different bids in one hour from 455 IPs on 390
 * networks in 40+ countries, every one claiming a desktop browser from late
 * 2023: Chrome 118–121 (some as Edge) or Firefox 120–121, versions real
 * browsers auto-updated past years ago. A read-only check: 30 days of these
 * builds were 0–4 views a day apart from a 27-view probe on Oct 30, and no
 * signed-in Contrax user has ever been seen on one. The US-only block stops its
 * foreign exits; this stops the few US ones (5 that day).
 */
const STALE_DESKTOP_CHROME = /\((?:Windows NT 10\.0; Win64; x64|Macintosh; Intel Mac OS X 10_15_7)\) AppleWebKit\/537\.36 \(KHTML, like Gecko\) Chrome\/1(?:1[89]|2[01])\.0\.0\.0 Safari\/537\.36(?: Edg\/1(?:1[89]|2[01])\.0\.0\.0)?$/;
const STALE_DESKTOP_FIREFOX = /\((?:Windows NT 10\.0; Win64; x64|Macintosh; Intel Mac OS X 10\.15); rv:12[01]\.0\) Gecko\/20100101 Firefox\/12[01]\.0$/;

export const BLOCKED_USER_AGENTS: readonly { name: string; pattern: RegExp }[] = [
  { name: "Redmi + Chrome 106 proxy bot", pattern: REDMI_CHROME_106 },
  { name: "Stale desktop Chrome 118-121 scraper", pattern: STALE_DESKTOP_CHROME },
  { name: "Stale desktop Firefox 120-121 scraper", pattern: STALE_DESKTOP_FIREFOX },
];

/**
 * The one-search reader of 2026-12-15 to 18 (owner 2026-12-18, 8:07 AM: "Yes it's going off like
 * crazy", to blocking this exact browser string for visitors who are not signed in). Every visit used
 * this one string, opened a single page (the bid finder, then the sub finder and the expiring-
 * contracts page too) and left. Five hosting networks were refused at 6:30 that morning; within
 * 90 minutes it was back at four times the pace, entirely through home and mobile providers real
 * customers use, so a network block cannot reach it. This string is the only handle left.
 *
 * Narrow on purpose: the exact string (one Chrome version on desktop Linux), only when the request
 * carries no session cookie, and never on the sign-in and sign-up pages, so a real contractor on this
 * browser can still sign in and then use everything. It replaces the 2026-12-16 decision to count
 * this reader out without blocking it, for this one string. If the reader changes its string this
 * stops matching; widen it only with the owner's word.
 */
export const SIGNED_OUT_BLOCKED_USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36";
const SIGN_IN_PATHS = /^\/(?:api\/)?(?:login|logout|signup|forgot-password|reset-password|auth)(?:\/|$)/;

/** True when a signed-out request with the reader's exact browser string should be refused. PURE. */
export function blockedSignedOutReader(userAgent: string | null | undefined, cookieHeader: string | null | undefined, pathname: string): boolean {
  if (String(userAgent ?? "") !== SIGNED_OUT_BLOCKED_USER_AGENT) return false;
  if (/(?:^|;\s*)contrax_session=[^;\s]+/.test(String(cookieHeader ?? ""))) return false;
  return !SIGN_IN_PATHS.test(pathname);
}

/** The blocked signature this user agent matches, or null. PURE. */
export function blockedUserAgent(userAgent: string | null | undefined): string | null {
  const ua = String(userAgent ?? "");
  if (!ua) return null;
  return BLOCKED_USER_AGENTS.find((b) => b.pattern.test(ua))?.name ?? null;
}

/** The same signature as a SQL predicate on a `user_agent` column (for BOT_EXCLUSION_SQL). */
export const BLOCKED_USER_AGENT_SQL = `((COALESCE(user_agent,'') LIKE '%Android 9; Redmi %' AND COALESCE(user_agent,'') LIKE '%Chrome/106.0.0.0 Mobile Safari/%') OR COALESCE(user_agent,'') ~ '\\((Windows NT 10\\.0; Win64; x64|Macintosh; Intel Mac OS X 10_15_7)\\) AppleWebKit/537\\.36 \\(KHTML, like Gecko\\) Chrome/1(1[89]|2[01])\\.0\\.0\\.0 Safari/537\\.36( Edg/1(1[89]|2[01])\\.0\\.0\\.0)?$' OR COALESCE(user_agent,'') ~ '\\((Windows NT 10\\.0; Win64; x64|Macintosh; Intel Mac OS X 10\\.15); rv:12[01]\\.0\\) Gecko/20100101 Firefox/12[01]\\.0$')`;

/**
 * Hidden, not blocked (owner 2026-10-30: "2"). Android "Chrome 138" visitors who
 * arrive on a paid ad. A read-only check (30 days): 132 visitor ids, first seen
 * Oct 6 (the Redmi bot's first day), spiking on the Redmi bot's days, 100% from
 * Google Ads (mostly YouTube), ~50 s between pages like the Redmi bot, 2 checkout
 * starts and 0 accounts. Real people on that browser can still use the site and
 * still count when they arrive any other way; only the ad-click rows are left
 * out of visitor counts.
 */
export const HIDDEN_AD_CLICK_SQL = `(COALESCE(user_agent,'') LIKE '%Android 10; K)%Chrome/138.0.0.0 Mobile Safari/%' AND COALESCE(medium,'') = 'cpc')`;

/**
 * Email link scanners (owner 2026-11-11, funnel review). Mail security gateways open every link in an
 * outreach email before the person sees it, with the tracking words scrambled so nothing is
 * "clicked" on the person's behalf: utm_medium "outreach" arrives as "bhgefbdu" (and the campaign
 * "bid_outreach_first" as "cve_bhgefbdu_avefg"). A read-only check (30 days): 39 of these "visitors",
 * none on a phone, each opening the bid and the pricing link, no search, no email given, no account,
 * no purchase. They made "email visitors look at pricing and never buy" look true. Real clicks keep
 * the word "outreach" and still count.
 */
export const EMAIL_SCANNER_SQL = `(COALESCE(medium,'') = 'bhgefbdu' OR COALESCE(user_agent,'') LIKE '%Safari/537.36 Edge/12.%')`;

/**
 * A second scanner (owner 2026-12-03, "yes"): minutes after a Bid Prep email batch, a Google Cloud
 * address in Council Bluffs, IA opened one bid link with "Chrome/125 ... Edge/12.246" in its browser
 * string. Edge 12 is the 2015 browser, whose own string named Chrome 42; no browser sends Edge/12
 * today, with any Chrome number. Counted as a scanner, never blocked: blocking a mail filter can get
 * the email itself flagged. PURE.
 */
export function isLegacyEdgeScanner(userAgent: string | null | undefined): boolean {
  return /Safari\/537\.36 Edge\/12\./.test(String(userAgent ?? ""));
}

/**
 * One-page "from Google" crawler (owner 2026-12-04, "yes"). A read-only check (7 days): 15 visits on
 * desktop Chrome for Linux, from 15 different addresses in 3 regions, each exactly one page (13 of
 * them a single bid page), 14 naming Google as where they came from, none signed in, 1 to 4 a day.
 * Each was counted as a person. Counted out, never blocked: the addresses change every visit, and if
 * it is a search engine's own checker a block could hurt the listings. The Chrome number is left
 * open because it moves every month. A real Linux visitor's later pages have our own site as the
 * referrer, so they still count. PURE.
 */
export function isLinuxDesktopChrome(userAgent: string | null | undefined): boolean {
  return /^Mozilla\/5\.0 \(X11; Linux x86_64\) AppleWebKit\/537\.36 \(KHTML, like Gecko\) Chrome\/\d+\.0\.0\.0 Safari\/537\.36$/.test(String(userAgent ?? ""));
}

/**
 * The same visits as a SQL predicate on `user_agent` and `referrer` (for BOT_EXCLUSION_SQL).
 *
 * Owner 2026-12-16 ("yes you do"): the same browser also arrives naming our own site as where it
 * came from, with no earlier page on record: two a day around 7:30 AM Eastern, a minute apart, each
 * from a new address, each on the search page with a state and a code already in the link, gone in
 * seconds; the page runs the search by itself, so each also counted as a search. A 30-day check
 * found the pattern on bid pages too, and not one of these visits with an empty referrer. Counted
 * out when the referrer is our own site and there is no campaign tag. A real Linux visitor's first
 * page (from a search engine, an ad, an email, or typed in) still counts them as a person; their
 * later pages are not counted as views. Never blocked.
 */
export const LINUX_SEARCH_CRAWLER_SQL = `(COALESCE(user_agent,'') ~ '^Mozilla/5\\.0 \\(X11; Linux x86_64\\) AppleWebKit/537\\.36 \\(KHTML, like Gecko\\) Chrome/[0-9]+\\.0\\.0\\.0 Safari/537\\.36$' AND (COALESCE(referrer,'') ~* '^https?://([a-z0-9-]+\\.)*google\\.[a-z.]+(/|$)' OR (COALESCE(referrer,'') ~* '^https?://(www\\.)?contrax\\.company(/|$)' AND COALESCE(medium,'') IN ('', '(none)'))))`;

/**
 * A third mail scanner (owner 2026-12-14, "ok"). Within two minutes of a batch of 46 outreach
 * emails, Mission Control showed "a person" in Santa Clara and another in Boston, each on one page
 * that matched one link in the same email, both with the identical browser string: desktop Chrome
 * 153 on Windows, six versions behind the Chrome real visitors had that day. A mail filter checking
 * the links, from two of its locations. Counted out only when the visit arrived on an outreach link
 * AND the browser is that old: a real recipient on a current Chrome still counts, and so does an
 * old Chrome that came from anywhere else. Never blocked: blocking a mail filter can get the email
 * itself flagged. Raise the number as real browsers move on. PURE.
 */
export const STALE_CHROME_SCANNER_MAX = 153;
export function isStaleChromeOutreachScanner(userAgent: string | null | undefined, medium: string | null | undefined): boolean {
  if (String(medium ?? "") !== "outreach") return false;
  const m = /^Mozilla\/5\.0 \(Windows NT 10\.0; Win64; x64\) AppleWebKit\/537\.36 \(KHTML, like Gecko\) Chrome\/(\d+)\.0\.0\.0 Safari\/537\.36$/.exec(String(userAgent ?? ""));
  return !!m && Number(m[1]) <= STALE_CHROME_SCANNER_MAX;
}

/** The same visits as a SQL predicate on `user_agent` and `medium` (for BOT_EXCLUSION_SQL). Covers Chrome 100 to 153. */
export const STALE_CHROME_SCANNER_SQL = `(COALESCE(medium,'') = 'outreach' AND COALESCE(user_agent,'') ~ '^Mozilla/5\\.0 \\(Windows NT 10\\.0; Win64; x64\\) AppleWebKit/537\\.36 \\(KHTML, like Gecko\\) Chrome/(1[0-4][0-9]|15[0-3])\\.0\\.0\\.0 Safari/537\\.36$')`;

/**
 * Owner 2026-12-23 ("this machine keeps coming back", "yes"): something replays a saved list of the
 * old government bid addresses (/bid/<number>), one page per visit, from data center addresses,
 * calling itself a current desktop Chrome, so no browser rule can tell it from a person. Those pages
 * send a signed-out visitor on to the private list, and each replay showed in Mission Control as a
 * person and a list reader. Counted out by behaviour instead: a visitor who arrived directly on an
 * old bid address at least once in the last 35 days, never signed in, and has viewed nothing but old
 * bid addresses and the list page they lead to. Anyone who opens the homepage, a city page, pricing
 * or anything else counts as before. Never blocked: it only stops counting. For page_views queries.
 */
export const OLD_BID_REPLAY_SQL = `COALESCE((COALESCE(visitor_id, ip) IN (
  SELECT COALESCE(visitor_id, ip) FROM page_views
  WHERE created_at >= NOW() - INTERVAL '35 days' AND COALESCE(visitor_id, ip) IS NOT NULL
  GROUP BY 1
  HAVING bool_or(path ~ '^/bid/[0-9]+' AND COALESCE(referrer, '') = '')
     AND bool_and(split_part(path, '?', 1) ~ '^/(bid/[0-9]+|private-projects)$')
     AND bool_and(user_id IS NULL)
)), false)`;
// The outer COALESCE matters: a row with no visitor id and no address would otherwise compare as unknown, and NOT unknown drops the row.

/**
 * Owner 2026-12-25 ("Still showing up", with a Santa Clara, CA trail): a checker opens one page of the
 * site directly, takes a new visitor id every time, and comes back day after day from the same place
 * with the same browser string. Each call looks like a person (a current desktop Chrome, one page, no
 * bot signal), so it filled "Newest list readers" and the people counts. No single visit can tell it
 * from someone; the pattern can. Counted out when, in the last 14 days, three or more different
 * visitors from the same city with the same browser string each made exactly one page view, of the
 * same page, arriving directly and never signed in, on at least two different days. A visitor who
 * opens a second page, arrives from a link, or signs in counts as before. Never blocked: it only
 * stops being counted and listed in Mission Control. For page_views queries.
 *
 * Later the same day ("Still coming through"): the next trail showed the checker changes its browser
 * string (Chrome 160 on Windows, then Chrome 158 on a Mac) and its address (142.86.97.54, then
 * 142.86.97.183) between visits, so the city-and-browser key missed it. The addresses share their
 * first three numbers, so the same pattern is now also matched by network: three or more one-page,
 * direct, signed-out visitors to the same page from one /24 network on two or more days. A visit
 * that carries a source (Facebook, Google, an email link) is never counted out by either key.
 */
export const ONE_PAGE_REPEAT_MIN_VISITORS = 3;
export const ONE_PAGE_REPEAT_MIN_DAYS = 2;
/**
 * 2026-12-26 (owner: "Santa Clara just showed up again"): the read of its visits showed two things
 * the first two keys missed. Every one of its single views names this site as the page it came
 * from, so "no referrer" never held; and it opens a different old page each time, so "the same
 * page" never held either. What does hold: 35 of its 62 one-view visitors in 14 days came from one
 * /16 network in one city. Third key: six or more one-view, signed-out, source-less visitors from
 * the same city and /16 network on three or more days, whatever page each opened. A referrer that
 * is this site itself counts as none. Fourth key, for its other networks: a visitor whose only
 * view says it came from this site (a first visit cannot), when six or more such visitors came from
 * the same city on three or more days. Still counted out only, never blocked.
 */
export const ONE_PAGE_NETWORK_MIN_VISITORS = 6;
export const ONE_PAGE_NETWORK_MIN_DAYS = 3;
const OWN_SITE_REFERRER = "'^https?://(www\\.)?contrax\\.company(/|$)'";
export const ONE_PAGE_REPEAT_SQL = `COALESCE((COALESCE(visitor_id, ip) IN (
  WITH one AS (
    SELECT COALESCE(visitor_id, ip) AS v, COALESCE(MIN(city), '') AS c, COALESCE(MIN(region), '') AS r, COALESCE(MIN(user_agent), '') AS ua,
           MIN(substring(ip from '^[0-9]+\\.[0-9]+\\.[0-9]+')) AS net,
           MIN(substring(ip from '^[0-9]+\\.[0-9]+')) AS net16,
           bool_and(referrer ~* ${OWN_SITE_REFERRER}) AS own,
           MIN(split_part(path, '?', 1)) AS p, MIN(created_at)::date AS d
    FROM page_views
    WHERE created_at >= NOW() - INTERVAL '14 days' AND COALESCE(visitor_id, ip) IS NOT NULL
    GROUP BY 1
    HAVING COUNT(*) = 1 AND bool_and(COALESCE(referrer, '') = '' OR referrer ~* ${OWN_SITE_REFERRER}) AND bool_and(user_id IS NULL)
       AND bool_and(lower(COALESCE(source, '')) IN ('', 'direct'))
  )
  SELECT v FROM one WHERE
    (c <> '' AND ua <> '' AND (c, r, ua, p) IN (
      SELECT c, r, ua, p FROM one GROUP BY 1, 2, 3, 4 HAVING COUNT(*) >= ${ONE_PAGE_REPEAT_MIN_VISITORS} AND COUNT(DISTINCT d) >= ${ONE_PAGE_REPEAT_MIN_DAYS}
    ))
    OR (net IS NOT NULL AND (net, p) IN (
      SELECT net, p FROM one WHERE net IS NOT NULL GROUP BY 1, 2 HAVING COUNT(*) >= ${ONE_PAGE_REPEAT_MIN_VISITORS} AND COUNT(DISTINCT d) >= ${ONE_PAGE_REPEAT_MIN_DAYS}
    ))
    OR (net16 IS NOT NULL AND c <> '' AND (c, r, net16) IN (
      SELECT c, r, net16 FROM one WHERE net16 IS NOT NULL AND c <> '' GROUP BY 1, 2, 3 HAVING COUNT(*) >= ${ONE_PAGE_NETWORK_MIN_VISITORS} AND COUNT(DISTINCT d) >= ${ONE_PAGE_NETWORK_MIN_DAYS}
    ))
    OR (own AND c <> '' AND (c, r) IN (
      SELECT c, r FROM one WHERE own AND c <> '' GROUP BY 1, 2 HAVING COUNT(*) >= ${ONE_PAGE_NETWORK_MIN_VISITORS} AND COUNT(DISTINCT d) >= ${ONE_PAGE_NETWORK_MIN_DAYS}
    ))
)), false)`;

/**
 * Owner 2026-12-30 ("More bots" → "Yes"): of 56 "people" in 24 hours, 31 were one crawler shown as
 * Santa Clara, CA. Each visit opened exactly one megaproject or old bid page, with no referrer, on
 * a desktop Chrome string, from a different address every time, all inside the same few rented-server
 * blocks (142.86.x, 43.130/153/159/172/173.x, 49.51.x, 170.106.x). No person browses from there.
 * Counted out by address block only. Never blocked: it only stops counting.
 */
export const SERVER_BLOCK_CRAWLER_PREFIXES = ["142.86.", "43.130.", "43.153.", "43.159.", "43.172.", "43.173.", "49.51.", "170.106."] as const;
export function isServerBlockCrawler(ip: string | null | undefined): boolean {
  const v = String(ip ?? "");
  return SERVER_BLOCK_CRAWLER_PREFIXES.some((p) => v.startsWith(p));
}
export const SERVER_BLOCK_CRAWLER_SQL = `(${SERVER_BLOCK_CRAWLER_PREFIXES.map((p) => `ip LIKE '${p}%'`).join(" OR ")})`;

/**
 * The same day, six more: desktop Chrome on Linux naming a full build number ("Chrome/143.0.7499.4"),
 * one city page each, no referrer, a new address each time. Real Chrome has shortened its version to
 * "N.0.0.0" for years, so a full build number on Linux is a tool, not a person's browser. Counted
 * out whatever the referrer. Never blocked.
 */
export function isLinuxFullBuildChrome(userAgent: string | null | undefined): boolean {
  return /\(X11; Linux x86_64\).*Chrome\/\d+\.0\.[1-9]\d*\.\d+ Safari/.test(String(userAgent ?? ""));
}
export const LINUX_FULL_BUILD_CRAWLER_SQL = `(COALESCE(user_agent,'') ~ '\\(X11; Linux x86_64\\).*Chrome/[0-9]+\\.0\\.[1-9][0-9]*\\.[0-9]+ Safari')`;

/** Read-side summary reconciliation only: never blocks a request or deletes data. */
export type SummaryBotDetailEvidence = { allFiltered: boolean; hasProtectedActivity: boolean };
export function summaryBotEvidence(input: {
  source: string | null; device: string | null; sessions: number; steps: number;
  firstIp: string | null; lastIp: string | null; buyerActivity: boolean;
  lookupSucceeded: boolean; detail?: SummaryBotDetailEvidence;
}): string | null {
  if (!input.lookupSucceeded || input.buyerActivity || input.detail?.hasProtectedActivity) return null;
  if (input.source && input.source.trim().toLowerCase() !== "direct") return null;
  if (input.device?.toLowerCase() !== "desktop" || input.sessions !== 1 || input.steps < 1 || input.steps > 2) return null;
  // A surviving clean detail record beats coarse network evidence.
  if (input.detail && !input.detail.allFiltered) return null;
  if (input.detail?.allFiltered) return "All recorded detail events match existing automated-traffic filters";
  if (isServerBlockCrawler(input.firstIp) && isServerBlockCrawler(input.lastIp)) {
    return "Brief anonymous direct visit from an existing crawler-network signature";
  }
  return null;
}
