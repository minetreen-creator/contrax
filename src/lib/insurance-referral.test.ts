import { expect, test } from "bun:test";
import { cleanReferralUrl, insuranceReferralFor, insuranceReferralLabel, INSURANCE_REFERRAL_DISCLOSURE } from "./insurance-referral";

test("the insurance row is off until an https partner link is set, and shows only on trade work", () => {
  expect(insuranceReferralFor("Construction", "")).toBeNull();
  expect(insuranceReferralFor("Construction", undefined)).toBeNull();
  expect(insuranceReferralFor("Construction", "http://example.com/x")).toBeNull();
  expect(insuranceReferralFor("Construction", "javascript:alert(1)")).toBeNull();
  expect(insuranceReferralFor("Construction", "not a link")).toBeNull();
  const link = "https://partner.example.com/c/123/456";
  expect(insuranceReferralFor("Construction", link)).toBe(link);
  expect(insuranceReferralFor("janitorial", ` ${link} `)).toBe(link);
  expect(insuranceReferralFor("IT Services", link)).toBeNull();
  expect(insuranceReferralFor("Other", link)).toBeNull();
  expect(insuranceReferralFor(null, link)).toBeNull();
  expect(cleanReferralUrl("https://localhost/x")).toBeNull();
});

test("the click is logged with the bid and its trade, and the row says it is a partner link", () => {
  expect(insuranceReferralLabel(2749347, "Construction")).toBe("2749347|Construction");
  expect(insuranceReferralLabel(5, null)).toBe("5|unknown");
  expect(INSURANCE_REFERRAL_DISCLOSURE).toContain("referral fee");
});
