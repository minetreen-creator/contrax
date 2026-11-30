import { describe, expect, test } from "bun:test";
import { parseSpringfieldBids, springfieldDeadline } from "./il-springfield";

// Rows as the page printed them on 2026-11-30 (number, name, posted, due).
const row = (n: string, t: string, posted: string, due: string) =>
  `<tr><td><a href="javascript:__doPostBack('x','')">View</a></td><td><span>${n}</span></td><td><span>${t}</span></td><td>${posted}</td><td>${due}</td></tr>`;
const html = `<h2>Bid Booklets &amp; Contracts Accepting Electronic Submission</h2><table><tr><th>Contract Number</th><th>Contract Name</th></tr>
${row("UE27-11-65", "Miller Street Roof Replacement", "11/24/2026 @ 1:25 PM", "12/17/2026 @ 2:00 PM")}
${row("PW27-11-63", "Accessibility Improvements for Municipal Center East", "11/17/2026 @ 2:20 PM", "12/17/2026 @ 2:00 PM")}
${row("UW27-10-01", "Old One", "10/01/2026 @ 2:20 PM", "11/01/2026 @ 2:00 PM")}
${row("UE27-11-65", "Miller Street Roof Replacement", "11/24/2026 @ 1:25 PM", "12/17/2026 @ 2:00 PM")}</table>`;
const now = Date.parse("2026-11-30T06:00:00Z");

describe("City of Springfield, Illinois bid list", () => {
  test("a printed Central due time becomes UTC, winter and summer", () => {
    expect(springfieldDeadline("12/17/2026 @ 2:00 PM")).toBe("2026-12-17T20:00:00.000Z");
    expect(springfieldDeadline("7/9/2026 @ 10:30 AM")).toBe("2026-07-09T15:30:00.000Z");
    expect(springfieldDeadline("soon")).toBeNull();
  });

  test("open rows are kept with the due date, not the posted date; closed and repeated rows are skipped", () => {
    const r = parseSpringfieldBids(html, now);
    expect(r.rows.map((x) => x.solicitation_number)).toEqual(["UE27-11-65", "PW27-11-63"]);
    expect(r.rows[0].title).toBe("Miller Street Roof Replacement");
    expect(r.rows[0].due_date).toBe("2026-12-17T20:00:00.000Z");
    expect(r.rows[0].location).toBe("Springfield, IL");
    expect(r.rows[0].external_id).toBe("ilspringfield-UE27-11-65");
    expect(r.skipped).toEqual({ closed: 1, duplicate: 1 });
  });

  test("a page with no bid table is reported, an empty table is not", () => {
    expect(() => parseSpringfieldBids("<html><body>Maintenance</body></html>", now)).toThrow();
    expect(parseSpringfieldBids("<h2>Bid Booklets &amp; Contracts Accepting Electronic Submission</h2><table></table>", now).rows).toEqual([]);
  });
});
