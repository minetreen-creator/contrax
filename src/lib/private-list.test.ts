import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PRIVATE_LIST_CENTS, PRIVATE_LIST_PRICE, PRIVATE_LIST_TERMS, privateListOwnerNotice, privateListWelcome } from "./private-list";

test("the private projects list is $99 a month and never says cancel anytime", () => {
  expect(PRIVATE_LIST_CENTS).toBe(9900);
  expect(PRIVATE_LIST_PRICE).toBe("$99 a month");
  const all = [PRIVATE_LIST_TERMS, privateListWelcome().text, readFileSync("src/routes/private-projects.tsx", "utf8")].join("\n");
  expect(all.toLowerCase()).not.toContain("cancel anytime");
  expect(PRIVATE_LIST_TERMS).toContain("not refunded");
});

test("the page gives nothing away and names no price but the list's", () => {
  const page = readFileSync("src/routes/private-projects.tsx", "utf8");
  expect(page).not.toMatch(/\bfree\b/i);
  expect(page).not.toContain("$149");
});

test("the owner hears about a new subscriber, a cancellation and a failed payment", () => {
  expect(privateListOwnerNotice("started", "cs_1", "a@b.co").subject).toContain("Paid");
  expect(privateListOwnerNotice("cancelled", "sub_1", null).text).toContain("cancelled");
  expect(privateListOwnerNotice("payment_failed", "in_1", null).text).toContain("payment failed");
});

test("the webhook hands this product's events to its own step before the plan flow", () => {
  expect(readFileSync("src/lib/stripe.ts", "utf8")).toContain("handlePrivateListEvent(event)");
});
