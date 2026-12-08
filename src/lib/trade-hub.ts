/**
 * /contracts-in/{trade} with no state (owner 2026-12-08: "yes"). The address used to answer "we
 * don't have a region page yet" for every trade, so a company that typed or followed it saw none
 * of the open bids. It now says how many are open across the country, by Radar's own matching,
 * and links each state's page for the trade. PURE.
 */
export interface TradeHub { slug: string; label: string; count: number }

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export function tradeHubHeadline(h: TradeHub): string {
  const label = h.label.toLowerCase();
  return h.count > 0
    ? `${h.count.toLocaleString("en-US")} open ${label} ${plural(h.count, "bid", "bids")} across the U.S.`
    : `${h.label} bids across the U.S.`;
}

export function tradeHubSubhead(h: TradeHub): string {
  const label = h.label.toLowerCase();
  return h.count > 0
    ? `Federal, state and local ${label} solicitations that are open right now, counted from live procurement data. Pick your state to see the list.`
    : `No ${label} solicitations match right now. New notices arrive every 4 hours on weekdays. Pick your state to check its page.`;
}

export function tradeHubTitle(h: TradeHub): string {
  return h.count > 0
    ? `${h.count.toLocaleString("en-US")} Open ${h.label} Bids in the U.S. | Contrax`
    : `${h.label} Government Bids by State | Contrax`;
}

export const tradeHubStatePath = (stateName: string, slug: string) => `/contracts-in/${stateName.toLowerCase().replace(/\s+/g, "-")}/${slug}`;
