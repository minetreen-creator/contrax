/**
 * Monday Market Watch (owner 2026-12-23): a visitor who is not ready to pay leaves an email on a
 * city page and gets that city's newest projects each Monday, described exactly as the public page
 * describes them. "Nothing for free": no name, address or phone is ever in the email, and the word
 * "free" is not used. Each email carries a one-click unsubscribe link and the company's postal
 * address, which United States law requires of a commercial email.
 */
import { MARKET_PAGES, marketLockedFields, marketPath, type MarketCard, type MarketCounts } from "./market-pages";
import { marketLabel } from "./private-list";

const SITE = "https://www.contrax.company";
/** The postal address printed in every Market Watch email. One line to change if a PO box replaces it. */
export const MARKET_WATCH_ADDRESS = "Contrax LLC, 203 Homestead Dr, Colonial Heights, VA 23834";
/** Most projects in one email. */
export const MARKET_WATCH_TOP = 3;

// Owner 2026-12-28 ("change it"): this box said "Watch Raleigh first", which blurred with the new "Watch this project" box for subscribers above it on project pages.
export const marketWatchHead = (market: string): string => `Not ready to buy? Start with ${marketLabel(market)}'s Monday email.`;
export const marketWatchLine = (market: string): string => `Get Monday's top ${MARKET_WATCH_TOP} new commercial projects in ${marketLabel(market)} by email. Names and addresses stay on the paid list.`;
export const MARKET_WATCH_BUTTON = "Send me Mondays";
export const MARKET_WATCH_SMALL = "One email a week. Unsubscribe in one click.";
export const marketWatchDone = (market: string): string => `You're on the list. The next ${marketLabel(market)} Market Watch goes out Monday morning.`;

/** The market as the plans name it, when it has a page of its own; otherwise null. */
export function marketWatchMarket(v: unknown): string | null {
  const s = typeof v === "string" ? v.trim() : "";
  return MARKET_PAGES.find((p) => p.market === s && p.sources.length > 0)?.market ?? null;
}
export const marketWatchTokenOk = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{48}$/.test(v);
export const marketWatchUnsubscribeUrl = (token: string): string => `${SITE}/api/market-watch-unsubscribe?token=${token}`;

const LONG_DAY = (iso: string): string => {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone: "UTC" }).format(d);
};

/** The email itself: plain text, one buy link, the unsubscribe link and the postal address. */
export function marketWatchEmail(v: { market: string; cards: readonly MarketCard[]; counts: Pick<MarketCounts, "total" | "owner" | "contractor">; token: string; signedUp: string }): { subject: string; text: string; unsubscribe: string } {
  const label = marketLabel(v.market);
  const cards = v.cards.slice(0, MARKET_WATCH_TOP);
  const n = cards.length;
  const unsubscribe = marketWatchUnsubscribeUrl(v.token);
  const named = [v.counts.owner > 0 ? `${v.counts.owner.toLocaleString("en-US")} name the owner.` : "", v.counts.contractor > 0 ? `${v.counts.contractor.toLocaleString("en-US")} name the contractor.` : ""].filter(Boolean).join(" ");
  const since = LONG_DAY(v.signedUp);
  const text = [
    `Monday Market Watch: ${label}`,
    "",
    ...cards.flatMap((c, i) => [`${i + 1}. ${c.what}`, `   ${[c.where, c.when.replace(/^Filed /, "filed ").replace(/^Permit issued /, "permit issued ")].filter(Boolean).join(" · ")}`, `   ${marketLockedFields(v.market)}: on the full list`, ""]),
    `${v.counts.total.toLocaleString("en-US")} private projects are on the ${label} list right now.${named ? ` ${named}` : ""}`,
    "",
    `See all ${v.counts.total.toLocaleString("en-US")} for 14 days, $19, one payment:`,
    `${SITE}${marketPath(v.market)}?source=market_watch`,
    "",
    "Nathaniel",
    "Contrax · First to the job",
    "",
    `You asked for this at contrax.company${since ? ` on ${since}` : ""}.`,
    `Stop these emails: ${unsubscribe}`,
    MARKET_WATCH_ADDRESS,
  ].join("\n");
  return { subject: `${label}: ${n} new commercial project${n === 1 ? "" : "s"} this week`, text, unsubscribe };
}
