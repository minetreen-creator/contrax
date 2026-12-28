import { MARKET_PAGES, marketPath } from "./market-pages";
import { MARKET_STATE } from "./private-delivery";

/**
 * The public project map (owner 2026-12-28: "make a different map for free and then the accurate one
 * for subscribers"). The public one shows how many projects sit in each ZIP code and nothing about
 * any single project: no address, no name, no pin on a building. A circle is drawn at the Census
 * Bureau's center point for the ZIP code, and the page says so. A ZIP code with fewer than
 * AREA_MIN projects shows no number, since one project in a small ZIP code could be worked out.
 * A feed is on the map only when most of its records carry a ZIP code, so some markets are drawn in part.
 */
export const AREA_MIN = 3;
export const AREA_MARKET_SHARE = 0.6;
/** A ZIP code whose center is this many degrees from its market's middle is a misread number, not a place in that market. */
export const AREA_MAX_DEGREES = 1.5;

export type AreaRow = { source: string; zip: string; n: number; month: number; early: number };
export type AreaSpot = { zip: string; lat: number; lon: number; market: string; href: string; /** 0 means fewer than AREA_MIN. */ n: number; month: number; early: number; /** Two-letter state, for the state picker. */ state?: string; /** One circle for the whole market, at the city or the middle of the state: its records carry no ZIP code. */ whole?: boolean };
export type AreaCity = { market: string; href: string; projects: number; /** 0 when the market is one circle. */ zips: number };
export type AreaMap = { spots: AreaSpot[]; cities: AreaCity[]; projects: number; markets: number; /** Markets drawn as one circle each. */ wholeMarkets?: number };

/**
 * Owner 2026-12-28 ("can we add more states to the map where work is available?"): a market whose records carry no ZIP
 * code gets one circle with its whole count, at the city itself or, for a statewide market, near the middle of the state.
 * The circle is labelled as the whole market, never as a place where a project is.
 */
export const MARKET_CENTERS: Record<string, [number, number]> = {
  "New Jersey": [40.2, -74.6], "New York City": [40.71, -74.01], Miami: [25.77, -80.19], Orlando: [28.54, -81.38], Birmingham: [33.52, -86.8],
  "San Diego": [32.72, -117.16], "Portland, OR": [45.52, -122.68], Knoxville: [35.96, -83.92], Chicago: [41.88, -87.63], Denver: [39.74, -104.99],
  Minneapolis: [44.98, -93.27], Tucson: [32.22, -110.97], "Henderson, NV": [36.04, -114.98], "San Jose": [37.34, -121.89], "South Carolina": [34.0, -81.03],
  "New Orleans": [29.95, -90.07], "Little Rock": [34.75, -92.29], Pittsburgh: [40.44, -80.0],
};

const marketOf = (source: string): string | null => MARKET_PAGES.find((p) => p.sources.includes(source))?.market ?? null;
const middle = (v: number[]): number => { const s = [...v].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };

