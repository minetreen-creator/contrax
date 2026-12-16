import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { withoutBuyer } from "./public-bid";

describe("results card without the buyer's name (owner 2026-12-16)", () => {
  const card = {
    agency: "ACQUISITIONS - AQM MOMENTUM",
    qualifications: ["Published set-aside: Small Business Set Aside - Total — verify eligibility in the solicitation", 'Matching your trade: "Electrical"', "Category: Plumbing & Electrical", "Issued by ACQUISITIONS - AQM MOMENTUM"],
    reasons: ["Published set-aside: Small Business Set Aside - Total — verify eligibility in the solicitation", "Closing in 47 days", "Located in Virginia (verified)", "Agency: ACQUISITIONS - AQM MOMENTUM"],
    requirements: ["Contact acquisitions - aqm momentum at the address in the notice"],
    next_action: "Review the notice from ACQUISITIONS - AQM MOMENTUM and confirm the due date.",
  };
  const out = withoutBuyer(card);
  test("no line names the buyer", () => {
    expect(JSON.stringify(out).toLowerCase()).not.toContain("aqm momentum");
    expect(out.qualifications).toHaveLength(3);
    expect(out.next_action).toBe("Review the notice from the agency and confirm the due date.");
  });
  test("a reason that repeats a line above it is dropped, and requirements are left out", () => {
    expect(out.reasons).toEqual(["Closing in 47 days", "Located in Virginia (verified)"]);
    expect(out.requirements).toEqual([]);
  });
  test("a card with no agency, or a name with regex characters, is handled", () => {
    expect(withoutBuyer({ ...card, agency: null }).qualifications).toHaveLength(3);
    const odd = withoutBuyer({ agency: "City (of) X+Y", qualifications: ["Work for City (of) X+Y crews"], reasons: [], requirements: [], next_action: "" });
    expect(odd.qualifications).toEqual(["Work for the agency crews"]);
  });
  test("the search results use it for everyone without paid access", () => {
    const page = readFileSync(new URL("../routes/radar.tsx", import.meta.url), "utf8");
    expect(page).toContain("withoutBuyer({ agency: card.agency");
    expect(page.indexOf("withoutBuyer({ agency: card.agency")).toBeLessThan(page.indexOf("card.agency = publicAgency("));
  });
});

describe("previous winner only on federal bids (found 2026-12-16)", () => {
  test("the lookup stops before the federal award search when the bid is not from a federal feed", () => {
    const page = readFileSync(new URL("../routes/radar.tsx", import.meta.url), "utf8");
    const lazy = page.slice(page.indexOf("export const getRadarMatchIntel"));
    const guard = lazy.indexOf('if (!isFederalSource(row.source)) return { status: "none", intel: null };');
    expect(guard).toBeGreaterThan(0);
    expect(guard).toBeLessThan(lazy.indexOf("await lookupFPDSIntel("));
  });
});
