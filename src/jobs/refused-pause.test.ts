import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { REFUSED_PAUSE_DAYS, refusalNotice, refusalState, refusedNow, refusedThisRun, retryDay } from "./refused-pause";

const DAY = 86_400_000;
const t0 = Date.parse("2026-12-14T21:13:00Z");

test("no 403 since the last clean read: the source is read as usual", () => {
  expect(refusalState(null, t0)).toBe("clear");
  expect(refusalState(undefined, t0)).toBe("clear");
});

test("a 403 stops the source for seven days (owner 2026-12-14), however many times it was refused that day", () => {
  // Blaine, MN: four 403s between 4:13 PM and 8:32 PM on the same day.
  const blaine = { first403: t0, last403: t0 + 4.3 * 3_600_000 };
  expect(refusalState(blaine, blaine.last403 + 60_000)).toBe("cooling");
  expect(refusalState(blaine, blaine.last403 + 6.9 * DAY)).toBe("cooling");
  expect(REFUSED_PAUSE_DAYS).toBe(7);
  expect(retryDay(blaine)).toBe("2026-12-22");
});

test("after seven days the source gets one retry", () => {
  const r = { first403: t0, last403: t0 + 3_600_000 };
  expect(refusalState(r, r.last403 + 7 * DAY + 1)).toBe("retry");
  expect(refusedNow(new Map([["mn_blaine", r]]), r.last403 + 7 * DAY + 1).has("mn_blaine")).toBe(false);
});

test("a refused retry holds the source for good: it is never asked again on a timer", () => {
  const r = { first403: t0, last403: t0 + 7 * DAY + 4 * 3_600_000 };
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

test("the owner's note says what was paused, when the retry is, and what stays paused", () => {
  expect(refusalNotice([])).toBeNull();
  expect(refusalNotice([{ source: "a", state: "retry", retryOn: "" }])).toBeNull();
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
