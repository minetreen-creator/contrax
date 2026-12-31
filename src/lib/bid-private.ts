import { MARKET_STATE } from "./private-delivery";
import { PRIVATE_MARKETS } from "./private-list";

/**
 * Owner 2026-12-31 ("We need to do something"): 22 of the week's 99 real visitors landed on an old
 * government bid page, which still led with Starter, Bid Prep and the paperwork pack: products
 * Contrax stopped selling to new buyers on 2026-12-20. A visitor who is not signed in now sees the
 * private list for that bid's state, with the pass box, in their place. Signed-in members keep the
 * page as it was. PURE.
 */
export function bidPrivateMarkets(stateCode: string | null | undefined): string[] {
  const code = String(stateCode ?? "").trim().toUpperCase();
  if (!code) return [];
  return (PRIVATE_MARKETS as readonly string[]).filter((m) => MARKET_STATE[m] === code);
}

export function bidPrivateHead(stateName: string | null | undefined, markets: readonly string[]): string {
  if (!markets.length || !stateName) return `Contrax now lists private building projects in ${PRIVATE_MARKETS.length} markets`;
  return `Contrax now lists private building projects in ${stateName}`;
}

export const BID_PRIVATE_BODY = "What is being built, where, and who to call: the owner, the contractor and the architect when the record names them. Early plans and filed permits, read from public records every day.";
export const BID_PRIVATE_GOV_NOTE = "Contrax no longer sells government bid documents to new members. Already a member? Sign in and this page opens as before.";
