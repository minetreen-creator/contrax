/**
 * "Paste your website" (owner 2026-12-14, "yes"): a contractor pastes their own site, we read its
 * front page once and work out their trade and state, then run the trade-and-state search the
 * homepage already has. Nothing about the bids changes: same count, same lock.
 *
 * This file is PURE and client-safe: the address check, and reading a trade and a state out of
 * page text. The one fetch is in src/routes/api/website-fit.ts.
 *
 * SAFETY: the address comes from a stranger and our server fetches it, so safeWebsiteUrl refuses
 * anything that is not an ordinary public website: other schemes, logins in the address, ports,
 * raw IP addresses, and internal names. The API re-checks every redirect hop with it.
 */
import { US_PLACES } from "./states";

const PLACE_CODES: ReadonlySet<string> = new Set(US_PLACES as readonly string[]);

export const WEBSITE_FIT_MAX_BYTES = 400_000;
export const WEBSITE_FIT_TIMEOUT_MS = 6000;
export const WEBSITE_FIT_MAX_REDIRECTS = 3;

const INTERNAL_SUFFIXES = [".local", ".internal", ".localhost", ".lan", ".home", ".corp", ".intranet", ".test", ".invalid", ".example", ".onion"];

/** A typed website → a safe https/http address to read, or null. PURE. */
export function safeWebsiteUrl(input: string | null | undefined): string | null {
  let raw = String(input ?? "").trim();
  if (!raw || raw.length > 200 || /\s/.test(raw)) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = `https://${raw}`;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.username || u.password || u.port) return null;
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!host.includes(".") || host === "localhost") return null;
  // Raw addresses, in any spelling: dotted numbers, IPv6 brackets, hex or all-digit hosts.
  if (/^\[.*\]$/.test(host) || /^[0-9.]+$/.test(host) || /^0x/i.test(host)) return null;
  if (INTERNAL_SUFFIXES.some((s) => host.endsWith(s))) return null;
  const tld = host.split(".").pop() ?? "";
  if (!/^[a-z]{2,24}$/.test(tld)) return null;
  // Our own site is not a contractor's site.
  if (host === "contrax.company" || host.endsWith(".contrax.company")) return null;
  u.hash = "";
  return u.toString();
}

/** HTML → the words a visitor sees, plus the title and description. PURE. */
export function siteText(html: string): string {
  const meta = [...html.matchAll(/<meta[^>]+(?:name|property)=["'](?:description|og:description|og:title|keywords)["'][^>]*content=["']([^"']{0,400})["']/gi)].map((m) => m[1]).join(" ");
  const body = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#39;|&rsquo;|&apos;/gi, "'");
  return `${meta} ${body}`.replace(/\s+/g, " ").trim().slice(0, 60_000);
}

/** The trades the homepage search knows by name, each with the words a company uses for itself. */
const TRADE_WORDS: readonly { trade: string; re: RegExp }[] = [
  { trade: "HVAC", re: /\bhvac\b|heating (and|&) (cooling|air)|air condition|furnace|heat pumps?\b|refrigeration|ductwork|boilers?\b|chillers?\b/gi },
  { trade: "Plumbing", re: /\bplumb(ing|ers?)\b|water heaters?|drain cleaning|sewer (line|repair)|backflow|pipefitt/gi },
  { trade: "Electrical", re: /\belectric(al|ians?)\b|\bwiring\b|panel upgrades?|\bgenerators?\b|lighting (install|retrofit)|low voltage/gi },
  { trade: "Roofing", re: /\broof(ing|ers?|s)?\b|shingles?\b|\btpo\b|\bepdm\b|gutters?\b|re-?roof/gi },
  { trade: "Landscaping", re: /\blandscap(e|ing|ers?)\b|lawn (care|maintenance|mowing)|\bmowing\b|grounds maintenance|irrigation|tree (service|trimming|removal)|snow (removal|plowing)|\bmulch/gi },
  { trade: "Janitorial", re: /\bjanitorial\b|commercial cleaning|office cleaning|custodial|floor (care|stripping|waxing)|cleaning services?|\bdisinfect/gi },
  { trade: "Welding", re: /\bweld(ing|ers?)\b|metal fabrication|steel fabrication|\bfabricat/gi },
  { trade: "Paving", re: /\bpaving\b|\basphalt\b|sealcoat|striping|parking lots?\b/gi },
  { trade: "Painting", re: /\bpaint(ing|ers?)\b|drywall|wall ?coverings?|pressure washing/gi },
  { trade: "Concrete", re: /\bconcrete\b|\bmasonry\b|foundations?\b|flatwork|sidewalks?\b|curb (and|&) gutter/gi },
  { trade: "Construction", re: /general contract(or|ing)|\bconstruction\b|\bremodel(ing)?\b|renovations?\b|design[- ]build|site ?work|excavat|\bdemolition\b|\bcarpentry\b/gi },
];

/** Fewer than this many mentions is a passing word, not what the company does. */
export const WEBSITE_FIT_MIN_HITS = 3;

/** Page text → the trade it is about, or "" when the page does not say. PURE. */
export function tradeFromSiteText(text: string): string {
  let best = "";
  let bestHits = 0;
  for (const t of TRADE_WORDS) {
    const hits = (text.match(t.re) ?? []).length;
    // Ties keep the earlier, more specific trade; "Construction" is last and only wins outright.
    if (hits > bestHits) {
      best = t.trade;
      bestHits = hits;
    }
  }
  return bestHits >= WEBSITE_FIT_MIN_HITS ? best : "";
}

/** Page text → the two-letter state of the address it shows most ("Chester, VA 23831"), or "". PURE. */
export function stateFromSiteText(text: string): string {
  const counts = new Map<string, number>();
  for (const m of text.matchAll(/,\s*([A-Z]{2})\.?\s+\d{5}(?:-\d{4})?\b/g)) {
    const code = m[1];
    if (PLACE_CODES.has(code)) counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  let best = "";
  let n = 0;
  for (const [code, c] of counts) if (c > n) [best, n] = [code, c];
  return best;
}

export interface WebsiteFit {
  trade: string;
  state: string;
}

export function websiteFit(html: string): WebsiteFit {
  const text = siteText(html);
  return { trade: tradeFromSiteText(text), state: stateFromSiteText(text) };
}

/** What the homepage says after reading a site. PURE. */
export function websiteFitMessage(fit: WebsiteFit, stateName: string | null): string {
  if (fit.trade && stateName) return `Your site reads as ${fit.trade} in ${stateName}. Change either box if that is wrong.`;
  if (fit.trade) return `Your site reads as ${fit.trade}. We could not find your state, so pick it below.`;
  if (stateName) return `We found ${stateName} on your site but not your trade. Type your trade in the first box.`;
  return "";
}
export const WEBSITE_FIT_NOT_READ = "We could not read that site. Type your trade and pick your state instead.";
export const WEBSITE_FIT_BAD_ADDRESS = "That does not look like a website address. Try yourcompany.com.";
export const WEBSITE_FIT_NOTHING = "We read your site but could not tell your trade from it. Type your trade and pick your state instead.";
export const WEBSITE_FIT_LABEL = "Or paste your company website";
export const WEBSITE_FIT_PLACEHOLDER = "yourcompany.com";
export const WEBSITE_FIT_BUTTON = "Read my site";
export const WEBSITE_FIT_NOTE = "We read your front page once to find your trade and state. Nothing is saved.";
