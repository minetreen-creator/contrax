import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { HOME_PRIVATE_CREDITS, HOME_PRIVATE_LIVE, showHomePrivate } from "./home-private";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("the private homepage is live, and the earlier homepages stay reachable by preview address", () => {
  expect(HOME_PRIVATE_LIVE).toBe(true);
  expect(showHomePrivate(true, false, false)).toBe(true);
  expect(showHomePrivate(true, true, false)).toBe(false);
  expect(showHomePrivate(true, false, true)).toBe(false);
  expect(showHomePrivate(false, false, false)).toBe(false);
  expect(read("../routes/index.tsx")).toContain("{showHomePrivate(HOME_PRIVATE_LIVE, previewV2, previewV3) ? (");
});

test("it keeps the footage and photograph and says nothing about government bids (owner 2026-12-20)", () => {
  const page = read("../components/HomePrivate.tsx");
  for (const media of ["HOME_V3_VIDEO.poster", "HOME_V3_WORK_VIDEO", "HOME_V3_PHOTOS.street.src"]) expect(page).toContain(media);
  expect(page + read("./home-private.ts").replace(/\/\*\*[\s\S]*?\*\//, "")).not.toMatch(/open for bids|\/radar|\/bid\/|Starter|cancel anytime|\bfree\b/i);
  expect(HOME_PRIVATE_CREDITS).toContain("not Contrax customers");
});

import { PRIVATE_REGIONS, privateSampleSpread } from "./private-list-sample";

test("the homepage sample is spread across regions, not one area (2026-12-20)", () => {
  const six = privateSampleSpread(6, 1);
  expect(six.length).toBe(6);
  expect(new Set(six.map((p) => p.region)).size).toBe(Math.min(6, PRIVATE_REGIONS.length));
  expect(read("../components/HomePrivate.tsx")).toContain("privateSampleSpread(6, 1)");
});
