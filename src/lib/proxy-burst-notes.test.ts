import { expect, test } from "bun:test";
import { BURST_2026_12_18, BURST_BLOCK_CANDIDATES } from "./proxy-burst-notes";

test("a network real visitors use is never a block candidate", () => {
  for (const n of BURST_2026_12_18) if (n.weekPhones > 0) expect(n.kind).toBe("home");
  for (const home of BURST_2026_12_18.filter((n) => n.kind === "home")) expect(BURST_BLOCK_CANDIDATES).not.toContain(home.network);
  expect(BURST_2026_12_18.reduce((a, n) => a + n.burst, 0)).toBe(14);
});
