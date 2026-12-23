import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { checkoutAlert, pricingAlert, pricingMarket, saleAlert } from "./sale-alerts";

test("pricing alert says where they are, the device, where they came from and the city they picked (owner 2026-12-23)", () => {
  const a = pricingAlert({ city: "New Orleans", region: "LA", device: "mobile", path: "/pricing?market=New%20Orleans#pass", source: "facebook", visitId: "v1" });
  expect(a.title).toBe("💰 Someone is on your pricing page");
  expect(a.body).toBe("New Orleans, LA · on a phone · from Facebook · looking at New Orleans");
  expect(pricingAlert({ city: null, region: null, device: null, path: "/pricing", source: null, visitId: "v2" }).body).toBe("Unknown location · from Direct");
  expect(pricingAlert({ city: "Dallas", region: "TX", device: "desktop", path: "/pricing?order=cancelled&market=Dallas", source: "google", visitId: "v3" }).title).toContain("Backed out");
  expect(pricingMarket("/pricing?market=Nowhere")).toBeNull();
});

test("checkout and sale alerts carry the plan, price and city", () => {
  expect(checkoutAlert({ what: "7-Day Pass", price: "$19 one time", markets: ["Dallas"], at: 5 })).toEqual({ title: "🛒 Someone is on the payment page", body: "7-Day Pass ($19 one time) · Dallas–Fort Worth · not paid yet", tag: "checkout-5", url: "/admin/live" });
  expect(checkoutAlert({ what: "All-Markets Report", price: "$149 one time", markets: [], at: 6 }).body).toContain("every market");
  const s = saleAlert({ planLine: "7-Day Pass ($19 one time): New Orleans", email: "buyer@example.com", ref: "cs_1" });
  expect([s.title, s.body]).toEqual(["💵 SALE on Contrax", "7-Day Pass ($19 one time): New Orleans · buyer@example.com"]);
  expect(readFileSync("src/lib/private-list.server.ts", "utf8")).toContain("await alertOwner(saleAlert({ planLine: planLine ?? null, email, ref }));");
  expect(readFileSync("src/routes/api/private-list/checkout.ts", "utf8")).toContain("await alertOwner(checkoutAlert({");
});
