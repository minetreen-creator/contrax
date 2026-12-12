import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { listUnlockButton, listUnlockText } from "./list-unlock-bar";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("the bar on a trade-and-state list", () => {
  test("names the list on the page with its own count", () => {
    expect(listUnlockText(272, "Virginia construction")).toBe("Open the documents for all 272 Virginia construction bids");
    expect(listUnlockText(1204, "Texas janitorial")).toBe("Open the documents for all 1,204 Texas janitorial bids");
    expect(listUnlockText(1, "Wyoming security")).toBe("Open the documents for the 1 Wyoming security bid");
  });
  test("the button names the action and keeps the price monthly", () => {
    expect(listUnlockButton(274, 19)).toBe("Open all 274 bids: $19 a month");
    expect(listUnlockButton(1, 19)).toBe("Open this bid: $19 a month");
    expect(listUnlockButton(0, 19)).toBeNull();
    expect(read("./seo-landing.tsx")).toContain("button={listUnlockButton(props.unlockBar?.count, STARTER_FIRST_MONTH_PRICE)}");
  });
  test("says nothing for an empty list or a missing name", () => {
    expect(listUnlockText(0, "Virginia construction")).toBeNull();
    expect(listUnlockText(null, "Virginia construction")).toBeNull();
    expect(listUnlockText(12, "")).toBeNull();
  });
  test("the list page passes its count, and the bar shows early there without covering the first screen at once", () => {
    expect(read("../routes/contracts-in.$state_.$trade.tsx")).toContain("unlockBar={data.count > 0 ? { count: data.count, what: `${name} ${label.toLowerCase()}` } : null}");
    const bar = read("../components/StickyOfferBar.tsx");
    expect(bar).toContain("LIST_BAR_SCROLL_PX");
    expect(bar).toContain("LIST_BAR_DELAY_MS");
    expect(bar).not.toMatch(/cancel anytime/i);
  });
});
