import { expect, test } from "bun:test";
import { mapCategory } from "./trade-classification";
import { SEO_TRADE_BY_SLUG } from "./seo-trades";
import { expandTrade } from "./trade-registry";

// Owner 2026-12-06 ("all"): four service trades, security systems split out, snow with landscaping.
test("service work named in the title gets its own category", () => {
  expect(mapCategory("", "Pest Control Services Rebid", "")).toBe("Pest Control");
  expect(mapCategory("", "PEST CONTROL SERVICES FOR DISTRICTWIDE KITCHENS", "")).toBe("Pest Control");
  expect(mapCategory("", "Elevator Maintenance and Repairs Contract", "")).toBe("Elevator");
  expect(mapCategory("", "5400030343 SCDOT HQ ELEVATOR MAINTENANCE", "")).toBe("Elevator");
  expect(mapCategory("", "Solid Waste Collection Services", "")).toBe("Waste & Recycling");
  expect(mapCategory("", "Dumpster Service for County Facilities", "")).toBe("Waste & Recycling");
  expect(mapCategory("", "Full Service Building Maintenance", "")).toBe("Facilities Maintenance");
});
test("security systems are not guard work, and guard work is not a system", () => {
  expect(mapCategory("", "Security Cameras - SF First", "")).toBe("Security Systems");
  expect(mapCategory("", "D--CARD KEY ACCESS CONTROL SYSTEM MAINTENANCE", "")).toBe("Security Systems");
  expect(mapCategory("", "Unarmed Security Guard Services", "")).toBe("Security");
  expect(mapCategory("", "Security Alarm Response and Patrol Services", "")).toBe("Security");
});
test("snow removal files with landscaping; a plow purchase does not", () => {
  expect(mapCategory("", "Snow Removal and Deicing Services, County Properties", "")).toBe("Landscaping");
  expect(mapCategory("", "Snow Plowing, Salting, and Sanding", "")).toBe("Landscaping");
  expect(mapCategory("", "Snow Removal Equipment", "")).not.toBe("Landscaping");
});
test("supply buys stay out of the service categories", () => {
  expect(mapCategory("", "Pest Control Chemicals and Supplies", "")).not.toBe("Pest Control");
  expect(mapCategory("", "Trash Bags and Can Liners", "")).not.toBe("Waste & Recycling");
  expect(mapCategory("", "MRO (Maintenance, Repair and Operations of Facilities and Grounds) Supplies", "")).not.toBe("Facilities Maintenance");
});
test("each new page has a search term the registry understands", () => {
  for (const slug of ["facilities-maintenance", "elevator", "pest-control", "security-cameras"]) {
    const t = SEO_TRADE_BY_SLUG[slug];
    expect(t).toBeDefined();
    expect(expandTrade(t.radarTerm).naicsCodes.length).toBeGreaterThan(0);
  }
});
