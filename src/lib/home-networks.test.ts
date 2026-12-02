import { describe, expect, test } from "bun:test";
import { BOT_EXCLUSION_SQL } from "./bot-exclusion";
import { charterHomeIpSql, isCharterHomeIp } from "./home-networks";

describe("Spectrum home addresses in the 35 block are people (owner 2026-12-02)", () => {
  test("the Charter range is recognised, its edges included", () => {
    for (const ip of ["35.128.0.1", "35.135.160.9", "35.148.20.7", "35.151.255.254"]) expect(isCharterHomeIp(ip)).toBe(true);
  });
  test("Amazon and Google servers in the same block are not", () => {
    for (const ip of ["35.127.9.9", "35.152.0.1", "35.170.4.4", "35.240.1.1", "135.148.2.2", "3.35.148.2", "", null]) expect(isCharterHomeIp(ip)).toBe(false);
  });
  test("the visitor filter carves the range out of its cloud rule", () => {
    expect(BOT_EXCLUSION_SQL).toContain(`(ip LIKE '35.%' AND NOT ${charterHomeIpSql("ip")})`);
  });
});
