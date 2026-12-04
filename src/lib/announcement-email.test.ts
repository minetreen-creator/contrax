import { describe, expect, test } from "bun:test";
import { ANNOUNCEMENTS, announcementRecipients, federalUpgradeEmail, starterPassEmail, starterPassOfferFits } from "./announcement-email";

describe("announcementRecipients", () => {
  test("every account once, minus admins, test accounts, unsubscribes and earlier sends", () => {
    const users = [
      { email: "a@biz.com" },
      { email: "A@Biz.com" },
      { email: "owner@contrax.company", is_admin: true },
      { email: "qa@test.contrax" },
      { email: "gone@biz.com" },
      { email: "done@biz.com" },
      { email: "" },
      { email: null },
      { email: " b@biz.com " },
    ];
    expect(announcementRecipients(users, new Set(["gone@biz.com"]), new Set(["done@biz.com"]))).toEqual([
      "a@biz.com",
      "b@biz.com",
    ]);
  });
});

describe("federalUpgradeEmail", () => {
  const e = federalUpgradeEmail("https://www.contrax.company/api/email/weekly-unsubscribe?token=abc");
  test("subject, measured-safe numbers and the unsubscribe link", () => {
    expect(e.subject).toBe("Contrax now tracks nearly 3× more federal bids");
    expect(e.html).toContain("Over 5,700 open federal bids");
    expect(e.html).toContain("All 50 states + DC");
    expect(e.html).toContain("weekly-unsubscribe?token=abc");
    expect(e.text).toContain("weekly-unsubscribe?token=abc");
  });
  test("owner wording rules: no 'free', no 'get started'", () => {
    for (const body of [e.html, e.text]) {
      expect(body.toLowerCase()).not.toContain("free");
      expect(body.toLowerCase()).not.toContain("get started");
    }
  });
});

describe("starter-pass announcement", () => {
  test("skips paying accounts and anyone who already bought a pass", () => {
    const users = [
      { email: "basic@biz.com", subscription_status: null },
      { email: "canceled@biz.com", subscription_status: "canceled" },
      { email: "ended@biz.com", subscription_status: "pass_ended", starter_pass_bought_at: "2026-10-01" },
      { email: "paying@biz.com", subscription_status: "active" },
      { email: "trial@biz.com", subscription_status: "trialing" },
      { email: "late@biz.com", subscription_status: "past_due" },
      { email: "owner@contrax.company", is_admin: true },
    ];
    expect(announcementRecipients(users, new Set(), new Set(), starterPassOfferFits)).toEqual([
      "basic@biz.com",
      "canceled@biz.com",
    ]);
    expect(ANNOUNCEMENTS["starter-pass"].fits).toBe(starterPassOfferFits);
    expect(ANNOUNCEMENTS["starter-pass"].key).not.toBe(ANNOUNCEMENTS["federal-coverage"].key);
  });

  const e = starterPassEmail("https://www.contrax.company/api/email/weekly-unsubscribe?token=abc");
  test("the offer's terms, the pricing link and the unsubscribe link", () => {
    for (const body of [e.html, e.text]) {
      expect(body).toContain("$19 a month");
      expect(body).toContain("Renews each month until you cancel");
      expect(body).toContain("reminder three days before each charge");
      expect(body).toContain("https://www.contrax.company/pricing?utm_source=email&utm_campaign=starter_pass");
      expect(body).toContain("weekly-unsubscribe?token=abc");
    }
  });
  test("owner wording rules: no 'free', no 'get started'", () => {
    for (const body of [e.subject, e.html, e.text]) {
      expect(body.toLowerCase()).not.toContain("free");
      expect(body.toLowerCase()).not.toContain("get started");
    }
  });
});

