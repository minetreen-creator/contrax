/**
 * Dated notes on bursts of automated one-search visits to the bid finder, kept for the owner's
 * decision on blocking the rotating proxy pools (he agreed on 2026-12-16 to block only those pools,
 * with his word first, around 2026-12-23; never Google, Meta or home-internet visitors).
 *
 * Network numbers only. No visitor address is ever written here. Nothing in this file blocks anyone.
 *
 * `kind` is what a week of this site's own visits shows for the network:
 *   "hosting"  only this automated pattern, no phones: a candidate for the block list
 *   "home"     a home or mobile internet provider that real visitors also use: NEVER block by network
 */
export interface BurstNetwork {
  network: string;
  kind: "hosting" | "home";
  /** Visits in the burst / all visits from the network that week / of those, visits from phones. */
  burst: number;
  weekAll: number;
  weekPhones: number;
}

/**
 * 2026-12-18, 5:35 to 5:43 AM Eastern (owner: "Yes" to recording it). Fourteen visits, each one
 * bid finder search and nothing else, all with one identical Linux desktop browser string, from ten
 * networks. Every search asked for veteran-owned set-asides in one trade, state after state
 * (concrete and flooring in five states each; excavation, painting, roofing and welding once).
 * The same pattern ran 8 times on 12-16 and 3 times on 12-17.
 *
 * What it shows: the reader also comes through home and mobile providers (resold household
 * connections), so a block by network cannot catch all of it without shutting out real customers.
 * The identical browser string and the one-search shape are the better tell.
 */
export const BURST_2026_12_18: readonly BurstNetwork[] = [
  { network: "30058", kind: "hosting", burst: 2, weekAll: 3, weekPhones: 0 },
  { network: "18779", kind: "hosting", burst: 2, weekAll: 2, weekPhones: 0 },
  // Corrected 2026-12-18 from the public address registry: these two are internet providers that
  // serve homes and offices (a New York fiber company; a mobile carrier's home fiber), not hosting.
  { network: "46635", kind: "home", burst: 2, weekAll: 2, weekPhones: 0 },
  { network: "17133", kind: "home", burst: 1, weekAll: 1, weekPhones: 0 },
  // Already on the agreed list (src/lib/marker-listing.ts):
  { network: "3257", kind: "hosting", burst: 1, weekAll: 7, weekPhones: 0 },
  { network: "62874", kind: "hosting", burst: 1, weekAll: 1, weekPhones: 0 },
  // Home and mobile providers. Real visitors use these (the first carried 28 phone visits that week).
  { network: "7922", kind: "home", burst: 1, weekAll: 113, weekPhones: 28 },
  { network: "21928", kind: "home", burst: 1, weekAll: 10, weekPhones: 7 },
  { network: "6079", kind: "home", burst: 2, weekAll: 3, weekPhones: 0 },
  { network: "5650", kind: "home", burst: 1, weekAll: 1, weekPhones: 0 },
];

/** The networks from these notes that could be added to the block list, if the owner says so. */
export const BURST_BLOCK_CANDIDATES: readonly string[] = BURST_2026_12_18.filter((n) => n.kind === "hosting").map((n) => n.network);
