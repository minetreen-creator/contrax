import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { checkoutAlert, pricingAlert, pricingMarket, saleAlert } from "./sale-alerts";

test("pricing alert says where they are, the device, where they came from and the city they picked (owner 2026-12-23)", () => {
  const a = pricingAlert({ city: "New Orleans", region: "LA", device: "mobile", path: "/pricing?market=New%20Orleans#pass", source: "facebook", visitId: "v1" });
  expect(a.title).toBe("💰 Someone is on your pricing page");
  expect(a.body).toBe("New Orleans, LA · on a phone · from Facebook · looking at Louisiana");
  expect(pricingAlert({ city: null, region: null, device: null, path: "/pricing", source: null, visitId: "v2" }).body).toBe("Unknown location · from Direct");
  expect(pricingAlert({ city: "Dallas", region: "TX", device: "desktop", path: "/pricing?order=cancelled&market=Dallas", source: "google", visitId: "v3" }).title).toContain("Backed out");
  expect(pricingMarket("/pricing?market=Nowhere")).toBeNull();
});

test("checkout and sale alerts carry the plan, price and city", () => {
  expect(checkoutAlert({ what: "14-Day Pass", price: "$19 one time", markets: ["Dallas"], at: 5 })).toEqual({ title: "🛒 Someone is on the payment page", body: "14-Day Pass ($19 one time) · Dallas–Fort Worth · not paid yet", tag: "checkout-5", url: "/admin/live" });
  expect(checkoutAlert({ what: "All-Markets Report", price: "$149 one time", markets: [], at: 6 }).body).toContain("every market");
  const s = saleAlert({ planLine: "14-Day Pass ($19 one time): New Orleans", email: "buyer@example.com", ref: "cs_1" });
  expect([s.title, s.body]).toEqual(["💵 SALE on Contrax", "14-Day Pass ($19 one time): New Orleans · buyer@example.com"]);
  expect(readFileSync("src/lib/private-list.server.ts", "utf8")).toContain("await alertOwner(saleAlert({ planLine: planLine ?? null, email, ref }));");
  expect(readFileSync("src/routes/api/private-list/checkout.ts", "utf8")).toContain("await alertOwner(checkoutAlert({");
});

// Owner 2026-12-23 ("do everything but 2"): a payment page left unfinished is counted, the owner is told, and one note goes out.
test("an unfinished payment page: one honest note, only with an email and a yes, never to a buyer", async () => {
  const { readFileSync } = await import("node:fs");
  const { privateRecoveryNote, PRIVATE_CHECKOUT_MINUTES } = await import("./private-list");
  const { abandonAlert } = await import("./sale-alerts");
  const note = privateRecoveryNote("New Orleans 14-Day Pass", "https://buy.stripe.com/c/x");
  expect(note.subject).toBe("Your New Orleans 14-Day Pass is still here");
  expect(note.text).toContain("https://buy.stripe.com/c/x");
  expect(note.text).toContain("It is the only one we send about it.");
  expect(note.text).not.toMatch(/cancel anytime|\bfree\b|last chance|hurry/i);
  expect(PRIVATE_CHECKOUT_MINUTES).toBeGreaterThanOrEqual(30);
  expect(abandonAlert({ what: "All-Access plan", typedEmail: true, followUp: false, ref: "cs_1" }).body).toBe("All-Access plan · typed an email · no follow-up sent");
  const server = readFileSync("src/lib/private-list.server.ts", "utf8");
  expect(server).toContain('session.consent?.promotions === "opt_in"');
  expect(server).toContain("if (!(await boughtRecently(email)))");
  expect(server).toContain("key: `private-list-recovery-${session.id}`");
  // If Stripe refuses the extra settings, the payment page still opens the old way.
  expect(server).toContain("return stripe.checkout.sessions.create(params);");
  expect(server.split("await openCheckout(stripe, {").length - 1).toBe(3);
  expect(readFileSync("src/lib/stripe-setup.server.ts", "utf8")).toContain('"checkout.session.expired"');
});

test("a sale is reported to Google Ads as the Purchase conversion, with its value where it is known (owner 2026-12-23)", async () => {
  const { purchaseConversionCall } = await import("./google-ads");
  expect(purchaseConversionCall("pass")).toEqual(["event", "conversion", { send_to: "AW-18493657028/hWLvCJmIs9MdEMSfu_JE", value: 19, currency: "USD" }]);
  expect(purchaseConversionCall("plan")).toEqual(["event", "conversion", { send_to: "AW-18493657028/hWLvCJmIs9MdEMSfu_JE" }]);
});
