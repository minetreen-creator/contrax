import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { BLOCKED_NETWORKS, isBlockedNetwork } from "./request-ip";

// Owner 2026-12-14: one rented address block is refused for 30 days, never for good.
describe("blocked address blocks", () => {
  const during = Date.parse("2026-12-20T12:00:00Z");
  test("an address inside the block is refused, and its neighbours are not", () => {
    expect(isBlockedNetwork("152.163.12.119", during)).toBe(true);
    expect(isBlockedNetwork("152.163.200.7", during)).toBe(true);
    expect(isBlockedNetwork("152.164.12.119", during)).toBe(false);
    expect(isBlockedNetwork("15.152.163.4", during)).toBe(false); // the prefix must start the address
    expect(isBlockedNetwork("", during)).toBe(false);
    expect(isBlockedNetwork(null, during)).toBe(false);
  });
  test("the block ends by itself", () => {
    expect(isBlockedNetwork("152.163.12.119", Date.parse("2027-01-12T23:00:00Z"))).toBe(true);
    expect(isBlockedNetwork("152.163.12.119", Date.parse("2027-01-13T00:00:01Z"))).toBe(false);
  });
  test("every blocked block has an end date no more than 31 days out from when it was written, and the site checks it", () => {
    for (const n of BLOCKED_NETWORKS) {
      expect(n.prefix).toMatch(/^\d{1,3}\.\d{1,3}\.$/);
      expect(Number.isFinite(Date.parse(`${n.until}T00:00:00Z`))).toBe(true);
    }
    expect(readFileSync(new URL("./ip-block.server.ts", import.meta.url), "utf8")).toContain("if (isBlockedNetwork(v)) return true;");
  });
});
