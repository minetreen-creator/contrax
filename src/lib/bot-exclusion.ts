import { charterHomeIpSql } from "./home-networks";
import { BLOCKED_USER_AGENT_SQL, EMAIL_SCANNER_SQL, HIDDEN_AD_CLICK_SQL, LINUX_FULL_BUILD_CRAWLER_SQL, LINUX_SEARCH_CRAWLER_SQL, SERVER_BLOCK_CRAWLER_SQL, STALE_CHROME_SCANNER_SQL } from "./blocked-user-agents";

/**
 * Bot/crawler exclusion predicate against the analytics tables' shared columns
 * (ip / user_agent / referrer). Used by the admin metrics + acquisition slices so
 * the dashboard stops counting search-engine crawlers, social link-preview
 * scrapers (facebookexternalhit etc.), headless QA browsers, and our own test IPs
 * as real visitors.
 *
 * Originally defined inline in src/routes/api/admin/metrics.ts (PR #210). Hoisted
 * here so the admin "Acquisition by Source" slice (PR #214) can reuse the SAME
 * predicate without re-inventing it. Inlined via sql().unsafe() into a
 * `WHERE ... AND NOT ( ... )` clause. Tuned to be conservative: it only excludes
 * known crawler IP prefixes, bot user-agents, and explicit test IPs. Null-IP rows
 * are NOT excluded unless their user_agent is bot-like (some real views
 * legitimately lack an IP).
 *
 * NOTE: both page_views and funnel_events expose ip / user_agent / referrer
 * columns, so this snippet works verbatim against either table.
 */
