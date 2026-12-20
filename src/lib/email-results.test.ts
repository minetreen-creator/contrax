import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { readFileSync } from "node:fs";
import { CLICK_RECIPIENT_SQL, clickedText, clickWindows, emailCampaign, emailKindLabel } from "./email-results";

describe("Mission Control email results (owner 2026-12-01)", () => {
  test("a batch reads plainly", () => {
    expect(emailKindLabel("bidprep")).toBe("Bid Prep: one open bid");
    expect(emailKindLabel("something_new")).toBe("something_new");
    expect(emailCampaign("bidprep")).toBe("bid_outreach_bidprep");
    expect(clickedText(0, 47)).toBe("0 of 47");
    expect(clickedText(3, 47)).toBe("3 of 47 (6.4%)");
    expect(clickedText(10, 40)).toBe("10 of 40 (25%)");
  });
  test("a click is counted in one batch: up to the next batch of the same kind", () => {
    const w = clickWindows([
      { kind: "sponsor", firstSentAt: "2026-12-01T04:36:00Z" },
      { kind: "bidprep", firstSentAt: "2026-12-01T15:40:00Z" },
      { kind: "sponsor", firstSentAt: "2026-11-30T14:23:00Z" },
    ], "2026-12-01T17:00:00Z");
    expect(w.map((b) => b.until)).toEqual(["2026-12-01T17:00:00Z", "2026-12-01T17:00:00Z", "2026-12-01T04:36:00Z"]);
  });
  test("the endpoint is admin only and returns business names, not addresses", () => {
    const api = readFileSync("src/routes/api/admin/email-results.ts", "utf8");
    expect(api).toContain("if (!user.is_admin)");
    expect(api).toContain("json_build_object('business', c.business, 'place', c.place)");
    expect(api).not.toContain("'email', c.email");
    // Owner 2026-12-20: the government email batches are off Mission Control.
    expect(readFileSync("src/routes/admin/live.tsx", "utf8")).toContain("<PrivateBoard />");
  });
});

describe("a click is counted per recipient", () => {
  test("the recipient number in the link comes first, the visitor second", () => {
    expect(CLICK_RECIPIENT_SQL.indexOf("oc=")).toBeGreaterThan(-1);
    expect(CLICK_RECIPIENT_SQL.indexOf("oc=")).toBeLessThan(CLICK_RECIPIENT_SQL.indexOf("visitor_id"));
    const route = readFileSync(new URL("../routes/api/admin/email-results.ts", import.meta.url), "utf8");
    expect(route).toContain("COUNT(DISTINCT ${db.unsafe(CLICK_RECIPIENT_SQL)})");
  });
});
