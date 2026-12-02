import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { nextReturnVisits, parseReturnVisits, RETURN_VISIT_GAP_MS, RETURN_VISIT_SHOW_AT, returnVisitKey, returnVisitLine } from "./return-visit";

describe("the line for a visitor who keeps coming back to a list (owner 2026-12-01)", () => {
  test("a reload is the same visit; coming back later is a new one", () => {
    const t = 1_800_000_000_000;
    const first = nextReturnVisits(null, t);
    expect(first).toEqual({ n: 1, at: t });
    expect(nextReturnVisits(first, t + 30_000)).toEqual(first);
    const second = nextReturnVisits(first, t + RETURN_VISIT_GAP_MS);
    expect(second.n).toBe(2);
    expect(nextReturnVisits(second, t + 3 * RETURN_VISIT_GAP_MS).n).toBe(RETURN_VISIT_SHOW_AT);
  });
  test("bad or missing storage starts over, and each list counts on its own", () => {
    expect(parseReturnVisits("not json")).toBe(null);
    expect(parseReturnVisits(null)).toBe(null);
    expect(nextReturnVisits({ n: Number.NaN, at: 1 }, 5)).toEqual({ n: 1, at: 5 });
    expect(returnVisitKey("/contracts-in/north-carolina/janitorial?x=1")).toBe("contrax_list_visits:/contracts-in/north-carolina/janitorial");
  });
  test("it says the price and what it opens, and sits above the list", () => {
    expect(returnVisitLine(19)).toBe("$19 a month opens every official notice on this list, and emails you each new one at 6 AM.");
    const page = readFileSync("src/routes/contracts-in.$state_.$trade.tsx", "utf8");
    expect(page.indexOf("<ReturnVisitLine")).toBeLessThan(page.indexOf("<RegionTradeView"));
    expect(page.indexOf("<ReturnVisitLine")).toBeGreaterThan(0);
  });
});
