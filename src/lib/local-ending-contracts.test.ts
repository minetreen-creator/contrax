import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { LOCAL_ENDING_SOURCES, localEndingRows, localEndingUrl, localEndingView, matchesTrade } from "./local-ending-contracts";

const src = (k: string) => LOCAL_ENDING_SOURCES.find((s) => s.key === k)!;

test("each source asks its own data service for the end-date window", () => {
  const u = new URL(localEndingUrl(src("richmond_va"), "2026-12-08", "2027-06-08"));
  expect(u.origin + u.pathname).toBe("https://data.richmondgov.com/resource/xqn7-jvv2.json");
  expect(u.searchParams.get("$where")).toBe("effective_to >= '2026-12-08T00:00:00.000' AND effective_to <= '2027-06-08T23:59:59.000'");
  expect(u.searchParams.get("$order")).toBe("effective_to ASC");
  expect(localEndingUrl(src("montgomery_county_md"), "2026-12-08", "2027-06-08")).toContain("expiration+%3E%3D");
});

test("rows read back from the real shapes of Richmond and Montgomery County", () => {
  const rich = localEndingRows(src("richmond_va"), [{ agency_department: "Public Works", contract_number: "25000010095", contract_value: "0", supplier: "Sodexo Operations, LLC", description: "IFB_230003595_Vending Machine Services / DPW", effective_to: "2027-01-10T00:00:00.000" }, { description: "", effective_to: "2027-01-10T00:00:00.000" }, { description: "No date" }]);
  expect(rich).toEqual([{ source: "richmond_va", jurisdiction: "City of Richmond", state: "VA", number: "25000010095", department: "Public Works", vendor: "Sodexo Operations, LLC", description: "IFB_230003595_Vending Machine Services / DPW", endDate: "2027-01-10", amount: null, buyer: null }]);
  const moco = localEndingRows(src("montgomery_county_md"), [{ contractno: "1164446", buyerfirst: "Kalaria", buyerlast: "Obasi", buyeremail: "Kalaria.Obasi@montgomerycountymd.gov", contractdesc: "National Fire Protection Agency (NFPA) Code Books", vendor: "LehrBooks LLC", deptname: "Department of Permitting Services", expiration: "2027-01-08T00:00:00.000" }]);
  expect(moco[0]!.buyer).toEqual({ name: "Kalaria Obasi", email: "Kalaria.Obasi@montgomerycountymd.gov" });
  expect(moco[0]!.endDate).toBe("2027-01-08");
  expect(localEndingRows(src("chicago_il"), { message: "Service unavailable" })).toEqual([]);
});

test("the viewing rule: a visitor gets three rows with no holder, a member ten with it, Professional all with the buyer", () => {
  const all = Array.from({ length: 14 }, (_, i) => ({ source: "montgomery_county_md", jurisdiction: "Montgomery County", state: "MD", number: String(i), department: "D", vendor: `Vendor ${i}`, description: "Custodial services", endDate: "2027-01-08", amount: null, buyer: { name: "A Buyer", email: "a@b.gov" } }));
  const v = localEndingView(all, "visitor", 10);
  expect(v.count).toBe(14);
  expect(v.rows.length).toBe(3);
  expect(JSON.stringify(v.rows)).not.toContain("Vendor");
  expect(JSON.stringify(v.rows)).not.toContain("a@b.gov");
  const p = localEndingView(all, "paying", 10);
  expect(p.rows.length).toBe(10);
  expect(p.rows[0]!.vendor).toBe("Vendor 0");
  expect(p.rows[0]!.buyer).toBeNull();
  const pro = localEndingView(all, "pro", 10);
  expect(pro.rows.length).toBe(14);
  expect(pro.rows[0]!.buyer).toEqual({ name: "A Buyer", email: "a@b.gov" });
});

test("trade words pick the right contracts", () => {
  expect(matchesTrade("Custodial Services for County Libraries", "janitorial", "janitorial")).toBe(true);
  expect(matchesTrade("NFPA Code Books", "janitorial", "janitorial")).toBe(false);
  expect(matchesTrade("HVAC Maintenance", "hvac", "hvac")).toBe(true);
  expect(matchesTrade("Waste hauling", "waste-collection", "waste")).toBe(true);
});

test("the section is on the ending-contracts page and the masking runs on the server", () => {
  const page = readFileSync(new URL("../routes/recompetes.tsx", import.meta.url), "utf8");
  expect(page).toContain("localEndingView(");
  expect(page).toContain("{LOCAL_ENDING_HEADING}");
  expect(page.indexOf("localEndingView(")).toBeLessThan(page.indexOf("export const Route"));
});

test("phrases that only look like the trade do not match (owner 2026-12-08)", () => {
  for (const d of ["Uniform Dry Cleaning Services", "IT Data Cleaning and Migration", "Sewer Cleaning and Televising", "Catch Basin Cleaning", "Air Duct Cleaning"]) expect(matchesTrade(d, "janitorial", "janitorial")).toBe(false);
  expect(matchesTrade("Janitorial Services and Uniform Dry Cleaning", "janitorial", "janitorial")).toBe(true);
  expect(matchesTrade("Carpet Cleaning for County Offices", "janitorial", "janitorial")).toBe(true);
  for (const d of ["Cybersecurity Services Assessment", "Information Security Services", "School Crossing Guard Services"]) expect(matchesTrade(d, "security-guard", "security guard")).toBe(false);
  expect(matchesTrade("Unarmed Security Guard Services", "security-guard", "security guard")).toBe(true);
  for (const d of ["Employee Background Check Services", "Decision Tree Software License"]) expect(matchesTrade(d, "landscaping", "landscaping")).toBe(false);
  expect(matchesTrade("Grounds Maintenance and Mowing", "landscaping", "landscaping")).toBe(true);
});
