import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  SERVICES, SERVICE_NOT_GOV_NOTE, SERVICE_NO_PRIVATE_NOTE, paidService, serviceBuyerEmail, serviceBySlug, serviceOwnerNotice, servicePath,
} from "./services";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("done-for-you services", () => {
  test("the services and their prices", () => {
    expect(SERVICES.map((s) => [s.slug, s.price, s.cents])).toEqual([
      ["sam-renewal", "$99", 9900],
      ["capability-statement", "$99", 9900],
      ["certification-prep", "$199", 19900],
      ["bid-result", "$49", 4900],
      ["bid-ready-bundle", "$249", 24900],
      ["more-states", "$149", 14900],
      ["gsa-schedule-prep", "$995", 99500],
    ]);
    expect(new Set(SERVICES.map((s) => s.product)).size).toBe(7);
    for (const s of SERVICES) expect(s.price).toBe(`$${s.cents / 100}`);
    expect(servicePath(SERVICES[0])).toBe("/services/sam-renewal");
    expect(serviceBySlug("nope")).toBeNull();
  });
  test("only a paid one-time session at that service's own price counts", () => {
    for (const s of SERVICES) {
      const ok = { mode: "payment", payment_status: "paid", amount_total: s.cents, currency: "usd", metadata: { product: s.product } };
      expect(paidService(ok)?.slug).toBe(s.slug);
      expect(paidService({ ...ok, amount_total: s.cents - 100 })).toBeNull();
      expect(paidService({ ...ok, payment_status: "unpaid" })).toBeNull();
      expect(paidService({ ...ok, mode: "subscription" })).toBeNull();
    }
    expect(paidService({ mode: "payment", payment_status: "paid", amount_total: 9900, currency: "usd", metadata: { product: "get_registered_to_bid" } })).toBeNull();
    expect(paidService(null)).toBeNull();
  });
  test("each page says what is free, that Contrax is not the government, and promises no outcome", () => {
    expect(SERVICE_NOT_GOV_NOTE).toMatch(/not a government agency/);
    for (const s of SERVICES.filter((x) => x.slug !== "capability-statement")) expect(s.readFirst).toMatch(/free/);
    for (const s of SERVICES) expect(s.noPromise).toMatch(/cannot/);
    const page = read("../routes/services_.$service.tsx");
    expect(page).toContain("{s.readFirst} {SERVICE_NOT_GOV_NOTE}");
    expect(page).toContain("{s.noPromise} {SERVICE_NOT_GOV_NOTE}");
  });
  test("the bid result report gives the money back when the agency published nothing", () => {
    expect(serviceBySlug("bid-result")!.readFirst).toMatch(/return your \$49/);
  });
  test("the bundle states the real separate price, and GSA offers a free check before paying", () => {
    expect(serviceBySlug("bid-ready-bundle")!.readFirst).toContain("come to $298");
    expect(serviceBySlug("gsa-schedule-prep")!.readFirst).toMatch(/before you pay and we check for free/);
  });
  test("nothing asks for a tax ID, bank details, a login or a Social Security number", () => {
    for (const s of SERVICES) {
      const asked = s.questions.join(" ").toLowerCase();
      for (const w of ["ein", "tax id", "bank", "social security", "ssn", "routing", "password", "login"]) expect(asked).not.toContain(w);
    }
    expect(SERVICE_NO_PRIVATE_NOTE).toMatch(/Do not send them/);
  });
  test("no page or email says cancel anytime or invents a deadline", () => {
    const all = JSON.stringify(SERVICES) + read("../routes/services_.$service.tsx") + read("../routes/services.tsx") + read("./services.server.ts");
    for (const w of [/cancel anytime/i, /limited time/i, /only \d+ left/i, /guaranteed approval/i]) expect(all).not.toMatch(w);
  });
  test("the buyer gets the questions and the owner gets the order", () => {
    for (const s of SERVICES) {
      const buyer = serviceBuyerEmail(s);
      expect(buyer.subject).toContain(s.name);
      for (const q of s.questions) expect(buyer.text).toContain(q);
      expect(buyer.text).toContain(s.delivery);
      const owner = serviceOwnerNotice(s, "cs_test_1234567890", "a@b.co");
      expect(owner.subject).toBe(`Paid: ${s.name} (${s.price})`);
      expect(owner.text).toContain("a@b.co");
    }
  });
  test("the webhook and the menu know about them", () => {
    expect(read("./stripe.ts")).toContain("handleServiceEvent(event)");
    expect(read("../components/SiteHeader.tsx")).toContain('href: "/services"');
  });
});
