/**
 * Where a buyer lands after Stripe, and the picture Stripe shows beside the price (owner 2026-12-23,
 * "2,3,4,5": a real "you're in" screen, a branded payment page, and a better screen for someone who
 * backs out). The return addresses carry only what was bought and the market, never a name or email. PURE.
 */
import { PRIVATE_MARKETS, PRIVATE_PASS_DAYS, marketLabel } from "./private-list";

const SITE = "https://www.contrax.company";
export type CheckoutKind = "pass" | "report" | "plan";
/** A real job-site photo already on the site, shown by Stripe next to the product name. */
export const CHECKOUT_IMAGE = `${SITE}/media/hero-rock-poster.jpg`;

export function checkoutReturnUrls(kind: CheckoutKind, markets: readonly string[] = []): { success: string; cancel: string } {
  const one = markets.length === 1 ? `&market=${encodeURIComponent(markets[0])}` : "";
  return {
    success: `${SITE}/thanks?kind=${kind}${one}`,
    // A pass buyer who backs out returns to the $19 box with their city still picked.
    cancel: kind === "pass" ? `${SITE}/pricing?order=cancelled${one}#pass` : `${SITE}/pricing?order=cancelled`,
  };
}

export function checkoutKind(v: unknown): CheckoutKind {
  return v === "pass" || v === "report" ? v : "plan";
}
export function checkoutMarket(v: unknown): string | null {
  return typeof v === "string" && (PRIVATE_MARKETS as readonly string[]).includes(v) ? v : null;
}

/** What the "you're in" screen says. `count` is the market's stored project count, when it could be read. */
export function thanksCopy(kind: CheckoutKind, market: string | null, count: number | null): { head: string; sub: string; steps: string[] } {
  const place = market ? marketLabel(market) : null;
  const n = count && count > 0 ? count.toLocaleString("en-US") : null;
  if (kind === "pass") {
    return {
      head: place ? `You're in. Your ${place} list is on its way.` : "You're in. Your list is on its way.",
      sub: n && place ? `${n} private projects in ${place}, in your inbox within minutes.` : "Every private project in your market, in your inbox within minutes.",
      steps: [
        "Check your email now. The list comes with a spreadsheet you can sort and call from.",
        "Start with the newest filings and the biggest dollar values. Those are the jobs still handing out work.",
        `Anything new in the next ${PRIVATE_PASS_DAYS} days follows on Monday.`,
      ],
    };
  }
  if (kind === "report") {
    return {
      head: "You're in. Every market is on its way.",
      sub: "The whole list, every market, in your inbox within minutes.",
      steps: [
        "Check your email now. The report is one spreadsheet you can sort by city, value or contractor.",
        "Filter to the cities you can reach, then work the newest and biggest first.",
        "It is sent once. For a new list every Monday, pick a monthly plan any time.",
      ],
    };
  }
  return {
    head: place ? `You're in. ${place} is yours every Monday.` : "You're in. Your list comes every Monday.",
    sub: "Your first list arrives by email within one business day, then a new one every Monday.",
    steps: [
      "Check your inbox for a welcome note from Contrax.",
      "Your first list arrives within one business day, with a spreadsheet you can sort and call from.",
      "Reply to any list email with your trade and where you work, and the closest matches go at the top.",
    ],
  };
}

/** The line a buyer sees on the pricing page after backing out of checkout. */
export const CHECKOUT_BACK_LINE = "No payment was made, and nothing was charged.";
