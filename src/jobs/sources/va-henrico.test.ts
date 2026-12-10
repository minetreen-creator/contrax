import { describe, expect, test } from "bun:test";
import { parseVaHenrico, parseVaHenricoRows, vaHenricoDueMs, vaHenricoShapeOk, VA_HENRICO_URL } from "./va-henrico";

// Invented sample in the page's own markup (the real page was read 2026-12-10).
const row = (num: string, title: string, type: string, end: string, amended: string, id: string) =>
  `<tr><td class="t-Report-cell" headers="SOLICITATION_NUMBER">${num}</td><td class="t-Report-cell" headers="TITLE"><a href="javascript&#x3A;&#x20;apex.item&#x28;&#x27;P410_BID_ID&#x27;&#x29;.setValue&#x28;${id}&#x29;&#x3B;" >${title}</a></td><td class="t-Report-cell" align="center" headers="SOLICITATION_TYPE">${type}</td><td class="t-Report-cell" align="center" headers="END_DATE">${end}</td><td class="t-Report-cell" align="center" headers="AMENDED_ON">${amended}</td><td class="t-Report-cell" headers="BID_ID"><span class="u-DisplayNone">${id}</span></td></tr>`;
const PAGE = `<table><thead><tr><th class="t-Report-colHead" id="SOLICITATION_NUMBER">Number</th></tr></thead><tbody>${row("27-0001-1AB", "Sample School Roof Replacement", "IFB", "20-JAN-2027", "-", "9001")}${row("27-0002-1CD", "Sample Park Mowing &amp; Grounds Services", "RFP", "14-JAN-2027", "08-DEC-2026", "9002")}${row("26-0003-9EF", "Sample Closed Job", "IFB", "01-DEC-2026", "-", "9003")}${row("27-0004-1GH", "Sample Undated Job", "IFB", "TBD", "-", "9004")}</tbody></table>`;
const NOW = Date.UTC(2026, 11, 10, 15, 0);

describe("va_henrico", () => {
  test("reads the table's rows and decodes entities", () => {
    const rows = parseVaHenricoRows(PAGE);
    expect(rows.length).toBe(4);
    expect(rows[1]).toEqual({ number: "27-0002-1CD", title: "Sample Park Mowing & Grounds Services", type: "RFP", endDate: "14-JAN-2027", amendedOn: "08-DEC-2026", bidId: "9002" });
    expect(rows[0].amendedOn).toBe("");
  });
  test("keeps open rows, skips closed and undated ones with a reason", () => {
    const r = parseVaHenrico(PAGE, NOW);
    expect(r.rows.map((b) => b.external_id)).toEqual(["henrico-9001", "henrico-9002"]);
    expect(r.skipped).toEqual({ closed: 1, bad_date: 1 });
    const b = r.rows[0];
    expect(b.agency).toBe("Henrico County");
    expect(b.location).toBe("Henrico County, VA");
    expect(b.solicitation_number).toBe("27-0001-1AB");
    expect(b.notice_type).toBe("IFB");
    expect(b.source_url).toBe(VA_HENRICO_URL);
    expect(b.description).toContain("closing DATE only");
    expect(r.rows[1].description).toContain("Amended on 08-DEC-2026.");
  });
  test("a date with no time is stored at 11:59 PM Eastern", () => {
    expect(new Date(vaHenricoDueMs("20-JAN-2027")).toISOString()).toBe("2027-01-21T04:59:00.000Z");
    expect(new Date(vaHenricoDueMs("15-JUL-2027")).toISOString()).toBe("2027-07-16T03:59:00.000Z");
    expect(Number.isNaN(vaHenricoDueMs("TBD"))).toBe(true);
    expect(Number.isNaN(vaHenricoDueMs("20-XYZ-2027"))).toBe(true);
  });
  test("a page without the table is not read as empty", () => {
    expect(vaHenricoShapeOk(PAGE)).toBe(true);
    expect(vaHenricoShapeOk("<html><body>Maintenance</body></html>")).toBe(false);
    expect(parseVaHenrico('<th id="SOLICITATION_NUMBER"></th>', NOW).rows.length).toBe(0);
  });
});
