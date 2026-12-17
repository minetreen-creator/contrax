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

import { INSURANCE_REFERRAL_DEFAULT_URL, cleanReferralUrl as cleanUrl2, insuranceReferralFor as referralFor2 } from "./insurance-referral";
import { readFileSync as readFile2 } from "node:fs";

test("the approved partner link is a real https link and shows on a construction bid", () => {
  expect(cleanUrl2(INSURANCE_REFERRAL_DEFAULT_URL)).toBe(INSURANCE_REFERRAL_DEFAULT_URL);
  expect(referralFor2("Construction", INSURANCE_REFERRAL_DEFAULT_URL)).toBe(INSURANCE_REFERRAL_DEFAULT_URL);
  expect(referralFor2("IT Services", INSURANCE_REFERRAL_DEFAULT_URL)).toBeNull();
  expect(readFile2(new URL("../routes/bid.$bidId.tsx", import.meta.url), "utf8")).toContain("process.env.INSURANCE_REFERRAL_URL || INSURANCE_REFERRAL_DEFAULT_URL");
});

test("the homepage shows the insurance row with its disclosure, marked as a sponsored link, and promises nothing of the partner's", () => {
  const card = readFile2(new URL("../components/HomeInsurance.tsx", import.meta.url), "utf8");
  expect(card).toContain("INSURANCE_REFERRAL_DISCLOSURE");
  expect(card).toContain('rel="sponsored noopener noreferrer"');
  expect(card).not.toMatch(/cheapest|lowest|save \d|in minutes|guarantee/i);
  expect(readFile2(new URL("../components/HomeV3.tsx", import.meta.url), "utf8")).toContain("<HomeInsurance />");
});
