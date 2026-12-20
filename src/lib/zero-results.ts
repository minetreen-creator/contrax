import { PRIVATE_DC_COUNT, PRIVATE_EARLY_COUNT, PRIVATE_MD_COUNT, PRIVATE_NEW_STATES_COUNT, PRIVATE_NEW_STATES_EARLY, PRIVATE_STARTING_COUNT, privateNumber } from "./private-list-sample";
/**
 * What to offer when a search finds nothing (owner 2026-11-16: "what can we do to get more
 * searches?"; 34 visitors searched in a week and only 18 saw a match). PURE.
 */
export interface ZeroOption { trade: string; label: string; count: number }

const TABS = [
  { id: "construction", label: "Construction", trade: "construction" },
  { id: "landscaping", label: "Landscaping", trade: "landscaping" },
  { id: "janitorial", label: "Janitorial", trade: "janitorial" },
  { id: "security", label: "Security guards", trade: "security guard" },
] as const;

/**
 * The popular trades that have open bids in the state, most first, with their real counts. The
 * trade just searched is left out (it found nothing), and so is any trade with no open bids: a
 * button here never leads to another empty result.
 */
export function zeroStateOptions(data: { counts: Record<string, number> } | null | undefined, searched: string): ZeroOption[] {
  if (!data) return [];
  const was = searched.trim().toLowerCase();
  return TABS.map((t) => ({ trade: t.trade, label: t.label, count: Number(data.counts[t.id]) || 0 }))
    .filter((o) => o.count > 0 && o.trade !== was && o.label.toLowerCase() !== was)
    .sort((a, b) => b.count - a.count);
}


/** Building trades: the only searches the private-jobs line is shown for. */
const BUILDING_TRADE = /millwork|casework|cabinet|carpent|wood|construct|contractor|build|remodel|renovat|drywall|fram|paint|floor|tile|roof|electric|plumb|hvac|mechanical|concrete|mason|glass|glazing|door|steel|weld|demol|excavat|sitework|paving|asphalt|insulat|ceiling|fire (alarm|sprinkler)|sprinkler|interior|fit.?out/i;

const PRIVATE_BY_STATE: Record<string, { place: string; count: number }> = {
  DC: { place: "Washington, DC", count: PRIVATE_DC_COUNT },
  MD: { place: "Maryland", count: PRIVATE_MD_COUNT },
  VA: { place: "Virginia", count: PRIVATE_EARLY_COUNT + PRIVATE_STARTING_COUNT - PRIVATE_DC_COUNT - PRIVATE_MD_COUNT - PRIVATE_NEW_STATES_COUNT - PRIVATE_NEW_STATES_EARLY },
};

/**
 * Owner 2026-12-18 (a returning Richmond visitor searched millwork in DC twice and got an empty
 * page both times): when a building-trade search finds no government bid in Virginia, Maryland or
 * DC, say what the Private Projects List holds there. The count is the page's own stored count.
 * Null anywhere else, so the line never shows where the list has nothing. PURE.
 */
export function zeroPrivateOffer(state: string, trade: string): { head: string; body: string; href: string } | null {
  const hit = PRIVATE_BY_STATE[(state || "").toUpperCase()];
  if (!hit || !BUILDING_TRADE.test(trade || "")) return null;
  return {
    head: `Private jobs in ${hit.place}: ${privateNumber(hit.count)} on the list`,
    body: "Private building projects found in state, city and county records: new buildings, additions, interior fit-outs and tenant build-outs. A new list every Monday, $99 a month.",
    href: "/private-projects?source=radar_zero",
  };
}
