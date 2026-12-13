import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  REGISTER_FREE_NOTE, REGISTER_INCLUDES, REGISTER_NOT_GOV_NOTE, REGISTER_PRICE, REGISTER_PRICE_CENTS, REGISTER_PRODUCT, REGISTER_QUESTIONS,
  REGISTER_YOU_SUBMIT_NOTE, paidRegister, registerBuyerEmail, registerOwnerNotice,
} from "./get-registered";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("Get Registered to Bid", () => {
  test("the price is $99 and only a paid session for this product at that price counts", () => {
    expect(REGISTER_PRICE).toBe("$99");
    expect(REGISTER_PRICE_CENTS).toBe(9900);
    const ok = { mode: "payment", payment_status: "paid", amount_total: 9900, currency: "usd", metadata: { product: REGISTER_PRODUCT } };
    expect(paidRegister(ok)).toBe(true);
    expect(paidRegister({ ...ok, amount_total: 1900 })).toBe(false);
    expect(paidRegister({ ...ok, payment_status: "unpaid" })).toBe(false);
    expect(paidRegister({ ...ok, metadata: { product: "bid_paperwork_pack" } })).toBe(false);
    expect(paidRegister(null)).toBe(false);
  });
  test("it says registering is free and that Contrax is not the government, on the page and at checkout", () => {
    expect(REGISTER_FREE_NOTE).toMatch(/is free/);
    expect(REGISTER_NOT_GOV_NOTE).toMatch(/not a government agency/);
    const page = read("../routes/get-registered.tsx");
    expect(page).toContain("{REGISTER_FREE_NOTE} {REGISTER_NOT_GOV_NOTE}");
    expect(read("./get-registered.server.ts")).toContain("Registering with the government is free");
  });
  test("it never asks for a tax ID, bank details or a Social Security number", () => {
    const asked = REGISTER_QUESTIONS.join(" ").toLowerCase();
    for (const w of ["ein", "tax id", "bank", "social security", "ssn", "routing"]) expect(asked).not.toContain(w);
    expect(REGISTER_YOU_SUBMIT_NOTE).toContain("Do not send them to us.");
    expect(registerBuyerEmail().text).toContain(REGISTER_YOU_SUBMIT_NOTE);
  });
  test("the buyer's email asks every question and promises nothing it cannot keep", () => {
    const m = registerBuyerEmail();
    expect(REGISTER_QUESTIONS.length).toBe(7);
    expect(m.subject).toContain("seven quick questions");
    for (const q of REGISTER_QUESTIONS) expect(m.text).toContain(q);
    for (const f of REGISTER_INCLUDES) expect(m.text).toContain(f.name);
    const all = `${m.text} ${read("../routes/get-registered.tsx")} ${read("./get-registered.ts")}`;
    expect(all).not.toMatch(/cancel anytime|guaranteed? (approval|to win)|money back/i);
    expect(m.text).not.toContain("https://");
  });
  test("the owner is told, with the buyer and the session", () => {
    const o = registerOwnerNotice("cs_test_abcdefghij", "buyer@example.com");
    expect(o.subject).toBe("Paid: Get Registered to Bid ($99)");
    expect(o.text).toContain("buyer@example.com");
    expect(o.text).toContain("cs_test_abcdefghij");
  });
  test("the Stripe endpoint hands this product's events to its own handler before the plan flow", () => {
    const stripe = read("./stripe.ts");
    expect(stripe.indexOf("handleRegisterEvent(event)")).toBeGreaterThan(-1);
    expect(stripe.indexOf("handleRegisterEvent(event)")).toBeLessThan(stripe.indexOf("handleBidPrepEvent(event)"));
  });
});
