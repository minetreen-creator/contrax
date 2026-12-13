/**
 * Yearly billing ("2 months free", owner 2026-10-02): the checkout builds the
 * yearly line item inline on the tier's own Product at 10 × monthly, and the
 * finance MRR counts a yearly price as 1/12 per month. Stripe is mocked; no
 * network.
 */
import { beforeAll, describe, expect, mock, test } from "bun:test";
import { recurringMonthlyAmount } from "./finance-mrr";
import { HOLIDAY_AMOUNT_OFF, HOLIDAY_COUPON, holidaySaleOn } from "./holiday-sale";

// The holiday sale (holiday-sale.ts) discounts the first yearly Starter invoice until it ends.
const sale = holidaySaleOn();
let holidayAmountOff = HOLIDAY_AMOUNT_OFF;

const created: any[] = [];
// Founding-member spot count (live subscription search), driven per test.
let foundingSubs: { status: string }[] = [];
let foundingSearchFails = false;
let legacyProduct = false;
// Starter "$5 first month" coupon state, driven per test.
let couponMissing = false;
let couponAmountOff = 500; // $14 → $9 (owner 2026-11-17)
const couponsCreated: any[] = [];
mock.module("stripe", () => ({
  default: class FakeStripe {
    subscriptions = {
      search: async () => {
        if (foundingSearchFails) throw new Error("stripe down");
        return { data: foundingSubs, has_more: false, next_page: null };
      },
    };
    prices = {
      list: async () => ({
        data: [
          { id: "price_starter_monthly", unit_amount: 1900, product: { id: "prod_starter", name: "Contrax Starter", metadata: { plan_tier: "starter" } } },
          { id: "price_pro_monthly", unit_amount: 7900, product: { id: "prod_pro", name: "Contrax Professional", metadata: { plan_tier: "professional" } } },
        ],
        has_more: false,
      }),
      retrieve: async (id: string, options?: any) => ({
        id, currency: "usd", unit_amount: id === "price_pro_monthly" ? 7900 : 1900,
        tax_behavior: "unspecified",
        product: options?.expand ? {
          id: id === "price_pro_monthly" ? "prod_pro" : "prod_starter",
          name: legacyProduct ? "Contrax Agency" : id === "price_pro_monthly" ? "Contrax Professional" : "Contrax Starter",
          tax_code: "txcd_10103001",
        } : id === "price_pro_monthly" ? "prod_pro" : "prod_starter",
      }),
    };
    coupons = {
      retrieve: async (id: string) => {
        if (couponMissing) throw Object.assign(new Error("No such coupon"), { code: "resource_missing" });
        return { id, amount_off: id === HOLIDAY_COUPON ? holidayAmountOff : couponAmountOff, currency: "usd", duration: "once", valid: true };
      },
      create: async (params: any) => {
        couponsCreated.push(params);
        couponMissing = false;
        return { ...params, valid: true };
      },
    };
    checkout = {
      sessions: {
        create: async (params: any) => {
          created.push(params);
          return { url: "https://checkout.stripe.test/session" };
        },
      },
    };
  },
}));

let stripeLib: typeof import("./stripe");
beforeAll(async () => {
  process.env.STRIPE_SECRET_KEY = "sk_test_fake";
  stripeLib = await import("./stripe");
  // Another suite in the same run may have left a client cached; build ours.
  stripeLib.setStripeClientForTests(null);
});

