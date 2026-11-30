import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { expandTrade, serviceTradeMismatch, termMatches } from "./trade-registry";

// Owner 2026-11-28 ("1,2"): the first yearly buyer landed on the Illinois security guard page.
const guard = { naicsCodes: ["561612"] } as Parameters<typeof serviceTradeMismatch>[1];

test("a patrol boat or car is not security guard work; real guard jobs still are", () => {
  expect(serviceTradeMismatch("class 4 inshore patrol vessels", guard)).toBe(true);
  expect(serviceTradeMismatch("police patrol vehicles upfit", guard)).toBe(true);
  expect(serviceTradeMismatch("armed & unarmed security services", guard)).toBe(false);
  expect(serviceTradeMismatch("security patrol services for parks", guard)).toBe(false);
});

test("the page says '1 is open', and its footer describes the site as it is today", () => {
  const page = readFileSync(new URL("./seo-landing.tsx", import.meta.url), "utf8");
  expect(page).toContain('{count === 1 ? "is" : "are"} open today');
  expect(page).not.toContain("set-aside intelligence for small federal contractors");
});

// Owner 2026-11-28: "we need more security guard jobs nationwide, we need to find way more".
test("guard jobs named by who they are for, roving, staffing or site are guard work", () => {
  const terms = expandTrade("security guard").terms;
  for (const t of [
    "security services for silas bronson & branch libraries",
    "car park facility roving security services",
    "temporary security staffing",
    "as-needed emergency board up, temporary fencing, and site security services",
    "alarm system monitoring, maintenance & guard service",
  ]) {
    expect(terms.some((x) => termMatches(t, x))).toBe(true);
    expect(serviceTradeMismatch(t, guard)).toBe(false);
  }
  expect(terms).not.toContain("security services");
});

// Owner 2026-11-30: patrol, watchman, crossing guard and fire watch work is guard work.
test("patrol service, watchman, crossing guard and fire watch titles are guard work", () => {
  const terms = expandTrade("security guard").terms;
  for (const t of [
    "night patrol services for park district facilities",
    "watchman services at the maintenance yard",
    "school crossing guard services",
    "fire watch services for city hall",
  ]) {
    expect(terms.some((x) => termMatches(t, x))).toBe(true);
    expect(serviceTradeMismatch(t, guard)).toBe(false);
  }
  for (const t of [
    "roving patrol of district parking lots",
    "mobile patrol and alarm response",
    "access control officers for county buildings",
    "rail station security staffing",
    "protective services for transit facilities",
  ]) {
    expect(terms.some((x) => termMatches(t, x))).toBe(true);
    expect(serviceTradeMismatch(t, guard)).toBe(false);
  }
  for (const t of ["child protective services case review", "pump station security upgrades", "security guard tour software", "fire alarm installation and station security"]) {
    expect(serviceTradeMismatch(t, guard)).toBe(true);
  }
  expect(serviceTradeMismatch("railroad crossing guard arms replacement", guard)).toBe(true);
  expect(serviceTradeMismatch("freeway service patrol beat 14", guard)).toBe(true);
});

test("computer security and things called guards are not guard work", () => {
  for (const t of [
    "city rfp - cyber security services for the city",
    "pci compliance and information security services",
    "w.w. samuell hs replacement 95% cd - wall & corner guards",
    "vehicle gate security guard booths replacement, iad",
    "freeway service patrol beat 14",
    "metal beam guard fence repair",
  ]) expect(serviceTradeMismatch(t, guard)).toBe(true);
  for (const t of ["security guard services", "crossing guard services", "unarmed security guards at sarasota national cemetery", "airport screening and security guard services"]) {
    expect(serviceTradeMismatch(t, guard)).toBe(false);
  }
});
