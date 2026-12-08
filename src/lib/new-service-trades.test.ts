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

test("road and water jobs named by the work stay Construction when re-filed (owner 2026-12-08)", async () => {
  const { mapCategory } = await import("./trade-classification");
  const { restampMove } = await import("./category-restamp");
  for (const t of ["2027 Pavement Rejuvenation Project", "Black Horse Tavern Road Watermain Replacement", "East Railroad Avenue & Sherman Street Traffic Signal", "R002903.0468 - Shippensburg Inter-Municipal Dykeman Road Extension Project", "WARDS ROAD BANK STABILIZATION", "Replace Visitor Center Windows, Lava Beds N.M."]) {
    expect([t, mapCategory("", t, "")]).toEqual([t, "Construction"]);
    expect([t, restampMove("Construction", t, "")]).toEqual([t, null]);
  }
  // A signal job is named with its work, or ends the title; goods, inventories and art calls are not jobs.
  for (const t of ["B56_2027 TRAFFIC SIGNAL UPGRADES", "BURGESS RD / DAY RD TRAFFIC SIGNAL", "IFB: 200 South: 900 E & 1300 E Traffic Signals and Bus Lanes"]) expect([t, mapCategory("", t, "")]).toEqual([t, "Construction"]);
  for (const t of ["FY27 Traffic Signal Cabinets", "Traffic Signal Cables", "Traffic Signal Pole Inventory", "Call to Artists - Artwork for a Traffic Signal Cabinet", "Citywide Traffic Signal Structure Inspections"]) expect([t, mapCategory("", t, "")]).not.toEqual([t, "Construction"]);
  // Services and goods named after the work still leave Construction.
  for (const t of ["2027 On-Call Professional Engineering", "Highway Rental of Various Pieces of Construction Equipment", "26-122 Material Testing Services - Duello Road Phase II", "Traffic Signal Equipment and Parts"]) {
    expect([t, restampMove("Construction", t, "")]).toEqual([t, "Other"]);
  }
});

test("a bank's custody contract and a sanitation district's sewer job are not cleaning work (owner 2026-12-08)", async () => {
  const { isJanitorialWork, isFinancialCustody } = await import("./trade-classification");
  const { isStrongTradeMatch } = await import("./trade-registry");
  const jan = expandTrade("janitorial");
  for (const t of ["Securities Safekeeping & Custodial Services", "Clifton Sanitation District - 2026 Sewer Rehabilitation Project"]) {
    expect([t, isJanitorialWork(t.toLowerCase(), t.toLowerCase())]).toEqual([t, false]);
    expect([t, isStrongTradeMatch(t, null, null, null, jan)]).toEqual([t, false]);
    expect([t, mapCategory("", t, "")]).not.toEqual([t, "Janitorial"]);
  }
  expect(isFinancialCustody("Investment Custodial Services for the Retirement Fund")).toBe(true);
  // Real cleaning work, including for a sanitation buyer, still counts.
  for (const t of ["Custodial Services", "Citywide Custodial Services", "Janitorial Services for the Sanitation District Offices", "Restroom Sanitation Services"]) {
    expect([t, isJanitorialWork(t.toLowerCase(), t.toLowerCase())]).toEqual([t, true]);
    expect([t, isStrongTradeMatch(t, null, null, null, jan)]).toEqual([t, true]);
  }
});

test("a stored janitorial code does not rescue a bank's custody contract (seen live 2026-12-08)", async () => {
  const { isStrongTradeMatch } = await import("./trade-registry");
  const jan = expandTrade("janitorial");
  expect(isStrongTradeMatch("Securities Safekeeping & Custodial Services", "Other", null, "561720", jan)).toBe(false);
  expect(isStrongTradeMatch("Citywide Custodial Services", "Janitorial", null, "561720", jan)).toBe(true);
});
