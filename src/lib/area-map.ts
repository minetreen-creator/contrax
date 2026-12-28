import { MARKET_PAGES, marketPath } from "./market-pages";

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
export type AreaSpot = { zip: string; lat: number; lon: number; market: string; href: string; /** 0 means fewer than AREA_MIN. */ n: number; month: number; early: number };
export type AreaCity = { market: string; href: string; projects: number; zips: number };
export type AreaMap = { spots: AreaSpot[]; cities: AreaCity[]; projects: number; markets: number };

const marketOf = (source: string): string | null => MARKET_PAGES.find((p) => p.sources.includes(source))?.market ?? null;
const middle = (v: number[]): number => { const s = [...v].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };

/** PURE: database rows and center points in, the public map out. `totals` is every record per source, with or without a ZIP code. */
export function buildAreaMap(rows: AreaRow[], totals: Record<string, number>, points: Record<string, [number, number]>): AreaMap {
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
      spots.push({ zip, lat, lon, market, href, n: open ? c.n : 0, month: open ? c.month : 0, early: open ? c.early : 0 });
    }
    if (kept) cities.push({ market, href, projects, zips: kept });
  }
  cities.sort((a, b) => b.projects - a.projects);
  return { spots, cities, projects: cities.reduce((n, c) => n + c.projects, 0), markets: cities.length };
}

/** What a tap on a circle shows. Counts only. */
export function areaLabel(s: AreaSpot): string {
  if (!s.n) return `ZIP code ${s.zip}, ${s.market}: fewer than ${AREA_MIN} projects`;
  const bits = [`${s.n} projects`, s.month ? `${s.month} filed in the last 30 days` : "", s.early ? `${s.early} early plans` : ""].filter(Boolean);
  return `ZIP code ${s.zip}, ${s.market}: ${bits.join(" · ")}`;
}

export const AREA_MAP_PATH = "/project-map";
export const AREA_MAP_TITLE = "Map of Private Construction Projects by ZIP Code | Contrax";
export const AREA_MAP_NOTE = "Each circle is a ZIP code, drawn at the middle of that ZIP code, not at a building. The number is how many private projects on the Contrax list are in it. Addresses, owners and contractors are on the paid list.";
export const areaCoverageLine = (m: AreaMap, allMarkets: number): string =>
  `On this map: ${m.projects.toLocaleString("en-US")} projects in ${m.markets} markets. The full list covers ${allMarkets} markets; some markets are drawn in part and others not yet, because their public records carry no ZIP code.`;
