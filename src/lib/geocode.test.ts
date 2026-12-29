import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { addressParts, censusAnswer, censusLine, myMapLine } from "./geocode";

test("a stored address splits into the parts the lookup wants (2026-12-28, subscriber map)", () => {
  expect(addressParts("1634 I St NW, Washington, DC 20006")).toEqual({ street: "1634 I St NW", city: "Washington", state: "DC", zip: "20006" });
  expect(addressParts("400 Technology Sq, Suite 2, Cambridge, MA")).toEqual({ street: "400 Technology Sq Suite 2", city: "Cambridge", state: "MA", zip: "" });
  expect(addressParts("Corner of Main and 1st, Fargo, ND")).toBeNull();
  expect(addressParts("12 Main St")).toBeNull();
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
