import { describe, expect, test } from "bun:test";
import { refiledLocation, samNoticeId } from "./vague-location-refile";

describe("re-filing notices stored as United States", () => {
  test("only a stored federal notice id is looked up", () => {
    expect(samNoticeId("sam-0123456789abcdef0123456789abcdef")).toBe("0123456789abcdef0123456789abcdef");
    expect(samNoticeId("sam-SP470327Q0007")).toBeNull();
    expect(samNoticeId("sam-city-3")).toBeNull();
    expect(samNoticeId(null)).toBeNull();
  });
  test("takes the place of performance when the title names none", () => {
    expect(refiledLocation("B201 Restroom C117 and C121 Renovation", "Richmond, VA")).toBe("Richmond, VA");
  });
  test("the place of performance wins over a place in the title; the title is the fallback", () => {
    expect(refiledLocation("Janitorial Services Wichita, KS", "Topeka, KS")).toBe("Topeka, KS");
    expect(refiledLocation("Janitorial Services Wichita, KS", null)).toBe("Wichita, KS");
  });
  test("leaves the row alone when nothing names a state", () => {
    expect(refiledLocation("Restroom Renovation", null)).toBeNull();
    expect(refiledLocation("Restroom Renovation", "")).toBeNull();
    expect(refiledLocation("Restroom Renovation", "United States")).toBeNull();
  });
});
