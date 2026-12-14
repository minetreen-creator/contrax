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
    expect(readFileSync("src/routes/bid.$bidId.tsx", "utf8")).toContain("<BidPrepOffer bidId={bid.id} dueDate={bid.prep_ok || bid.prep_federal ? bid.due_date : null} federal={!!bid.prep_federal} />");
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
    expect(route).toContain("bidPrepTierOffered(tier, bid.due_date)");
    expect(route).toContain("bidPrepTier(bid.source)");
    expect(bidPrepSource("sam_naics_561720")).toBe(false);
    expect(bidPrepSource("sam_gov")).toBe(false);
    expect(bidPrepSource("sba_subnet")).toBe(false);
    expect(bidPrepSource("wi_dot_bidders")).toBe(false);
    expect(bidPrepSource("fl_vendorlink")).toBe(true);
    expect(bidPrepSource(null)).toBe(false);
    const server = readFileSync("src/lib/bid-prep.server.ts", "utf8");
    expect(server).toContain("session.amount_total === bidPrepTerms(session.metadata?.prep_tier === \"federal\" ? \"federal\" : \"standard\").cents");
    expect(server).toContain("if (!isPaidBidPrepSession(session)) return \"not_paid\";");
    expect(server).toContain("session={CHECKOUT_SESSION_ID}");
    expect(server).toContain("id: BID_PREP_STRIPE_PRODUCT,");
    expect(server).toContain("await ensureBidPrepProduct(stripe, terms.tier);");
    expect(server).toContain("unit_amount: terms.cents,");
  });
});

test("the founder's note is on the home page", () => {
  const { BID_PREP_FOUNDER_NOTE } = require("./bid-prep");
  expect(BID_PREP_FOUNDER_NOTE).toContain("at least a month");
  expect(BID_PREP_FOUNDER_NOTE).toContain("missing signature");
  expect(require("node:fs").readFileSync("src/routes/index.tsx", "utf8")).toContain("{BID_PREP_FOUNDER_NOTE}");
});

describe("federal Bid Prep (owner 2026-12-09)", () => {
  const B = require("./bid-prep");
  test("$495, five business days, its own terms; state and local stay $199", () => {
    const f = B.bidPrepTerms("federal");
    expect(f.price).toBe("$495");
    expect(f.cents).toBe(49500);
    expect(f.delivery).toBe("5 business days");
    expect(f.includes).toHaveLength(4);
    expect(f.includes.join(" ")).toContain("not finished technical proposals");
    expect(B.BID_PREP_FEDERAL_BEFORE[0]).toContain("active SAM.gov registration");
    expect(B.BID_PREP_FEDERAL_BEFORE[1]).toContain("$950");
    expect(B.BID_PREP_FEDERAL_BEFORE[1]).toContain("$455");
    expect(f.guarantee).toContain("within 24 hours");
    expect(f.guarantee).not.toMatch(/disqualif|complian/i);
    expect(B.bidPrepTerms("standard").cents).toBe(19900);
    expect(B.bidPrepTerms(undefined).price).toBe("$199");
  });
  test("a SAM.gov bid is federal, a state bid is standard, the board and bidder lists are neither", () => {
    expect(B.bidPrepTier("sam_naics_561720")).toBe("federal");
    expect(B.bidPrepTier("sam_gov")).toBe("federal");
    expect(B.bidPrepTier("fl_vendorlink")).toBe("standard");
    expect(B.bidPrepTier("sba_subnet")).toBe(null);
    expect(B.bidPrepTier("wi_dot_bidders")).toBe(null);
    expect(B.bidPrepTier(null)).toBe(null);
  });
  test("the cutoff counts business days, skipping weekends and federal holidays", () => {
    const wed = new Date("2026-12-09T18:00:00Z"); // Wednesday
    expect(B.businessDaysUntil("2026-12-16T22:00:00Z", wed)).toBe(5);
    expect(B.bidPrepFederalOffered("2026-12-16T22:00:00Z", wed)).toBe(false);
    expect(B.businessDaysUntil("2026-12-18T22:00:00Z", wed)).toBe(7);
    expect(B.bidPrepFederalOffered("2026-12-18T22:00:00Z", wed)).toBe(true);
    // An order on a Thursday: seven calendar days is only five business days.
    expect(B.bidPrepFederalOffered("2026-12-17T22:00:00Z", new Date("2026-12-10T18:00:00Z"))).toBe(false);
    // Christmas Day is not a working day.
    expect(B.businessDaysUntil("2026-12-28T22:00:00Z", new Date("2026-12-21T18:00:00Z"))).toBe(4);
    expect(B.businessDaysUntil("2026-12-01T22:00:00Z", wed)).toBe(0);
    expect(B.businessDaysUntil(null, wed)).toBe(0);
  });
  test("the tier rides in the order's metadata and changes the notices", () => {
    const fed = { ...ORDER, tier: "federal" as const };
    expect(prepMetadata(fed).prep_tier).toBe("federal");
    expect(prepMetadata(ORDER).prep_tier).toBeUndefined();
    expect(prepFromMetadata(prepMetadata(fed))?.tier).toBe("federal");
    expect(prepFromMetadata(prepMetadata(ORDER))?.tier).toBeUndefined();
    expect(prepOwnerNotice(fed, "cs_1").subject).toContain("PAID $495 federal bid prep");
    expect(prepOwnerNotice(fed, "cs_1").text).toContain("$950");
    expect(prepOwnerNotice(ORDER, "cs_1").subject).toContain("PAID $199 bid prep");
    expect(prepAlert(fed, "cs_1", true).title).toContain("$495");
    expect(prepBuyerConfirmation(fed, "cs_1").text).toContain("SAM.gov");
    expect(prepBuyerConfirmation(ORDER, "cs_1").text).not.toContain("SAM.gov registration and UEI are required");
  });
  test("Stripe gets its own federal product and the bid page passes the federal flag", () => {
    const server = readFileSync("src/lib/bid-prep.server.ts", "utf8");
    expect(server).toContain('BID_PREP_FEDERAL_STRIPE_PRODUCT = "contrax_bid_prep_federal"');
    expect(server).toContain('name: "Contrax Federal Bid Prep"');
    expect(server).toContain("&tier=federal");
    const page = readFileSync("src/routes/bid.$bidId.tsx", "utf8");
    expect(page).toContain("prep_federal: bidPrepFederalSource(r.source),");
    expect(page).toContain("<BidPrepTopLine bidId={bid.id} dueDate={bid.prep_ok || bid.prep_federal ? bid.due_date : null} federal={!!bid.prep_federal} />");
    // The first-bid steps still key off the state-and-local flag, so federal pages keep their federal guide.
    expect(page).toContain("federal={!bid.prep_ok}");
  });
});

