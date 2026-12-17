import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { looseDay, mapCvillePermit, mapNorfolkPermit, mapVbPermit, PRIVATE_LEAD_MIN_VALUE } from "./private-leads";

describe("private work readers", () => {
  test("a Norfolk permit becomes a lead with its value, dates and a readable title", () => {
    const l = mapNorfolkPermit({
      permit_number: " B-1 ", address: "1  Main St", type: "Building", work_type: "Alteration", use_type: "Office",
      status: "In Review", application_date: "2026-12-01T00:00:00.000", project_cost: "250000", square_footage: "4000",
    });
    expect(l).toMatchObject({ source: "norfolk_permits", ref: "B-1", locality: "Norfolk", address: "1 Main St", value: 250000, sqft: 4000, status: "In Review", appliedAt: "2026-12-01", issuedAt: null });
    expect(l?.title).toBe("Alteration · Office · Building");
  });

  test("small jobs and rows with no permit number are left out", () => {
    expect(mapNorfolkPermit({ permit_number: "B-2", project_cost: String(PRIVATE_LEAD_MIN_VALUE - 1) })).toBeNull();
    expect(mapNorfolkPermit({ permit_number: "B-3" })).toBeNull();
    expect(mapNorfolkPermit({ project_cost: "900000" })).toBeNull();
  });

  test("a Virginia Beach permit becomes a lead; its text dates are read in either style", () => {
    const l = mapVbPermit({ PermitNumber: "BLD-9", WorkType: "New", WorkDesc: "Shell  building &amp; site", ApplicationDate: "12/3/2026 10:00:00 AM", IssueDate: null, Status: "Active", StreetAddress: "5 Shore Dr", AddressUnit: "B" });
    expect(l).toMatchObject({ source: "vb_permits", ref: "BLD-9", locality: "Virginia Beach", title: "New · Shell building & site", address: "5 Shore Dr B", value: null, appliedAt: "2026-12-03", issuedAt: null, status: "Active" });
    expect(looseDay("2026-11-30T00:00:00")).toBe("2026-11-30");
    expect(looseDay("2026/12/10")).toBe("2026-12-10");
    expect(looseDay("soon")).toBeNull();
    expect(mapVbPermit({ WorkType: "New" })).toBeNull();
  });

  test("Charlottesville: a site plan is kept as an early-stage plan whatever its value; a small commercial permit is left out", () => {
    const plan = mapCvillePermit({ PermitNumber: "SP-1", PermitType: "PL-SITEPLN", WorkDescription: "Final Site Plan", PropertyAddress: "9 Market St", Status: "OPEN", Valuation: 0, AppliedDate: Date.UTC(2026, 11, 1) });
    expect(plan).toMatchObject({ source: "cville_permits", kind: "plan", locality: "Charlottesville", title: "Site plan · Final Site Plan", value: null, appliedAt: "2026-12-01" });
    const permit = mapCvillePermit({ PermitNumber: "B-7", PermitType: "C-BLDG", WorkDescription: "Tenant Upfit", BuildingUseCode: "B - Business", Valuation: 120000 });
    expect(permit).toMatchObject({ kind: "permit", title: "Tenant Upfit · Business", value: 120000 });
    expect(mapCvillePermit({ PermitNumber: "B-8", PermitType: "C-BLDG", Valuation: 900 })).toBeNull();
  });

  test("the job never prints a row's details in the public log", () => {
    const job = readFileSync(new URL("../jobs/private-leads-sync.ts", import.meta.url), "utf8");
    const logs = job.split("\n").filter((l) => /console\.(log|warn|error)/.test(l)).join("\n");
    expect(logs).not.toMatch(/\.address|\.ref\b|\.title|permit_number/);
  });
});
