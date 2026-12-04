import { describe, expect, test } from "bun:test";
import { shouldEndReplacedSubscription } from "./replaced-subscription";

describe("shouldEndReplacedSubscription (owner 2026-12-04: monthly buyer pays for the year)", () => {
  test("a running monthly plan is ended when a different new subscription is recorded", () => {
    expect(shouldEndReplacedSubscription({ priorSubscriptionId: "sub_old", newSubscriptionId: "sub_new", priorStatus: "active" })).toBe(true);
    expect(shouldEndReplacedSubscription({ priorSubscriptionId: "sub_old", newSubscriptionId: "sub_new", priorStatus: "past_due" })).toBe(true);
    expect(shouldEndReplacedSubscription({ priorSubscriptionId: "sub_old", newSubscriptionId: "sub_new", priorStatus: "trialing" })).toBe(true);
  });
  test("nothing is ended on a replayed event, a first purchase or a one-time payment", () => {
    expect(shouldEndReplacedSubscription({ priorSubscriptionId: "sub_new", newSubscriptionId: "sub_new", priorStatus: "active" })).toBe(false);
    expect(shouldEndReplacedSubscription({ priorSubscriptionId: null, newSubscriptionId: "sub_new", priorStatus: "active" })).toBe(false);
    expect(shouldEndReplacedSubscription({ priorSubscriptionId: "sub_old", newSubscriptionId: null, priorStatus: "active" })).toBe(false);
  });
  test("an already ended plan and another product line are left alone", () => {
    expect(shouldEndReplacedSubscription({ priorSubscriptionId: "sub_old", newSubscriptionId: "sub_new", priorStatus: "canceled" })).toBe(false);
    expect(shouldEndReplacedSubscription({ priorSubscriptionId: "sub_old", newSubscriptionId: "sub_new", priorStatus: undefined })).toBe(false);
    expect(shouldEndReplacedSubscription({ priorSubscriptionId: "sub_old", newSubscriptionId: "sub_new", priorStatus: "active", priorProduct: "grants" })).toBe(false);
  });
});
