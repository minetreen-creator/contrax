import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { mapNorfolkPermit, PRIVATE_LEAD_MIN_VALUE } from "./private-leads";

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

  test("the job never prints a row's details in the public log", () => {
    const job = readFileSync(new URL("../jobs/private-leads-sync.ts", import.meta.url), "utf8");
    const logs = job.split("\n").filter((l) => /console\.(log|warn|error)/.test(l)).join("\n");
    expect(logs).not.toMatch(/\.address|\.ref\b|\.title|permit_number/);
  });
});
