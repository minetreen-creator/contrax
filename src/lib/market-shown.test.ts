import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { marketFitLine, marketShownHeading, shownName, SHOWN_NOT_NAMED, MARKET_SHOWN_MIN_AGE_DAYS, MARKET_SHOWN_NOTE } from "./market-pages";

test("an open record shows a name only when it reads as a company", () => {
  expect(shownName("Acme Builders LLC")).toBe("Acme Builders LLC");
  expect(shownName("First Baptist Church")).toBe("First Baptist Church");
  expect(shownName("John Smith")).toBe(SHOWN_NOT_NAMED);
  expect(shownName("")).toBe(SHOWN_NOT_NAMED);
  expect(shownName(null)).toBe(SHOWN_NOT_NAMED);
});

test("open records are a few weeks old, carry no phone or title, and leave New Jersey out", () => {
  const data = readFileSync("src/lib/market-pages-data.ts", "utf8");
  const q = data.slice(data.indexOf("Two full records"), data.indexOf("LIMIT 12"));
  expect(MARKET_SHOWN_MIN_AGE_DAYS).toBeGreaterThanOrEqual(21);
  expect(q).toContain("CURRENT_DATE - ${MARKET_SHOWN_MIN_AGE_DAYS}");
  expect(q).toContain("source <> 'nj_dca_permits'");
  expect(q).not.toContain("contractor_phone");
  const push = data.slice(data.indexOf("shown.push("), data.indexOf("if (shown.length >= MARKET_SHOWN_COUNT)"));
  expect(push).not.toContain("r.title");
  expect(push).not.toContain("phone");
  expect(marketShownHeading("Raleigh", 2)).toContain("Two full records");
  expect(MARKET_SHOWN_NOTE.toLowerCase()).not.toContain("free");
});

test("each market says plainly what its list is good for", () => {
  const base = { early: 0, filed: 0, designer: 0 };
  expect(marketFitLine("Raleigh", { ...base, total: 499, filed: 499, contractor: 270, owner: 0, month: 88 })).toContain("suits trades looking for a builder to call");
  const tx = marketFitLine("Houston", { ...base, total: 1000, early: 600, contractor: 20, owner: 500, designer: 400, month: 300 });
  expect(tx).toContain("before a builder is picked");
  expect(tx).toContain("early plans and rezonings");
  expect(marketFitLine("Detroit", { ...base, total: 120, contractor: 0, owner: 0, month: 4 })).toContain("thin market right now");
  expect(marketFitLine("Detroit", { ...base, total: 120, contractor: 0, owner: 0, month: 4 })).toContain("name almost no companies");
  expect(marketFitLine("Virginia", { ...base, total: 1111, contractor: 79, owner: 442, month: 244 })).toContain("before a builder is picked");
  expect(marketFitLine("Raleigh", { ...base, total: 0, contractor: 0, owner: 0, month: 0 })).toBe("");
});
