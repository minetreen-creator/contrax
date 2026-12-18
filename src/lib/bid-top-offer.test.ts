import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { bidTopLockLine, bidTopTerms, BID_TOP_ALSO, BID_TOP_HEADLINE, PRICE_AGAINST_OTHERS, BID_PAGE_PACK_DETAIL } from "./bid-top-offer";
import { BID_PACK_FILES } from "./bid-pack";

const page = readFileSync(new URL("../routes/bid.$bidId.tsx", import.meta.url), "utf8");

test("the first screen of a locked bid says what is locked and shows one full-width button", () => {
  expect(BID_TOP_HEADLINE).toBe("Get What You Need to Bid on This Contract");
  expect(bidTopLockLine(false)).toContain("step-by-step guide to submitting your bid");
  expect(bidTopLockLine(true)).toContain("agency contact information");
  expect(bidTopTerms(12)).toBe("$12 a month opens every bid in every state and every trade. One price, no extra fees.");
  expect(bidTopTerms(12)).not.toMatch(/everything|fine print|cancel anytime/i);
  expect(page).toContain("{BID_TOP_HEADLINE}");
  expect(page).toContain("{bidTopTerms(pass ? STARTER_FIRST_MONTH_PRICE : STARTER_PASS_CONTINUE_PRICE)}");
  expect(bidTopLockLine(false)).not.toContain("contact");
  expect(BID_TOP_ALSO).not.toContain("Cancel anytime");
  expect(page).toContain("{bidTopLockLine(!!bid.has_contact)}");
  // Owner 2026-12-11: the button now names what is bought and its price (src/lib/bid-urgent-lock.ts).
  expect(page).toContain("{urgentButton(price)}");
  expect(page).toContain("{BID_TOP_ALSO}");
  // Same event and same confirm step as before, so the console's money panel still counts it.
  expect(page).toContain('trackEvent("bid_top_starter_click", locked ? "new" : "members");');
  // The button comes before the job summary.
  expect(page.indexOf("{urgentButton(price)}")).toBeLessThan(page.indexOf('aria-label="What the job is"'));
});

test("the paperwork pack is offered on the bid page, with the real price and file count", () => {
  expect(page).toContain("href={`${BID_PACK_PATH}?source=bid`}");
  expect(page).toContain('trackEvent("bid_pack_click", String(bid.id))');
  expect(page).toContain("{BID_PACK_NAME}, {BID_PACK_PRICE} →");
  // "three more" must stay true: three files are named and the pack holds six.
  expect(BID_PACK_FILES.length).toBe(6);
  expect(BID_PAGE_PACK_DETAIL).toContain("three more Word files");
});

test("the price line says most, never all, and carries today's price", () => {
  expect(PRICE_AGAINST_OTHERS).toBe("Most bid services charge $50 to $275.");
  expect(PRICE_AGAINST_OTHERS.toLowerCase()).not.toContain("cheapest");
});
