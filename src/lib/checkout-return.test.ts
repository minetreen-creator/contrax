import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { CHECKOUT_BACK_LINE, CHECKOUT_IMAGE, checkoutKind, checkoutMarket, checkoutReturnUrls, thanksCopy } from "./checkout-return";

test("after paying, a buyer lands on the thanks screen with their city; after backing out, on the offer (owner 2026-12-23)", () => {
  expect(checkoutReturnUrls("pass", ["New Orleans"])).toEqual({ success: "https://www.contrax.company/thanks?kind=pass&market=New%20Orleans", cancel: "https://www.contrax.company/pricing?order=cancelled&market=New%20Orleans#pass" });
  expect(checkoutReturnUrls("report")).toEqual({ success: "https://www.contrax.company/thanks?kind=report", cancel: "https://www.contrax.company/pricing?order=cancelled" });
  expect(checkoutReturnUrls("plan", ["Dallas", "Houston"]).success).toBe("https://www.contrax.company/thanks?kind=plan");
  expect(checkoutKind("nonsense")).toBe("plan");
  expect(checkoutMarket("Nowhere")).toBeNull();
  expect(checkoutMarket("Dallas")).toBe("Dallas");
  const server = readFileSync("src/lib/private-list.server.ts", "utf8");
  expect(server.match(/images: \[CHECKOUT_IMAGE\]/g)?.length).toBe(3);
  expect(server).not.toContain("?started=1");
  expect(CHECKOUT_IMAGE).toMatch(/^https:\/\/www\.contrax\.company\/media\//);
  expect(readFileSync("src/components/PrivatePlans.tsx", "utf8")).toContain("{CHECKOUT_BACK_LINE}");
  expect(CHECKOUT_BACK_LINE).not.toMatch(/\bfree\b|cancel anytime/i);
});

test("the thanks screen names the city and count for a pass, and promises only what the terms do", () => {
  const p = thanksCopy("pass", "Dallas", 863);
  expect(p.head).toBe("You're in. Your Dallas–Fort Worth list is on its way.");
  expect(p.sub).toBe("863 private projects in Dallas–Fort Worth, in your inbox within minutes.");
  expect(thanksCopy("pass", null, null).sub).toContain("within minutes");
  expect(thanksCopy("plan", "Dallas", 863).sub).toContain("within one business day");
  expect(thanksCopy("report", null, null).steps[2]).toContain("sent once");
  for (const k of ["pass", "report", "plan"] as const) expect(JSON.stringify(thanksCopy(k, "Dallas", 5))).not.toMatch(/\bfree\b|cancel anytime|guarantee/i);
});
