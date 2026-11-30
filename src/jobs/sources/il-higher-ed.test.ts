import { describe, expect, test } from "bun:test";
import { higherEdDueDate, higherEdRows, higherEdTotal, parseHigherEdPage } from "./il-higher-ed";

// Two results as the bulletin printed them on 2026-11-30 (markup shortened, values unchanged).
const notice = (num: string, i: string, title: string, inst: string, due: string) =>
  `<div class="cell notice-preview"> <div class="notice-summary"> <p class="procurement-number">#${num}</p> <h3> <a href="viewNotice.cfm?mName=findNotice&i=${i}&p=${num}"> ${title} </a> </h3> <p class="instution">${inst}</p> <p>Summary text...</p> </div> <div class="notice-meta"> <p class="notice-status status-published"> Published </p> <p><strong>Due Date: </strong>${due}</p> <p><strong>Last Updated: </strong>11/23/2026</p> <p><strong>Published: </strong>11/13/2026</p> </div> </div>`;
const page = `<p>Results 1 - 10 of 259</p><div id="notices">
${notice("BAS27005", "UIFPP", "Invitation for Construction Bid: Sunflower Court Demolition", "UIS", "12/11/2026")}
${notice("9SAI2707", "UI", "Request for Proposal: Group Long-Term Disability Insurance", "UI", "12/10/2026")}
${notice("BA949C23245", "UIFPP", "Invitation for Construction Bid: SP Install Door Alarms &amp; Replace Toilets-8E", "UIC", "11/20/2026")}
${notice("BAS27005", "UIFPP", "Invitation for Construction Bid: Sunflower Court Demolition", "UIS", "12/11/2026")}</div>`;
const now = Date.parse("2026-11-30T06:00:00Z");

describe("Illinois higher education procurement bulletin", () => {
  test("a due date is the end of that day in Central time", () => {
    expect(higherEdDueDate("12/11/2026")).toBe("2026-12-12T05:59:00.000Z");
    expect(higherEdDueDate("07/09/2026")).toBe("2026-07-10T04:59:00.000Z");
    expect(higherEdDueDate("02/31/2026")).toBeNull();
    expect(higherEdDueDate("")).toBeNull();
  });

  test("a result page gives number, title without its prefix, institution, link and due date", () => {
    expect(higherEdTotal(page)).toBe(259);
    const n = parseHigherEdPage(page);
    expect(n).toHaveLength(4);
    expect(n[0]).toEqual({ number: "BAS27005", title: "Sunflower Court Demolition", noticeType: "ITB", institution: "UIS", href: "viewNotice.cfm?mName=findNotice&i=UIFPP&p=BAS27005", due: "12/11/2026" });
    expect(n[1].noticeType).toBe("RFP");
    expect(n[2].title).toBe("SP Install Door Alarms & Replace Toilets-8E");
  });

  test("rows name the university and its campus; closed and repeated notices are skipped", () => {
    const r = higherEdRows(parseHigherEdPage(page), now);
    expect(r.rows.map((x) => x.solicitation_number)).toEqual(["BAS27005", "9SAI2707"]);
    expect(r.rows[0].agency).toBe("University of Illinois Springfield");
    expect(r.rows[0].location).toBe("Springfield, IL");
    expect(r.rows[0].source_url).toBe("https://www.procure.stateuniv.state.il.us/viewNotice.cfm?mName=findNotice&i=UIFPP&p=BAS27005");
    expect(r.rows[1].agency).toBe("University of Illinois System");
    expect(r.skipped).toEqual({ closed: 1, duplicate: 1 });
  });
});
