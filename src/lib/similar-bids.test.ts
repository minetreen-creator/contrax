import { describe, expect, test } from "bun:test";
import { similarNaicsPrefixes, similarRadarHref } from "./similar-bids";

describe("similar bids", () => {
  test("tries the exact NAICS, then its industry group", () => {
    expect(similarNaicsPrefixes("561720")).toEqual(["561720", "5617"]);
    expect(similarNaicsPrefixes(" 238220 ")).toEqual(["238220", "2382"]);
  });
  test("no usable code means no similar search", () => {
    expect(similarNaicsPrefixes(null)).toEqual([]);
    expect(similarNaicsPrefixes("5617")).toEqual([]);
    expect(similarNaicsPrefixes("abc123")).toEqual([]);
    expect(similarRadarHref(null, "VA")).toBe(null);
  });
  test("Radar link carries the code and state", () => {
    expect(similarRadarHref("561720", "VA")).toBe("/radar?trade=561720&state=VA");
    expect(similarRadarHref("561720", null)).toBe("/radar?trade=561720");
  });
});

test("a page's own job listed again by another board is not a similar bid (owner 2026-12-08)", async () => {
  const { isSameJob } = await import("./similar-bids");
  const page = { title: "Roof Replacement - Hampton Regional Medical Center", due: "2026-12-18T19:00:00Z" };
  expect(isSameJob({ title: "Hampton Regional Medical Center Roof Replacement", due: "2026-12-18T19:00:00Z" }, { title: "Hampton Regional Medical Center Roof Replacement", due: "2026-12-18T21:00:00Z" })).toBe(true);
  expect(isSameJob({ title: "Roof Replacement", due: "2026-12-18T19:00:00Z" }, { title: "Hampton Regional Medical Center Roof Replacement", due: "2026-12-18T19:00:00Z" })).toBe(true);
  // Another job, or the same words on another day, is still similar.
  expect(isSameJob({ title: "Murray Barracks Mech Room Renovation", due: "2026-12-18T19:00:00Z" }, page)).toBe(false);
  expect(isSameJob({ title: "Hampton Regional Medical Center Roof Replacement", due: "2027-01-08T19:00:00Z" }, { title: "Hampton Regional Medical Center Roof Replacement", due: "2026-12-18T19:00:00Z" })).toBe(false);
  expect(isSameJob({ title: "Roof", due: "2026-12-18" }, { title: "Roof", due: "2026-12-18" })).toBe(false);
});
