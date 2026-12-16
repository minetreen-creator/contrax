import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { MARKER_LISTINGS, isMarkerId, markerForNetwork, markerPageFor, markerRow, withMarker } from "./marker-listing";

describe("marker listings (owner 2026-12-16)", () => {
  test("each marker has its own id, title and networks, far above any real bid id", () => {
    expect(new Set(MARKER_LISTINGS.map((m) => m.id)).size).toBe(MARKER_LISTINGS.length);
    expect(new Set(MARKER_LISTINGS.map((m) => m.title)).size).toBe(MARKER_LISTINGS.length);
    const nets = MARKER_LISTINGS.flatMap((m) => m.networks);
    expect(new Set(nets).size).toBe(nets.length);
    for (const m of MARKER_LISTINGS) expect(m.id).toBeGreaterThan(80_000_000);
  });
  test("never for the big readers we want: Google, Meta, Amazon, Cloudflare, or home internet providers", () => {
    for (const asn of ["15169", "32934", "14618", "16509", "13335", "7922", "22773", "7018", "701", "20115", "", null, undefined]) expect(markerForNetwork(asn)).toBeNull();
  });
  test("a marker page is served only to its own networks", () => {
    const m = MARKER_LISTINGS[0];
    expect(markerPageFor(m.id, m.networks[0])?.title).toBe(m.title);
    expect(markerPageFor(m.id, `AS${m.networks[0]}`)?.id).toBe(m.id);
    expect(markerPageFor(m.id, "15169")).toBeNull();
    expect(markerPageFor(m.id, MARKER_LISTINGS[1].networks[0])).toBeNull();
    expect(markerPageFor(m.id, null)).toBeNull();
    expect(isMarkerId(m.id)).toBe(true);
    expect(isMarkerId(4309591)).toBe(false);
  });
  test("the row has no description, no link and no number, like any public bid page", () => {
    const r = markerRow(MARKER_LISTINGS[0]);
    expect([r.description, r.source_url, r.solicitation_number, r.estimated_value]).toEqual([null, null, null, null]);
    expect(r.source).toBe("marker");
  });
  test("the link goes first in the similar list, once, and never on the marker's own page", () => {
    const m = MARKER_LISTINGS[0];
    const base = { scope: null as "naics" | "state" | null, total: 0, bids: [] as { id: number; title: string; agency: string | null; due_date: string | null }[] };
    const a = withMarker(base, m, 123);
    expect(a.bids[0].id).toBe(m.id);
    expect(a.total).toBe(1);
    expect(a.scope).toBe("state");
    expect(withMarker(a, m, 123).bids).toHaveLength(1);
    expect(withMarker(base, m, m.id).bids).toHaveLength(0);
    expect(withMarker(base, null, 123)).toBe(base);
  });
  test("the bid page uses it: the marker row for its networks, the link in the similar block, and a watermark row", () => {
    const page = readFileSync(new URL("../routes/bid.$bidId.tsx", import.meta.url), "utf8");
    expect(page).toContain("markerPageFor(id, asn)");
    expect(page).toContain("withMarker(");
    expect(page).toContain("isMarkerId(id)");
  });
});
