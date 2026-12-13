import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  BID_DESK_INCLUDES, BID_DESK_LIMITS, BID_DESK_PRICE, BID_DESK_PRICE_CENTS, BID_DESK_PRODUCT,
  bidDeskFromMetadata, bidDeskMetadata, bidDeskNotice, bidDeskWelcome, cleanBidDeskOrder,
} from "./bid-desk";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const order = { email: "office@example.com", company: "Acme Roofing", trade: "Roofing", area: "Chester, VA, within 50 miles" };

describe("Contrax Bid Desk", () => {
  test("the price is $249 a month, in words and in cents", () => {
    expect(BID_DESK_PRICE).toBe("$249");
    expect(BID_DESK_PRICE_CENTS).toBe(24900);
    const server = read("./bid-desk.server.ts");
    expect(server).toContain('mode: "subscription"');
    expect(server).toContain('recurring: { interval: "month" }');
  });
  test("an order needs an email, a company, a trade and an area; it survives the trip through Stripe", () => {
    expect(cleanBidDeskOrder({ ...order, email: "nope" })).toBeNull();
    expect(cleanBidDeskOrder({ ...order, area: "" })).toBeNull();
    expect(cleanBidDeskOrder({ ...order, email: " Office@Example.com " })?.email).toBe("office@example.com");
    expect(bidDeskFromMetadata(bidDeskMetadata(order))).toEqual(order);
    expect(bidDeskFromMetadata({ product: "contrax_managed" })).toBeNull();
    expect(bidDeskMetadata(order).product).toBe(BID_DESK_PRODUCT);
  });
  test("it promises the work, not the win, and never says cancel anytime or money back", () => {
    expect(BID_DESK_LIMITS).toContain("We cannot promise you will win work.");
    const all = `${read("../routes/bid-desk.tsx")} ${read("./bid-desk.ts")}`;
    expect(all).not.toMatch(/cancel anytime|money back|guaranteed? to win|risk[- ]free/i);
    expect(BID_DESK_INCLUDES.map((f) => f.name)).toContain("One bid prepared each month");
    expect(bidDeskWelcome(order).text).toContain(BID_DESK_LIMITS);
  });
  test("the owner is told when a client starts, cancels or a payment fails", () => {
    const started = bidDeskNotice(order, "started", "cs_1");
    expect(started.subject).toBe("NEW CLIENT: Contrax Bid Desk, Acme Roofing");
    expect(started.text).toContain("Chester, VA, within 50 miles");
    expect(bidDeskNotice(order, "cancelled", "sub_1").subject).toBe("Contrax Bid Desk cancelled: Acme Roofing");
    expect(bidDeskNotice(order, "payment_failed", "in_1").title).toContain("payment failed");
  });
  test("its Stripe events are taken before the plan flow, and before Contrax Managed", () => {
    const stripe = read("./stripe.ts");
    expect(stripe.indexOf("handleBidDeskEvent(event)")).toBeGreaterThan(-1);
    expect(stripe.indexOf("handleBidDeskEvent(event)")).toBeLessThan(stripe.indexOf("handleManagedEvent(event)"));
  });
});

test("the Bid Desk owns the follow-up after the opening, without promising an answer", () => {
  const { BID_DESK_FOLLOW_UP, BID_DESK_FOLLOW_UP_LIMIT, bidDeskWelcome, bidDeskNotice } = require("./bid-desk");
  expect(BID_DESK_INCLUDES.map((f) => f.name)).toContain("We follow up after the opening");
  expect(BID_DESK_FOLLOW_UP).toContain("bid tabulation");
  expect(BID_DESK_FOLLOW_UP).toContain("by email");
  expect(BID_DESK_FOLLOW_UP.toLowerCase()).not.toContain("call");
  expect(BID_DESK_FOLLOW_UP_LIMIT).toContain("never publish");
  const o = { email: "a@b.co", company: "Acme Roofing", trade: "roofing", area: "Chester, VA, within 50 miles" };
  expect(bidDeskWelcome(o).text).toContain(BID_DESK_FOLLOW_UP);
  expect(bidDeskWelcome(o).text).toContain(BID_DESK_FOLLOW_UP_LIMIT);
  expect(bidDeskNotice(o, "started", "sub_1").text).toContain("bid tabulation");
});
