import { describe, expect, test } from "bun:test";
import { clevelandClosing, clevelandOpeningDay, parseClevelandBids } from "./oh-cleveland";

// Two items exactly as the live page gave them on 2026-12-03, a closed one, and the page's other accordion.
const item = (id: string, heading: string, body: string) =>
  `<div class="accordion-item w-100"> <h3 class="mb-0 d-flex" id="${id}"> <button class="accordion-header collapsed" type="button"> <span class="d-flex"> <span class="ms-2 h3">${heading}</span> </span> </button> </h3> <div class="accordion-collapse collapse"> <div class="accordion-body"> ${body} </div> </div> </div>`;
const TREE = item(
  "132-26-tree-maintenance",
  "132-26 - Tree Maintenance",
  `<p><strong>File Number:</strong> 132-26<br><strong>Ordinance:</strong> 1461-2025<br><strong>Description:</strong> FOR THE DIVISION OF URBAN FORESTRY FOR THE DEPARTMENT OF PARKS AND RECREATION, AS AUTHORIZED BY ORDINANCE 1461-2025. PASSED DECEMBER 1, 2025.</p><p>There will be a NON-MANDATORY Pre-Bid Meeting, Monday, December 7, 2026 at 3:00 p.m.</p><p><strong>Sealed Bids will be opened at Noon on:</strong> WEDNESDAY, DECEMBER 23, 2026<br><strong>Department:</strong> PARKS AND RECREATION<br><strong>Contact Name:</strong> Steven Decker<br><strong>Meeting:</strong> Yes, attendance is non-mandatory</p><p><a class="pdf-link" href="/sites/clevelandohio/files/fin/dps/bid/2026/ITB_132-26.pdf">Bid Document</a></p>`,
);
const VALVE = item(
  "131-26-adjustable-valve-boxes-and-appurtenances",
  "131-26 - Adjustable Valve Boxes and Appurtenances",
  `<p><strong>File Number:</strong> 131-26<br><strong>Ordinance:</strong> 129.25<br><strong>Description:</strong> FOR THE DIVISION OF WATER FOR THE DEPARTMENT OF PUBLIC UTILITIES, AS AUTHORIZED BY ORDINANCE 129.25. PASSED SEPTEMBER 21, 1992.</p><p><strong>Sealed Bids will be opened at Noon on:</strong> WEDNESDAY, DECEMBER 23, 2026<br><strong>Department:</strong> PUBLIC UTILITIES<br><strong>Meeting:</strong> No</p>`,
);
const OLD = item("67-24-water-main", "67-24 - 2024 C Water Main Renewal Re-Bid", `<p><strong>File Number:</strong> 67-24<br><strong>Description:</strong> FOR THE DIVISION OF WATER.</p><p><strong>Sealed Bids will be opened at Noon on:</strong> THURSDAY, JUNE 6, 2024<br><strong>Department:</strong> PUBLIC UTILITIES</p>`);
const NODATE = item("140-26-x", "140-26 - Street Sweeping", `<p><strong>File Number:</strong> 140-26<br><strong>Description:</strong> FOR STREETS.</p>`);
const FORMS = item("forms", "Vendor Forms", `<p><a class="pdf-link" href="/w9.pdf">W-9</a></p>`);
const PAGE = `<h2 class="line-title" id="invitations-to-bid-over-50000">Invitations to Bid over $50,000</h2><div class="accordion-group">${FORMS}${TREE}${VALVE}${OLD}${NODATE}${TREE}</div>`;
const rfb = (n: string, title: string, closing: string) =>
  item(`${n}-x`, `${n} - ${title}`, `<p><strong>File Number:</strong> ${n}<br><strong>Closing Date:</strong> ${closing}<br><strong>Requestor/Buyer:</strong> Jules Gilliam<br><strong>Contact Email:</strong> <a href="mailto:x@clevelandohio.gov">x@clevelandohio.gov</a></p><p><a class="pdf-link" href="/sites/clevelandohio/files/fin/dps/bid/2026/${n}RFB2026.pdf">Bid Document</a></p>`);
