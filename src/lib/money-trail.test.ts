import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { TRAIL_STEPS, trailHref, trailRange, trailRate, trailSource } from "./money-trail";

describe("Mission Control money trail (owner 2026-12-01)", () => {
  test("five steps, from reading a bid to paying", () => {
    expect(TRAIL_STEPS.map((s) => s.key)).toEqual(["read", "unlock", "prep", "checkout", "paid"]);
  });
  test("sources read the way the owner says them", () => {
    expect(trailSource("facebook")).toBe("Facebook");
    expect(trailSource("chatgpt.com")).toBe("ChatGPT");
    expect(trailSource("bid_email")).toBe("Email");
    expect(trailSource(null)).toBe("Direct");
  });
  test("the rate is of the step before, and the first step has none", () => {
    expect(trailRate(null, 12)).toBe(null);
    expect(trailRate(200, 3)).toBe("1.5%");
    expect(trailRate(10, 5)).toBe("50%");
    expect(trailRate(0, 0)).toBe(null);
  });
  test("only site pages become links, and only two periods exist", () => {
    expect(trailHref("/bid/42?x=1")).toBe("/bid/42");
    expect(trailHref("https://evil.example")).toBe(null);
    expect(trailHref("/api/stripe/webhook")).toBe(null);
    expect(trailRange("7d")).toBe("7d");
    expect(trailRange("all")).toBe("today");
  });
  test("the endpoint is admin only and returns no address or visitor id", () => {
    const api = readFileSync("src/routes/api/admin/money-trail.ts", "utf8");
    expect(api).toContain("if (!user.is_admin)");
    expect(api).not.toMatch(/user_email\b(?!')/);
    expect(api).not.toContain("visitorId:");
    // Owner 2026-12-20: the bid money trail is off Mission Control; the private list board took its place.
    expect(readFileSync("src/routes/admin/live.tsx", "utf8")).toContain("<PrivateBoard />");
    expect(api).toContain("COUNT(DISTINCT COALESCE(visitor_id, ip, id::text))");
  });
});
