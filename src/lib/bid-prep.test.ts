import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { BID_PREP_MIN_DAYS, BID_PREP_PRICE, BID_PREP_PRICE_CENTS, bidPrepOffered, cleanPrepRequest, prepAlert, prepBuyerConfirmation, prepFromMetadata, prepMetadata, prepOwnerNotice, bidPrepSource, cleanIntake, intakeNotice, intakeUrl, INTAKE_FIELDS, BID_PREP_YOU_PROVIDE, BID_PREP_INCLUDES, type BidPrepOrder } from "./bid-prep";

const NOW = new Date("2026-11-17T15:00:00Z");
const ORDER: BidPrepOrder = { email: "owner@acmeclean.com", company: "Acme Cleaning LLC", bidId: 2301967, bidTitle: "Stow Road Sidewalk Improvements", agency: "City of Hudson", due: "2026-12-08T19:00:00.000Z" };

describe("bid prep", () => {
  test("the price is $199 in both forms", () => {
    expect(BID_PREP_PRICE).toBe("$199");
    expect(BID_PREP_PRICE_CENTS).toBe(19900);
  });
  test("offered only with a week or more left", () => {
    expect(bidPrepOffered("2026-12-08T19:00:00Z", NOW)).toBe(true);
    expect(bidPrepOffered(new Date(NOW.getTime() + BID_PREP_MIN_DAYS * 86_400_000), NOW)).toBe(true);
    expect(bidPrepOffered(new Date(NOW.getTime() + (BID_PREP_MIN_DAYS - 1) * 86_400_000), NOW)).toBe(false);
    expect(bidPrepOffered("2026-11-01T00:00:00Z", NOW)).toBe(false);
    expect(bidPrepOffered(null, NOW)).toBe(false);
    expect(bidPrepOffered("not a date", NOW)).toBe(false);
  });
  test("a request needs a real email, a company and a bid id", () => {
    expect(cleanPrepRequest({ email: " Owner@AcmeClean.com ", company: "Acme  Cleaning LLC", bidId: "2301967" })).toEqual({ email: "owner@acmeclean.com", company: "Acme Cleaning LLC", bidId: 2301967 });
    expect(cleanPrepRequest({ email: "nope", company: "Acme", bidId: 1 })).toBeNull();
    expect(cleanPrepRequest({ email: "a@b.co", company: "", bidId: 1 })).toBeNull();
    expect(cleanPrepRequest({ email: "a@b.co", company: "Acme", bidId: 0 })).toBeNull();
    expect(cleanPrepRequest(null)).toBeNull();
  });
  test("an order survives the trip through Stripe metadata", () => {
    expect(prepFromMetadata(prepMetadata(ORDER))).toEqual(ORDER);
    expect(prepFromMetadata({ product: "pipeline_report" })).toBeNull();
    for (const v of Object.values(prepMetadata({ ...ORDER, bidTitle: "x".repeat(900) }))) expect(v.length).toBeLessThanOrEqual(500);
  });
  test("the owner notice and the buyer email carry the bid, the deadline and the questions", () => {
    const owner = prepOwnerNotice(ORDER, "cs_test_1");
    expect(owner.subject).toContain("PAID $199");
    expect(owner.text).toContain("https://www.contrax.company/bid/2301967");
    expect(owner.text).toContain("December 8, 2026");
    const buyer = prepBuyerConfirmation(ORDER);
    expect(buyer.text).toContain("Stow Road Sidewalk Improvements");
    expect(buyer.text).toContain("full refund");
    expect(buyer.text).toContain("Do not send tax ID, bank or card numbers by email");
    expect(buyer.text).toContain("We cannot promise you will win");
    expect(buyer.text).toContain("We do not price the job, do engineering or write technical proposals");
    expect(buyer.text).toContain("start when you send your company details");
    expect(prepBuyerConfirmation(ORDER, "cs_test_abc123456789").text).toContain(intakeUrl("cs_test_abc123456789"));
  });
  test("the intake form needs its required answers and never asks for tax or bank numbers", () => {
    const full = { legalName: "Acme Cleaning LLC", address: "1 Main St, Akron, OH", phone: "330-555-0100", signer: "Pat Doe, Owner", years: "6", employees: "12", uei: "", cage: "", licenses: "", pastJobs: "Hudson schools, 2025, $80k, nightly cleaning" };
    expect(cleanIntake(full)?.legalName).toBe("Acme Cleaning LLC");
    expect(cleanIntake({ ...full, pastJobs: "" })).toBeNull();
    expect(cleanIntake({ ...full, uei: undefined })?.uei).toBe("");
    expect(INTAKE_FIELDS.some((f) => /tax|ein|ssn|bank|routing|card/i.test(`${f.name} ${f.label}`))).toBe(false);
    const n = intakeNotice(ORDER, cleanIntake(full)!, "cs_1");
    expect(n.text).toContain("Hudson schools, 2025");
    expect(n.text).toContain("(left blank)");
    expect(BID_PREP_YOU_PROVIDE.join(" ")).toContain("prices for labor and materials");
  });
  test("Mission Control hears about a started and a paid order under different tags", () => {
    expect(prepAlert(ORDER, "cs_1", false).tag).not.toBe(prepAlert(ORDER, "cs_1", true).tag);
    expect(prepAlert(ORDER, "cs_1", true).title).toContain("$199");
  });
  test("the bid page shows the offer, the webhook handles it and checkout reads the bid itself", () => {
    expect(readFileSync("src/routes/bid.$bidId.tsx", "utf8")).toContain("<BidPrepOffer bidId={bid.id} dueDate={bid.prep_ok ? bid.due_date : null} />");
    expect(readFileSync("src/lib/stripe.ts", "utf8")).toContain("handleBidPrepEvent(event)");
    expect(readFileSync("src/routes/radar.tsx", "utf8")).toContain('href="/prep?source=radar"');
    expect(readFileSync("src/lib/email.ts", "utf8")).toContain("https://www.contrax.company/prep?source=bid_email");
    expect(readFileSync("src/routes/prep.tsx", "utf8")).toContain("utm_campaign=bid_prep#bid-prep");
    const home = readFileSync("src/routes/index.tsx", "utf8");
    expect(home).toContain("<HomeBidPrep />");
    expect(home).toContain("{BID_PREP_INCLUDES.map(");
    // Owner 2026-11-18: the price-sheet check is arithmetic and completeness; the price stays the buyer's.
    expect(BID_PREP_INCLUDES.some((l) => l.startsWith("A check of your finished price sheet"))).toBe(true);
    expect(BID_PREP_YOU_PROVIDE[0]).toContain("We do not price the job");
    const route = readFileSync("src/routes/api/bid-prep/checkout.ts", "utf8");
    expect(route).toContain("FROM bids WHERE id = ${req.bidId}");
    expect(route).toContain("bidPrepOffered(bid.due_date)");
    expect(route).toContain("bidPrepSource(bid.source)");
    expect(bidPrepSource("sam_naics_561720")).toBe(false);
    expect(bidPrepSource("sam_gov")).toBe(false);
    expect(bidPrepSource("sba_subnet")).toBe(false);
    expect(bidPrepSource("wi_dot_bidders")).toBe(false);
    expect(bidPrepSource("fl_vendorlink")).toBe(true);
    expect(bidPrepSource(null)).toBe(false);
    const server = readFileSync("src/lib/bid-prep.server.ts", "utf8");
    expect(server).toContain("session.amount_total === BID_PREP_PRICE_CENTS");
    expect(server).toContain("if (!isPaidBidPrepSession(session)) return \"not_paid\";");
    expect(server).toContain("session={CHECKOUT_SESSION_ID}");
    expect(server).toContain("product: BID_PREP_STRIPE_PRODUCT,");
    expect(server).toContain("await ensureBidPrepProduct(stripe);");
    expect(server).toContain("unit_amount: BID_PREP_PRICE_CENTS,");
  });
});

test("the founder's note explains why federal bids are left out, on the home page", () => {
  const { BID_PREP_FOUNDER_NOTE } = require("./bid-prep");
  expect(BID_PREP_FOUNDER_NOTE).toContain("at least a month");
  expect(BID_PREP_FOUNDER_NOTE).toContain("state, county, city and school bids");
  expect(require("node:fs").readFileSync("src/routes/index.tsx", "utf8")).toContain("{BID_PREP_FOUNDER_NOTE}");
});
