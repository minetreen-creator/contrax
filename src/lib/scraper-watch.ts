/**
 * Scraper tracker (owner 2026-10-26: a "Harare, HA" visitor sat on /radar —
 * "probably a scraper" → "track them"). The owner console's Track button
 * pins a visitor to `tracked_visitors`; the trail panel shows what that
 * visitor actually did and which bot signals fired.
 *
 * Pure, client-safe helpers live here. Every signal reads a tracked
 * page_views / visitors / radar_search_log row; nothing is guessed. Signals
 * flag, they never block: a flagged visitor still gets the site.
 */
import { blockedUserAgent, isLegacyEdgeScanner, isLinuxDesktopChrome, isStaleChromeOutreachScanner } from "./blocked-user-agents";
import { emailLinkSweep } from "./visitor-intel";

export interface TrailInput {
  /** visitors.country (two-letter, from the IP geo). */
  country: string | null;
  userAgent: string | null;
  /** How the visitor arrived (page_views.medium), e.g. "outreach" for a link in an outreach email. */
  medium?: string | null;
  /** Page views in the last hour, oldest first (ms timestamps). */
  hitTimesHour: number[];
  /** Distinct /bid/<id> pages in the last hour. */
  bidPagesHour: number;
  /** Radar searches in the last hour. */
  searchesHour: number;
  signedIn: boolean;
  /** Other visitor ids seen on the same IP in the last 24 hours. */
  sameIpVisitors: number;
}

export interface ScraperSignal {
  key: "abroad" | "automation" | "fast" | "bid-sweep" | "search-burst" | "ip-fanout" | "email-scanner" | "crawler" | "cloud-server";
  label: string;
}

const AUTOMATION_UA = [
  "headless",
  "lighthouse",
  "ptst/",
  "python",
  "curl",
  "wget",
  "scrapy",
  "puppeteer",
  "playwright",
  "selenium",
  "phantomjs",
  "httpclient",
  "go-http",
  "node-fetch",
  "axios",
  "okhttp",
  "java/",
  "libwww",
  "bot",
  "crawler",
  "spider",
];

/** The user-agent fragment that looks automated, or null. */
export function automationMarker(userAgent: string | null | undefined): string | null {
  const blocked = blockedUserAgent(userAgent);
  if (blocked) return blocked;
  const ua = String(userAgent ?? "").toLowerCase();
  if (!ua) return "no user agent";
  return AUTOMATION_UA.find((m) => ua.includes(m)) ?? null;
}

/** Median seconds between consecutive hits, or null with fewer than 3 hits. */
export function medianGapSeconds(times: number[]): number | null {
  if (times.length < 3) return null;
  const sorted = [...times].sort((a, b) => a - b);
  const gaps = sorted.slice(1).map((t, i) => (t - sorted[i]) / 1000).sort((a, b) => a - b);
  const mid = Math.floor(gaps.length / 2);
  return gaps.length % 2 ? gaps[mid] : (gaps[mid - 1] + gaps[mid]) / 2;
}

/**
 * The US and its territories (owner 2026-10-28: a San Juan visitor was flagged
 * "outside the US"). Puerto Rico, Guam, the USVI, American Samoa and the
 * Northern Mariana Islands get their own IP country codes, but businesses there
 * bid on federal contracts like any state's.
 */
const US_COUNTRY_CODES = new Set(["US", "PR", "GU", "VI", "AS", "MP"]);

/**
 * Which bot signals fire for one visitor. Signed-in visitors only get the
 * automation signal: a paying customer abroad or clicking fast is a customer.
 */
export function scraperSignals(t: TrailInput): ScraperSignal[] {
  const out: ScraperSignal[] = [];
  const marker = automationMarker(t.userAgent);
  if (marker) out.push({ key: "automation", label: `Automated browser (${marker})` });
  if (isLegacyEdgeScanner(t.userAgent)) out.push({ key: "email-scanner", label: "Email link scanner: its browser string says Edge 12, a 2015 browser nobody runs, the way mail security checks the links in an outreach email" });
  if (isStaleChromeOutreachScanner(t.userAgent, t.medium)) out.push({ key: "email-scanner", label: "Email link scanner: it arrived on a link in an outreach email, on a desktop Chrome several versions out of date, the way mail security checks links before the message reaches anyone" });
  if (t.signedIn) return out;
  // Owner 2026-12-04: the one-page Linux desktop Chrome crawler (see blocked-user-agents.ts).
  if (isLinuxDesktopChrome(t.userAgent) && t.hitTimesHour.length <= 1) out.push({ key: "crawler", label: "Likely a crawler: desktop Chrome on Linux, one page and gone, the pattern of a tool that changes address every visit" });
  const country = String(t.country ?? "").trim().toUpperCase();
  if (country && !US_COUNTRY_CODES.has(country)) out.push({ key: "abroad", label: `Outside the US (${country}) on a US-only bid tool` });
  const gap = medianGapSeconds(t.hitTimesHour);
  if (t.hitTimesHour.length >= 30 || (gap !== null && gap < 3)) {
    out.push({
      key: "fast",
      label: `${t.hitTimesHour.length} pages this hour${gap !== null ? `, ${gap < 10 ? gap.toFixed(1) : Math.round(gap)}s apart` : ""}`,
    });
  }
  // Owner 2026-11-03: the outreach-email link scanner (Microsoft Safe Links).
  if (t.hitTimesHour.length >= 2) {
    const sorted = [...t.hitTimesHour].sort((a, b) => a - b);
    const sweep = emailLinkSweep(sorted.length, (sorted[sorted.length - 1]! - sorted[0]!) / 1000);
    if (sweep) out.push({ key: "email-scanner", label: `Email link scanner: ${sweep.replace(/ \(email link scanner.*\)$/, "")}, the way mail security checks the links in an outreach email` });
  }
  if (t.bidPagesHour >= 15) out.push({ key: "bid-sweep", label: `${t.bidPagesHour} bid pages this hour` });
  if (t.searchesHour >= 10) out.push({ key: "search-burst", label: `${t.searchesHour} radar searches this hour` });
  if (t.sameIpVisitors >= 3) out.push({ key: "ip-fanout", label: `${t.sameIpVisitors} other visitor ids on the same IP today` });
  return out;
}

