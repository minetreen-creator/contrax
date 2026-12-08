import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { bidIsServiceJob } from "./outreach";
import { bigNumber, closesIn, dueShort, BIG_NUMBER_NO_COUNT, BIG_NUMBER_REST, BIG_NUMBER_PRICE_NOTE, BIG_NUMBER_ROWS } from "./home-big-number";

test("the big number is the real count with commas, and nothing when the count is missing", () => {
  expect(bigNumber(12345)).toBe("12,345");
  expect(bigNumber(2940.7)).toBe("2,940");
  expect(bigNumber(0)).toBeNull();
  expect(bigNumber(42)).toBeNull();
  expect(bigNumber(undefined)).toBeNull();
  expect(bigNumber("abc")).toBeNull();
});

test("due dates read short, and a missing date prints nothing", () => {
  expect(dueShort("2026-12-09T21:00:00Z")).toBe("Due Dec 9");
  expect(dueShort(null)).toBe("");
  expect(dueShort("not a date")).toBe("");
});

test("the band sits above everything else on the homepage, with the page's one h1 and real rows", () => {
  const home = readFileSync(new URL("../routes/index.tsx", import.meta.url), "utf8");
  const band = home.indexOf("<HomeBigNumber ");
  expect(band).toBeGreaterThan(-1);
  expect(band).toBeLessThan(home.indexOf("<HomeSupplierHero "));
  expect(home.match(/<h1/g)?.length).toBe(1);
  expect(home).toContain('<h1 id="home-big-number-title"');
  // Rows come from the same real open bids as the rest of the page, never typed in.
  expect(home).toContain("sample.slice(0, BIG_NUMBER_ROWS)");
  expect(BIG_NUMBER_ROWS).toBe(3);
  expect(BIG_NUMBER_PRICE_NOTE).toBe("Starter is $19 a month.");
});

test("the search sits directly under the band and before the supplier report, without repeating the count or the examples", () => {
  const home = readFileSync(new URL("../routes/index.tsx", import.meta.url), "utf8");
  const band = home.indexOf("<HomeBigNumber ");
  const search = home.indexOf('heading="h2" underBand />');
  expect(search).toBeGreaterThan(band);
  expect(search).toBeLessThan(home.indexOf("<HomeSupplierHero "));
  expect(home).not.toContain("Everything below is for you");
  const finder = readFileSync(new URL("../components/HomeContractFinder.tsx", import.meta.url), "utf8");
  expect(finder).toContain('className={underBand ? "sr-only" :');
  expect(finder).toContain("!busy && !underBand && sample.length > 0");
});

test("the hidden search title under the band names the search, not the count again", () => {
  const finder = readFileSync(new URL("../components/HomeContractFinder.tsx", import.meta.url), "utf8");
  expect(finder).toContain("{underBand\n              ? c.searchTitle");
});

test("a job that is only the design phase is not shown as hands-on work", () => {
  expect(bidIsServiceJob("State Historical Building HVAC Replacement - Design")).toBe(false);
  expect(bidIsServiceJob("Chiller Replacement for Health Department-Norman Location")).toBe(true);
  expect(bidIsServiceJob("Design Center Roof Replacement")).toBe(true);
});

test("the sign-up line sits under the gold button, above the price, and gives no count", () => {
  const home = readFileSync(new URL("../routes/index.tsx", import.meta.url), "utf8");
  const lib = readFileSync(new URL("./home-big-number.ts", import.meta.url), "utf8");
  expect(lib).toContain('export const BIG_NUMBER_PROOF = "Bids from all 50 states, updated every weekday.";');
  expect(home.indexOf("{BIG_NUMBER_CTA}")).toBeLessThan(home.indexOf("{BIG_NUMBER_PROOF}"));
  expect(home.indexOf("{BIG_NUMBER_PROOF}")).toBeLessThan(home.indexOf("{BIG_NUMBER_PRICE_NOTE}"));
});

// Owner 2026-11-30: a countdown pill on the top cards, one search block, and three lanes under it.
test("the countdown reads in days and turns urgent with a week or less left", () => {
  const now = Date.parse("2026-11-30T06:00:00Z");
  expect(closesIn("2026-12-14T21:00:00Z", now)).toEqual({ label: "Closes in 14d", soon: false });
  expect(closesIn("2026-12-05T21:00:00Z", now)).toEqual({ label: "Closes in 5d", soon: true });
  expect(closesIn("2026-11-30T21:00:00Z", now)).toEqual({ label: "Closes today", soon: true });
  expect(closesIn("2026-11-29T21:00:00Z", now)).toBeNull();
  expect(closesIn(null, now)).toBeNull();
});

test("the band has no look-alike search bar, and the three lanes keep every section in the page", () => {
  const home = readFileSync(new URL("../routes/index.tsx", import.meta.url), "utf8");
  expect(home).not.toContain('"search_bar"');
  expect(home).not.toContain("Updated Hourly");
  for (const l of ["contractors", "suppliers"]) expect(home).toContain(`<div hidden={lane !== "${l}"}>`);
  // Owner 2026-12-08 ("get rid of post a private project"): that tab and its lane are gone.
  expect(home).not.toContain("Post a private project");
  expect(home).toContain('useState<HomeLane>("contractors")');
});

test("the headline says contracts, never jobs, and the contractor lane has its one offer", () => {
  expect(BIG_NUMBER_REST).toBe("government contracts open for bids.");
  expect(BIG_NUMBER_REST + BIG_NUMBER_NO_COUNT).not.toMatch(/\bjobs\b/i);
  const home = readFileSync(new URL("../routes/index.tsx", import.meta.url), "utf8");
  expect(home).toContain("<HomeContractorCard />");
  // Owner 2026-12-08: one short line for both plans.
  expect(home).toContain("Payments are non-refundable.");
  const finder = readFileSync(new URL("../components/HomeContractFinder.tsx", import.meta.url), "utf8");
  expect(finder).toContain("? c.searchTitle");
});