/** PURE: database rows and center points in, the public map out. `totals` is every record per source, with or without a ZIP code. */
export function buildAreaMap(rows: AreaRow[], totals: Record<string, number>, points: Record<string, [number, number]>, centers: Record<string, [number, number]> = MARKET_CENTERS, /** Per feed: filed in the last 30 days and early plans, for whole-market circles. */ wholeCounts: Record<string, { month: number; early: number }> = {}): AreaMap {
  // Decided feed by feed (owner's map, 2026-12-28): Raleigh's city feed carries ZIP codes and Durham's does not, and judging the
  // whole market left Raleigh off. A feed is drawn when most of its own records carry a ZIP code.
  const feedZip = new Map<string, number>();
  for (const r of rows) if (points[r.zip]) feedZip.set(r.source, (feedZip.get(r.source) ?? 0) + r.n);
  const drawn = new Set(Object.entries(totals).filter(([source, all]) => all > 0 && (feedZip.get(source) ?? 0) / all >= AREA_MARKET_SHARE).map(([source]) => source));
  const byMarket = new Map<string, { zips: Map<string, { n: number; month: number; early: number }> }>();
  for (const r of rows) {
    const m = marketOf(r.source);
    if (!m || !drawn.has(r.source) || !points[r.zip]) continue;
    const e = byMarket.get(m) ?? { zips: new Map() };
    const z = e.zips.get(r.zip) ?? { n: 0, month: 0, early: 0 };
    z.n += r.n; z.month += r.month; z.early += r.early;
    e.zips.set(r.zip, z);
    byMarket.set(m, e);
  }
  const spots: AreaSpot[] = [];
  const cities: AreaCity[] = [];
  for (const [market, e] of byMarket) {
    const zs = [...e.zips.keys()];
    const midLat = middle(zs.map((z) => points[z][0]));
    const midLon = middle(zs.map((z) => points[z][1]));
    const href = marketPath(market);
    let projects = 0, kept = 0;
    for (const [zip, c] of e.zips) {
      const [lat, lon] = points[zip];
      if (Math.abs(lat - midLat) > AREA_MAX_DEGREES || Math.abs(lon - midLon) > AREA_MAX_DEGREES) continue;
      projects += c.n; kept++;
      const open = c.n >= AREA_MIN;
      spots.push({ zip, lat, lon, market, href, state: MARKET_STATE[market], n: open ? c.n : 0, month: open ? c.month : 0, early: open ? c.early : 0 });
    }
    if (kept) cities.push({ market, href, projects, zips: kept });
  }
  // Markets with nothing drawn by ZIP code: one circle each, with every project in the market.
  let wholeMarkets = 0;
  const have = new Set(cities.map((c) => c.market));
  for (const p of MARKET_PAGES) {
    const at = centers[p.market];
    if (have.has(p.market) || !at) continue;
    const n = p.sources.reduce((sum, src) => sum + (totals[src] ?? 0), 0);
    if (n < AREA_MIN) continue;
    const href = marketPath(p.market);
    const more = p.sources.reduce((a, src) => ({ month: a.month + (wholeCounts[src]?.month ?? 0), early: a.early + (wholeCounts[src]?.early ?? 0) }), { month: 0, early: 0 });
    spots.push({ zip: "", lat: at[0], lon: at[1], market: p.market, href, state: MARKET_STATE[p.market], n, month: more.month, early: more.early, whole: true });
    cities.push({ market: p.market, href, projects: n, zips: 0 });
    wholeMarkets++;
  }
  cities.sort((a, b) => b.projects - a.projects);
  return { spots, cities, projects: cities.reduce((n, c) => n + c.projects, 0), markets: cities.length, wholeMarkets };
}

/** What a tap on a circle shows. Counts only. */
export function areaLabel(s: AreaSpot): string {
  if (s.whole) return `${s.market}: ${s.n.toLocaleString("en-US")} projects in the whole market. Not broken out by ZIP code yet.`;
  if (!s.n) return `ZIP code ${s.zip}, ${s.market}: fewer than ${AREA_MIN} projects`;
  const bits = [`${s.n} projects`, s.month ? `${s.month} filed in the last 30 days` : "", s.early ? `${s.early} early plans` : ""].filter(Boolean);
  return `ZIP code ${s.zip}, ${s.market}: ${bits.join(" · ")}`;
}

export const AREA_MAP_PATH = "/project-map";
export const AREA_MAP_TITLE = "Map of Private Construction Projects by ZIP Code | Contrax";
export const AREA_MAP_NOTE = "An orange circle is a ZIP code, drawn at the middle of that ZIP code. A blue circle is a whole market, drawn at the city or the middle of the state. Neither is at a building. The number is how many private projects on the Contrax list are in it. Addresses, owners and contractors are on the paid list.";
export const areaCoverageLine = (m: AreaMap, allMarkets: number): string => {
  const whole = m.wholeMarkets ?? 0;
  const lead = `On this map: ${m.projects.toLocaleString("en-US")} projects in ${m.markets} of ${allMarkets} markets.`;
  return whole ? `${lead} ${m.markets - whole} are drawn by ZIP code, some of them in part; ${whole} show one circle for the whole market because their public records carry no ZIP code.` : lead;
};

/**
 * The explorer on top of the map (owner 2026-12-28, "all 3"): stage buttons, a state picker, and masked
 * cards for the circle a visitor taps. All of it reads the list as it is; nothing new is collected.
 */
export type AreaStage = "all" | "early" | "month";
export const AREA_STAGES: readonly { id: AreaStage; label: string }[] = [
  { id: "all", label: "All projects" },
  { id: "early", label: "Early plans" },
  { id: "month", label: "Filed in the last 30 days" },
];
/** The number a circle shows for a stage. */
export const stageCount = (s: AreaSpot, stage: AreaStage): number => (stage === "early" ? s.early : stage === "month" ? s.month : s.n);
/** The states on the map, in order, for the picker. */
export const areaStates = (spots: AreaSpot[]): string[] => [...new Set(spots.map((s) => s.state).filter((x): x is string => Boolean(x)))].sort();
/** A masked card under the map: what the project is, its place and month, and its page. Never an address or a name. */
export type AreaCard = { what: string; where: string; when: string; path?: string };
export const AREA_CARDS_MAX = 6;
export const areaCardsHeading = (s: AreaSpot): string => (s.whole ? `A few projects in ${s.market}` : `A few projects in ZIP code ${s.zip}, ${s.market}`);
