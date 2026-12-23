import { expect, test } from "bun:test";

test("homepage counts: the live count shows when it is whole, the written one when the read failed or came back partial (owner 2026-12-23)", async () => {
  const m = await import("./private-samples");
  const written = { total: 27682, early: 3000, starting: 24682, named: 9000 };
  expect(m.shownCounts({ total: 28349, early: 3100, starting: 25249, named: 9500 }, written)).toEqual({ total: 28349, early: 3100, starting: 25249, named: 9500, live: true });
  expect(m.shownCounts(null, written)).toEqual({ ...written, live: false });
  expect(m.shownCounts({ total: 1200, early: 200, starting: 1000, named: 10 }, written).live).toBe(false);
  expect(m.shownCounts({ total: 28349, early: 1, starting: 2, named: 3 }, written).live).toBe(false);
});

test("the named stat counts contractor, owner or designer and its label says so (owner 2026-12-23)", async () => {
  const { readFileSync } = await import("node:fs");
  const m = await import("./private-samples");
  const q = readFileSync("src/lib/private-samples.server.ts", "utf8");
  expect(m.HOME_NAMED_LABEL).toBe("name the contractor, owner or architect");
  expect(q).toMatch(/contractor <> ''\) OR \(owner IS NOT NULL AND owner <> ''\) OR \(designer IS NOT NULL AND designer <> ''\)/);
});
