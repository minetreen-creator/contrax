import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { FREE_ACCOUNT_RADAR_SCANS } from "./radar-config";
import { STARTER_FIRST_MONTH_NOTE } from "./starter-offer";
import {
  passConfirmationEmail,
  STARTER_PASS_NOTE,
  STARTER_PASS_PRODUCT_DESCRIPTION,
  STARTER_PASS_SUBMIT_MESSAGE,
} from "./starter-pass";

// Owner 2026-11-09 ("Priority 1 — fix the customer journey"): searching is free, a Basic account is
// free, and the $5 Starter pass is one payment for 30 days that ends on its own. No trial, and never
// a line that reads like a charge coming unless the buyer says no.
const read = (f: string) => readFileSync(f, "utf8");

describe("one offer story", () => {
  // Owner 2026-11-22: Starter is $19 a month. Every place that names the price says that it renews
  // and that the buyer can cancel; nowhere may still promise "nothing renews" for a new purchase.
  test("the Starter note is the same everywhere and says it renews until cancelled", () => {
    expect(STARTER_FIRST_MONTH_NOTE).toBe(STARTER_PASS_NOTE);
    expect(STARTER_PASS_NOTE).toBe("$19 a month. Renews each month until you cancel, and you can cancel in Settings.");
    expect(STARTER_PASS_PRODUCT_DESCRIPTION).toContain("charged each month until you cancel");
    // Owner 2026-12-02: the Stripe page says what the buyer came for before it says what it costs.
    expect(STARTER_PASS_PRODUCT_DESCRIPTION.startsWith("Open the official notice for every bid on Contrax, with the bid documents and agency contact that notice gives.")).toBe(true);
    expect(STARTER_PASS_SUBMIT_MESSAGE.startsWith("Your access starts as soon as you pay.")).toBe(true);
    expect(STARTER_PASS_SUBMIT_MESSAGE).toContain("Payments are not refunded.");
    expect(STARTER_PASS_SUBMIT_MESSAGE).toContain("$19 today and $19 each month after that, until you cancel");
    for (const f of [
      "src/lib/starter-offer.ts", "src/routes/signup.tsx", "src/routes/pricing/index.tsx", "src/routes/upgrade.tsx", "src/routes/copilot.tsx",
      "src/routes/compare/index.tsx", "src/routes/radar.tsx", "src/routes/bid.$bidId.tsx", "src/components/TrialEndedCard.tsx",
      "src/components/UnlockBidSheet.tsx", "src/components/StickyOfferBar.tsx", "src/components/HomeContractFinder.tsx",
      "src/components/CheckoutTrust.tsx", "src/lib/trial-emails.ts", "src/lib/announcement-email.ts", "src/lib/chat.ts",
      "src/lib/seo-landing.tsx", "src/lib/plan-gates.ts", "src/lib/email.ts", "src/lib/checkout-followup.ts", "src/lib/repeat-search.ts",
    ]) {
      const src = read(f).split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(l)).join("\n");
      expect({ f, hit: /nothing renews|no automatic renewal|no auto-renew|\$9,? once|\$19 one time/i.test(src) }).toEqual({ f, hit: false });
    }
  });

  test("no page or email says 'ask before charging' or 'then $19'", () => {
    const files = [
      "src/lib/starter-pass.ts", "src/lib/starter-offer.ts", "src/routes/signup.tsx", "src/routes/pricing/index.tsx",
      "src/routes/copilot.tsx", "src/routes/compare/index.tsx", "src/components/TrialEndedCard.tsx",
      "src/components/UnlockBidSheet.tsx", "src/lib/trial-emails.ts", "src/lib/announcement-email.ts", "src/lib/chat.ts",
    ];
    for (const f of files) {
      const src = read(f).split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(l)).join("\n");
      expect({ f, hit: /ask before charging|we ask before|then \$19(?!9)/i.test(src) }).toEqual({ f, hit: false });
    }
  });

  test("no visible trial promise is left", () => {
    for (const f of ["src/lib/ai-brief-allowance.ts", "src/components/RfpSummaryCard.tsx", "src/routes/from-the-ceo.tsx"]) {
      expect(read(f)).not.toContain("7-day Professional trial");
      expect(read(f)).not.toContain("our new 7-day trial");
    }
    expect(read("src/components/CEOPosts.tsx")).toContain("Past update: the 7-day trial (ended November 1, 2026)");
    expect(read("src/lib/plan-gates.ts")).toContain('"$79/mo"');
    expect(read("src/lib/pipeline-contacts.ts")).toContain('"Starter: $19 a month"');
  });

  test("free Basic shows the real search limit, and a free signup never says 'Cancel anytime'", () => {
    expect(FREE_ACCOUNT_RADAR_SCANS).toBe(5);
    for (const f of ["src/routes/signup.tsx", "src/lib/plan-features.ts", "src/routes/pricing/index.tsx"]) {
      expect(read(f)).not.toContain("2 Radar searches");
    }
    expect(read("src/routes/signup.tsx")).toContain('selectedPlan === "basic" ? "Free forever"');
  });

  test("the buyer gets the end date in writing, on screen and by email", () => {
    const mail = passConfirmationEmail(new Date("2026-12-09T15:00:00Z"));
    expect(mail.subject).toBe("Your Contrax Starter pass: 30 days, ends December 9. Nothing renews");
    expect(mail.text).toContain("You will not be charged again, and there is nothing to cancel.");
    expect(read("src/lib/starter-pass.server.ts")).toContain("await sendPassConfirmation(firstPurchase[0].email, new Date(ends), userId);");
    expect(read("src/routes/post-checkout.tsx")).toContain("Nothing renews</span>: on that day it simply ends");
    expect(read("src/lib/stripe.ts")).toContain("starterPass ? STARTER_PASS_SUBMIT_MESSAGE : passContinue ?");
  });
});

// Owner 2026-11-16: "$5 offers dont go far" — the $149 report is offered the moment someone has paid.
describe("the report offer after checkout", () => {
  const page = readFileSync("src/routes/post-checkout.tsx", "utf8");
  test("a paying member sees the prepared report, at the report's own price, linked to the real sample", () => {
    expect(page).toContain("{!savingsProduct && <ReportOffer />}");
    expect(page).toContain('href="/sample-report?source=post-checkout"');
    expect(page).toContain("Pipeline Snapshot · {REPORT_PRICE} once");
    expect(page).toContain("Emailed within {REPORT_DELIVERY}");
    expect(page).not.toContain("$149");
    expect(page).toContain('trackEvent("post_checkout_click", "sample_report")');
  });
  test("a pass buyer has time to read it, and the pass note still comes first", () => {
    expect(page).toContain("const PASS_REDIRECT_MS = 25_000;");
    expect(page).toContain("passEnd || monthlyNext ? PASS_REDIRECT_MS : 1500");
    expect(page.indexOf("Nothing renews</span>")).toBeLessThan(page.indexOf("{!savingsProduct && <ReportOffer />}"));
  });
});
