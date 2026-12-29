import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { addressParts, censusAnswer, censusLine, myMapLine } from "./geocode";

test("a stored address splits into the parts the lookup wants (2026-12-28, subscriber map)", () => {
  expect(addressParts("1634 I St NW, Washington, DC 20006")).toEqual({ street: "1634 I St NW", city: "Washington", state: "DC", zip: "20006" });
  expect(addressParts("400 Technology Sq, Suite 2, Cambridge, MA")).toEqual({ street: "400 Technology Sq Suite 2", city: "Cambridge", state: "MA", zip: "" });
  expect(addressParts("Corner of Main and 1st, Fargo, ND")).toBeNull();
  expect(addressParts("12 Main St")).toBeNull();
  // Feeds that store only the street: the record's place supplies the city and state.
  expect(addressParts("609 W YORK ST, 19133", "Philadelphia, PA")).toEqual({ street: "609 W YORK ST", city: "Philadelphia", state: "PA", zip: "19133" });
  expect(addressParts("421 E CITY HALL AVENUE", "Norfolk, VA")).toEqual({ street: "421 E CITY HALL AVENUE", city: "Norfolk", state: "VA", zip: "" });
  expect(addressParts("220 EAST 73 STREET, Manhattan", "New York City, NY")).toEqual({ street: "220 EAST 73 STREET", city: "New York", state: "NY", zip: "" });
  expect(addressParts("65 CLERMONT AVENUE, Brooklyn", "New York City, NY")).toEqual({ street: "65 CLERMONT AVENUE", city: "Brooklyn", state: "NY", zip: "" });
  expect(addressParts("11118 MEDICAL CENTER DR, ROCKVILLE, 20850", "Montgomery County, MD")).toEqual({ street: "11118 MEDICAL CENTER DR", city: "ROCKVILLE", state: "MD", zip: "20850" });
  expect(addressParts("15757 SW 277 ST, MIAMI", "Miami-Dade County, FL")).toEqual({ street: "15757 SW 277 ST", city: "MIAMI", state: "FL", zip: "" });
  expect(addressParts("5 Some Rd", "Knox County, TN")).toBeNull();
  expect(addressParts("0 EXMORE ST, CHARLOTTE, NC 00000")?.zip).toBe("");
  expect(censusLine(7, addressParts('9 "A" St, Denver, CO')!)).toBe('7,"9 A St","Denver",CO,');
});

test("the lookup's answer gives a point for a match and nothing for a miss", () => {
  const m = censusAnswer('"0","1634 I ST NW, WASHINGTON, DC, 20006","Match","Exact","1634 I ST NW, WASHINGTON, DC, 20006","-77.038681791004,38.901287292694","76225813","L"\n"1","4551 33 St N, Fargo, ND, ","No_Match"\n"2","x","Tie"');
  expect(m.get(0)).toEqual({ lat: 38.901287292694, lon: -77.038681791004 });
  expect(m.get(1)).toBeNull();
  expect(m.get(2)).toBeNull();
  expect(myMapLine(8, 10)).toBe("8 of the 10 projects on your list have a pin. The rest have an address the map service could not place yet; they are all in your spreadsheet.");
});

test("exact points never reach a public page: the public map and page data never select them", () => {
  for (const f of ["src/lib/area-map-data.ts", "src/lib/project-pages-data.ts", "src/lib/market-preview-data.ts", "src/lib/trade-finder-data.ts"]) {
    const s = readFileSync(f, "utf8");
    expect(/\b(lat|lon)\b\s*(,|FROM|AS)/i.test(s.replace(/s\.lat|s\.lon|c\.lat|c\.lon/g, "")) && /private_leads[\s\S]{0,400}\b(lat|lon)\b/.test(s)).toBe(false);
  }
});