/** Likely bot: an automated browser alone, or any two other signals. */
export function isLikelyScraper(signals: ScraperSignal[]): boolean {
  return signals.some((s) => s.key === "automation" || s.key === "email-scanner" || s.key === "crawler") || signals.length >= 2;
}

export interface TrackedVisitor {
  vid: string;
  place: string | null;
  country: string | null;
  note: string | null;
  trackedAt: string;
  lastSeen: string | null;
  views24h: number;
  /** Seen in the last 5 minutes. */
  online: boolean;
  /** Came back after it was tracked. */
  returned: boolean;
}

export interface VisitorTrail {
  vid: string;
  tracked: boolean;
  trackedAt: string | null;
  note: string | null;
  place: string | null;
  country: string | null;
  /** Raw IP: admin-only, audited, purged after the retention window. */
  ip: string | null;
  /** This IP is on the site-wide blocklist (src/lib/ip-block.server.ts). */
  ipBlocked: boolean;
  browser: string | null;
  device: string | null;
  userAgent: string | null;
  firstSeen: string | null;
  lastSeen: string | null;
  /** Where they came from: "Google search", "Facebook", "Direct", … (owner 2026-11-04). */
  cameFrom: string;
  viewsTotal: number;
  viewsHour: number;
  medianGap: number | null;
  sameIpVisitors: number;
  pages: { path: string; views: number; lastAt: string }[];
  searches: { trade: string; state: string; matched: number; at: string }[];
  signals: ScraperSignal[];
  likelyScraper: boolean;
  /**
   * The Contrax account this visitor signed in to (owner 2026-11-08: "I want to know who people
   * are"; build 2). Only ever an account the person created and signed in to on this device,
   * never a guess from the IP. null when they have not signed in.
   */
  account?: { email: string; company: string | null; signedUp: string | null; paid: boolean } | null;
}

const REFERRER_NAMES: [RegExp, string][] = [
  [/(^|\.)google\./, "Google search"],
  [/(^|\.)bing\.com$/, "Bing search"],
  [/(^|\.)duckduckgo\.com$/, "DuckDuckGo search"],
  [/(^|\.)search\.yahoo\.com$|(^|\.)yahoo\.com$/, "Yahoo search"],
  [/(^|\.)facebook\.com$|(^|\.)fb\.com$|^fb\.me$/, "Facebook"],
  [/(^|\.)instagram\.com$/, "Instagram"],
  [/(^|\.)linkedin\.com$|^lnkd\.in$/, "LinkedIn"],
  [/(^|\.)(x|twitter)\.com$|^t\.co$/, "X (Twitter)"],
  [/(^|\.)reddit\.com$/, "Reddit"],
  [/(^|\.)chatgpt\.com$|(^|\.)openai\.com$/, "ChatGPT"],
  [/(^|\.)perplexity\.ai$/, "Perplexity"],
  [/(^|\.)claude\.ai$/, "Claude"],
  [/(^|\.)gemini\.google\.com$/, "Gemini"],
];

/**
 * Where a visitor came from, for the Visitor trail (owner 2026-11-04: "so how
 * did they go right to that page?"). The first outside referrer wins, then a
 * campaign source (`utm_source`), else "Direct". PURE.
 */
export function cameFromLabel(rows: readonly { referrer: string | null; source: string | null; medium?: string | null }[]): string {
  for (const r of rows) {
    if (!r.referrer) continue;
    let host = "";
    try { host = new URL(r.referrer).hostname.toLowerCase().replace(/^www\./, ""); } catch { continue; }
    if (!host || /(^|\.)contrax\.company$/.test(host) || host === "localhost") continue;
    const named = REFERRER_NAMES.find(([re]) => re.test(host));
    if (named) return named[1];
    return host.slice(0, 60);
  }
  // No outside referrer on these rows: use the attribution saved at first
  // arrival (src/lib/attribution.ts). It is a referrer class ("google" /
  // "organic") or a click id ("cpc"), not always a tagged campaign.
  const tagged = rows.find((r) => r.source && r.source !== "direct");
  if (tagged) {
    const src = String(tagged.source).toLowerCase();
    const medium = String(tagged.medium ?? "").toLowerCase();
    // ChatGPT adds utm_source=chatgpt.com to the links it cites, and often sends no referrer (2026-11-24).
    if (src.includes("chatgpt") || src.includes("openai")) return "ChatGPT";
    if (src === "google") return medium === "cpc" ? "Google Ads" : "Google search";
    if (src === "facebook" && medium !== "cpc" && medium !== "paid") return "Facebook";
    if (src === "linkedin" && medium === "social") return "LinkedIn";
    if (src === "reddit" && medium === "social") return "Reddit";
    return `Campaign: ${String(tagged.source).slice(0, 40)}${medium && medium !== "referral" ? ` (${medium.slice(0, 20)})` : ""}`;
  }
  return "Direct (typed, bookmarked, or an app that hides the link)";
}
