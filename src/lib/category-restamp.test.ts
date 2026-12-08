import { expect, test } from "bun:test";
import { OWN_CATEGORIES, restampMove } from "./category-restamp";

test("a federal part filed as Security on its boilerplate moves to Other", () => {
  expect(restampMove("Security", "59--CIRCUIT CARD ASSEMB", "Requires a facility security clearance.")).toBe("Other");
});
test("a roof job in Other moves to Construction; a guard contract stays put", () => {
  expect(restampMove("Other", "4001 N. Liberty Street Roof Replacement", "")).toBe("Construction");
  expect(restampMove("Security", "Unarmed Guard Services for City Hall", "")).toBeNull();
});
test("a source's own label is never replaced", () => {
  expect(OWN_CATEGORIES.has("Commodity")).toBe(false);
  expect(restampMove("Commodity", "Roof Replacement", "")).toBeNull();
  expect(restampMove("Personal Services", "Unarmed Guard Services", "")).toBeNull();
  expect(restampMove(null, "Roof Replacement", "")).toBeNull();
});

test("a bid is filed by the same rule when it arrives, so a sync cannot put it back (owner 2026-12-08)", async () => {
  const { filedCategory, restampMove } = await import("./category-restamp");
  // A reader's own "Other" on a road job, and "Janitorial" on a bank's custody contract.
  expect(filedCategory("Other", "Black Horse Tavern Road Watermain Replacement", "")).toBe("Construction");
  expect(filedCategory("Janitorial", "Securities Safekeeping & Custodial Services", "")).not.toBe("Janitorial");
  // What arrives filed is never moved again by the re-filing job.
  for (const [c, t] of [["Other", "Black Horse Tavern Road Watermain Replacement"], ["Janitorial", "Citywide Custodial Services"], ["Construction", "2027 On-Call Professional Engineering"]] as const) {
    expect(restampMove(filedCategory(c, t, ""), t, "")).toBeNull();
  }
  // A source's own label, and a missing one, are left as they came.
  expect(filedCategory("Commodity", "Road salt", "")).toBe("Commodity");
  expect(filedCategory(null, "Road salt", "")).toBeNull();
});
