import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { notAFit, BID_PREP_PRICE, memberPrepOffer, memberPrepPick, PREP_OUTREACH_MIN_DAYS, BID_PREP_MIN_DAYS, PREP_OUTREACH_TRADES, prepOutreachBody, prepOutreachSubject } from "./bid-prep";
import { outreachEmail } from "./outreach";

describe("Bid Prep offers sent to people (owner 2026-12-01)", () => {
  test("the member email names the bid they opened, the price and the page", () => {
    const m = memberPrepOffer({ title: "Custodial Services for the Main Courthouse", agency: "Sedgwick County", due: "2026-12-16T22:00:00Z", bidId: 42 });
    expect(m.subject).toContain("Custodial Services for the Main Courthouse");
    expect(m.subject).toContain(BID_PREP_PRICE);
    expect(m.text).toContain("due December 16");
    expect(m.text).toContain("www.contrax.company/bid/42");
    expect(m.text).toContain("We cannot promise you will win.");
    expect(m.text).toContain('Reply "stop"');
  });
  test("the member email goes only to a paying member, for a bid we prepare, at most once a week", () => {
    const src = readFileSync("src/lib/member-bid-activity.server.ts", "utf8");
    expect(src).toContain("!row.paying");
    expect(src).toContain("!bidPrepSource(row.source) || !bidPrepOffered(row.due_date)");
    expect(src).toContain("MEMBER_PREP_OFFER_DAYS");
    expect(src).toContain("outreach_suppressions");
  });
  test("the email to a contract holder is about one bid and does not name the agency", () => {
    const body = prepOutreachBody({ business: "Acme Cleaning", tradeLabel: "janitorial", place: "Kansas", title: "City-Wide Janitorial Services", due: "2026-12-18", bidUrl: "https://www.contrax.company/bid/7" }).join("\n");
    expect(body).toContain("Acme Cleaning already holds a government janitorial contract");
    expect(body).toContain('"City-Wide Janitorial Services" is open for bids in Kansas and closes December 18');
    expect(body).toContain(BID_PREP_PRICE);
    expect(prepOutreachSubject("janitorial", "Kansas", "2026-12-18")).toBe("Open janitorial bid in Kansas, due December 18: we can prepare it");
  });
  test("a stranger is only offered a bid with more room than the Bid Prep minimum", () => {
    expect(PREP_OUTREACH_MIN_DAYS).toBeGreaterThan(BID_PREP_MIN_DAYS);
    expect(Object.keys(PREP_OUTREACH_TRADES).slice(0, 3)).toEqual(["janitorial", "landscaping", "security-guard"]);
    expect(Object.keys(PREP_OUTREACH_TRADES)).toContain("construction");
  });
  test("the outreach system writes the bidprep kind", () => {
    const m = outreachEmail({ kind: "bidprep", business: "Acme Cleaning", bidId: 7, bidTitle: "City-Wide Janitorial Services", buyer: null, due: "2026-12-18", tradeLabel: "janitorial", postalAddress: "1 Main St", unsubscribeUrl: "https://www.contrax.company/api/outreach/unsubscribe?t=x", contactId: 3, place: "Kansas" });
    expect(m.subject).toBe("Open janitorial bid in Kansas, due December 18: we can prepare it");
    expect(m.text).toContain("/bid/7?utm_source=email");
    expect(m.text).toContain("unsubscribe");
    const job = readFileSync("src/jobs/prep-outreach.ts", "utf8");
    expect(job).toContain("source NOT LIKE 'sam%'");
    expect(job).not.toMatch(/console\.log\([^)]*\$\{email\}/);
  });
});

describe("Bid Prep in the first screen of a bid page (owner 2026-12-01)", () => {
  test("the line sits right under the unlock box and opens the offer below", () => {
    const page = readFileSync("src/routes/bid.$bidId.tsx", "utf8");
    expect(page.indexOf("<BidPrepTopLine")).toBeGreaterThan(page.indexOf("{BID_TOP_ALSO}"));
    expect(page.indexOf("<BidPrepTopLine")).toBeLessThan(page.indexOf('aria-label="What the job is"'));
    const c = readFileSync("src/components/BidPrepOffer.tsx", "utf8");
    expect(c).toContain('trackEvent("bid_prep_top_click"');
    expect(c).toContain('window.location.hash === "#bid-prep"');
  });
});

describe("a holder's name is checked against the trade it is written to about", () => {
  test("a trucking firm is not a landscaper, but it is a trucker", () => {
    expect(notAFit("WHITE GLOVE TRUCKING LLC", "landscaping")).toBe(true);
    expect(notAFit("WHITE GLOVE TRUCKING LLC", "trucking")).toBe(false);
    expect(notAFit("ACME CONSTRUCTION INC", "construction")).toBe(false);
    expect(notAFit("ACME CONSTRUCTION INC", "janitorial")).toBe(true);
    expect(notAFit("CARDINAL RECRUITING LLC", "construction")).toBe(true);
    expect(notAFit("MIDWEST MOWING, INC.", "landscaping")).toBe(false);
  });
});

describe("a state-and-trade page sends its main button to its own bids (owner 2026-12-01)", () => {
  test("the button jumps to the list when the page has bids", () => {
    const page = readFileSync("src/routes/contracts-in.$state_.$trade.tsx", "utf8");
    expect(page).toContain("listCta={data.count > 0 && !endingFirst ?");
    const lib = readFileSync("src/lib/seo-landing.tsx", "utf8");
    // Owner 2026-12-20: Contrax sells private projects only, so the main button now goes to that list.
    expect(lib).toContain("href={PRIVATE_LIST_HREF}");
    expect(lib).toContain('<section id={REGION_BIDS_ANCHOR}');
  });
});

describe("memberPrepPick (owner 2026-12-04)", () => {
  test("names the bid, the price and the refund promise as the bid page words it", () => {
    const m = memberPrepPick({ title: "Courthouse Mowing", due: "2026-12-15T22:00:00Z", bidId: 7 });
    expect(m.subject).toBe("I can do the paperwork on this one for you");
    expect(m.text).toContain('"Courthouse Mowing", due December 15');
    expect(m.text).toContain(BID_PREP_PRICE);
    expect(m.text).toContain("after you have sent your details");
    expect(m.text).toContain("www.contrax.company/bid/7");
    expect(m.text).not.toContain("BidNet");
  });
});