export const BOT_EXCLUSION_SQL = `
  (
    -- Blocked browser signatures (src/lib/blocked-user-agents.ts): the
    -- Redmi + Chrome 106 proxy bot (owner 2026-10-30).
    ${BLOCKED_USER_AGENT_SQL} OR
    -- Its likely twin on Chrome 138, hidden only when it arrives on a paid ad.
    ${HIDDEN_AD_CLICK_SQL} OR
    -- Mail security scanners opening outreach-email links (scrambled utm_medium).
    ${EMAIL_SCANNER_SQL} OR
    -- A mail filter on an old desktop Chrome, opening the links in an outreach email (owner 2026-12-14).
    ${STALE_CHROME_SCANNER_SQL} OR
    -- The one-page Linux desktop Chrome crawler that names Google as its referrer (owner 2026-12-04).
    ${LINUX_SEARCH_CRAWLER_SQL} OR
    -- One-page crawlers on rented-server blocks and on Linux Chrome with a full build number (owner 2026-12-30).
    ${SERVER_BLOCK_CRAWLER_SQL} OR
    ${LINUX_FULL_BUILD_CRAWLER_SQL} OR
    -- Our own test / scraper IP (exclude always). The owner's home address
    -- was removed 2026-10-20 (owner: count household visits);
    -- the owner's own browsing stays out through the admin-email exclusion.
    ip IN ('34.214.71.218')
    -- The browser pane inside the Claude desktop app (owner 2026-12-13, "thats me"): Claude's own
    -- site checks run from the owner's computer, so they arrive from his home address and showed
    -- in Mission Control as a Colonial Heights visitor. The pane names itself "Claude/<version>" in
    -- its user agent. Never blocked: it only stops counting. His own browsing in Chrome still counts.
    OR user_agent LIKE '%Claude/%'
    -- Anthropic's outbound range 160.79.104.0/21 (160.79.104.x–160.79.111.x):
    -- Claude's own site checks (owner 2026-10-06: a "Columbus, OH" Pixel 7
    -- signup abandon was a Claude Code mobile screenshot run). Never a customer.
    OR ip LIKE '160.79.104.%' OR ip LIKE '160.79.105.%' OR ip LIKE '160.79.106.%' OR ip LIKE '160.79.107.%'
    OR ip LIKE '160.79.108.%' OR ip LIKE '160.79.109.%' OR ip LIKE '160.79.110.%' OR ip LIKE '160.79.111.%'
    -- One-page site scanner on two server networks (owner 2026-10-30: Houston
    -- 69.25.91.x and Fremont 155.103.64.x "visitors" on 2023 desktop browsers,
    -- one page each, no searches; ~26 visitor ids that morning).
    OR ip LIKE '69.25.91.%' OR ip LIKE '155.103.64.%'
    -- Mail security scanner in San Jose (owner 2026-11-17, "Yes"): within minutes of each batch
    -- of partner emails, 72.153.230.139 and 72.153.231.12 each opened the homepage once, directly,
    -- under a new visitor id and a different Chrome version every time. A filter checking the link
    -- in the email, shown in Mission Control as a person. Never blocked: it only stops counting.
    OR ip LIKE '72.153.230.%' OR ip LIKE '72.153.231.%'
    -- Search-engine crawler IP prefixes: Googlebot + common Bing ranges.
    OR ip LIKE '66.249.%'
    -- Google ad review / page-preview fetchers (headless Chrome on Google addresses;
    -- 2026-10-04: Hamina 66.102.9.164, Council Bluffs 74.125.212.135/.140).
    OR ip LIKE '66.102.%' OR ip LIKE '74.125.%'
    OR ip LIKE '40.77.%' OR ip LIKE '157.55.%' OR ip LIKE '207.46.%'
    -- Social link-preview / crawler IP prefixes (Facebook/Meta, etc.).
    OR ip LIKE '66.220.%' OR ip LIKE '31.13.%' OR ip LIKE '173.252.%'
    OR ip LIKE '104.189.%' OR ip LIKE '69.171.%' OR ip LIKE '157.240.%'
    -- Meta/AWS link-preview fetchers — BUT only when the referrer is a Facebook
    -- host, so we don't over-exclude real humans on AWS residential IPs.
    OR (
      ( ip LIKE '52.%' OR ip LIKE '54.%' OR (ip LIKE '35.%' AND NOT ${charterHomeIpSql("ip")}) OR ip LIKE '44.%' OR ip LIKE '34.%' )
      AND LOWER(COALESCE(referrer,'')) LIKE '%facebook%'
    )
    -- Search-engine bot user-agents.
    OR LOWER(COALESCE(user_agent,'')) LIKE '%googlebot%'
    OR LOWER(COALESCE(user_agent,'')) LIKE '%bingbot%'
    OR LOWER(COALESCE(user_agent,'')) LIKE '%slurp%'
    OR LOWER(COALESCE(user_agent,'')) LIKE '%duckduckbot%'
    OR LOWER(COALESCE(user_agent,'')) LIKE '%baiduspider%'
    OR LOWER(COALESCE(user_agent,'')) LIKE '%yandexbot%'
    -- GoogleOther — Google's non-SEO crawler (must not count as a real visitor).
    OR LOWER(COALESCE(user_agent,'')) LIKE '%googleother%'
    -- Social link-preview / crawler user-agents.
    OR LOWER(COALESCE(user_agent,'')) LIKE '%facebookexternalhit%'
    OR LOWER(COALESCE(user_agent,'')) LIKE '%facebot%'
    OR LOWER(COALESCE(user_agent,'')) LIKE '%twitterbot%'
    OR LOWER(COALESCE(user_agent,'')) LIKE '%linkedinbot%'
    OR LOWER(COALESCE(user_agent,'')) LIKE '%slackbot%'
    OR LOWER(COALESCE(user_agent,'')) LIKE '%discordbot%'
    OR LOWER(COALESCE(user_agent,'')) LIKE '%redditbot%'
    OR LOWER(COALESCE(user_agent,'')) LIKE '%pinterestbot%'
    -- Generic bot / headless-browser / CLI scrapers (case-insensitive).
    OR LOWER(COALESCE(user_agent,'')) LIKE '%bot%'
    OR LOWER(COALESCE(user_agent,'')) LIKE '%crawler%'
    OR LOWER(COALESCE(user_agent,'')) LIKE '%spider%'
    OR LOWER(COALESCE(user_agent,'')) LIKE '%headlesschrome%'
    -- Page-speed testers (owner 2026-11-10: a "Council Bluffs, IA" Moto G (4) on
    -- "Chrome 157" with PTST/261109 in its browser string): WebPageTest-style
    -- agents stamp PTST/<build>; Lighthouse and PageSpeed Insights say Lighthouse.
    OR LOWER(COALESCE(user_agent,'')) LIKE '%ptst/%'
    OR LOWER(COALESCE(user_agent,'')) LIKE '%lighthouse%'
    OR LOWER(COALESCE(user_agent,'')) LIKE '%puppeteer%'
    OR LOWER(COALESCE(user_agent,'')) LIKE '%playwright%'
    OR LOWER(COALESCE(user_agent,'')) LIKE '%python%'
    OR LOWER(COALESCE(user_agent,'')) LIKE '%curl%'
    OR LOWER(COALESCE(user_agent,'')) LIKE '%wget%'
    OR LOWER(COALESCE(user_agent,'')) LIKE '%go-http-client%'
    OR LOWER(COALESCE(user_agent,'')) LIKE '%semrushbot%'
    OR LOWER(COALESCE(user_agent,'')) LIKE '%ahrefsbot%'
    OR LOWER(COALESCE(user_agent,'')) LIKE '%mj12bot%'
    OR LOWER(COALESCE(user_agent,'')) LIKE '%dotbot%'
  )
`;
