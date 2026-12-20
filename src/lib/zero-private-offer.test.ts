import { expect, test } from "bun:test";
import { zeroPrivateOffer } from "./zero-results";
import { PRIVATE_DC_COUNT, PRIVATE_MD_COUNT, PRIVATE_NEW_STATES_COUNT, PRIVATE_NEW_STATES_EARLY, PRIVATE_TOTAL_COUNT } from "./private-list-sample";

test("a building-trade search with nothing open in DC, Maryland or Virginia names the private list with the page's own count", () => {
  expect(zeroPrivateOffer("DC", "Millwork")?.head).toBe(`Private jobs in Washington, DC: ${PRIVATE_DC_COUNT} on the list`);
  expect(zeroPrivateOffer("md", "drywall")?.head).toContain(String(PRIVATE_MD_COUNT));
  const va = zeroPrivateOffer("VA", "electrical")!;
  expect(va.head).toContain((PRIVATE_TOTAL_COUNT - PRIVATE_DC_COUNT - PRIVATE_MD_COUNT - PRIVATE_NEW_STATES_COUNT - PRIVATE_NEW_STATES_EARLY).toLocaleString("en-US"));
  expect(va.body).toContain("$99 a month");
  expect(va.body).not.toMatch(/free|cancel anytime/i);
});

test("no line for other states or for trades that are not building work", () => {
  expect(zeroPrivateOffer("NC", "Millwork")).toBeNull();
  expect(zeroPrivateOffer("", "Millwork")).toBeNull();
  expect(zeroPrivateOffer("DC", "janitorial")).toBeNull();
  expect(zeroPrivateOffer("DC", "security guard")).toBeNull();
});
