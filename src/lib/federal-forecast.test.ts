import { describe, expect, test } from "bun:test";
import { fiscalYearOf, forecastPageLimit, forecastText, mapForecast } from "./federal-forecast";
import { plannedForViewer, plannedTotals } from "./planned-bids";

const now = new Date("2026-12-14T15:00:00Z").getTime();
const row = {
  nid: "56409",
  title: "GAOA_RDO_Recreation Sites Repairs_Douglas County, OR Millpond/Rock Creek &amp; Lonepine",
  body: "<p>PUBLIC SAFETY; repairs to three recreation sites damaged by the Archie Creek Fire.</p>",
  field_result_id: "Department of the Interior",
  field_funding_organization: "Bureau of Land Management",
  field_place_of_performance: '<p class="address" translate="no"><span class="administrative-area">OR</span><br>\n<span class="country">United States</span></p>',
  field_award_status: "Acquisition Planning",
  field_contract_type: "To Be Determined",
  field_estimated_award_fy: "2027",
  field_estimated_contract_v_max: "$1M - $1.9M",
  field_naics_code: '<div class="taxonomy-term"><h2><a href="/taxonomy/term/1">238910 Site Preparation Contractors</a></h2></div>',
  field_acquisition_strategy: "Small Business Set Aside - Total",
  field_period_of_performance: "06/01/2027",
  created: "12/11/2026",
};

describe("federal planned contracts (owner 2026-12-14)", () => {
  test("a live forecast record becomes a planned bid, with the agency's own words and no invented date", () => {
    const p = mapForecast(row, now)!;
    expect([p.externalId, p.state, p.agency]).toEqual(["AG56409", "OR", "Department of the Interior · Bureau of Land Management"]);
    expect(p.title).toBe("GAOA_RDO_Recreation Sites Repairs_Douglas County, OR Millpond/Rock Creek & Lonepine");
    expect(p.value).toBe("$1M - $1.9M");
    expect(p.setAside).toBe("Small Business Set Aside - Total");
    expect(p.category).toBe("238910 Site Preparation Contractors");
    expect(p.timing).toBe("Award expected in federal fiscal year 2027 · listed performance date Jun 1, 2027");
    expect(p.listedDate).toBe("2027-10-01T00:00:00.000Z"); // current until its fiscal year ends
    expect(p.postedAt).toBe("2026-12-11T00:00:00.000Z");
    expect(p.description).toContain("recreation sites");
  });
  test("a plan whose year has passed, or that is already posted, awarded or cancelled, is not coming soon", () => {
    expect(mapForecast({ ...row, field_estimated_award_fy: "2026" }, now)).toBeNull();
    expect(mapForecast({ ...row, field_award_status: "Solicitation Issued" }, now)).toBeNull();
    expect(mapForecast({ ...row, field_award_status: "Evaluation Stage" }, now)).toBeNull();
    expect(mapForecast({ ...row, field_award_status: "Awarded" }, now)).toBeNull();
    expect(mapForecast({ ...row, field_award_status: "Cancelled" }, now)).toBeNull();
    expect(mapForecast({ ...row, field_award_status: "" }, now)).not.toBeNull();
    expect(mapForecast({ ...row, field_award_status: "Market Research" }, now)).not.toBeNull();
  });
  test("with no award year, only a performance date still ahead keeps a plan", () => {
    const ahead = mapForecast({ ...row, field_estimated_award_fy: "" }, now)!;
    expect(ahead.listedDate).toBe("2027-06-01T00:00:00.000Z");
    expect(ahead.timing).toBe("listed performance date Jun 1, 2027");
    expect(mapForecast({ ...row, field_estimated_award_fy: "", field_period_of_performance: "06/01/2026" }, now)).toBeNull();
    expect(mapForecast({ ...row, field_estimated_award_fy: "", field_period_of_performance: "" }, now)).toBeNull();
  });
  test("a plan needs a US state, a title, an agency and a numeric id", () => {
    expect(mapForecast({ ...row, field_place_of_performance: '<span class="country">Germany</span>' }, now)).toBeNull();
    expect(mapForecast({ ...row, field_place_of_performance: "" }, now)).toBeNull();
    expect(mapForecast({ ...row, field_place_of_performance: "DC United States" }, now)!.state).toBe("DC");
    expect(mapForecast({ ...row, title: " " }, now)).toBeNull();
    expect(mapForecast({ ...row, field_result_id: "" }, now)).toBeNull();
    expect(mapForecast({ ...row, nid: "abc" }, now)).toBeNull();
  });
  test("the tool's default state is not trusted: national food purchases and unplaced Alabama records are dropped", () => {
    const al = '<span class="administrative-area">AL</span> <span class="country">United States</span>';
    const food = { ...row, field_place_of_performance: al, field_funding_organization: "Agricultural Marketing Service", field_result_id: "Department of Agriculture", title: "Procurement of commodities and services for market support USDA nutrition programs", body: "" };
    expect(mapForecast(food, now)).toBeNull();
    expect(mapForecast({ ...row, field_place_of_performance: al, title: "National Highway Institute Learning Management System", body: "<p>Software for course delivery.</p>" }, now)).toBeNull();
    expect(mapForecast({ ...row, field_place_of_performance: al, title: "Roof replacement, Wheeler National Wildlife Refuge", body: "" }, now)!.state).toBe("AL");
    expect(mapForecast({ ...row, field_place_of_performance: al, title: "Dock repairs", body: "<p>Repairs at the Decatur, AL boat ramp.</p>" }, now)!.state).toBe("AL");
    expect(mapForecast({ ...row, field_place_of_performance: al, title: "Cultural survey", body: "<p>Survey of final parcels.</p>" }, now)).toBeNull();
  });
  test("'to be determined' is left out instead of shown as a value or a set-aside", () => {
    const p = mapForecast({ ...row, field_estimated_contract_v_max: "To Be Determined", field_acquisition_strategy: "To Be Determined" }, now)!;
    expect([p.value, p.setAside]).toEqual([null, null]);
  });
  test("the federal fiscal year turns over on October 1", () => {
    expect(fiscalYearOf(new Date("2026-09-30T23:00:00Z").getTime())).toBe(2026);
    expect(fiscalYearOf(new Date("2026-10-01T00:00:00Z").getTime())).toBe(2027);
    expect(fiscalYearOf(now)).toBe(2027);
  });
  test("text is plain, and the page limit is bounded", () => {
    expect(forecastText("<p>Roof &amp; gutter &#039;A&#039;</p>")).toBe("Roof & gutter 'A'");
    expect(forecastPageLimit(13543)).toBe(139);
    expect(forecastPageLimit(0)).toBe(3);
    expect(forecastPageLimit(10_000_000)).toBe(220);
  });
  test("totals count by state, and a visitor without a plan gets the real count and no items", () => {
    const t = plannedTotals([{ state: "va", n: 700 }, { state: "DC", n: "1200" }, { state: "??", n: 5 }, { state: "MD", n: 0 }]);
    expect(t.total).toBe(1900);
    expect(t.states.map((s) => s.code)).toEqual(["DC", "VA"]);
    const p = mapForecast(row, now)!;
    const locked = plannedForViewer("OR", [p], false, 412);
    expect([locked.count, locked.locked, locked.items.length]).toEqual([412, true, 0]);
    const member = plannedForViewer("OR", [p], true, 412);
    expect([member.count, member.items.length]).toEqual([412, 1]);
    expect(plannedForViewer("OR", [p], true).count).toBe(1);
  });
});
