import { describe, expect, test } from "bun:test";
import { answerAgencies, answerDay, faqLd, regionTradeAnswers } from "./region-trade-answers";

const base = {
  label: "Janitorial",
  name: "Ohio",
  count: 23,
  nationwideCount: 4,
  asOf: "December 4, 2026",
  soonest: { title: "Custodial services for City Hall", agency: "City of Dayton", due: "Dec 9" },
  agencies: ["City of Dayton", "Ohio Purchasing Group (BidNet Direct)", "Franklin County", "city of dayton", "Federal agency"],
};

describe("regionTradeAnswers (owner 2026-12-04)", () => {
  test("answers the count question with the page's own number and date", () => {
    const [first] = regionTradeAnswers(base);
    expect(first.q).toBe("How many janitorial bids are open in Ohio right now?");
    expect(first.a).toStartWith("23 janitorial bids are open in Ohio as of December 4, 2026.");
  });
  test("names the soonest deadline and real buyers, never a bid service", () => {
    const all = regionTradeAnswers(base);
    expect(all[1].q).toBe("What is an example of a janitorial bid open in Ohio?");
    expect(all[1].a).toBe('"Custodial services for City Hall" from City of Dayton, due Dec 9, is one of the 23 open now.');
    expect(JSON.stringify(all)).not.toMatch(/soonest/i);
    expect(all[2].a).toBe("Buyers with open janitorial bids in Ohio include City of Dayton and Franklin County.");
    expect(JSON.stringify(all)).not.toMatch(/bidnet/i);
    const viaService = regionTradeAnswers({ ...base, soonest: { title: "Mowing", agency: "Ohio Purchasing Group (BidNet Direct)", due: "Dec 9" } });
    expect(viaService[1].a).toBe('"Mowing", due Dec 9, is one of the 23 open now.');
    // A free visitor sees the kind of buyer, not its name; mid-sentence it starts with a small letter.
    const masked = regionTradeAnswers({ ...base, soonest: { title: "Mowing", agency: "An Ohio county government", due: "Dec 9" }, agencies: ["An Ohio county government", "An Ohio city or town"] });
    expect(masked[1].a).toBe('"Mowing" from an Ohio county government, due Dec 9, is one of the 23 open now.');
    expect(masked[2].a).toBe("Buyers with open janitorial bids in Ohio include an Ohio county government and an Ohio city or town.");
  });
  test("one bid reads in the singular; a single buyer gets no buyers question", () => {
    const one = regionTradeAnswers({ ...base, count: 1, agencies: ["City of Dayton"] });
    expect(one[0].a).toStartWith("1 janitorial bid is open in Ohio");
    expect(one.some((p) => p.q.startsWith("Who is buying"))).toBe(false);
  });
  test("no in-state bids: says so and gives the nationwide count; nothing at all prints nothing", () => {
    const none = regionTradeAnswers({ ...base, count: 0, soonest: null, agencies: [] });
    expect(none[0].a).toStartWith("None are posted in Ohio as of December 4, 2026. 4 nationwide janitorial bids name no single state");
    expect(regionTradeAnswers({ ...base, count: 0, nationwideCount: 0, soonest: null, agencies: [] })).toEqual([]);
  });
  test("the how-to answer states today's prices and HVAC keeps its capitals", () => {
    const all = regionTradeAnswers({ ...base, label: "HVAC" });
    expect(all[0].q).toBe("How many HVAC bids are open in Ohio right now?");
    expect(all[all.length - 1].a).toContain("$19 a month or $90 a year");
  });
  test("helpers", () => {
    expect(answerAgencies(["A", "a", null, "Periscope", "B", "C", "D", "E"])).toEqual(["A", "B", "C", "D"]);
    expect(answerDay("2026-12-04T18:00:00Z")).toBe("December 4, 2026");
    expect(answerDay(null)).toBe("");
    const ld = faqLd([{ q: "Q?", a: "A." }]) as any;
    expect(ld["@type"]).toBe("FAQPage");
    expect(ld.mainEntity[0].acceptedAnswer.text).toBe("A.");
  });
});

import { agencyAnswers, placeAnswers } from "./region-trade-answers";

describe("local page answers", () => {
  const next = { title: "Vegetative Control Services", due: "Dec 22, 2026" };
  test("an agency page answers how many, what is next and how to bid", () => {
    const a = agencyAnswers({ name: "Brazoria County, Texas", count: 3, asOf: "December 7, 2026", next });
    expect(a.map((x) => x.q)).toEqual([
      "How many bids does Brazoria County, Texas have open right now?",
      "What is the next bid due from Brazoria County, Texas?",
      "How do I bid on Brazoria County, Texas contracts?",
    ]);
    expect(a[0]!.a).toContain("has 3 open bids as of December 7, 2026");
    expect(a[1]!.a).toBe('"Vegetative Control Services" is the next one due, on Dec 22, 2026.');
    expect(a[2]!.a).toContain("$19 a month or $90 a year");
  });
  test("one open bid reads in the singular, and nothing open prints nothing", () => {
    expect(agencyAnswers({ name: "Potter County, Texas", count: 1, asOf: "", next: null })[0]!.a).toContain("has 1 open bid.");
    expect(agencyAnswers({ name: "Potter County, Texas", count: 0, asOf: "", next })).toEqual([]);
    expect(placeAnswers({ name: "Amarillo, Texas", count: 0, asOf: "", next })).toEqual([]);
  });
  test("a place page names its buyers only when two or more have open bids, and never a bid service", () => {
    const p = placeAnswers({ name: "Chicago, Illinois", count: 40, asOf: "December 7, 2026", next, agencies: [
      { name: "Chicago Park District", count: 12 }, { name: "Chicago Transit Authority", count: 20 }, { name: "Illinois Purchasing Group", count: 8 }, { name: "City Colleges of Chicago", count: 0 },
    ] });
    expect(p[1]!.q).toBe("Which agencies in Chicago, Illinois have open bids?");
    expect(p[1]!.a).toBe("Chicago Transit Authority (20) and Chicago Park District (12) have open bids in Chicago, Illinois as of December 7, 2026.");
    const one = placeAnswers({ name: "Bend, Oregon", count: 4, asOf: "", next: null, agencies: [{ name: "City of Bend, Oregon", count: 4 }] });
    expect(one.map((x) => x.q)).toEqual(["How many government bids are open in Bend, Oregon right now?", "How do I bid on government contracts in Bend, Oregon?"]);
  });
});
