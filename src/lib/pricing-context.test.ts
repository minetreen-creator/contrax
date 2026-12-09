import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { pricingDue, pricingListContext, pricingRows, rememberListContext } from "./pricing-context";

const NOW = new Date("2026-12-09T20:00:00Z").getTime();
function mem() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}
const BIDS = [
  { title: "Closing tomorrow roof repair", location: "Norfolk, VA", due_date: "2026-12-10T19:00:00Z" },
  { title: "Richmond Highway BRT Project", location: "Fairfax, VA", due_date: "2026-12-21T19:00:00Z" },
  { title: "School gym renovation", location: "Chester, VA", due_date: "2026-12-30T19:00:00Z" },
  { title: "x", location: "", due_date: null },
];

test("rows with ten or more days left come first, and junk titles are dropped", () => {
  const rows = pricingRows(BIDS, NOW);
  expect(rows.map((r) => r.title)).toEqual(["Richmond Highway BRT Project", "School gym renovation", "Closing tomorrow roof repair"]);
  expect(rows[0].place).toBe("Fairfax, VA");
});

test("a list page is remembered and read back on pricing for six hours", () => {
  const s = mem();
  rememberListContext({ path: "/contracts-in/virginia/construction", name: "Virginia", label: "Construction", count: 278, bids: BIDS }, NOW, s);
  const c = pricingListContext(NOW + 60_000, s);
  expect(c?.name).toBe("Virginia");
  expect(c?.label).toBe("Construction");
  expect(c?.count).toBe(278);
  expect(c?.rows).toHaveLength(3);
  expect(c?.rows[0]).toEqual({ title: "Richmond Highway BRT Project", place: "Fairfax, VA", due: "2026-12-21T19:00:00Z" });
  expect(pricingListContext(NOW + 7 * 3600_000, s)).toBe(null);
});

test("nothing is kept for an empty list, another path, or a tampered record", () => {
  const s = mem();
  rememberListContext({ path: "/contracts-in/virginia/construction", name: "Virginia", label: "Construction", count: 0, bids: BIDS }, NOW, s);
  expect(pricingListContext(NOW, s)).toBe(null);
  rememberListContext({ path: "/somewhere/else", name: "Virginia", label: "Construction", count: 5, bids: BIDS }, NOW, s);
  expect(pricingListContext(NOW, s)).toBe(null);
  s.setItem("contrax.pricingList", JSON.stringify({ path: "https://evil.example/x", name: "V", label: "C", count: 9, rows: [], at: NOW }));
  expect(pricingListContext(NOW, s)).toBe(null);
  s.setItem("contrax.pricingList", "{not json");
  expect(pricingListContext(NOW, s)).toBe(null);
  expect(pricingListContext(NOW, null)).toBe(null);
});

test("the due date reads as a short day", () => {
  expect(pricingDue("2026-12-21T19:00:00Z")).toBe("Dec 21");
  expect(pricingDue(null)).toBe("");
});

test("the list page writes the context and pricing leads with the contractor offer", () => {
  expect(readFileSync("src/routes/contracts-in.$state_.$trade.tsx", "utf8")).toContain("rememberListContext({");
  const p = readFileSync("src/routes/pricing/index.tsx", "utf8");
  expect(p).toContain("pricingListContext()");
  expect(p).toContain("<PricingListBox");
  // Owner 2026-12-09 ("1,2"): the $19 contractor offer comes before the $199 supplier report.
  expect(p.indexOf("Never miss a bid in your trade again")).toBeLessThan(p.indexOf("The weekly supplier report: $199 a month"));
  expect(p.indexOf("Never miss a bid in your trade again")).toBeGreaterThan(-1);
});
