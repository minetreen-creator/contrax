import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { SOURCE_PAUSES, pauseDay, sourcePausedUntil } from "./source-pauses";
import { boardSources } from "./private-board";

test("Houston is paused, then tried once; the try moved up to December 27 (owner 2026-12-23, 2026-12-27)", () => {
  expect(SOURCE_PAUSES.houston_tx_permits.until).toBe("2026-12-27");
  expect(sourcePausedUntil("houston_tx_permits", Date.parse("2026-12-23T16:00:00Z"))).toBe("2026-12-27");
  expect(sourcePausedUntil("houston_tx_permits", Date.parse("2026-12-27T03:00:00Z"))).toBe("2026-12-27");
  expect(sourcePausedUntil("houston_tx_permits", Date.parse("2026-12-27T11:00:00Z"))).toBeNull();
  expect(sourcePausedUntil("dallas_tx_permits", Date.parse("2026-12-23T16:00:00Z"))).toBeNull();
  expect(pauseDay("2026-12-30")).toBe("Dec 30");
  const job = readFileSync("src/jobs/private-leads-sync.ts", "utf8");
  expect(job).toContain("if (sourcePausedUntil(src.source, Date.now())) {");
  expect(job).toContain("paused until the owner says otherwise");
});

test("the console shows a paused source as paused, not red or retrying", () => {
  const now = Date.parse("2026-12-26T16:00:00Z");
  const rows = boardSources([{ source: "houston_tx_permits", n: 513 } as never], [{ source: "houston_tx_permits", at: "2026-12-23T14:30:00Z", fetched: 0, added: 0, errors: "1", goodAt: "2026-12-22T11:00:00Z" } as never], now);
  const h = rows.find((r) => r.source === "houston_tx_permits")!;
  expect([h.stale, h.retrying, h.pausedUntil, h.kept]).toEqual([false, false, "2026-12-27", 513]);
});
