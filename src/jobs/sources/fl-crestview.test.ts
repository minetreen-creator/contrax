import { describe, expect, test } from "bun:test";
import { crestviewNumber, parseCrestviewBids } from "./fl-crestview";

const section = (title: string, docs: string[]) =>
  `<div class="accordion-item"> <div class="h4 accordion-header"> <button class="accordion-button" type="button"> <span class="doc-section-title">${title}</span> <span class="badge">${docs.length}</span> </button> </div> <div class="accordion-body"> <ul>` +
  docs.map((d) => `<li><span data-iframe="true" class="open-pdf"><span class="doc-name text-body">${d}</span></span><a href="Documents/Government/City Clerk/Bids and RFPs/${d}.pdf">open</a></li>`).join("") +
  `</ul> </div> </div>`;

// The six sections the live page showed on 2026-12-02.
const PAGE =
  `<div class="doc-center-wrap"><div class="accordion" id="doc_center_0">` +
  section("RFP 26-09-15PR Athletic and Recreational Facility Concession Services", ["RFP 26 09 15 PR Bid Packet", "RFP 26 09 15 PR Concessionaire Services for City Athletic Facilities"]) +
  section("Bid No. 26-08-06 Garden Street Bid Package", ["Specifications", "Addendum 1", "Bid Tabulation"]) +
  section("RFP 26-02-24-PMO Main Street &amp; Side-Street Sidewalk Cleaning, Staining &amp; Sealing Project", ["Exhibit A", "Addendum No. 1"]) +
  section("RFQ 26-02-05-PS Professional Consulting Engineering Services–Continuing Services Contract", ["Addendum No. 2"]) +
  section("Notice of Intent to Award ITB 26-11-20-PMO East Redstone Avenue", ["NOIA ITB 26-11-20 PMO"]) +
  section("RFP 26-11-13-PMO RC Track Cover and Park Improvements – Brookmeade Park", ["Exhibit 1", "Notice of Intent to Award"]) +
  `</div></div>`;

describe("City of Crestview's new bids page", () => {
  test("the number is the closing day in the city's October-to-September fiscal year", () => {
    expect(crestviewNumber("RFP 26-02-24-PMO Main Street Sidewalk Cleaning")).toMatchObject({ kind: "RFP", number: "26-02-24-PMO", y: 2026, mo: 2, d: 24 });
    expect(crestviewNumber("ITB 26-11-20-PMO East Redstone Avenue")).toMatchObject({ kind: "ITB", y: 2025, mo: 11, d: 20 });
    expect(crestviewNumber("Bid No. 26-08-06 Garden Street Bid Package")).toMatchObject({ kind: "ITB", number: "26-08-06", y: 2026, mo: 8, d: 6, rest: "Garden Street Bid Package" });
    expect(crestviewNumber("RFP 26-09-15PR Athletic and Recreational Facility Concession Services")).toMatchObject({ number: "26-09-15PR", y: 2026, mo: 9, d: 15 });
    expect(crestviewNumber("Surplus Vehicles")).toBeNull();
    expect(crestviewNumber("RFP 26-13-40 Nonsense")).toBeNull();
  });

  test("on 2 December 2026 every listed solicitation is closed or decided, so nothing is listed", () => {
    const r = parseCrestviewBids(PAGE, Date.parse("2026-12-02T20:00:00Z"));
    expect(r.rows).toEqual([]);
    expect(r.skipped).toEqual({ closed: 3, awarded: 3 });
  });

  test("while one is still open it is listed once, with an honest description, due 11:59 PM Central", () => {
    const r = parseCrestviewBids(PAGE, Date.parse("2026-08-20T12:00:00Z"));
    expect(r.rows.map((b) => b.external_id)).toEqual(["flcrestview-26-09-15PR"]);
    const b = r.rows[0];
    expect(b.title).toBe("Athletic and Recreational Facility Concession Services");
    expect(b.due_date).toBe("2026-09-16T04:59:00.000Z");
    expect(b.description).toContain("read from the solicitation number");
    expect(b.description).toContain("check the bid documents");
    expect(b.location).toBe("Crestview, FL");
    // Garden Street was past its August 6 date; had it been open, its bid tabulation marks it decided.
    expect(r.skippedRows.find((s) => s.id === "26-08-06")?.reason).toBe("awarded");
  });

  test("a rebuilt page is reported, not read as an empty board", () => {
    expect(() => parseCrestviewBids("<html><body>Crestview, FL</body></html>")).toThrow();
  });
});
