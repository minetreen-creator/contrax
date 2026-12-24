/**
 * The three phone alerts that follow a buyer (owner 2026-12-23: "better notifications when someone
 * reaches the pricing page and when someone buys"): on pricing, on the way to the payment page, and
 * paid. Each says the things he would otherwise open the console to find: where they are, what they
 * are on, where they came from, which city and plan. The alerts go only to his own devices. PURE.
 */
import { PRIVATE_MARKETS, marketLabel } from "./private-list";
import { trailSource } from "./money-trail";

export type SaleAlert = { title: string; body: string; tag: string; url: string };
const CONSOLE = "/admin/live";

function onDevice(device: string | null): string {
  const d = String(device ?? "").toLowerCase();
  return d === "mobile" ? "on a phone" : d === "tablet" ? "on a tablet" : d === "desktop" ? "on a computer" : "";
}
/** The market a pricing address carries (?market=New%20Orleans), when it is one of ours. */
export function pricingMarket(path: string): string | null {
  const q = path.includes("?") ? path.slice(path.indexOf("?") + 1).split("#")[0] : "";
  const m = new URLSearchParams(q).get("market");
  return m && (PRIVATE_MARKETS as readonly string[]).includes(m) ? m : null;
}

/** Someone opened the pricing page. */
export function pricingAlert(v: { city: string | null; region: string | null; device: string | null; path: string; source: string | null; visitId: string }): SaleAlert {
  const place = [v.city, v.region].filter(Boolean).join(", ") || "Unknown location";
  const market = pricingMarket(v.path);
  const backedOut = /[?&]order=cancelled/.test(v.path);
  const bits = [place, onDevice(v.device), `from ${trailSource(v.source)}`, market ? `looking at ${marketLabel(market)}` : ""].filter(Boolean);
  return {
    title: backedOut ? "↩️ Backed out of checkout, back on pricing" : "💰 Someone is on your pricing page",
    body: bits.join(" · "),
    tag: `pricing-${v.visitId}`.slice(0, 64),
    url: CONSOLE,
  };
}

/** Someone pressed a buy button and was sent to Stripe. `what` is the plan as the buttons name it. */
export function checkoutAlert(v: { what: string; price: string; markets: readonly string[]; at: number }): SaleAlert {
  const where = v.markets.length ? v.markets.map(marketLabel).join(", ") : "every market";
  return {
    title: "🛒 Someone is on the payment page",
    body: `${v.what} (${v.price}) · ${where} · not paid yet`,
    tag: `checkout-${v.at}`,
    url: CONSOLE,
  };
}

/** A payment page was left unfinished. `followUp` says whether the one follow-up note went out. */
export function abandonAlert(v: { what: string; typedEmail: boolean; followUp: boolean; ref: string }): SaleAlert {
  return {
    title: "🚪 Left the payment page without paying",
    body: `${v.what} · ${v.typedEmail ? "typed an email" : "typed nothing"} · ${v.followUp ? "follow-up note sent" : "no follow-up sent"}`,
    tag: `abandon-${v.ref}`,
    url: CONSOLE,
  };
}

/** A payment went through. `planLine` is the same line the owner's email carries. */
export function saleAlert(v: { planLine: string | null; email: string | null; ref: string }): SaleAlert {
  const plan = (v.planLine ?? "Private Projects List").replace(/^Plan: /, "");
  return {
    title: "💵 SALE on Contrax",
    body: `${plan}${v.email ? ` · ${v.email}` : ""}`,
    tag: `sale-${v.ref}`.slice(0, 64),
    url: CONSOLE,
  };
}
