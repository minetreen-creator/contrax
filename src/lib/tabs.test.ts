import { describe, expect, test } from "bun:test";
import { mapTabsProject, parseTabsPage, TABS_DFW_SOURCE, TABS_HOUSTON_SOURCE, TABS_OTHER_SOURCE } from "./private-leads";

const page = (o: Partial<Record<string, string>> = {}): string => {
  const v = { num: "TABS2027005185", county: "Montgomery", city: "The Woodlands, TX 77380", cost: "$18,000,000", funds: "This project is privately funded, on private land for private use.", status: "Project Registered", owner: "IKEA Property, Inc", start: "3/1/2027", ...o };
  return `<html><body><h3>Project Details</h3><dl><dt>Project #:</dt><dd>${v.num}</dd><dt>Registration Date:</dt><dd>11/4/2026</dd></dl><a>https://www.tdlr.texas.gov/TABS/Projects/${v.num}</a>
  <h4>PROJECT</h4><dl><dt>Project Name:</dt><dd>Project Woodlands</dd><dt>Project Number:</dt><dd>${v.num}</dd><dt>Facility Name:</dt><dd>Project Woodlands</dd><dt>Location Address:</dt><dd>1201 Lake Woodlands Drive, Suite 500<br>${v.city}</dd><dt>Location County:</dt><dd>${v.county}</dd></dl>
  <dl><dt>Start Date:</dt><dd>${v.start}</dd><dt>Completion Date:</dt><dd>9/3/2027</dd><dt>Estimated Cost:</dt><dd>${v.cost}</dd><dt>Type of Work:</dt><dd>Renovation/Alteration</dd><dt>Type of Funds:</dt><dd>${v.funds}</dd><dt>Scope of Work:</dt><dd>150,657 sf interior renovation demo work, new partitions &amp; show room.</dd><dt>Square Footage:</dt><dd>150,657 ft<sup>2</sup></dd><dt>Are the private funds provided by the tenant?</dt><dd>No</dd><dt>Current Status:</dt><dd>${v.status}</dd></dl>
  <h4>PERSON FILING FORM</h4><dl><dt>Contact Name:</dt><dd>Pat Filer</dd></dl><h4>RAS</h4><dl><dt>RAS Name:</dt><dd>PAT,SPECIALIST</dd><dt>RAS Phone:</dt><dd>(972) 555-0100</dd></dl>
  <h4>OWNER</h4><dl><dt>Owner Name:</dt><dd>${v.owner}</dd><dt>Owner Address:</dt><dd>420 Alan Wood Road<br>Conshohocken, Pennsylvania 19428</dd><dt>Owner Phone:</dt><dd>(808) 555-0101</dd><dt>Contact Name:</dt><dd>Sam Contact</dd></dl>
  <h4>TENANT</h4><p>Not Assigned</p><h4>DESIGN FIRM</h4><dl><dt>Design Firm Name:</dt><dd>Ware malcomb</dd><dt>Design Firm Phone:</dt><dd>(281) 555-0102</dd></dl>
  <p>Registered accessibility specialists (RAS) set and collect the fees for their services.</p></body></html>`;
};

describe("Texas project registry pages (owner 2026-12-27)", () => {
  test("a private project becomes an early-stage lead in its county's market", () => {
    const lead = mapTabsProject(parseTabsPage(page()), "2026-12-27");
    expect(lead).toMatchObject({ source: TABS_HOUSTON_SOURCE, ref: "TABS2027005185", kind: "plan", locality: "The Woodlands, TX", value: 18000000, sqft: 150657, appliedAt: "2026-11-04", owner: "IKEA Property, Inc", designer: "Ware malcomb" });
    expect(lead?.address).toBe("1201 Lake Woodlands Drive, Suite 500, The Woodlands, TX");
    expect(lead?.title).toBe("Renovation · 150,657 sf interior renovation demo work, new partitions & show room.");
    expect(lead?.status).toBe("Registered with the state; work starts 3/1/2027");
  });
  test("no person's name or phone number is carried into the lead", () => {
    const text = JSON.stringify(mapTabsProject(parseTabsPage(page())));
    for (const hidden of ["Pat Filer", "SPECIALIST", "Sam Contact", "555-01"]) expect(text).not.toContain(hidden);
  });
  test("counties sort into Dallas-Fort Worth and the rest of Texas", () => {
    expect(mapTabsProject(parseTabsPage(page({ county: "Tarrant", city: "Southlake, TX 76092" })))?.source).toBe(TABS_DFW_SOURCE);
    expect(mapTabsProject(parseTabsPage(page({ county: "Bexar", city: "San Antonio, TX 78205" })))?.source).toBe(TABS_OTHER_SOURCE);
  });
  test("public money, small jobs, finished jobs, public owners and people as owners stay out or stay unnamed", () => {
    expect(mapTabsProject(parseTabsPage(page({ funds: "This project involves public funds, public land, or is a Federally funded roadway project." })))).toBeNull();
    expect(mapTabsProject(parseTabsPage(page({ cost: "$49,999" })))).toBeNull();
    expect(mapTabsProject(parseTabsPage(page({ status: "Project Closed" })))).toBeNull();
    expect(mapTabsProject(parseTabsPage(page({ owner: "City of Conroe" })))).toBeNull();
    expect(mapTabsProject(parseTabsPage(page({ owner: "Jordan Example" })))?.owner).toBeUndefined();
  });
  test("a page that says the project was not found is not a lead", () => {
    const p = parseTabsPage("<html><h3>Project Details</h3><p>Project Not Found</p></html>");
    expect(p.found).toBe(false);
    expect(mapTabsProject(p)).toBeNull();
  });
});