const SMALL = `<h2 class="line-title" id="bids-under-50000">Bids Under $50,000</h2><div class="accordion-group">${rfb("641", "LVP Flooring Replacement at WPC", "December 10, 2026, 3:00 PM")}${rfb("661", "Trailer", "December 7, 2026, 3:00 PM")}${rfb("639", "Biohazard Waste Pickup", "November 30, 2026, 3:00 PM")}${rfb("600", "Mulch", "TBD")}</div>`;
const NOW = Date.parse("2026-12-03T16:00:00Z");

describe("City of Cleveland invitations to bid", () => {
  test("the opening day is read as the page writes it", () => {
    expect(clevelandOpeningDay("WEDNESDAY, DECEMBER 23, 2026")).toEqual({ y: 2026, mo: 12, d: 23 });
    expect(clevelandOpeningDay("Thursday, June 6, 2024")).toEqual({ y: 2024, mo: 6, d: 6 });
    expect(clevelandOpeningDay("TBD")).toBeNull();
    expect(clevelandOpeningDay("")).toBeNull();
  });

  test("open bids come through with the city's number, title and noon Eastern closing", () => {
    const r = parseClevelandBids(PAGE, NOW);
    expect(r.rows.map((b) => b.external_id)).toEqual(["ohcleveland-132-26", "ohcleveland-131-26"]);
    const tree = r.rows[0];
    expect(tree.title).toBe("Tree Maintenance");
    expect(tree.agency).toBe("City of Cleveland");
    expect(tree.location).toBe("Cleveland, OH");
    expect(tree.solicitation_number).toBe("132-26");
    expect(tree.due_date).toBe("2026-12-23T17:00:00.000Z"); // noon Eastern, standard time
    expect(tree.source_url).toBe("https://www.clevelandohio.gov/city-hall/departments/finance/invitations-bid#132-26-tree-maintenance");
    expect(tree.description).toContain("For the Division of Urban Forestry for the Department of Parks and Recreation.");
    expect(tree.description).not.toContain("ordinance");
    expect(tree.description).toContain("opened at noon Eastern on December 23, 2026");
    expect(tree.description).toContain("pre-bid meeting");
    expect(r.rows[1].description).not.toContain("pre-bid meeting");
  });

  test("closed, undated and repeated items are skipped and counted; other accordions are ignored", () => {
    const r = parseClevelandBids(PAGE, NOW);
    expect(r.skipped).toEqual({ closed: 1, bad_date: 1, duplicate: 1 });
  });

  test("a page without the list is a failure, not zero bids", () => {
    expect(() => parseClevelandBids("<html><body>Maintenance</body></html>", NOW)).toThrow();
  });

  test("bids under $50,000 are read with their own closing date and time", () => {
    expect(clevelandClosing("December 10, 2026, 3:00 PM")).toEqual({ y: 2026, mo: 12, d: 10, h: 15, mi: 0 });
    expect(clevelandClosing("December 10, 2026, 12:00 PM")).toMatchObject({ h: 12 });
    expect(clevelandClosing("December 10, 2026")).toBeNull();
    const r = parseClevelandBids(PAGE + SMALL, NOW);
    const small = r.rows.filter((b) => b.external_id.includes("-rfb-"));
    expect(small.map((b) => b.external_id)).toEqual(["ohcleveland-rfb-2026-641", "ohcleveland-rfb-2026-661"]);
    expect(small[0].title).toBe("LVP Flooring Replacement at WPC");
    expect(small[0].due_date).toBe("2026-12-10T20:00:00.000Z"); // 3:00 PM Eastern
    expect(small[0].solicitation_number).toBe("RFB 641");
    expect(small[0].description).toContain("Closes December 10, 2026 at 3:00 PM Eastern");
    expect(r.skipped).toEqual({ closed: 2, bad_date: 2, duplicate: 1 });
  });
});
