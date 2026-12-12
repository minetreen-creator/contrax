import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { urgentButton, urgentCountdown, urgentLossLine, urgentNewInStateLine, urgentPostedLine, urgentValueLine, URGENT_NEED_LINE } from "./bid-urgent-lock";

const NOW = Date.UTC(2026, 11, 11, 15, 0);
const page = readFileSync(new URL("../routes/bid.$bidId.tsx", import.meta.url), "utf8");

describe("the lock on a bid page uses the bid's own facts", () => {
  test("the countdown is large and turns urgent inside a week", () => {
    expect(urgentCountdown("2026-12-22T15:00:00Z", NOW)).toEqual({ text: "CLOSES IN 11 DAYS", soon: false });
    expect(urgentCountdown("2026-12-18T15:00:00Z", NOW)).toEqual({ text: "CLOSES IN 7 DAYS", soon: true });
    expect(urgentCountdown("2026-12-13T14:00:00Z", NOW)?.text).toBe("CLOSES IN 2 DAYS");
    expect(urgentCountdown("2026-12-12T15:00:00Z", NOW)?.text).toBe("CLOSES WITHIN 24 HOURS");
    expect(urgentCountdown("2026-12-11T20:00:00Z", NOW)?.text).toBe("CLOSES WITHIN 24 HOURS");
    expect(urgentCountdown("2026-12-01T15:00:00Z", NOW)).toBeNull();
    expect(urgentCountdown(null, NOW)).toBeNull();
  });
  test("the job's size sits beside the price only when the agency published one", () => {
    expect(urgentValueLine("$175,000 to $250,000", 19)).toBe("$175,000 to $250,000 contract. $19 to open the documents.");
    expect(urgentValueLine(null, 19)).toBeNull();
    expect(urgentValueLine("Not stated", 19)).toBeNull();
  });
  test("the loss line names the bid's own date, and says nothing without one", () => {
    expect(urgentLossLine("Dec 22")).toBe("After Dec 22 this bid is gone. The plans and bid form are one tap away.");
    expect(urgentLossLine(null)).toBeNull();
  });
  test("freshness is the real posting date and a real count, or nothing", () => {
    expect(urgentPostedLine("2026-12-11T09:00:00Z", NOW)).toBe("Posted today");
    expect(urgentPostedLine("2026-12-10T09:00:00Z", NOW)).toBe("Posted yesterday");
    expect(urgentPostedLine("2026-12-06T09:00:00Z", NOW)).toBe("Posted 5 days ago");
    expect(urgentPostedLine("2026-11-01T09:00:00Z", NOW)).toBeNull();
    expect(urgentPostedLine(null, NOW)).toBeNull();
    expect(urgentNewInStateLine(14, "Virginia")).toBe("14 new bids in Virginia this week");
    expect(urgentNewInStateLine(1, "Virginia")).toBeNull();
    expect(urgentNewInStateLine(14, null)).toBeNull();
    expect(urgentNewInStateLine(null, "Virginia")).toBeNull();
  });
  test("the button names what is bought and the price", () => {
    expect(urgentButton(19)).toBe("Open this bid's documents: $19");
  });
  test("nothing here invents pressure", () => {
    const lib = readFileSync(new URL("./bid-urgent-lock.ts", import.meta.url), "utf8");
    for (const s of [lib.split("PURE wording")[1], URGENT_NEED_LINE]) {
      expect(s).not.toMatch(/spots? left|only \d+ left|few bidders|limited time|last chance|cancel anytime/i);
    }
  });
  test("the page shows them in the first screen, before the job summary, with the same tap event", () => {
    for (const s of ["urgentCountdown(bid.due_date)", "urgentValueLine(", "urgentLossLine(", "{URGENT_NEED_LINE}", "urgentPostedLine(bid.posted_at)", "urgentNewInStateLine(bid.new_in_state_week, bid.state_name)", "urgentButton("]) {
      expect(page).toContain(s);
    }
    expect(page.indexOf("urgentButton(")).toBeLessThan(page.indexOf('aria-label="What the job is"'));
    expect(page).toContain('trackEvent("bid_top_starter_click", locked ? "new" : "members");');
  });
});
