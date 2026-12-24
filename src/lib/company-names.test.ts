import { expect, test } from "bun:test";
import { companyKey, companySlug, groupCompanies, looksLikeCompany } from "./company-names";

// Owner 2026-12-23: the grouping the builder pages would rest on. The names here are made up.
test("spellings of one company share a key", () => {
  const k = companyKey("ABC Development LLC");
  for (const v of ["ABC Development, LLC", "ABC DEVELOPMENT L.L.C.", "The ABC Development, Inc.", "abc development", "ABC Development LLC dba Northside Lofts"]) expect([v, companyKey(v)]).toEqual([v, k]);
  expect(companyKey("Smith & Jones Builders Co.")).toBe(companyKey("SMITH AND JONES BUILDERS"));
  expect(companySlug("ABC Development, LLC")).toBe("abc-development");
});

test("placeholders have no key, and a person's name is never a company", () => {
  for (const v of ["OWNER", "Owner Builder", "N/A", "TBD", "same as owner", "", null]) expect([v, companyKey(v)]).toEqual([v, ""]);
  for (const v of ["John A Smith", "SMITH, JOHN", "Maria Garcia"]) expect([v, looksLikeCompany(v)]).toEqual([v, false]);
  for (const v of ["Smith Construction", "Garcia Electric Inc", "Riverbend Properties LLC", "Tidewater Builders"]) expect([v, looksLikeCompany(v)]).toEqual([v, true]);
});

test("grouping adds the spellings up, shows the commonest one and sets people aside", () => {
  const { companies, setAside } = groupCompanies([
    { name: "ABC Development LLC", locality: "Raleigh", jobs: 4, recent: 3, latest: "2026-12-01" },
    { name: "ABC Development, LLC", locality: "Durham", jobs: 2, recent: 2, latest: "2026-12-10" },
    { name: "John A Smith", locality: "Raleigh", jobs: 5, recent: 5, latest: "2026-12-11" },
    { name: "Tidewater Builders", locality: "Norfolk", jobs: 1, recent: 0, latest: null },
  ]);
  expect(companies[0]).toEqual({ key: "ABC DEVELOPMENT", shown: "ABC Development LLC", jobs: 6, recent: 5, places: 2, spellings: 2, latest: "2026-12-10" });
  expect(companies.length).toBe(2);
  expect(setAside).toBe(5);
});

test("clerk tags, quotes and doubled names are cleaned, and a name the city cut short is caught", async () => {
  const { companyClean, looksCutOff } = await import("./company-names");
  expect(companyClean("OHT Construction LLC ***MAIN***")).toBe("OHT Construction LLC");
  expect(companyClean('"MODEL CONSTRUCTION LLC"')).toBe("MODEL CONSTRUCTION LLC");
  expect(companyClean("NORTHSIDE CITY DEVELOPMENT PAR, NORTHSIDE CITY DEVELOPMENT PARTNERS")).toBe("NORTHSIDE CITY DEVELOPMENT PARTNERS");
  expect(companyKey("OHT Construction LLC ***MAIN***")).toBe("OHT CONSTRUCTION");
  expect(looksCutOff("TRI-STAR CONSTRUCTION COR")).toBe(true);
  for (const v of ["Smith Construction", "ABC Builders Inc", "Harbor Group", "Acme Co", "Riverbend Partners"]) expect([v, looksCutOff(v)]).toEqual([v, false]);
});
