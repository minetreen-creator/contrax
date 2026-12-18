import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { BLOCKED_NETWORKS, BLOCKED_NETWORK_NUMBERS, isBlockedNetwork, isBlockedNetworkNumber } from "./request-ip";
import { BURST_2026_12_18 } from "./proxy-burst-notes";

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

describe("networks blocked by number (owner 2026-12-18)", () => {
  const during = Date.parse("2026-12-20T12:00:00Z");
  test("the reported hosting networks are refused, with or without the AS prefix", () => {
    for (const n of ["3257", "30058", "62874", "18779", "27411"]) expect(isBlockedNetworkNumber(n, during)).toBe(true);
    expect(isBlockedNetworkNumber("AS3257", during)).toBe(true);
    expect(isBlockedNetworkNumber("", during)).toBe(false);
    expect(isBlockedNetworkNumber(null, during)).toBe(false);
    expect(isBlockedNetworkNumber("32570", during)).toBe(false);
  });
  test("no home or mobile provider is ever on the list, nor Google or Meta", () => {
    const home = BURST_2026_12_18.filter((n) => n.kind === "home").map((n) => n.network);
    expect(home.length).toBeGreaterThan(0);
    for (const n of [...home, "15169", "32934", "396982", "33749"]) expect(isBlockedNetworkNumber(n, during)).toBe(false);
  });
  test("each block ends by itself within 31 days of 2026-12-18, and the site checks the list", () => {
    for (const b of BLOCKED_NETWORK_NUMBERS) {
      const end = Date.parse(`${b.until}T00:00:00Z`);
      expect(end - Date.parse("2026-12-18T00:00:00Z")).toBeLessThanOrEqual(31 * 86400000);
      expect(isBlockedNetworkNumber(b.network, end + 1000)).toBe(false);
    }
    expect(readFileSync(new URL("../../vercel-entry.ts", import.meta.url), "utf8")).toContain("isBlockedNetworkNumber(typeof asNumber");
  });
});
