// Source reads are staggered; the Sunday run and manual dispatch still cover all sources.
export const DAILY_PRIVATE_SOURCES = ["norfolk_permits","vb_permits","raleigh_permits","cary_permits","moco_permits","austin_tx_permits","dallas_tx_permits","fort_worth_tx_permits","orlando_permits","miami_permits","seattle_wa_permits","philly_permits","tx_tabs_houston","tx_tabs_dfw","tx_tabs_austin","tx_tabs_other"] as const;
export const THREE_DAY_PRIVATE_SOURCES = ["cville_permits","va_deq_stormwater","dc_permits","baltco_permits","baltcity_permits","hartford_permits","charleston_sc_plans","delaware_dev_plans","charlotte_nc_plans","phoenix_az_plans","boise_id_plans","fargo_nd_permits","denver_co_permits","atlanta_ga_permits","la_ca_permits","sacramento_ca_permits","chicago_il_permits","nashville_tn_permits","columbus_oh_permits","cleveland_oh_permits"] as const;
const DAILY = new Set<string>(DAILY_PRIVATE_SOURCES);
const THREE = new Set<string>(THREE_DAY_PRIVATE_SOURCES);
const DAY = 86_400_000;

export function privateCadence(source: string): 1 | 3 | 7 {
  return DAILY.has(source) ? 1 : THREE.has(source) ? 3 : 7;
}
export function privateReadDue(source: string, utcDay: number, scheduled: boolean): boolean {
  if (!scheduled || utcDay === 0) return true;
  const cadence = privateCadence(source);
  return cadence === 1 || (cadence === 3 && (utcDay === 2 || utcDay === 4));
}
// One day of grace, including for a delayed scheduled run.
export const privateStaleMs = (source: string) => (privateCadence(source) + 1) * DAY;
export function privateRefusal(error: unknown): number {
  const status = String(error).match(/\b(?:answered|HTTP|status(?: code)?)\s*[:=]?\s*(401|403|429)\b/i);
  return status ? Number(status[1]) : (error as { refused?: boolean } | null)?.refused ? 403 : 1;
}
type RecentRead = { errors: string | null; at: number };
const refused = (r?: RecentRead) => Boolean(r && /^(401|403|429)$/.test((r.errors ?? "").trim()));
// After refusal wait a week; two consecutive recorded refusals require owner intervention.
export function privateRefusalHold(reads: RecentRead[], now: number): boolean {
  if (!refused(reads[0])) return false;
  return refused(reads[1]) || now - reads[0].at < 7 * DAY;
}