describe("starter-year announcement (owner 2026-11-29)", () => {
  const now = Date.UTC(2026, 10, 29, 16);
  const day = 24 * 60 * 60 * 1000;
  test("it goes to free accounts made in the last 30 days, never to anyone who paid", async () => {
    const { starterYearOfferFits, STARTER_YEAR_ANNOUNCEMENT_KEY } = await import("./announcement-email");
    expect(STARTER_YEAR_ANNOUNCEMENT_KEY).toBe("starter-year-2026-11");
    expect(starterYearOfferFits({ email: "a@b.com", created_at: new Date(now - 3 * day) }, now)).toBe(true);
    expect(starterYearOfferFits({ email: "a@b.com", created_at: new Date(now - 45 * day) }, now)).toBe(false);
    expect(starterYearOfferFits({ email: "a@b.com", created_at: null }, now)).toBe(false);
    expect(starterYearOfferFits({ email: "a@b.com", created_at: new Date(now - day), subscription_status: "active" }, now)).toBe(false);
    expect(starterYearOfferFits({ email: "a@b.com", created_at: new Date(now - day), starter_pass_bought_at: new Date(now - day) }, now)).toBe(false);
  });
  test("it states the price, that it renews, how to cancel, and how to unsubscribe", async () => {
    const { starterYearEmail } = await import("./announcement-email");
    const m = starterYearEmail("https://www.contrax.company/u/abc");
    expect(m.subject).toBe("Contrax for a year: $90");
    expect(m.text).toContain("$90, one payment. It renews each year until you cancel");
    expect(m.text).toContain("paying by the month is $19");
    expect(m.text).toContain("www.contrax.company/upgrade?plan=starter&interval=year");
    expect(m.text).not.toContain("https://www.contrax.company/upgrade");
    expect(m.text).toContain("Unsubscribe: https://www.contrax.company/u/abc");
    expect(m.html).toContain("interval=year");
    expect(m.html).not.toMatch(/two months free|never charged|free trial/i);
  });
  test("the plan page opens on yearly when the link asks for it", () => {
    const page = require("node:fs").readFileSync(new URL("../routes/upgrade.tsx", import.meta.url), "utf8");
    expect(page).toContain('interval: search.interval === "year" ? ("year" as const) : undefined,');
    expect(page).toContain('useState<"month" | "year">(startInterval ?? "month")');
  });
});

describe("starter-year-switch: the $90 year for people paying by the month (owner 2026-12-04)", () => {
  const { starterYearSwitchFits, starterYearSwitchEmail, ANNOUNCEMENTS: A } = require("./announcement-email");
  const now = new Date("2026-12-04T18:00:00Z").getTime();
  const inDays = (d: number) => new Date(now + d * 86400000).toISOString();
  const monthly = { email: "a@x.com", plan_tier: "starter", subscription_status: "active", subscription_current_period_end: inDays(20) };
  test("fits a monthly Starter customer and a live pass holder", () => {
    expect(starterYearSwitchFits(monthly, now)).toBe(true);
    expect(starterYearSwitchFits({ email: "p@x.com", plan_tier: "starter", subscription_status: null, starter_pass_ends_at: inDays(9) }, now)).toBe(true);
  });
  test("skips the yearly customer, an unknown plan length, other plans, admins, free accounts and a recent Bid Prep offer", () => {
    expect(starterYearSwitchFits({ ...monthly, subscription_current_period_end: inDays(340) }, now)).toBe(false);
    expect(starterYearSwitchFits({ ...monthly, subscription_current_period_end: null }, now)).toBe(false);
    expect(starterYearSwitchFits({ ...monthly, plan_tier: "professional" }, now)).toBe(false);
    expect(starterYearSwitchFits({ ...monthly, plan_tier: "demo" }, now)).toBe(false);
    expect(starterYearSwitchFits({ ...monthly, is_admin: true }, now)).toBe(false);
    expect(starterYearSwitchFits({ ...monthly, recently_offered: true }, now)).toBe(false);
    expect(starterYearSwitchFits({ email: "f@x.com", plan_tier: "basic", subscription_status: null }, now)).toBe(false);
    expect(starterYearSwitchFits({ email: "e@x.com", plan_tier: "starter", subscription_status: "canceled", starter_pass_ends_at: inDays(-2) }, now)).toBe(false);
  });
  test("the email states the price, that the monthly plan ends by itself, and the no-refund rule", () => {
    const m = starterYearSwitchEmail("https://www.contrax.company/u/x");
    expect(m.subject).toBe("Pay once for the year: $90");
    expect(m.text).toContain("never charged for both");
    expect(m.text).toContain("Yearly plans are not refunded.");
    expect(m.text).toContain("www.contrax.company/upgrade?plan=starter&interval=year");
    expect(m.html).toContain("utm_campaign=starter_year_switch");
    expect(A["starter-year-switch"].key).toBe("starter-year-switch-2026-12");
  });
});
