import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { MILWAUKEE_FILE, mapMilwaukeePermit } from "./private-leads";
import { MARKET_SOURCES, MARKET_STATE } from "./private-delivery";
import { MARKET_CENTERS } from "./area-map";

const row = (o: Record<string, string>) => ({ "Date Opened": "2026-12-01 00:00:00", Address: "745 N PROSPECT AV", "Record ID": "COM-NEW-26-0001", "Permit Type": "Commercial New Construction Permit", Status: "Issued", "Date Issued": "2026-12-15 00:00:00", "Construction Total Cost": "2500000.00", "Use of Building": "Office", ...o });

test("Milwaukee keeps commercial new buildings, additions and larger alterations, and stores no name (owner 2026-12-28, more states)", () => {
  const lead = mapMilwaukeePermit(row({}));
  expect(lead).toMatchObject({ source: "milwaukee_wi_permits", locality: "Milwaukee, WI", title: "Commercial new construction · Office", address: "745 N Prospect Av, Milwaukee, WI", value: 2500000, appliedAt: "2026-12-01", issuedAt: "2026-12-15" });
  expect(lead && ("owner" in lead || "contractor" in lead)).toBe(false);
  expect(mapMilwaukeePermit(row({ "Permit Type": "Residential Alteration Permit" }))).toBeNull();
  expect(mapMilwaukeePermit(row({ "Permit Type": "Commercial Alteration Permit", "Construction Total Cost": "1200.00" }))).toBeNull();
  expect(mapMilwaukeePermit(row({ "Construction Total Cost": "0.00" }))?.value).toBeNull();
  expect(mapMilwaukeePermit(row({ Status: "Withdrawn" }))).toBeNull();
});
test("Milwaukee is a market, is on the map, is credited, and is read from the open download, not the closed API paths", () => {
  expect(MARKET_SOURCES.Milwaukee).toEqual(["milwaukee_wi_permits"]);
  expect(MARKET_STATE.Milwaukee).toBe("WI");
  expect(MARKET_CENTERS.Milwaukee).toBeDefined();
  expect(MILWAUKEE_FILE).toContain("/download/buildingpermits.csv");
  expect(MILWAUKEE_FILE).not.toMatch(/\/api\/|\/datastore\//);
  expect(readFileSync("src/routes/about/index.tsx", "utf8")).toContain("City of Milwaukee Open Data portal");
});
