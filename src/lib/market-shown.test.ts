import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { marketLeadLine, shownAddress, marketFitLine, marketShownHeading, shownName, SHOWN_NOT_NAMED, MARKET_SHOWN_MIN_AGE_DAYS, MARKET_SHOWN_NOTE } from "./market-pages";

test("an open record shows a name only when it reads as a company", () => {
  expect(shownName("Acme Builders LLC")).toBe("Acme Builders LLC");
  expect(shownName("First Baptist Church")).toBe("First Baptist Church");
  expect(shownName("John Smith")).toBe(SHOWN_NOT_NAMED);
  expect(shownName("")).toBe(SHOWN_NOT_NAMED);
  expect(shownName(null)).toBe(SHOWN_NOT_NAMED);
});

test("open records are a few weeks old, carry no phone or title, and leave New Jersey out", () => {
  const data = readFileSync("src/lib/market-pages-data.ts", "utf8");
  const q = data.slice(data.indexOf("Two full records"), data.indexOf("LIMIT 40`) as (LiveSampleRow & { kind"));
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

test("lead-time lines speak of the record, need enough projects, and skip short gaps", () => {
  const tx = marketLeadLine("Houston", { permitDays: 12, permitN: 400, startDays: 58.4, startN: 700 });
  expect(tx).toContain("about 58 days before work is scheduled to start");
  expect(tx).not.toContain("before it is issued");
  const la = marketLeadLine("Los Angeles", { permitDays: 127, permitN: 838, startDays: 0, startN: 0 });
  expect(la).toContain("filed about 127 days before it is issued");
  expect(la).toContain("shows it when it is filed");
  expect(marketLeadLine("Kansas City", { permitDays: 4, permitN: 265, startDays: 0, startN: 0 })).toBe("");
  expect(marketLeadLine("Boise", { permitDays: 90, permitN: 12, startDays: 0, startN: 0 })).toBe("");
  expect(marketLeadLine("Raleigh", undefined)).toBe("");
  for (const line of [tx, la]) expect(line.toLowerCase()).not.toContain("contrax showed");
});

test("an open record tidies the address and a trailing comma on a name", () => {
  expect(shownAddress("2200 GATEWAY CENTRE BLVD 201, 275609122")).toBe("2200 GATEWAY CENTRE BLVD 201, 27560");
  expect(shownAddress("92 W MILLER ST")).toBe("92 W MILLER ST");
  expect(shownName("MCKENNA CONSTRUCTION COMPANY,")).toBe("MCKENNA CONSTRUCTION COMPANY");
  expect(shownName("Acme Builders Inc.")).toBe("Acme Builders Inc.");
});

test("a market whose records name no company still shows two open records, with the plain not-named line", () => {
  const data = readFileSync("src/lib/market-pages-data.ts", "utf8");
  expect(data).toContain("for (const needName of named ? [true, false] : [false])");
  expect(data).toContain("if (needName && owner === SHOWN_NOT_NAMED && contractor === SHOWN_NOT_NAMED) continue;");
  expect(data).toContain("if (shown.some((x) => x.address === address)) continue;");
});
