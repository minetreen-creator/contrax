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
  expect(finderSplit(c)).toBe("1 direct: the filing names the work. 2 possible: the kind of project usually includes it.");
});
test("the headline says how many of how many, and a weak market is said plainly", () => {
  expect(finderHeadline(base({ total: 140 }))).toBe("140 of the 499 projects on the Raleigh list may fit Plumbing");
  expect(finderThinLine(base({ total: 140 }))).toBe("");
  expect(finderThinLine(base({ total: FINDER_THIN - 1 }))).toContain("Only 9 projects fit");
  expect(finderHeadline(base({ total: 0 }))).toContain("No projects");
  expect(finderThinLine(base({ total: 0 }))).toContain("honest answer");
});
test("the answer carries no address, name or number, the cards come from the counted rows, and each step is counted", () => {
  const data = readFileSync("src/lib/trade-finder-data.ts", "utf8");
  expect(data).not.toMatch(/\baddress\b|\bowner\b|phone|designer/);
  expect(data).not.toMatch(/AS contractor\b/);
  expect(data).toContain("tradeFit(data.trade, String(r.title ?? \"\"))");
  expect(data).toContain("marketCard(r)");
  const ui = readFileSync("src/components/TradeFinder.tsx", "utf8");
  expect(ui).toContain("`show|${where}|${slug}|${trade}`");
  expect(ui).toContain("`result|${where}|${slug}|${trade}|${out.total}`");
  expect(ui).toContain("market={res.market} trade={res.trade}");
  expect(ui).toContain("MARKET_LOCKED");
  expect(ui).not.toMatch(/\bfree\b/i);
});
