import { describe, expect, test } from "bun:test";
import { BID_INSIDE_MAX, bidInside, bidInsideWords } from "./bid-inside";

const long = (extra: string) => `${"The contractor shall furnish all labor and materials for the roof replacement at the school. ".repeat(6)} ${extra}`;

describe("what is inside a locked bid", () => {
  test("names what the notice mentions and nothing it does not", () => {
    const r = bidInside({
      description: long("A mandatory pre-bid meeting will be held on site. A bid bond of 5% is required. Addendum 1 has been issued. Contractor must carry liability insurance."),
      hasContact: true,
      hasLink: true,
    });
    expect(r[0]).toBe("The official notice and the agency's bid documents");
    expect(r[1]).toMatch(/^The full scope of work \(about \d+ words\)$/);
    expect(r).toContain("A mandatory pre-bid meeting or site visit, and its date");
    expect(r).not.toContain("A pre-bid meeting or site visit, and its date");
    expect(r).toContain("Bond requirements");
    expect(r).toContain("Insurance requirements");
    expect(r).not.toContain("Wage requirements");
    expect(r.length).toBeLessThanOrEqual(BID_INSIDE_MAX);
  });
  test("a meeting that is not called mandatory is not called mandatory", () => {
    const r = bidInside({ description: long("A pre-bid conference will be held at City Hall."), hasContact: false, hasLink: true });
    expect(r).toContain("A pre-bid meeting or site visit, and its date");
    expect(r.join(" ")).not.toContain("mandatory");
  });
  test("labels only: no date, name, number or sentence from the notice reaches the list", () => {
    const secret = "Pre-bid meeting December 18 at 10:00 AM at 201 James Avenue. Questions are due no later than December 20 to jane.doe@example.gov. Bid bond 5%. Davis-Bacon wage rates apply.";
    const text = bidInside({ description: long(secret), hasContact: true, hasLink: true }).join(" | ");
    for (const leak of ["December", "10:00", "James", "jane", "example.gov", "5%"]) expect(text).not.toContain(leak);
  });
  test("the word count never overstates", () => {
    const d = "word ".repeat(237);
    expect(bidInsideWords(d)).toBe(237);
    expect(bidInside({ description: d, hasContact: true, hasLink: false })).toContain("The full scope of work (about 200 words)");
    expect(bidInside({ description: "word ".repeat(47), hasContact: true, hasLink: false })).toContain("The full scope of work (about 40 words)");
  });
  test("a thin bid shows no list at all", () => {
    expect(bidInside({ description: "Snow plowing", hasContact: false, hasLink: true })).toEqual([]);
    expect(bidInside({ description: null, hasContact: false, hasLink: false })).toEqual([]);
    expect(bidInside({ description: "", hasContact: true, hasLink: true }).length).toBe(2);
  });
});
