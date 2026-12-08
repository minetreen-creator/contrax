import { expect, test } from "bun:test";
import { readSubnetList, subnetClosing, subnetDisallowed, subnetRow, SUBCONTRACT_PREFIX } from "./sba-subnet";

const ROW = `<tr> <td headers="view-body-table-column" class="views-field views-field-title views-align-left views-field-field-subnet-business-name views-field-body"><span class="subnet_title"><a href="/opportunity/exeter-job-corps-boiler-room-pump-replacement" hreflang="en">Exeter Job Corps Boiler Room Pump Replacement</a></span><br /><span class="subnet_business_name">Exeter Job Corps</span><br /><p>Replace boiler room pump #2 with new valves &amp; fittings.</p> </td> <td headers="view-field-subnet-closing-timestamp-table-column" class="views-field views-field-field-subnet-closing-timestamp is-active">12/8/2026 </td> <td headers="view-field-subnet-start-date-table-column" class="views-field views-field-field-subnet-start-date">1/16/2027 </td> <td headers="view-field-subnet-place-performance-table-column" class="views-field views-field-field-subnet-place-performance">Rhode Island </td> <td headers="view-field-subnet-naics-table-column" class="views-field views-field-field-subnet-naics">238220: Plumbing, Heating, and Air-Conditioning Contractors </td> <td class="views-field views-field-nothing"><div><a href="mailto:someone@example.com">A Person</a></div></td></tr>`;
const HEAD = `<tr><th>Description</th><th>Closing date</th></tr>`;

test("reads a list row and never the contact", () => {
  const rows = readSubnetList(`<table>${HEAD}${ROW}</table>`);
  expect(rows.length).toBe(1);
  expect(rows[0]).toEqual({
    slug: "exeter-job-corps-boiler-room-pump-replacement",
    title: "Exeter Job Corps Boiler Room Pump Replacement",
    business: "Exeter Job Corps",
    summary: "Replace boiler room pump #2 with new valves & fittings.",
    closing: "12/8/2026",
    place: "Rhode Island",
    naics: "238220",
    naicsLabel: "Plumbing, Heating, and Air-Conditioning Contractors",
  });
  expect(JSON.stringify(rows)).not.toContain("example.com");
});

test("a closing date is the end of that day in Eastern time, winter and summer", () => {
  expect(subnetClosing("12/8/2026")).toBe("2026-12-09T04:59:00.000Z");
  expect(subnetClosing("7/4/2027")).toBe("2027-07-05T03:59:00.000Z");
  expect(subnetClosing("2/30/2027")).toBeNull();
  expect(subnetClosing("soon")).toBeNull();
});

test("an open listing becomes a row marked as subcontract work; a closed one does not", () => {
  const l = readSubnetList(ROW)[0]!;
  const row = subnetRow(l, Date.parse("2026-12-07T12:00:00Z"))!;
  expect(row.title).toBe(`${SUBCONTRACT_PREFIX}Exeter Job Corps Boiler Room Pump Replacement`);
  expect(row.external_id).toBe("subnet-exeter-job-corps-boiler-room-pump-replacement");
  expect(row.agency).toBe("Exeter Job Corps");
  expect(row.location).toBe("Rhode Island");
  expect(row.naics_code).toBe("238220");
  expect(row.notice_type).toBe("Subcontract");
  expect(row.description).toContain("you send your quote to that company, not to a government agency");
  expect(row.source_url).toBe("https://legacy.sba.gov/opportunity/exeter-job-corps-boiler-room-pump-replacement");
  expect(subnetRow(l, Date.parse("2026-12-10T12:00:00Z"))).toBeNull();
});

test("robots rules: a plain disallow on the path stops the reader, other rules do not", () => {
  const ok = "User-agent: *\nAllow: /core/*.css$\nDisallow: /admin/\nDisallow: /search/\nDisallow: /*?s=\n";
  expect(subnetDisallowed(ok, "/opportunity/x")).toBe(false);
  expect(subnetDisallowed("User-agent: *\nDisallow: /\n", "/opportunity/x")).toBe(true);
  expect(subnetDisallowed("User-agent: *\nDisallow: /opportunity/\n", "/opportunity/x")).toBe(true);
  expect(subnetDisallowed("User-agent: SomeBot\nDisallow: /\n", "/opportunity/x")).toBe(false);
});
