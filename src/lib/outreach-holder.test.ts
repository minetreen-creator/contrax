import { describe, expect, test } from "bun:test";

// Owner 2026-11-16: "we need to reach agencies" (bigger contractors), "go with the $149 bridge",
// "maybe find bigger companies for the $499 offer too".
describe("holder emails", () => {
  const base = {
    kind: "holder" as const, business: "Acme Facility Services, Inc.", bidId: 0,
    bidTitle: "52 openly bid federal Janitorial contracts in New York end in the next 12 months",
    due: "2027-03-31", tradeLabel: "Janitorial", postalAddress: "1 Main St", unsubscribeUrl: "https://x/u", contactId: 7, place: "New York",
  };

  test("the tier follows the size of what is ending", async () => {
    const { holderTier, packHolder, unpackHolder, HOLDER_MIN_TOTAL } = await import("./outreach");
    expect(HOLDER_MIN_TOTAL).toBe(1_000_000);
    expect(holderTier(4_000_000, 1)).toBe("report");
    expect(holderTier(12_000_000, 1)).toBe("managed");
    expect(holderTier(2_000_000, 3)).toBe("managed");
    const packed = packHolder("trade=janitorial&state=NY", "managed", "Public Buildings | Service");
    expect(unpackHolder(packed)).toEqual({ query: "trade=janitorial&state=NY", tier: "managed", agency: "Public Buildings   Service", mode: "ending" });
    expect(unpackHolder(null)).toEqual({ query: "", tier: "report", agency: null, mode: "ending" });
    // Rows queued before the mode existed have three parts and stay "ending".
    expect(unpackHolder("trade=janitorial&state=NY|report|GSA").mode).toBe("ending");
  });

  // Owner 2026-12-15: "make it a great sales pitch", then "yearly plan pitch instead".
  const SALE = Date.UTC(2026, 11, 16);
  const AFTER = Date.UTC(2027, 0, 10);

  test("the email turns their ending contract into a list of everyone else's, with one link and the yearly plan", async () => {
    const { outreachEmail, packHolder } = await import("./outreach");
    const e = outreachEmail({ ...base, nowMs: SALE, buyer: packHolder("trade=janitorial&state=NY", "report", "Public Buildings Service") });
    expect(e.subject).toBe("Your Public Buildings Service contract ends Mar 31, 2027, and it is on a public list");
    expect(e.text).toContain("Acme Facility Services, Inc.'s janitorial contract with Public Buildings Service ends Mar 31, 2027.");
    expect(e.text).toContain("Any competitor who wants that work can find it today and start preparing to bid against you.");
    expect(e.text).toContain("You can do the same to them.");
    expect(e.text).toContain("Losing one rebid you did not see coming costs far more than this ever will.");
    expect(e.text).toContain("less than it costs to prepare a single bid");
    expect(e.text).toContain("52 openly bid federal Janitorial contracts in New York end in the next 12 months, yours and 51 others.");
    expect(e.text).toContain("/contracts-ending/new-york/janitorial?");
    expect(e.text).toContain("A full year is $69 if you start by January 2 (regularly $90), which works out to $5.75 a month.");
    expect(e.text).toContain("please forward it to whoever finds your next contract");
    // One offer and one link: no report, no monthly plan, no sample.
    expect(e.text).not.toContain("$149");
    expect(e.text).not.toContain("$499");
    expect(e.text).not.toContain("/sample-report");
    expect(e.text).not.toContain("/teams?");
    expect(e.text.match(/https:\/\/www\.contrax\.company\//g)!.length).toBe(1);
    // Never promised in the pitch: a refund, cancelling at any time, or anything free.
    expect(e.text.split("Nathaniel Minetree")[0]).not.toMatch(/cancel|refund|money back|free/i);
    // One signature, the one every outreach email carries.
    expect(e.text.match(/Nathaniel Minetree/g)!.length).toBe(1);
  });

  test("every holder gets the same offer whatever its size, and the holiday price is named only while the sale runs", async () => {
    const { outreachEmail, packHolder, holderYearlyLine } = await import("./outreach");
    const big = outreachEmail({ ...base, nowMs: SALE, buyer: packHolder("trade=janitorial&state=NY", "managed", null) });
    expect(big.subject).toBe("Your federal Janitorial contract ends Mar 31, 2027, and it is on a public list");
    expect(big.text).toContain("contract with a federal agency ends");
    expect(big.text).toContain("$69");
    expect(big.text).not.toContain("$499");
    expect(holderYearlyLine(AFTER)).toBe("A full year is $90, which works out to $7.50 a month.");
    const later = outreachEmail({ ...base, nowMs: AFTER, buyer: packHolder("trade=janitorial&state=NY", "report", "GSA") });
    expect(later.text).not.toContain("$69");
    expect(later.text).not.toContain("January 2");
    // A headline with no count claims no count.
    const plain = outreachEmail({ ...base, nowMs: SALE, bidTitle: "Federal Janitorial contracts in New York end in the next 12 months", buyer: packHolder("trade=janitorial&state=NY", "report", "GSA") });
    expect(plain.text).toContain("end in the next 12 months. Each one shows");
    expect(plain.text).not.toContain("others");
    // No invented pressure: the only deadline named is the real end of the sale, and no one is said to be watching.
    expect(big.text).not.toMatch(/last chance|only \d+ left|hurry|act now|limited spots|are watching/i);
  });


  test("the job leaves out contracts not openly bid and never guesses an address", () => {
    const { readFileSync } = require("node:fs") as typeof import("node:fs");
    const job = readFileSync("src/jobs/holders-outreach.ts", "utf8");
    expect(job.match(/not_competed = false/g)!.length).toBeGreaterThanOrEqual(3);
    expect(job).toContain("emailFitsSite(e, host, h.name)");
    expect(job).toContain("isNewAddress(email)");
    expect(readFileSync(".github/workflows/holders-outreach.yml", "utf8")).toContain("APPLY: ${{ inputs.apply && 'true' || 'false' }}");
  });

  // A construction contract ending means the job is finished, not that it goes back out to bid.
  test("construction is built on the bids open today and never says the contract will be bought again", async () => {
    const { outreachEmail, packHolder, holderMode, holderOpenPath } = await import("./outreach");
    expect(holderMode("construction")).toBe("open");
    expect(holderMode("janitorial")).toBe("ending");
    expect(holderOpenPath("trade=construction&state=VA")).toBe("/contracts-in/virginia/construction");
    expect(holderOpenPath("nonsense")).toBe("/radar");
    const input = { ...base, tradeLabel: "Construction", place: "Virginia", bidTitle: "214 construction bids are open in Virginia today" };
    const e = outreachEmail({ ...input, nowMs: Date.UTC(2026, 11, 16), buyer: packHolder("trade=construction&state=VA", "report", "Department of the Navy", "open") });
    expect(e.subject).toBe("214 construction bids are open in Virginia today");
    expect(e.text).toContain("holds a construction contract with Department of the Navy in Virginia");
    expect(e.text).toContain("/contracts-in/virginia/construction?");
    expect(e.text).toContain("so you know how to win public work");
    expect(e.text).toContain("Every bid you never see is one a competitor prices without you.");
    expect(e.text).toContain("$69 if you start by January 2");
    expect(e.text).not.toContain("buys the work again");
    expect(e.text).not.toContain("ends Mar 31");
    expect(e.text).not.toContain("$149");
    expect(e.text).not.toContain("$499");
    const { readFileSync } = require("node:fs") as typeof import("node:fs");
    expect(readFileSync("src/jobs/holders-outreach.ts", "utf8")).toContain("stateRadarMatches(db, { trade: tradeRow.radarTerm, state: st })");
  });
});
