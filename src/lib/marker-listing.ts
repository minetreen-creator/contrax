/**
 * Marker listings (owner 2026-12-16: "yes" to "set up that marker listing for the proxy pool").
 *
 * A few hosting networks read thousands of bid pages a week through rotating addresses and two or
 * three fixed browser strings. A search of other bid sites found none carrying our text, so the
 * reader's use of the pages is unknown. A marker listing is a made-up job, with a title nobody else
 * has, that is served ONLY to requests from those networks: as a link in the "bids like this one"
 * block of every bid page they read, and as its own bid page. Real visitors, search engines and
 * every other network get "not found" for its address and never see the link. If the title later
 * shows up on another site, that site is the reader. Each network group has its own marker, so the
 * title also says which pool it was. The agency in a marker is invented; no real buyer is named.
 *
 * Nothing here blocks anyone. PURE.
 */
export interface MarkerListing {
  id: number;
  /** Network numbers (Vercel's x-vercel-ip-as-number) that are shown this marker. */
  networks: readonly string[];
  title: string;
  agency: string;
  location: string;
  naics: string;
  category: string;
  due: string;
  posted: string;
}

// Titles are assembled from parts so the full string is not sitting in one place for a search engine
// to pick up from the code itself.
const t = (...parts: string[]) => parts.join(" ");

export const MARKER_LISTINGS: readonly MarkerListing[] = [
  { id: 90000017, networks: ["3257"], title: t("Larkmoor Creek", "Pump Station", "Telemetry Panel Replacement"), agency: t("Wexholm Valley", "Utilities Authority"), location: "Idaho", naics: "237110", category: "Construction", due: "2027-01-21T19:00:00.000Z", posted: "2026-12-16T13:00:00.000Z" },
  { id: 90000023, networks: ["46516"], title: t("Tarnwick Basin", "Lift Station", "Generator Enclosure Repainting"), agency: t("Quillsby Hollow", "Water Reclamation District"), location: "Nebraska", naics: "238320", category: "Construction", due: "2027-01-26T20:00:00.000Z", posted: "2026-12-16T13:00:00.000Z" },
  { id: 90000029, networks: ["212238", "62874"], title: t("Vellacott Fen", "Boardwalk Decking Renewal,", "Phase 4"), agency: t("Brindlecombe", "Parks and Greenways Board"), location: "Maine", naics: "238350", category: "Construction", due: "2027-01-28T19:00:00.000Z", posted: "2026-12-16T13:00:00.000Z" },
];

const clean = (asn: string | null | undefined) => String(asn ?? "").replace(/^AS/i, "").trim();

/** The marker this network is shown, if any. */
export function markerForNetwork(asn: string | null | undefined): MarkerListing | null {
  const n = clean(asn);
  return n ? (MARKER_LISTINGS.find((m) => m.networks.includes(n)) ?? null) : null;
}

/** True when the id belongs to a marker (such an id is never a real bid). */
export function isMarkerId(id: number): boolean {
  return MARKER_LISTINGS.some((m) => m.id === id);
}

/** The marker page for this id, only for a request from the marker's own networks. Everyone else gets null. */
export function markerPageFor(id: number, asn: string | null | undefined): MarkerListing | null {
  const m = markerForNetwork(asn);
  return m && m.id === id ? m : null;
}

/** The marker as a row shaped like the bids table's public columns. */
export function markerRow(m: MarkerListing) {
  return { id: m.id, title: m.title, agency: m.agency, description: null, location: m.location, set_aside: null, due_date: m.due, estimated_value: null, source_url: null, naics_code: m.naics, created_at: m.posted, solicitation_number: null, category: m.category, source: "marker" };
}

/** Put the marker first in a "bids like this one" list, for a request from its networks. */
export function withMarker<T extends { scope: "naics" | "state" | null; total: number; bids: { id: number; title: string; agency: string | null; due_date: string | null }[] }>(similar: T, m: MarkerListing | null, currentId: number): T {
  if (!m || m.id === currentId || similar.bids.some((b) => b.id === m.id)) return similar;
  return { ...similar, scope: similar.scope ?? "state", total: similar.total + 1, bids: [{ id: m.id, title: m.title, agency: null, due_date: m.due }, ...similar.bids] };
}
