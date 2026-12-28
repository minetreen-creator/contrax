import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { FINDER_THIN, finderCounts, finderHeadline, finderSplit, finderThinLine, type FinderResult } from "./trade-finder";

const rows = [
  { title: "Replace sewer lateral", recent: true, hasContractor: true },
  { title: "Tenant improvement for new restaurant", recent: false, hasContractor: true },
  { title: "New commercial building", recent: true, hasContractor: false },
  { title: "Install sign", recent: true, hasContractor: true },
];
const base = (o: Partial<FinderResult>): FinderResult => ({ total: 0, direct: 0, possible: 0, month: 0, contractor: 0, market: "Raleigh", trade: "plumbing", tradeName: "Plumbing", listed: 499, cards: [], ...o });

test("every counted project passed the trade rules, and direct and possible matches are kept apart", () => {
  const c = finderCounts(rows, "plumbing");
  expect(c).toEqual({ total: 3, direct: 1, possible: 2, month: 2, contractor: 2 });
  expect(c.direct + c.possible).toBe(c.total);
  expect(finderCounts(rows, "not-a-trade").total).toBe(0);
});
test("the headline counts direct matches only, possible ones are a separate sentence, and a weak market is said plainly", () => {
  const r = base({ total: 356, direct: 32, possible: 324 });
  expect(finderHeadline(r)).toBe("32 projects on the Raleigh list name Plumbing work in the filing");
  expect(finderSplit(r)).toBe("Another 324 are the kind of project that usually includes it, such as a new building, a build-out, a restaurant or medical space. 499 projects are on the Raleigh list in all.");
  expect(finderHeadline(base({ total: 40, direct: 0, possible: 40 }))).toBe("No Raleigh filing names Plumbing work by name right now");
  expect(finderThinLine(base({ total: 140 }))).toBe("");
  expect(finderThinLine(base({ total: FINDER_THIN - 1 }))).toContain("Only 9 projects fit");
  expect(finderHeadline(base({ total: 0 }))).toContain("No projects");
  expect(finderThinLine(base({ total: 0 }))).toContain("honest answer");
});
test("the answer carries no address, name or number, the cards come from the counted rows, and each step is counted", () => {
  const data = readFileSync("src/lib/trade-finder-data.ts", "utf8");
  // Names are read only to count whether one exists (has_name); none is ever selected for output, and no place or number is read at all.
  expect(data).not.toMatch(/\baddress\b|phone/);
  expect(data).not.toMatch(/AS (contractor|owner|designer)\b/);
  // A record dated in the future is left out (seen live: a Cary record dated January 7, 2027).
  expect(data).toContain("<= CURRENT_DATE + 1");
  expect(data).toContain("tradeFit(data.trade, String(r.title ?? \"\"))");
  expect(data).toContain("marketCard(r)");
  const ui = readFileSync("src/components/TradeFinder.tsx", "utf8");
  expect(ui).toContain("`show|${where}|${slug}|${trade}`");
  expect(ui).toContain("`result|${where}|${slug}|${trade}|${out.total}`");
  expect(ui).toContain("market={res.market} trade={res.trade}");
  expect(ui).toContain("MARKET_LOCKED");
  expect(ui).not.toMatch(/\bfree\b/i);
});
