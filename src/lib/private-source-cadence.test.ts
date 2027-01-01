import { test, expect } from "bun:test";
import { privateReadDue, privateStaleMs, privateRefusal, privateRefusalHold } from "./private-source-cadence";
test("weekly staggering preserves Sunday and manual refresh", () => {
  const week = [0,1,2,3,4,5,6];
  expect(week.filter(d => privateReadDue("tx_tabs_houston", d, true))).toEqual(week);
  expect(week.filter(d => privateReadDue("charlotte_nc_plans", d, true))).toEqual([0,2,4]);
  expect(week.filter(d => privateReadDue("henrico_permits", d, true))).toEqual([0]);
  expect(privateReadDue("henrico_permits", 1, false)).toBe(true);
  expect(privateStaleMs("henrico_permits")).toBe(8*86_400_000);
  expect(privateStaleMs("raleigh_permits")).toBe(2*86_400_000);
});
test("refused sources cool off for seven days and stop after two refusals", () => {
  const now = Date.parse("2027-01-01T12:00:00Z");
  const first = { errors: "403", at: now-86_400_000 };
  expect(privateRefusal("Texas registry answered 429")).toBe(429);
  expect(privateRefusal("socket closed")).toBe(1);
  expect(privateRefusal(Object.assign(new Error("token required"), { refused: true }))).toBe(403);
  expect(privateRefusalHold([first], now)).toBe(true);
  expect(privateRefusalHold([first], now+7*86_400_000)).toBe(false);
  expect(privateRefusalHold([first,{errors:"403",at:0}], now+7*86_400_000)).toBe(true);
});
