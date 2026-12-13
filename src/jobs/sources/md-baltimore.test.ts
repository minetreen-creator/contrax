import { describe, expect, test } from "bun:test";
import { baltimoreDueDate, parseBaltimoreBids } from "./md-baltimore";

// The markup of the city's page as read on 2026-12-13, cut down to two open cards.
const card = (title: string, description: string, commodity: string, number: string, deadline: string, status = "Open") =>
  `<div class="card rounded-3 p20 mb-20" style="background:#FAFAFA"><div class="card-body"><div><div class="d-flex mb-3 fs-5 gap-3"><h2 class="fs-5 fw-bold text-body d-none d-lg-block">${title}</h2>
        <span class="status-open-pill border-success text-success"><span class="status-open-close-icon"><i class="bi bi-check"></i></span>
    <span class="fw-normal">${status}</span></span>
        <h2 class="fs-5 fw-bold text-body d-block d-md-none ">${title}</h2></div>
    <div class="bid-description col-10 mb-3 fs-18 bid-card-text"><span class="line-clamp-2">${description}</span></div>
    <div class="d-flex mb-3 fs-18 bid-card-text"><span><strong>Commodity:</strong> ${commodity}</span></div>
    <div class="d-flex mb-3 fs-18 bid-card-text"><span><strong>RFQ Number:</strong> ${number}</span></div>
    <div class="d-flex mb-3 fs-18 bid-card-text"><span><strong>Deadline:</strong> ${deadline}</span></div>
    <a class="btn btn-outline-secondary" href="bid-details/${number}">
        View Details<span class="visually-hidden"> for ${title}</span></a></div></div></div>`;

const page = (open: string, count = 2) =>
  `<button role="option"><span>RFQ Number</span></button><ul id="bidsTab"><li><button type="button" id="tab-current" class="nav-link active" role="tab">
                Open Bids
                <span class="d-block fs-18">
                    (${count})
                </span></button></li><li><button id="tab-closed">Closed Bids <span>(88)</span></button></li></ul>
  <div id="panel-current" role="tabpanel" class="tab-card">${open}</div>
  <div id="panel-closed" role="tabpanel">${card("Old Job", "Done.", "SC1 - Old", "RFQ-000001", "01/02/2026", "Closed")}</div>`;

const now = Date.UTC(2026, 11, 13, 16);
const two =
  card("Hydroseeding Service", "Acquiring Hydroseeding Service for the Department of Public Works.", "SC630316 - Maintanance and Repair of Real Property", "RFQ-000867", "12/16/2026") +
  card("Lead Risk Assessment Services", "No description is available. Please log in to your supplier account to review the official solicitation documents for details.", "SC630351 - Payments to Sub-Contractors", "RFQ-000886", "12/16/2026");

describe("Baltimore bid page", () => {
  test("reads the open cards and nothing from the closed panel", () => {
    const r = parseBaltimoreBids(page(two), now);
    expect(r.statedOpen).toBe(2);
    expect(r.cards).toBe(2);
    expect(r.shapeChange).toBe(false);
    expect(r.rows.map((x) => x.external_id)).toEqual(["baltimore-RFQ-000867", "baltimore-RFQ-000886"]);
    const first = r.rows[0];
    expect(first.title).toBe("Hydroseeding Service");
    expect(first.agency).toBe("City of Baltimore");
    expect(first.location).toBe("Baltimore, MD");
    expect(first.solicitation_number).toBe("RFQ-000867");
    expect(first.source_url).toBe("https://cityservices.baltimorecity.gov/suppliers/bid-details/RFQ-000867");
    expect(first.description).toContain("Hydroseeding Service for the Department of Public Works");
    expect(first.description).toContain("Commodity: SC630316");
  });
  test("the city's 'no description' placeholder is never stored as a description", () => {
    const second = parseBaltimoreBids(page(two), now).rows[1];
    expect(second.description).not.toContain("log in");
    expect(second.description).toContain("City of Baltimore");
  });
  test("a date-only deadline lasts through the end of that day in Eastern time", () => {
    expect(baltimoreDueDate("12/16/2026")).toBe("2026-12-17T04:59:00.000Z");
    expect(baltimoreDueDate("1/6/2027")).toBe("2027-01-07T04:59:00.000Z");
    expect(baltimoreDueDate("soon")).toBeNull();
    expect(baltimoreDueDate("02/31/2027")).toBeNull();
    expect(baltimoreDueDate("")).toBeNull();
  });
  test("a bid already past its deadline is skipped, and one due today is kept", () => {
    const html = page(card("Past", "x", "SC1 - A", "RFQ-000100", "12/12/2026") + card("Today", "x", "SC1 - A", "RFQ-000101", "12/13/2026"));
    const r = parseBaltimoreBids(html, now);
    expect(r.rows.map((x) => x.title)).toEqual(["Today"]);
    expect(r.skipped.closed).toBe(1);
  });
  test("a card not marked Open, or listed twice, is skipped", () => {
    const html = page(card("A", "x", "SC1 - A", "RFQ-000200", "12/20/2026", "Closed") + card("B", "x", "SC1 - A", "RFQ-000201", "12/20/2026") + card("B", "x", "SC1 - A", "RFQ-000201", "12/20/2026"), 3);
    const r = parseBaltimoreBids(html, now);
    expect(r.rows.length).toBe(1);
    expect(r.skipped.not_open).toBe(1);
    expect(r.skipped.duplicate_listing).toBe(1);
  });
  test("an honest empty page is empty; a changed page is flagged, never read as empty", () => {
    const empty = parseBaltimoreBids(page("", 0), now);
    expect(empty.rows).toEqual([]);
    expect(empty.shapeChange).toBe(false);
    expect(parseBaltimoreBids(page("<p>new layout</p>", 5), now).shapeChange).toBe(true);
    const gone = parseBaltimoreBids("<html><body>maintenance</body></html>", now);
    expect(gone.shapeChange).toBe(true);
    expect(gone.statedOpen).toBeNull();
  });
});

test("the stored deadline shows as the city's own due day, not the day after", async () => {
  const { dueDayText, isCountdownSuppressed } = await import("~/lib/deadline-label");
  expect(isCountdownSuppressed("md_baltimore")).toBe(false);
  expect(dueDayText(baltimoreDueDate("12/16/2026"))).toContain("16");
  expect(dueDayText(baltimoreDueDate("12/16/2026"))).not.toContain("17");
});
