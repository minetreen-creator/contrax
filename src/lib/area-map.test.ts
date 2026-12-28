import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { AREA_MAP_NOTE, AREA_MIN, areaLabel, areaStates, buildAreaMap, stageCount } from "./area-map";

const points: Record<string, [number, number]> = { "27601": [35.77, -78.63], "27603": [35.66, -78.66], "90001": [33.97, -118.25] };

test("a feed is drawn only when most of its own records carry a ZIP code", () => {
  const rows = [{ source: "raleigh_permits", zip: "27601", n: 8, month: 2, early: 0 }, { source: "orlando_permits", zip: "27603", n: 1, month: 0, early: 0 }];
  const m = buildAreaMap(rows, { raleigh_permits: 10, cary_permits: 2, orlando_permits: 300 }, points, {});
  expect(m.cities.map((c) => c.market)).toEqual(["Raleigh"]);
  expect(m.projects).toBe(8);
});
test("a ZIP code with fewer than the minimum shows no number", () => {
  const m = buildAreaMap([{ source: "raleigh_permits", zip: "27601", n: 8, month: 2, early: 1 }, { source: "raleigh_permits", zip: "27603", n: AREA_MIN - 1, month: 1, early: 1 }], { raleigh_permits: 10 }, points);
  const small = m.spots.find((s) => s.zip === "27603");
  expect(small).toMatchObject({ n: 0, month: 0, early: 0 });
  expect(areaLabel(small!)).toContain(`fewer than ${AREA_MIN}`);
  expect(areaLabel(m.spots.find((s) => s.zip === "27601")!)).toBe("ZIP code 27601, Raleigh: 8 projects · 2 filed in the last 30 days · 1 early plans");
});
test("a number that is not a ZIP code in that market is dropped", () => {
  const m = buildAreaMap([{ source: "raleigh_permits", zip: "27601", n: 8, month: 0, early: 0 }, { source: "raleigh_permits", zip: "27603", n: 5, month: 0, early: 0 }, { source: "raleigh_permits", zip: "90001", n: 4, month: 0, early: 0 }], { raleigh_permits: 17 }, points);
  expect(m.spots.map((s) => s.zip).sort()).toEqual(["27601", "27603"]);
});
test("the public map carries counts only and says the circles are not buildings", () => {
  const data = readFileSync("src/lib/area-map-data.ts", "utf8");
  // The cards read the title only to name the kind of work (marketCard masks it); no name, phone or address is ever selected for output.
  for (const col of ["owner", "contractor", "phone", "designer"]) expect(data).not.toContain(col);
  expect(data).not.toMatch(/SELECT[^`]*\baddress\b[^`]*AS (address|addr)/);
  expect(AREA_MAP_NOTE).toContain("Neither is at a building");
  const page = readFileSync("src/routes/project-map.tsx", "utf8");
  expect(page).not.toMatch(/\bfree\b/i);
  expect(readFileSync("src/components/AreaMapView.tsx", "utf8")).toContain("OpenStreetMap");
  expect(readFileSync("src/components/HomePrivate.tsx", "utf8")).toContain("<HomeMap");
});

test("a market with no ZIP codes gets one circle for the whole market, labelled as that (owner 2026-12-28)", () => {
  const m = buildAreaMap([{ source: "raleigh_permits", zip: "27601", n: 8, month: 2, early: 0 }], { raleigh_permits: 10, orlando_permits: 300, chicago_il_permits: 900 }, points);
  const orlando = m.spots.find((s) => s.market === "Orlando")!;
  expect(orlando).toMatchObject({ whole: true, zip: "", n: 300 });
  expect(areaLabel(orlando)).toBe("Orlando: 300 projects in the whole market. Not broken out by ZIP code yet.");
  expect(m.spots.filter((s) => s.market === "Raleigh").every((s) => !s.whole)).toBe(true);
  expect(m.wholeMarkets).toBe(2);
  expect(AREA_MAP_NOTE).toContain("Neither is at a building");
});

test("stage buttons, the state picker and whole-market stage counts (owner 2026-12-28, all 3)", () => {
  const m = buildAreaMap([{ source: "raleigh_permits", zip: "27601", n: 8, month: 2, early: 1 }], { raleigh_permits: 10, orlando_permits: 300 }, points, undefined, { orlando_permits: { month: 40, early: 5 } });
  const raleigh = m.spots.find((s) => s.zip === "27601")!;
  const orlando = m.spots.find((s) => s.market === "Orlando")!;
  expect([stageCount(raleigh, "all"), stageCount(raleigh, "early"), stageCount(raleigh, "month")]).toEqual([8, 1, 2]);
  expect([stageCount(orlando, "early"), stageCount(orlando, "month")]).toEqual([5, 40]);
  expect(areaStates(m.spots)).toEqual(["FL", "NC"]);
});
test("cards for a tapped circle are the masked market cards, and a small ZIP code gets none", () => {
  const data = readFileSync("src/lib/area-map-data.ts", "utf8");
  expect(data).toContain("if ((c[0]?.n ?? 0) < AREA_MIN) return [];");
  expect(data).toContain("marketCard(r)");
  const ui = readFileSync("src/components/AreaExplorer.tsx", "utf8");
  expect(ui).toContain("MARKET_LOCKED");
  expect(ui).not.toMatch(/\bfree\b/i);
});

test("a market drawn by ZIP code in part gets one more circle for the rest, so early plans are not left off", () => {
  const m = buildAreaMap([{ source: "raleigh_permits", zip: "27601", n: 8, month: 2, early: 0 }], { raleigh_permits: 10, durham_nc_permits: 50 }, points, undefined, { durham_nc_permits: { month: 4, early: 7 } });
  const rest = m.spots.find((s) => s.market === "Raleigh" && s.whole)!;
  expect(rest).toMatchObject({ rest: true, n: 50, early: 7, month: 4 });
  expect(areaLabel(rest)).toBe("Raleigh: 50 more projects, not broken out by ZIP code yet.");
  expect(m.cities.find((c) => c.market === "Raleigh")).toMatchObject({ projects: 58, zips: 1 });
  expect(m.wholeMarkets).toBe(0);
});

test("places sold only on the All-Access plan get a circle and stay out of the market count (owner 2026-12-28, more states)", () => {
  const m = buildAreaMap([{ source: "raleigh_permits", zip: "27601", n: 8, month: 2, early: 0 }], { raleigh_permits: 10, boise_id_plans: 81, sioux_falls_sd_permits: 120 }, points);
  const boise = m.spots.find((s) => s.market === "Boise, ID")!;
  expect(boise).toMatchObject({ extra: true, whole: true, n: 81, state: "ID", href: "/pricing" });
  expect(areaLabel(boise)).toBe("Boise, ID: 81 projects. This place is on the All-Access plan.");
  expect([m.extras, m.extraProjects, m.markets]).toEqual([2, 201, 1]);
  expect(m.cities.some((c) => c.market === "Boise, ID")).toBe(false);
});