test("the front page shows Bid Prep with both prices and the founder's note (owner 2026-12-09)", () => {
  const home = readFileSync("src/routes/index.tsx", "utf8");
  expect(home).toContain("<HomeBidPrepTeaser />");
  expect(home).toContain('href="/prep?source=home"');
  const teaser = home.slice(home.indexOf("function HomeBidPrepTeaser()"), home.indexOf("function HomeBidPrep()"));
  expect(teaser).toContain("{BID_PREP_PRICE}");
  expect(teaser).toContain("{BID_PREP_FEDERAL_PRICE}");
  expect(teaser).toContain("{BID_PREP_FOUNDER_NOTE}");
});

test("the contracts-ending list on the front page says who it is for (owner 2026-12-09)", () => {
  const home = readFileSync("src/routes/index.tsx", "utf8");
  expect(home).toContain('HOME_ENDING_AUDIENCE = "For suppliers, primes and sales teams"');
  expect(home).toContain("{HOME_ENDING_AUDIENCE}");
});

describe("prepAfterNotice", () => {
  test("names the tier's own price and delivery time", async () => {
    const { prepAfterNotice, BID_PREP_PRICE, BID_PREP_DELIVERY, BID_PREP_FEDERAL_PRICE, BID_PREP_FEDERAL_DELIVERY } = await import("./bid-prep");
    const s = prepAfterNotice("standard");
    expect(s.button).toContain(BID_PREP_PRICE);
    expect(s.body).toContain(BID_PREP_DELIVERY);
    const f = prepAfterNotice("federal");
    expect(f.button).toContain(BID_PREP_FEDERAL_PRICE);
    expect(f.body).toContain(BID_PREP_FEDERAL_DELIVERY);
    expect(f.body).not.toContain(BID_PREP_DELIVERY + " ");
  });
  test("never promises a win or a price", async () => {
    const { prepAfterNotice } = await import("./bid-prep");
    for (const t of ["standard", "federal"] as const) {
      const w = prepAfterNotice(t);
      expect(`${w.heading} ${w.body}`).not.toMatch(/guarantee|win |we price/i);
      expect(w.body).toContain("You set your price");
    }
  });
});

describe("a bid that names its contractor license is not offered to a stranger (owner 2026-12-14)", () => {
  const { namesALicenseClass, PREP_OUTREACH_LICENSE } = require("./bid-prep");
  test("the reply that prompted it, and the usual ways notices say it", () => {
    for (const t of [
      "This solicitation requires a General B license.",
      "Contractor must hold a valid Class A Contractor license at the time of bid.",
      "Bidders shall possess a C-20 license issued by the CSLB.",
      "A California contractor's license, Class B, is required.",
      "License classification: C-10",
      "Requires a class 'A' general engineering contractor license",
    ]) expect(namesALicenseClass(t)).toBe(true);
  });
  test("ordinary wording is left alone", () => {
    for (const t of [
      "HVAC split system replacement at the public works building.",
      "Contractor must be licensed and insured in the State of Virginia.",
      "Provide a copy of your business license.",
      "Building B roof replacement, Phase C-2 of the campus plan.",
      "Class A office space cleaning.",
      "",
    ]) expect(namesALicenseClass(t)).toBe(false);
    expect(namesALicenseClass(null)).toBe(false);
  });
  test("the pattern uses nothing Postgres and JavaScript read differently, and the job applies it", () => {
    expect(PREP_OUTREACH_LICENSE).not.toMatch(/\\\\[bBmMyYdws]/);
    const job = require("node:fs").readFileSync("src/jobs/prep-outreach.ts", "utf8");
    expect(job).toContain("!~* ${PREP_OUTREACH_LICENSE}");
  });
});
