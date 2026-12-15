import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { REFUSED_PAUSE_DAYS, REFUSED_SPAN_HOURS, refusalNotice, refusalState, refusedNow, refusedThisRun, retryDay } from "./refused-pause";

const DAY = 86_400_000;
const HOUR = 3_600_000;
const t0 = Date.parse("2026-12-14T21:13:00Z");

test("no 403 since the last clean read: the source is read as usual", () => {
  expect(refusalState(null, t0)).toBe("clear");
  expect(refusalState(undefined, t0)).toBe("clear");
});

test("one refused sync pauses nothing (2026-12-15: 138 city boards refused one 4:16 AM sync and were all paused)", () => {
  const oneSync = { first403: t0, last403: t0 };
  expect(refusalState(oneSync, t0 + 60_000)).toBe("watch");
  // Blaine, MN: four 403s inside four and a half hours is still one bad afternoon.
  const blaine = { first403: t0, last403: t0 + 4.3 * HOUR };
  expect(refusalState(blaine, blaine.last403 + 60_000)).toBe("watch");
  const many = new Map(Array.from({ length: 138 }, (_, i) => [`city_${i}`, oneSync] as const));
  expect(refusedNow(many, t0 + 4 * HOUR).size).toBe(0);
  expect(REFUSED_SPAN_HOURS).toBe(24);
});

test("refused across a full day with no clean read between: paused for seven days (owner 2026-12-14)", () => {
  const r = { first403: t0, last403: t0 + 26 * HOUR };
  expect(refusalState(r, r.last403 + 60_000)).toBe("cooling");
  expect(refusalState(r, r.last403 + 6.9 * DAY)).toBe("cooling");
  expect(refusedNow(new Map([["x", r]]), r.last403 + DAY).has("x")).toBe(true);
  expect(REFUSED_PAUSE_DAYS).toBe(7);
  expect(retryDay({ first403: t0, last403: t0 })).toBe("2026-12-21");
});

test("after seven days the source gets one retry", () => {
  const r = { first403: t0, last403: t0 + 26 * HOUR };
  expect(refusalState(r, r.last403 + 7 * DAY + 1)).toBe("retry");
  expect(refusedNow(new Map([["x", r]]), r.last403 + 7 * DAY + 1).has("x")).toBe(false);
});

test("a refused retry holds the source for good: it is never asked again on a timer", () => {
  const r = { first403: t0, last403: t0 + 26 * HOUR + 7 * DAY + 4 * HOUR };
  expect(refusalState(r, r.last403 + 60_000)).toBe("held");
  expect(refusalState(r, r.last403 + 400 * DAY)).toBe("held");
  expect(refusedNow(new Map([["x", r]]), r.last403 + 400 * DAY).has("x")).toBe(true);
});

test("only a 403 counts as a refusal", () => {
  expect(refusedThisRun(["Source error for mn_blaine: mn_blaine unreachable: HTTP 403 for https://www.blainemn.gov/bids.aspx"])).toBe(true);
  expect(refusedThisRun(["Source error for wi_vendornet: wi_vendornet unreachable: The operation timed out."])).toBe(false);
  expect(refusedThisRun(["HTTP 4031 something"])).toBe(false);
  expect(refusedThisRun([])).toBe(false);
});

test("the owner hears only about sources that were actually paused or held", () => {
  expect(refusalNotice([])).toBeNull();
  expect(refusalNotice([{ source: "a", state: "retry", retryOn: "" }])).toBeNull();
  expect(refusalNotice(Array.from({ length: 138 }, (_, i) => ({ source: `city_${i}`, state: "watch" as const, retryOn: "" })))).toBeNull();
  const n = refusalNotice([
    { source: "mn_blaine", state: "cooling", retryOn: "2026-12-22" },
    { source: "xx_old", state: "held", retryOn: "" },
  ])!;
  expect(n.subject).toBe("Contrax: 2 bid sources paused after a 403");
  expect(n.text).toContain("- mn_blaine: one retry on 2026-12-22");
  expect(n.text).toContain("refused the one retry too");
  expect(n.text).toContain("- xx_old");
});

test("the runner skips refused sources, and a clean read is what clears a refusal", () => {
  const runner = readFileSync("src/jobs/runner.ts", "utf8");
  expect(runner).toContain("refusedNow(refusals, Date.now())");
  expect(runner).toContain("!refusedSkip.has(s.name)");
  const lib = readFileSync("src/jobs/refused-pause.ts", "utf8");
  expect(lib).toContain("errors IS NULL OR errors = ''");
  expect(lib).toContain("l.created_at > c.t");
});
