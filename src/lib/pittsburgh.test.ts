import { expect, test } from "bun:test";
import { mapPittsburghPermit } from "./private-leads";
import { MARKET_SOURCES, MARKET_STATE } from "./private-delivery";
import { PRIVATE_MARKETS } from "./private-list";

const row = { permit_id: "BP-2026-12345", permit_type: "Building Permit", owner_name: "Strip District Holdings LLC", contractor_name: "Example Builders Inc", work_description: "Interior fit-out of second floor for new office tenant", work_type: "Alterations", commercial_or_residential: "Commercial", total_project_value: "425000", issue_date: "2026-12-10T00:00:00", address: "2100 SMALLMAN ST, Pittsburgh, 15222", status: "Issued" };

test("a Pittsburgh commercial building permit becomes a lead with its companies (owner 2026-12-27)", () => {
  expect(mapPittsburghPermit(row)).toEqual({ source: "pittsburgh_pa_permits", ref: "BP-2026-12345", kind: "permit", locality: "Pittsburgh, PA", title: "Alterations · Interior fit-out of second floor for new office tenant", address: "2100 Smallman St, Pittsburgh, PA", value: 425000, sqft: null, status: "Issued", appliedAt: null, issuedAt: "2026-12-10", owner: "Strip District Holdings LLC", contractor: "Example Builders Inc" });
});

test("homes, small jobs, trade permits, public owners and people's names stay out", () => {
  expect(mapPittsburghPermit({ ...row, commercial_or_residential: "Residential" })).toBeNull();
  expect(mapPittsburghPermit({ ...row, total_project_value: "49000" })).toBeNull();
  expect(mapPittsburghPermit({ ...row, permit_type: "Electrical Permit" })).toBeNull();
  expect(mapPittsburghPermit({ ...row, owner_name: "City of Pittsburgh" })).toBeNull();
  const person = mapPittsburghPermit({ ...row, owner_name: "Jordan Example", contractor_name: "Pat Example" });
  expect([person?.owner, person?.contractor]).toEqual([undefined, undefined]);
});

test("Pittsburgh is a market of its own", () => {
  expect(PRIVATE_MARKETS).toContain("Pittsburgh");
  expect(MARKET_SOURCES["Pittsburgh"]).toEqual(["pittsburgh_pa_permits"]);
  expect(MARKET_STATE["Pittsburgh"]).toBe("PA");
});