describe("yearly checkout", () => {
  test("Starter yearly: $90 a year on the Starter product, same metadata as monthly", async () => {
    created.length = 0;
    const r = await stripeLib.createCheckoutSession("starter", { userId: 42, interval: "year" });
    expect(r).toEqual({ success: true, url: "https://checkout.stripe.test/session" });
    const params = created[0];
    expect(params.mode).toBe("subscription");
    expect(params.line_items).toEqual([
      { price_data: { currency: "usd", product: "prod_starter", unit_amount: 9000, recurring: { interval: "year" } }, quantity: 1 },
    ]);
    // The plan is $90 either way; during the holiday sale a one-time coupon takes $21 off the first year.
    expect(params.metadata).toEqual({ plan_tier: "starter", user_id: "42", billing_interval: "year", ...(sale ? { holiday_sale: HOLIDAY_COUPON } : {}) });
    expect(params.subscription_data.metadata).toEqual(params.metadata);
    expect(params.discounts).toEqual(sale ? [{ coupon: HOLIDAY_COUPON }] : undefined);
  });

  test("the holiday sale is yearly Starter only, and a coupon edited to discount more fails closed", async () => {
    created.length = 0;
    await stripeLib.createCheckoutSession("professional", { userId: 7, interval: "year" });
    expect(created[0].discounts).toBeUndefined();
    expect(created[0].metadata.holiday_sale).toBeUndefined();
    if (!sale) return;
    created.length = 0;
    holidayAmountOff = 9000;
    try {
      expect((await stripeLib.createCheckoutSession("starter", { userId: 42, interval: "year" })).success).toBe(false);
      expect(created.length).toBe(0);
    } finally {
      holidayAmountOff = HOLIDAY_AMOUNT_OFF;
    }
  });

  test("monthly checkout is unchanged: the catalog price, no interval metadata", async () => {
    created.length = 0;
    await stripeLib.createCheckoutSession("professional", { userId: 7 });
    expect(created[0].line_items).toEqual([{ price: "price_pro_monthly", quantity: 1 }]);
    expect(created[0].metadata).toEqual({ plan_tier: "professional", user_id: "7" });
  });

  test("yearly is refused for the one-time premium", async () => {
    created.length = 0;
    expect((await stripeLib.createCheckoutSession("savings_premium", { interval: "year" })).success).toBe(false);
    expect(created.length).toBe(0);
  });

  // Owner 2026-11-22: "get rid of any VAD information and payments".
  test("the retired VAD26 code changes nothing: the buyer gets the regular checkout", async () => {
    created.length = 0;
    expect((await stripeLib.createCheckoutSession("starter", { interval: "year", promoCode: "VAD26" })).success).toBe(true);
    expect(created[0].line_items[0].price_data.unit_amount).toBe(9000);
    expect(created[0].metadata.promo_code).toBeUndefined();
    expect(created[0].cancel_url).not.toContain("/vad");
  });

  test("yearly amounts are 10 × monthly", () => {
    // Owner 2026-11-22: Starter is $9 a month for a new buyer, so $90 a year ("$90 is good").
    expect(stripeLib.ANNUAL_UNIT_AMOUNTS).toEqual({ starter: 9000, professional: 79000, agency: 199000 });
    // Starter's year stays $90 while a new buyer's month is $19 (owner 2026-11-29).
    expect(stripeLib.ANNUAL_UNIT_AMOUNTS.starter).toBe(900 * 10);
    for (const tier of ["professional", "agency"] as const) {
      expect(stripeLib.ANNUAL_UNIT_AMOUNTS[tier]).toBe(stripeLib.MONTHLY_PRICE_USD[tier]! * 100 * 10);
    }
  });
});

describe("MRR counts a yearly price per month", () => {
  test("monthly, yearly and non-recurring line items", () => {
    expect(recurringMonthlyAmount({ items: { data: [{ price: { recurring: { interval: "month" }, unit_amount: 1900 } }] } })).toBe(1900);
    expect(recurringMonthlyAmount({ items: { data: [{ price: { recurring: { interval: "year" }, unit_amount: 19000 } }] } })).toBe(1583);
    expect(recurringMonthlyAmount({ items: { data: [{ price: { recurring: null, unit_amount: 9900 } }] } })).toBe(0);
    expect(recurringMonthlyAmount({ items: { data: [{ price: { recurring: { interval: "month", interval_count: 3 }, unit_amount: 3000 } }] } })).toBe(1000);
  });
});

describe("retired $9 founding-member offer", () => {
  test("old checkout requests fail closed without creating a payment session", async () => {
    created.length = 0;
    expect(await stripeLib.foundingSpotsRemaining()).toBe(0);
    for (const options of [{ founding: true }, { founding: true, interval: "year" as const }, { founding: true, promoCode: "VAD26" }]) {
      const result = await stripeLib.createCheckoutSession("starter", options);
      expect(result.success).toBe(false);
      expect(result.error).toContain("has ended");
    }
    expect(created).toHaveLength(0);
  });
});

