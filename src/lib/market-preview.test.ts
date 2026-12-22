import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { freshnessLine, marketBreakdowns } from "./market-preview";

test("the market picker adds a market's sources together and the freshness line counts record dates, not first reads (owner 2026-12-21)", () => {
  const d = marketBreakdowns([
    { source: "raleigh_permits", total: 100, early: 0, week: 10, named: 60 },
    { source: "durham_nc_permits", total: 50, early: 0, week: 5, named: 0 },
    { source: "charlotte_nc_plans", total: 300, early: 300, week: 7, named: 0 },
    { source: "not_a_market_source", total: 999, early: 9, week: 99, named: 9 },
  ]);
  const raleigh = d.markets.find((m) => m.market === "Raleigh");
  expect(raleigh).toMatchObject({ total: 150, week: 15, named: 60, early: 0 });
  expect(d.markets.find((m) => m.market === "Charlotte")?.early).toBe(300);
  expect(d.markets.length).toBe(2);
  expect(d.week).toBe(22);
  expect(freshnessLine(d)).toBe("22 projects filed in the last 7 days across 2 markets");
  expect(freshnessLine(null)).toBe("");
  const q = readFileSync("src/lib/market-preview-data.ts", "utf8");
  expect(q).toContain("COALESCE(applied_at, issued_at) >= CURRENT_DATE - 7");
  expect(q).not.toContain("first_seen");
  expect(q).not.toMatch(/address|phone/);
});
