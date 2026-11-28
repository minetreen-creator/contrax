import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { serviceTradeMismatch } from "./trade-registry";

// Owner 2026-11-28 ("1,2"): the first yearly buyer landed on the Illinois security guard page.
const guard = { naicsCodes: ["561612"] } as Parameters<typeof serviceTradeMismatch>[1];

test("a patrol boat or car is not security guard work; real guard jobs still are", () => {
  expect(serviceTradeMismatch("class 4 inshore patrol vessels", guard)).toBe(true);
  expect(serviceTradeMismatch("police patrol vehicles upfit", guard)).toBe(true);
  expect(serviceTradeMismatch("armed & unarmed security services", guard)).toBe(false);
  expect(serviceTradeMismatch("security patrol services for parks", guard)).toBe(false);
});

test("the page says '1 is open', and its footer describes the site as it is today", () => {
  const page = readFileSync(new URL("./seo-landing.tsx", import.meta.url), "utf8");
  expect(page).toContain('{count === 1 ? "is" : "are"} open today');
  expect(page).not.toContain("set-aside intelligence for small federal contractors");
});
