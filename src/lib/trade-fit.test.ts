import { expect, test } from "bun:test";
import { tradeFit, tradeFitLine, tradeFitOrder } from "./trade-fit";
import { listCsv, listEmail, LIST_CSV_HEAD, type ListRow } from "./private-delivery";

const row: ListRow = { locality: "Raleigh", title: "Tenant improvement for new restaurant", address: "1 Main St", value: "250000", sqft: null, status: "In review", applied: "2026-12-01", issued: null, owner: null, contractor: "ABC Builders Inc", phone: null };

test("a filing that names the trade's work says which word it found", () => {
  expect(tradeFit("plumbing", "Replace sewer lateral")).toEqual({ level: "named", why: 'the filing names "sewer"' });
});
test("a kind of project that usually includes the trade is 'likely', with the reason", () => {
  const f = tradeFit("plumbing", row.title);
  expect(f?.level).toBe("likely");
  expect(f?.why).toContain("kitchens usually need gas, grease and drain work");
  expect(tradeFitLine("plumbing", row.title).startsWith("Why it may fit Plumbing: ")).toBe(true);
});
test("no fit means no line, and no trade means no line", () => {
  expect(tradeFitLine("roofing", "Install sign")).toBe("");
  expect(tradeFitLine("", row.title)).toBe("");
  expect(tradeFitLine("roofing", row.title)).toBe("");
});
test("the wording never promises work", () => {
  for (const t of ["electrical", "plumbing", "hvac", "roofing", "concrete", "framing", "painting", "sitework", "supplier", "cleaning"]) {
    for (const title of ["New commercial building", "Interior renovation", "Medical clinic", "Hotel", "Car wash", "Restaurant"]) {
      expect(tradeFitLine(t, title)).not.toMatch(/guarantee|will need|free\b/i);
    }
  }
});
test("named fits come first, then likely fits, then the rest", () => {
  const rows = [{ title: "Install sign" }, { title: "New restaurant" }, { title: "Sprinkler system" }];
  const o = tradeFitOrder(rows, "plumbing");
  expect(o.rows.map((r) => r.title)).toEqual(["Sprinkler system", "New restaurant", "Install sign"]);
  expect([o.named, o.likely]).toEqual([1, 1]);
});
test("the list email and the sheet carry the reason only when a trade was picked", () => {
  const base = { first: true, planName: "Single Market", markets: "Raleigh", rows: [row], shown: 40, builders: [] };
  expect(listEmail({ ...base, trade: "Plumbing", tradeId: "plumbing", tradeMatched: 0, tradeLikely: 1 }).text).toContain("Why it may fit Plumbing: food service space");
  expect(listEmail(base).text).not.toContain("Why it may fit");
  expect(listCsv([row]).split("\r\n")[0]).toBe(LIST_CSV_HEAD);
  expect(listCsv([row], "plumbing").split("\r\n")[0]).toBe(`${LIST_CSV_HEAD},why it may fit your trade`);
  expect(listCsv([row], "plumbing").split("\r\n")[1]).toContain("food service space");
});
