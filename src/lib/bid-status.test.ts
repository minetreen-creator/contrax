import { describe, expect, test } from "bun:test";
import { DEAD_SQL, LIVE_SQL, UNDATED_LIVE_DAYS } from "./bid-status";

describe("live bids in the member feed", () => {
  test("a real closing date today or later is live", () => {
    expect(LIVE_SQL).toContain("due_date::date >= NOW()::date");
  });
  test("an undated listing is live for 90 days after it was first collected, then drops out", () => {
    expect(UNDATED_LIVE_DAYS).toBe(90);
    expect(LIVE_SQL).toContain("due_date IS NULL AND created_at >= NOW() - INTERVAL '90 days'");
    expect(LIVE_SQL).not.toContain("(due_date IS NULL OR");
  });
  test("the closed rule is unchanged: only a past closing date", () => {
    expect(DEAD_SQL).toBe("(due_date IS NOT NULL AND due_date::date < NOW()::date)");
  });
});
