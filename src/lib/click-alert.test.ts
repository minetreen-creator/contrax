import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { clickAlertEmail, summarizeClicks, visitsText, type ClickLead } from "./click-alert";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("click alert", () => {
  test("a phone and its link preview seconds apart are one visit; hours apart are separate visits", () => {
    const s = summarizeClicks([
      { contactId: 9894, at: "2026-12-03T14:03:11Z" },
      { contactId: 9894, at: "2026-12-03T14:03:15Z" },
      { contactId: 9894, at: "2026-12-03T14:54:46Z" },
      { contactId: 9894, at: "2026-12-03T15:01:08Z" },
      { contactId: 9894, at: "2026-12-03T15:01:10Z" },
      { contactId: 9894, at: "2026-12-03T17:04:47Z" },
      { contactId: 9901, at: "2026-12-03T18:14:15Z" },
      { contactId: 0, at: "2026-12-03T18:14:15Z" },
    ]);
    expect(s.map((x) => [x.contactId, x.views, x.visits])).toEqual([[9894, 6, 3], [9901, 1, 1]]);
    expect(visitsText(1)).toBe("opened it once");
    expect(visitsText(3)).toBe("opened it 3 separate times");
  });
  const lead = (over: Partial<ClickLead>): ClickLead => ({ contactId: 1, views: 1, visits: 1, firstAt: "2026-12-03T14:03:11Z", lastAt: "2026-12-03T14:03:11Z", business: "Acme Mechanical", place: "Ohio", trade: "janitorial", email: "office@example.com", bidId: 42, bidTitle: "Custodial services", due: "2027-01-05", bidOpen: true, kind: "bidprep", ...over });
  test("the email names the company, the bid and when it closes, and says nothing was sent to them", () => {
    expect(clickAlertEmail([])).toBeNull();
    const one = clickAlertEmail([lead({ visits: 4, lastAt: "2026-12-03T17:04:47Z" })])!;
    expect(one.subject).toBe("Contrax: Acme Mechanical opened it 4 separate times");
    expect(one.text).toContain("Acme Mechanical, Ohio (janitorial)");
    expect(one.text).toContain("www.contrax.company/bid/42");
    expect(one.text).toContain("Closes 2027-01-05.");
    expect(one.text).toContain("Nothing has been sent to them about it.");
    expect(one.text).not.toContain("https://");
    const two = clickAlertEmail([lead({ visits: 4 }), lead({ contactId: 2, business: "Beta Co", bidOpen: false })])!;
    expect(two.subject).toBe("Contrax: 2 companies clicked your emails (Acme Mechanical opened it 4 separate times)");
    expect(two.text).toContain("Closed 2027-01-05.");
  });
  test("the job emails the owner only and never prints an address", () => {
    const job = read("../jobs/click-alert.ts");
    expect(job).toContain('const OWNER_EMAIL = "contrax.companyllc@gmail.com"');
    expect(job.match(/emails\.send\(/g)?.length).toBe(1);
    expect(job).toContain("to: OWNER_EMAIL");
    expect(job).not.toMatch(/console\.log\([^)]*email/i);
  });
});
