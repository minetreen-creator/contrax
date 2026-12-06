import { expect, test } from "bun:test";
import { mapCategory } from "./trade-classification";

// Owner 2026-12-06 ("yes to all"): classification recovery and the Security correction.
test("a description that only mentions security or the Coast Guard is not Security", () => {
  expect(mapCategory("", "59--CIRCUIT CARD ASSEMB", "Offerors must hold a facility security clearance.")).not.toBe("Security");
  expect(mapCategory("", "USCG TRACEN PETALUMA MONTHLY BOILER MAINTENANCE", "U.S. Coast Guard Training Center")).not.toBe("Security");
  expect(mapCategory("", "Temporary Lodging for USCG PSU 312", "Coast Guard port security unit lodging")).not.toBe("Security");
  expect(mapCategory("", "Guardrail Repair", "")).not.toBe("Security");
  expect(mapCategory("", "National Guard Armory Supplies", "")).not.toBe("Security");
});
test("guard work still files as Security, from the title or an outright phrase", () => {
  for (const t of ["Unarmed Guard Services for City Hall", "Crossing Guard Services", "Security Patrol Services", "Event Security Staffing", "Security Camera Installation"]) {
    expect(mapCategory("", t, "")).toBe("Security");
  }
  expect(mapCategory("", "Services for the County Courthouse", "The vendor shall provide unarmed security guards at two entrances.")).toBe("Security");
});
test("building-trade titles that sat in Other", () => {
  for (const t of ["4001 N. Liberty Street Roof Replacement", "LVP Flooring Replacement at WPC", "12 CHANNEL STREET WINDOW REPLACEMENT", "On-Call Concrete Patching", "PAVEMENT MARKINGS", "Painting Services in Yuba County", "Sliding Door Replacement Phase 3"]) {
    expect(mapCategory("", t, "")).toBe("Construction");
  }
});
test("supply buys and design work stay out of Construction", () => {
  for (const t of ["REBID-PAINTING SUPPLIES", "Portland Cement Concrete Materials (PCC) - As-Needed", "PW-READY MIX CONCRETE", "Roof Design, Consulting and Repair Management Services", "Upholstery & Floor Covering Replacement for City Vehicles"]) {
    expect(mapCategory("", t, "")).not.toBe("Construction");
  }
});
test("landscaping, HVAC and the plumbing and electrical trades", () => {
  expect(mapCategory("", "Oak Tree Pruning", "")).toBe("Landscaping");
  expect(mapCategory("", "Master Agreement - Tree Pruning, and Removal Services", "")).toBe("Landscaping");
  expect(mapCategory("", "Ranson Civic Center Air Conditioning Unit Replacement", "")).toBe("HVAC");
  expect(mapCategory("", "Refrigeration Maintenance, Service and Repair", "")).toBe("HVAC");
  expect(mapCategory("", "Air Conditioner Service for Activity Buses", "")).not.toBe("HVAC");
  expect(mapCategory("", "On-Call Industrial Electricians for Regional Water Quality Control Plant", "")).toBe("Plumbing & Electrical");
  expect(mapCategory("", "Plumbers For Replacement of Lead Service Lines", "")).toBe("Plumbing & Electrical");
});
