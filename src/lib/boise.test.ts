import { expect, test } from "bun:test";
import { mapBoisePlan } from "./private-leads";

const row = { RecordID: "PLN26-01069", RecordName: "Parcels", Status: "Neighborhood Meeting", AddToTrackerDate: Date.parse("2026-12-20T12:00:00Z"), RecordType: "Project", PropertyAddress: "8417 W FAIRVIEW AVE", Description: "Master-planned industrial business park" };

test("a Boise planning project becomes an early-stage lead with no names and no value (owner 2026-12-27)", () => {
  expect(mapBoisePlan(row)).toEqual({ source: "boise_id_plans", ref: "PLN26-01069", kind: "plan", locality: "Boise, ID", title: "Master-planned industrial business park", address: "8417 W Fairview Ave, Boise, ID", value: null, sqft: null, status: "Neighborhood Meeting", appliedAt: "2026-12-20", issuedAt: null });
});

test("homes, accessory units, side applications and dead cases stay out", () => {
  expect(mapBoisePlan({ ...row, Description: "New home in Hillside" })).toBeNull();
  expect(mapBoisePlan({ ...row, Description: "Pre-approved ADU - Kestrel" })).toBeNull();
  expect(mapBoisePlan({ ...row, RecordType: "Variance", Description: "Variance" })).toBeNull();
  expect(mapBoisePlan({ ...row, Status: "Withdrawn" })).toBeNull();
  expect(mapBoisePlan({ ...row, RecordID: "" })).toBeNull();
});
