import { describe, expect, test } from "bun:test";
import { renewalOwnerAlert, renewalWorthAlert } from "./renewal-alert";

describe("renewal owner alert", () => {
  test("alerts for a paid renewal, not for the first invoice or a $0 one", () => {
    expect(renewalWorthAlert("subscription_cycle", 900)).toBe(true);
    expect(renewalWorthAlert(undefined, 1900)).toBe(true);
    expect(renewalWorthAlert("subscription_create", 1900)).toBe(false);
    expect(renewalWorthAlert("subscription_cycle", 0)).toBe(false);
    expect(renewalWorthAlert("subscription_cycle", "x")).toBe(false);
  });
  test("says the amount and who paid", () => {
    const a = renewalOwnerAlert("a@b.co", 900);
    expect(a.push.title).toBe("💵 Payment received: $9");
    expect(a.push.body).toContain("a@b.co paid $9");
    expect(a.subject).toContain("$9 from a@b.co");
    expect(renewalOwnerAlert(null, 1950).push.title).toBe("💵 Payment received: $19.50");
  });
});
