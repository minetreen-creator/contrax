import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { HOME_V2_DESK_NOTE, HOME_V2_LIVE, HOME_V2_REGISTER_FREE, homeV2Due, homeV2Featured, homeV2Preview } from "./home-v2";

const bid = (id: number, due: string | null, title = `Job ${id}`) => ({ id, title, agency: null, location: "Sample Town, VA", due_date: due, set_aside: null, source_url: null, created_at: null, trade: "Construction" });
const NOW = Date.UTC(2026, 11, 10, 15, 0);

describe("simplified homepage", () => {
  test("is live (owner 2026-12-10: make it live)", () => {
    expect(HOME_V2_LIVE).toBe(true);
  });
  test("only the owner's preview address turns the preview on", () => {
    expect(homeV2Preview("?preview=v2")).toBe(true);
    expect(homeV2Preview("?source=fb&preview=v2")).toBe(true);
    expect(homeV2Preview("")).toBe(false);
    expect(homeV2Preview("?preview=1")).toBe(false);
  });
  test("features the first bid closing ten or more days out", () => {
    const f = homeV2Featured([bid(1, "2026-12-14T17:00:00Z"), bid(2, "2026-12-22T17:00:00Z"), bid(3, "2027-01-26T14:00:00Z")], NOW);
    expect(f?.id).toBe(2);
    expect(f?.due).toBe("DEC 22");
    expect(f?.place).toBe("Sample Town, VA");
  });
  test("falls back to the first dated bid, and to nothing when the sample is empty", () => {
    expect(homeV2Featured([bid(1, null), bid(2, "2026-12-14T17:00:00Z")], NOW)?.id).toBe(2);
    expect(homeV2Featured([], NOW)).toBeNull();
    expect(homeV2Featured([bid(1, null)], NOW)).toBeNull();
  });
  test("an unreadable date prints nothing", () => {
    expect(homeV2Due(null)).toBe("");
    expect(homeV2Due("not a date")).toBe("");
  });
  test("the page keeps the old homepage unless the switch or the preview is on, and never says cancel anytime", () => {
    const home = readFileSync(new URL("../routes/index.tsx", import.meta.url), "utf8");
    expect(home).toContain("HOME_V2_LIVE || previewV2");
    const v2 = readFileSync(new URL("../components/HomeV2.tsx", import.meta.url), "utf8");
    expect(v2).not.toMatch(/cancel (monthly )?anytime/i);
    expect(v2).toContain("BID_PREP_FOUNDER_NOTE");
    expect(v2).toContain("NOT_A_JOB_BOARD");
    // The supplier tile names only what the report holds: winners are federal only, so it does not say "who won".
    expect(v2).not.toMatch(/who won/i);
    expect(v2).toContain("SUPPLIER_PRICE");
    // The $99 card links its own page, shows the product's price and says registering is free.
    expect(v2).toContain("href={`${REGISTER_PATH}?source=home`}");
    expect(v2).toContain("{REGISTER_PRICE} one time");
    expect(v2).toContain("HOME_V2_REGISTER_FREE");
    // The Bid Desk card links its own page and shows the product's price.
    expect(v2).toContain("href={`${BID_DESK_PATH}?source=home`}");
    expect(v2).toContain("{BID_DESK_PRICE} a month");
    // The cards state their limits (2026-12-13): what a Bid Desk month covers, and the $99 turnaround.
    expect(HOME_V2_DESK_NOTE).toContain("One state or local bid prepared each month");
    expect(HOME_V2_DESK_NOTE).toContain("federal bids from $495");
    expect(HOME_V2_REGISTER_FREE).toContain("within 3 business days");
  });
});
