import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { HOME_PRIVATE_CREDITS, HOME_PRIVATE_LIVE, showHomePrivate } from "./home-private";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("the private homepage is live, and the earlier homepages stay reachable by preview address", () => {
  expect(HOME_PRIVATE_LIVE).toBe(true);
  expect(showHomePrivate(true, false, false)).toBe(true);
  expect(showHomePrivate(true, true, false)).toBe(false);
  expect(showHomePrivate(true, false, true)).toBe(false);
  expect(showHomePrivate(false, false, false)).toBe(false);
  expect(read("../routes/index.tsx")).toContain("{showHomePrivate(HOME_PRIVATE_LIVE, previewV2, previewV3) ? (");
});

test("it keeps the footage and photograph and says nothing about government bids (owner 2026-12-20)", () => {
  const page = read("../components/HomePrivate.tsx");
  for (const media of ["HOME_V3_VIDEO.poster", "HOME_V3_WORK_VIDEO", "HOME_V3_PHOTOS.street.src"]) expect(page).toContain(media);
  expect(page + read("./home-private.ts").replace(/\/\*\*[\s\S]*?\*\//, "")).not.toMatch(/open for bids|\/radar|\/bid\/|Starter|cancel anytime|\bfree\b/i);
  expect(HOME_PRIVATE_CREDITS).toContain("not Contrax customers");
});

import { PRIVATE_REGIONS, privateSampleSpread } from "./private-list-sample";

test("the homepage sample is spread across regions, not one area (2026-12-20)", () => {
  const six = privateSampleSpread(6, 1);
  expect(six.length).toBe(6);
  expect(new Set(six.map((p) => p.region)).size).toBe(Math.min(6, PRIVATE_REGIONS.length));
  expect(read("../components/HomePrivate.tsx")).toContain("privateSampleSpread(6, 1)");
  expect(read("../components/HomePrivate.tsx")).toContain("...live.slice(0, 5)");
});

import { aboutCost, sampleCard, sampleCards } from "./private-samples";

test("cards from other markets carry the kind, size, cost and place, and never a name or address", () => {
  const nyc = { source: "nyc_dob_filings", locality: "New York City, NY", title: "Alteration · Other", value: "2380000", sqft: "8400", status: "Approved", applied: "2026-11-20", issued: null };
  expect(sampleCard(nyc)).toEqual({ region: "New York City", what: "Alteration, about $2.4 million, 8,400 sq ft", where: "New York City, NY", stage: "Approved, filed November 20" });
  // 2026-12-20: a title that is only a catch-all category reads as "Commercial alteration", never "Other".
  expect(sampleCard({ ...nyc, title: "Other" })!.what).toBe("Commercial alteration, about $2.4 million, 8,400 sq ft");
  const phl = { source: "philly_permits", locality: "Philadelphia, PA", title: "New Construction · Erection of a five-story building for ACME HOLDINGS LLC at 1200 Market", value: null, sqft: null, status: "Issued", applied: null, issued: "2026-12-01" };
  expect(sampleCard(phl)).toEqual({ region: "Philadelphia", what: "New Construction", where: "Philadelphia, PA", stage: "Issued, permit issued December 1" });
  expect(JSON.stringify(sampleCard(phl))).not.toMatch(/ACME|1200 Market/);
  expect(sampleCard({ ...nyc, source: "henrico_permits" })).toBeNull();
  expect(aboutCost("423000")).toBe("about $420,000");
  expect(aboutCost("12000000")).toBe("about $12 million");
  expect(sampleCards([phl, nyc], 4).map((c) => c.region)).toEqual(["New York City", "Philadelphia"]);
});

test("a sample card is never a one- or two-family house, and says which kind of company the paid row names (owner 2026-12-21)", async () => {
  const m = await import("./private-samples");
  const row = { source: "nyc_dob_filings", locality: "Brooklyn", value: "900000", sqft: null, status: null, applied: "2026-12-15", issued: null };
  expect(m.sampleCard({ ...row, title: "Alteration CO · 2 Family" })).toBeNull();
  expect(m.sampleIsHouse("New Building · One Family Dwelling")).toBe(true);
  expect(m.sampleIsHouse("Alteration · Multi-family apartments")).toBe(false);
  expect(m.sampleIsHouse("Alteration CO · Retail store, 12 Family Dollar")).toBe(false);
  const card = m.sampleCard({ ...row, title: "Alteration CO · Office", has_contractor: true, has_owner: true });
  expect(card?.named).toBe("Contractor and owner named on the list");
  expect(m.sampleCard({ ...row, title: "Alteration CO · Office" })?.named).toBeUndefined();
  expect(m.sampleCards([{ ...row, title: "Alteration · 2 Family" }, { ...row, title: "Alteration · Store" }], 4)[0].what).toContain("Store");
  expect(readFileSync("src/lib/private-samples.server.ts", "utf8")).toContain("AND title !~* ${SAMPLE_HOUSE_PATTERN}");
});

test("the commercial sits on the homepage, plays on a click and loads nothing before that (owner 2026-12-23)", async () => {
  const { readFileSync, existsSync } = await import("node:fs");
  const m = await import("./home-private");
  const page = readFileSync("src/components/HomePrivate.tsx", "utf8");
  expect(existsSync(`public${m.HOME_VIDEO.src}`)).toBe(true);
  expect(existsSync(`public${m.HOME_VIDEO.poster}`)).toBe(true);
  expect(page).toContain("src={HOME_VIDEO.src}");
  expect(page).toContain('preload="none"');
  expect(page.slice(page.indexOf("src={HOME_VIDEO.src}"), page.indexOf("src={HOME_VIDEO.src}") + 300)).not.toContain("autoPlay");
  expect(m.HOME_VIDEO_BUTTON).toContain("$19");
});
