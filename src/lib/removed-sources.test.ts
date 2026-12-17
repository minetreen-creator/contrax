import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { REMOVED_SOURCE_SQL, REMOVED_SOURCES } from "./open-bids";

test("eVA listings are not shown: the bid page leaves them out and the reader is paused", () => {
  expect([...REMOVED_SOURCES]).toEqual(["va_eva"]);
  expect(REMOVED_SOURCE_SQL).toBe("(source NOT IN ('va_eva'))");
  expect(readFileSync(new URL("../routes/bid.$bidId.tsx", import.meta.url), "utf8")).toContain("sql().unsafe(REMOVED_SOURCE_SQL)");
  expect(readFileSync(new URL("../jobs/runner.ts", import.meta.url), "utf8")).toMatch(/issue 840063[\s\S]{0,400}"va_eva",/);
});
