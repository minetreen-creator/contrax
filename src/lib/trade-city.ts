/**
 * /for/{trade}/{market}: one trade in one market (owner 2026-12-25, "ok", from a review that asked for
 * trade-and-city pages with live rows). A page exists only where the market's own permit records
 * name that kind of work at least TRADE_CITY_MIN times, counted with the same word matcher the
 * Monday email uses to put a subscriber's trade first (PRIVATE_TRADES). Every number on the page is
 * a real count of stored projects. The rows shown are the usual masked cards: the permit's own
 * wording, like every name and address, stays on the paid list. PURE.
 */
import { marketLabel, PRIVATE_TRADES } from "./private-list";
import { marketSlug, type MarketCard } from "./market-pages";
import { TRADE_PAGES, tradePath, type TradePage } from "./trade-pages";
import type { Faq } from "./market-faq";

/** The trades whose matcher looks for that trade's own words. Cleaning, supplier, flooring, glass and fire protection have none of their own, so they get no city pages. */
export const TRADE_CITY_SLUGS: readonly string[] = ["electrical-contractors", "plumbing-contractors", "hvac-contractors", "roofing-contractors", "concrete-contractors", "drywall-and-framing-contractors", "painting-contractors", "paving-and-site-work-contractors"];
export const TRADE_CITY_TRADES: readonly TradePage[] = TRADE_PAGES.filter((t) => TRADE_CITY_SLUGS.includes(t.slug));
/** Fewer matching projects than this and there is no page: it would be thin, and it would oversell. */
export const TRADE_CITY_MIN = 5;
export const TRADE_CITY_CARDS = 10;

export type TradeCityCount = { market: string; trade: string; n: number };
export type TradeCityData = {
  market: string; marketSlug: string; trade: string; total: number; matched: number; cards: MarketCard[];
  /** The same trade in other markets, and other trades in this market, each with its own count; only those with a page. */
  cities: { market: string; n: number }[]; trades: { slug: string; n: number }[];
} | null;

export const tradeCityTrade = (slug: string): TradePage | null => TRADE_CITY_TRADES.find((t) => t.slug === String(slug || "").toLowerCase()) ?? null;
export const tradeCityPath = (t: TradePage, market: string): string => `${tradePath(t)}/${marketSlug(market)}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const tradeCityHeading = (t: TradePage, market: string): string => `Commercial ${t.work} projects in ${marketLabel(market)}`;
export const tradeCityTitle = (t: TradePage, market: string): string => `${cap(t.work)} Projects in ${marketLabel(market)}: Commercial Permits | Contrax`;
export const tradeCityDescription = (t: TradePage, market: string, matched: number, total: number): string =>
  `${matched.toLocaleString("en-US")} of the ${total.toLocaleString("en-US")} private commercial projects on the ${marketLabel(market)} list name ${t.work} work in their permit record. See what is filed, how big it is and when; the full list is $19 for 7 days.`;
export const tradeCityLead = (t: TradePage, market: string, matched: number, total: number): string =>
  `${matched.toLocaleString("en-US")} of the ${total.toLocaleString("en-US")} private commercial projects on the ${marketLabel(market)} list right now name ${t.work} work in their permit record.`;
export const TRADE_CITY_ROWS_NOTE = "The newest of them are below. Each permit's own description, the address and the companies named are on the paid list.";
export const TRADE_CITY_OTHERS_NOTE = "Many more projects need this trade without saying so: a new building or a tenant build-out rarely lists every trade in its permit. The count above is only the ones that name it.";

/** How many of these titles name the trade, by the same words the Monday email uses. */
export function tradeMatches(titles: readonly string[], tradeId: string): number {
  const words = PRIVATE_TRADES.find((x) => x.id === tradeId)?.words;
  return words ? titles.filter((t) => words.test(String(t ?? ""))).length : 0;
}
export const tradeNames = (title: string, tradeId: string): boolean => !!PRIVATE_TRADES.find((x) => x.id === tradeId)?.words.test(String(title ?? ""));

/** Only the pairs that earn a page. */
export const tradeCityPairs = (counts: readonly TradeCityCount[]): TradeCityCount[] => counts.filter((c) => c.n >= TRADE_CITY_MIN && TRADE_CITY_SLUGS.includes(c.trade));

export function tradeCityFaq(t: TradePage, market: string, matched: number, total: number): Faq[] {
  const place = marketLabel(market);
  return [
    { q: `How many ${t.work} projects are there in ${place}?`, a: `${tradeCityLead(t, market, matched, total)} ${TRADE_CITY_OTHERS_NOTE}` },
    { q: "How is that counted?", a: `From the public permit and planning records for ${place}, read every day. A project is counted when the words of its own record name ${t.work} work. Houses, small repairs and government work are not on the list at all.` },
    { q: "When should I call?", a: t.when },
    { q: "Which of these are still taking bids?", a: "The record does not say. Each entry gives the filing date, the stage and the size, so start with the newest and call." },
    { q: `What does the ${place} list cost?`, a: `$19 for the full ${place} list for 7 days, one payment, and it does not renew. $49 a month sends it every Monday, with the projects that name your trade first.` },
  ];
}

export function tradeCitySitemapXml(pairs: readonly TradeCityCount[], origin = "https://www.contrax.company"): string {
  const urls = tradeCityPairs(pairs).map((c) => { const t = tradeCityTrade(c.trade); return t ? `  <url>\n    <loc>${origin}${tradeCityPath(t, c.market)}</loc>\n    <changefreq>weekly</changefreq>\n  </url>` : ""; }).filter(Boolean).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}