describe("legacy shared Agency product", () => {
  test("repairs founding, monthly and yearly names without changing charges or attribution", async () => {
    legacyProduct = true;
    try {
      for (const [tier, options, amount, name] of [
        ["starter", {}, 1400, "Contrax Starter"],
        ["professional", {}, 7900, "Contrax Professional"],
        ["professional", { interval: "year" }, 79000, "Contrax Professional"],
      ] as const) {
        created.length = 0;
        expect((await stripeLib.createCheckoutSession(tier, { ...options, userId: 42 })).success).toBe(true);
        const session = created[0];
        const price = session.line_items[0].price_data;
        expect(price.product_data.name).toBe(name);
        expect(price.product_data.tax_code).toBe("txcd_10103001");
        expect(price.unit_amount).toBe(amount);
        expect(price.recurring.interval).toBe("interval" in options ? options.interval : "month");
        expect(price.tax_behavior).toBe("unspecified");
        expect(session.metadata.plan_tier).toBe(tier);
        expect(session.metadata.user_id).toBe("42");
        expect(session.subscription_data.metadata).toEqual(session.metadata);
      }
    } finally { legacyProduct = false; }
  });
});

describe("Starter $9 first month", () => {
  test("monthly Starter gets the one-time coupon and is billed $14 inline on the Starter product", async () => {
    created.length = 0;
    couponsCreated.length = 0;
    couponMissing = true;
    expect((await stripeLib.createCheckoutSession("starter", { userId: 42 })).success).toBe(true);
    expect(couponsCreated).toEqual([
      { id: "contrax_starter_first_month_9_v1", amount_off: 500, currency: "usd", duration: "once", name: "Starter: $9 first month" },
    ]);
    const session = created[0];
    expect(session.line_items).toEqual([
      { price_data: { currency: "usd", product: "prod_starter", unit_amount: 1400, recurring: { interval: "month" } }, quantity: 1 },
    ]);
    expect(session.discounts).toEqual([{ coupon: "contrax_starter_first_month_9_v1" }]);
    expect(session.metadata.first_month_offer).toBe("contrax_starter_first_month_9_v1");
    expect(session.subscription_data.metadata).toEqual(session.metadata);
  });

  test("not on yearly Starter, Professional or the VAD price", async () => {
    for (const [tier, options] of [
      ["starter", { interval: "year" }],
      ["professional", {}],
    ] as const) {
      created.length = 0;
      expect((await stripeLib.createCheckoutSession(tier, options)).success).toBe(true);
      // Yearly Starter may carry the holiday sale coupon, never the first-month one.
      expect(created[0].discounts).toEqual(sale && tier === "starter" ? [{ coupon: HOLIDAY_COUPON }] : undefined);
      expect(created[0].metadata.first_month_offer).toBeUndefined();
    }
  });

  test("a coupon edited to discount more fails closed", async () => {
    created.length = 0;
    couponAmountOff = 1900;
    try {
      const r = await stripeLib.createCheckoutSession("starter", {});
      expect(r.success).toBe(false);
      expect(created).toHaveLength(0);
    } finally { couponAmountOff = 500; }
  });
});

describe("Starter for a new buyer: a monthly subscription ($19 since 2026-11-29, $9 from 2026-11-22; a one-time pass before that)", () => {
  test("a new buyer's checkout is a $19 monthly subscription on the Starter product, with no coupon and no trial", async () => {
    created.length = 0;
    expect((await stripeLib.createCheckoutSession("starter", { starterPass: true })).success).toBe(true);
    const s = created[0];
    expect(s.mode).toBe("subscription");
    expect(s.line_items[0].price_data.unit_amount).toBe(1900);
    expect(s.line_items[0].price_data.recurring).toEqual({ interval: "month" });
    expect(s.line_items[0].price_data.product_data.name).toBe("Contrax Starter");
    expect(s.discounts).toBeUndefined();
    expect(s.subscription_data.metadata.starter_monthly).toBe("true");
    expect(s.subscription_data.trial_end).toBeUndefined();
    expect(s.metadata.starter_monthly).toBe("true");
    expect(s.metadata.starter_pass).toBeUndefined();
    expect(s.customer_creation).toBeUndefined();
    expect(s.custom_text.submit.message).toContain("6 AM");
    expect(s.custom_text.submit.message).toContain("$19 today and $19 each month after that, until you cancel");
  });

  test("a returning pass buyer continues at full price; the pass is never yearly or Professional", async () => {
    created.length = 0;
    expect((await stripeLib.createCheckoutSession("starter", { userId: 7, fullPrice: true })).success).toBe(true);
    expect(created[0].mode).toBe("subscription");
    expect(created[0].discounts).toBeUndefined();
    created.length = 0;
    expect((await stripeLib.createCheckoutSession("professional", { userId: 7, starterPass: true })).success).toBe(false);
    expect((await stripeLib.createCheckoutSession("starter", { userId: 7, starterPass: true, interval: "year" })).success).toBe(false);
    expect(created).toHaveLength(0);
  });
});
