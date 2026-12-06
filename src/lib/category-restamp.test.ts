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
