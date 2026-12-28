import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { MILWAUKEE_FILE, mapMilwaukeePermit } from "./private-leads";
import { MARKET_SOURCES, MARKET_STATE } from "./private-delivery";
import { MARKET_CENTERS } from "./area-map";

// Keys as csvRowReader hands them over: lowercased header names.
const row = (o: Record<string, string>) => ({ "date opened": "2026-12-01 00:00:00", address: "745 N PROSPECT AV", "record id": "COM-NEW-26-0001", "permit type": "Commercial New Construction Permit", status: "Issued", "date issued": "2026-12-15 00:00:00", "construction total cost": "2500000.00", "use of building": "Office", ...o });

test("Milwaukee keeps commercial new buildings, additions and larger alterations, and stores no name (owner 2026-12-28, more states)", () => {
  const lead = mapMilwaukeePermit(row({}));
  expect(lead).toMatchObject({ source: "milwaukee_wi_permits", locality: "Milwaukee, WI", title: "Commercial new construction · Office", address: "745 N Prospect Av, Milwaukee, WI", value: 2500000, appliedAt: "2026-12-01", issuedAt: "2026-12-15" });
  expect(lead && ("owner" in lead || "contractor" in lead)).toBe(false);
  expect(mapMilwaukeePermit(row({ "permit type": "Residential Alteration Permit" }))).toBeNull();
  expect(mapMilwaukeePermit(row({ "permit type": "Commercial Alteration Permit", "construction total cost": "1200.00" }))).toBeNull();
  expect(mapMilwaukeePermit(row({ "construction total cost": "0.00" }))?.value).toBeNull();
  expect(mapMilwaukeePermit(row({ status: "Withdrawn" }))).toBeNull();
});
test("Milwaukee is a market, is on the map, is credited, and is read from the open download, not the closed API paths", () => {
  expect(MARKET_SOURCES.Milwaukee).toEqual(["milwaukee_wi_permits"]);
  expect(MARKET_STATE.Milwaukee).toBe("WI");
  expect(MARKET_CENTERS.Milwaukee).toBeDefined();
  expect(MILWAUKEE_FILE).toContain("/download/buildingpermits.csv");
  expect(MILWAUKEE_FILE).not.toMatch(/\/api\/|\/datastore\//);
  expect(readFileSync("src/routes/about/index.tsx", "utf8")).toContain("City of Milwaukee Open Data portal");
});

test("the reader and the mapper ask for the lowercased column names the file reader produces", () => {
  const { csvRowReader } = require("./private-leads");
  const got: unknown[] = [];
  const r = csvRowReader((rec: Record<string, string>) => got.push(mapMilwaukeePermit(rec)));
  r.push('"Date Opened","Address","Record ID","Permit Type","Status","Date Issued","Construction Total Cost","Use of Building","Dwelling units impact"\n"2026-12-01 00:00:00","745 N PROSPECT AV","COM-NEW-26-0001","Commercial New Construction Permit","Issued","2026-12-15 00:00:00","2500000.00","Office",""\n');
  r.end();
  expect(got[0]).toMatchObject({ ref: "COM-NEW-26-0001", value: 2500000 });
  expect(readFileSync("src/jobs/private-leads-sync.ts", "utf8")).toContain('rec["date opened"]');
});
