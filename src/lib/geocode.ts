/**
 * Turning a stored street address into a map point for the subscriber map (2026-12-28: "just do the
 * subscriber map with exact pins"). The points come from the US Census Bureau's public batch address
 * lookup: no account, no charge. These helpers are pure so they can be tested; the sending is in
 * geocode.server.ts. Exact points are only ever sent to a subscriber's own map.
 */
export const CENSUS_BATCH = "https://geocoding.geo.census.gov/geocoder/locations/addressbatch";
export const GEOCODE_BATCH = 1000;

export type AddressParts = { street: string; city: string; state: string; zip: string };

/** "1634 I St NW, Washington, DC 20006" as its parts. Null when it does not start with a house number or has no city and state. */
export function addressParts(address: string | null | undefined): AddressParts | null {
  const p = (address ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  if (p.length < 3 || !/^\d/.test(p[0])) return null;
  const m = /^([A-Z]{2})(?:\s+(\d{5}))?/.exec(p[p.length - 1]);
  if (!m) return null;
  const clean = (v: string) => v.replace(/["\r\n]/g, " ").replace(/\s+/g, " ").trim();
  return { street: clean(p.slice(0, -2).join(" ")), city: clean(p[p.length - 2]), state: m[1], zip: m[2] ?? "" };
}

/** One line of the lookup's input file: id, street, city, state, ZIP. */
export function censusLine(id: number, a: AddressParts): string {
  return `${id},"${a.street}","${a.city}",${a.state},${a.zip}`;
}

/** The lookup's answer file as id → point. An id with no match maps to null. */
export function censusAnswer(text: string): Map<number, { lat: number; lon: number } | null> {
  const out = new Map<number, { lat: number; lon: number } | null>();
  for (const line of text.split(/\r?\n/)) {
    const id = /^"?(\d+)"?,/.exec(line);
    if (!id) continue;
    const pt = /,"Match",.*?"(-?\d+\.\d+),(-?\d+\.\d+)"/.exec(line);
    const lon = pt ? Number(pt[1]) : NaN, lat = pt ? Number(pt[2]) : NaN;
    out.set(Number(id[1]), Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null);
  }
  return out;
}

export const MY_MAP_PATH = "/my-map";
export const MY_MAP_GONE = "This map link is no longer active. It works while your plan or pass is running.";
export const MY_MAP_EMAIL_LINE = "Your project map, with a pin on every project we could place";
export function myMapLine(pinned: number, total: number): string {
  if (!total) return "No projects are on your list yet.";
  return `${pinned.toLocaleString("en-US")} of the ${total.toLocaleString("en-US")} projects on your list have a pin. The rest have an address the map service could not place yet; they are all in your spreadsheet.`;
}

export type MapPin = { lat: number; lon: number; title: string; place: string; street: string | null; value: number | null; sqft: number | null; status: string | null; day: string | null; early: boolean; builder: string | null; builderPhone: string | null; holder: string | null; designer: string | null };
export type MyMap = { ok: boolean; plan?: string; markets?: string; total?: number; pins?: MapPin[] };
