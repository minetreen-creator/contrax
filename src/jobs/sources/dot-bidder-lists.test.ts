import { expect, test } from "bun:test";
import { bidderRow, lettingCloseIso, lettingDay, parseKentucky, parseSouthCarolina, parseWisconsin, PRIMES_LABEL, secondTuesday } from "./dot-bidder-lists";

const WI1 = "Eligible Bidders List Page\nLetting: January 12, 2027\n1\nWisconsin Department of Transportation 12/07/2026 14:30:46\nProposal Number: 001\nSTATE ID FEDERAL ID PROJECT DESCRIPTION HIGHWAY COUNTY\n1007-09-82 N/A Janesville - Portage,\nBr Over Femrite Dr B-13-463\nIH 039 Dane\nVendor Name / Address\nPhone Number Fax NumberVendor\nNumber Email Address\n(608)255-9223R.G. HUSTON COMPANY, INC.\nPo Box 399\nCottage Grove, WI 53527\n(608)839-5936HU30\nestimating@rghuston.com\n(715)257-7901JANKE GENERAL CONTRACTORS, INC.\n1224 Mount View Lane\nAthens, WI 54411\n(715)257-1082JA44\nbids@jankegeneral.com";
const WI2 = "Eligible Bidders List Page\nLetting: January 12, 2027\n2\nWisconsin Department of Transportation 12/07/2026 14:30:46\nProposal Number: 002\nSTATE ID FEDERAL ID PROJECT DESCRIPTION HIGHWAY COUNTY\n5738-00-74 WISC 2026414 T Woodland, David Drive\nLOC STR Sauk\nVendor Name / Address\nPhone Number Fax NumberVendor\nNumber Email Address\n(920)757-2900NORTHEAST ASPHALT, INC\nW6380 Design Drive\nGreenville, WI 54942\n(920)757-2906NO14\nneaquote@walbecgroup.com\n(920)583-3132MICHELS ROAD & STONE, INC.\n817 Main Street\nMRS001\nhighwaybids@michels.us";
// The same proposal continued on the next page.
const WI3 = WI1.replace("\n1\n", "\n3\n").replace(/\(608\)255-9223[\s\S]*$/, "(608)546-2311KRAEMER NORTH AMERICA, LLC\nOne Plainview Road\nPlain, WI 53577\n(608)299-6079KNA000\nbidswi@kraemerna.com");

test("Wisconsin: each proposal with its primes, phone and email", () => {
  const { day, projects } = parseWisconsin([WI1, WI2, WI3]);
  expect(day).toBe("2027-01-12");
  expect(projects.length).toBe(2);
  expect(projects[0]).toEqual({
    key: "001",
    title: "Janesville - Portage, Br Over Femrite Dr B-13-463, IH 039",
    county: "Dane",
    primes: [
      { name: "R.G. HUSTON COMPANY, INC.", phone: "(608) 255-9223", email: "estimating@rghuston.com" },
      { name: "JANKE GENERAL CONTRACTORS, INC.", phone: "(715) 257-7901", email: "bids@jankegeneral.com" },
      { name: "KRAEMER NORTH AMERICA, LLC", phone: "(608) 546-2311", email: "bidswi@kraemerna.com" },
    ],
  });
  expect(projects[1]!.title).toBe("T Woodland, David Drive, LOC STR");
  expect(projects[1]!.county).toBe("Sauk");
  expect(projects[1]!.primes.map((p) => p.email)).toEqual(["neaquote@walbecgroup.com", "highwaybids@michels.us"]);
});

const KY = [
  "KENTUCKY TRANSPORTATION CABINET DEPARTMENT OF HIGHWAYS\nDIVISION OF CONTRACT PROCUREMENT\nFRANKFORT, KY. 40622\nDATE : DECEMBER 07, 2026\nLetting of: DECEMBER 10, 2026\nEligible Bidders List\n261210 - 1\nContID: 26-1138\nRoad: US 51 .97 MI\nHAL COFFEY CONTRACTING LLC\nJIM SMITH CONTRACTING COMPANY LLC\nProject NHPP BRO 0601204\nCounty: BALLARD SYP: 01-01140.20\nCALL #: 100 Project Type: BRIDGE REPLACEMENT\nLetting - Part Wise Bid Count: 2\n261210 - 2\nContID: 26-2269\nRoad: ELKHORN ROAD (KY 76) 2.25 MI\nGADDIE-SHAMROCK LLC\n1/17",
  "KENTUCKY TRANSPORTATION CABINET DEPARTMENT OF HIGHWAYS\nDIVISION OF CONTRACT PROCUREMENT\nFRANKFORT, KY. 40622\nDATE : DECEMBER 07, 2026\nLetting of: DECEMBER 10, 2026\nEligible Bidders List\n261210 - 2\nMAC CONSTRUCTION & EXCAVATING INC\nProject STP 6000(386)\nCounty: ADAIR SYP: 08-20025.00\nCALL #: 101 Project Type: ASPHALT RESURFACING\n2/17",
];

test("Kentucky: each contract with its primes, across a page break", () => {
  const { day, projects } = parseKentucky(KY);
  expect(day).toBe("2026-12-10");
  expect(projects).toEqual([
    { key: "26-1138", title: "Bridge Replacement, US 51 .97 mi", county: "Ballard", primes: [{ name: "Hal Coffey Contracting LLC", phone: "", email: "" }, { name: "Jim Smith Contracting Company LLC", phone: "", email: "" }] },
    { key: "26-2269", title: "Asphalt Resurfacing, Elkhorn Road (KY 76) 2.25 mi", county: "Adair", primes: [{ name: "Gaddie-Shamrock LLC", phone: "", email: "" }, { name: "Mac Construction & Excavating INC", phone: "", email: "" }] },
  ]);
});

test("South Carolina: the letting day and the number of projects", () => {
  const sc = "Page 1 of 5 Updated by G. WRIGHT Revised 12/03/2026\nPOTENTIAL PLAN HOLDER LIST – DEC 8th, 2026\nCALL PROPOSAL LOCATION PRIME CONTRACTORS NAME PHONE EMAIL\n010 5177470 Lexington,\nRichland Coogler Construction Isaac Bentley (803) 781-\n7411 a@b.com\nCALL PROPOSAL LOCATION\n020 1276610 Chester Palmetto Corporation";
  expect(parseSouthCarolina([sc])).toEqual({ day: "2026-12-08", calls: 2 });
});

test("dates, the closing time and Wisconsin's letting day", () => {
  expect(lettingDay("12/10/2026")).toBe("2026-12-10");
  expect(lettingDay("Dec 8th, 2026")).toBe("2026-12-08");
  expect(lettingDay("soon")).toBeNull();
  expect(lettingCloseIso("2027-01-12")).toBe("2027-01-12T14:00:00.000Z");
  expect(secondTuesday(2026, 11)).toBe("20261208");
  expect(secondTuesday(2027, 0)).toBe("20270112");
});

test("a project becomes a board listing that names the primes, until the letting", () => {
  const p = parseWisconsin([WI1]).projects[0]!;
  const url = "https://wisconsindot.gov/hccidocs/bid-let/2027/20270112/eligiblebidders.pdf";
  const row = bidderRow("wi_dot_bidders", "Wisconsin", "2027-01-12", p, url, Date.parse("2026-12-20T00:00:00Z"))!;
  expect(row.external_id).toBe("wi_dot_bidders-20270112-001");
  expect(row.title).toBe("Subcontract: Janesville - Portage, Br Over Femrite Dr B-13-463, IH 039");
  expect(row.agency).toBe("2 primes bidding");
  expect(row.location).toBe("Dane County, Wisconsin");
  expect(row.description).toContain("Wisconsin highway letting on January 12, 2027. 2 prime contractors are cleared to bid this project.");
  expect(row.description).toContain(`${PRIMES_LABEL} R.G. HUSTON COMPANY, INC. | (608) 255-9223 | estimating@rghuston.com; JANKE`);
  expect(row.source_url).toBe(url);
  expect(bidderRow("wi_dot_bidders", "Wisconsin", "2027-01-12", p, url, Date.parse("2027-01-12T15:00:00Z"))).toBeNull();
});

test("Wisconsin's posted-later note is not a list, and a real page is", async () => {
  const { wisconsinNotPostedYet } = await import("./dot-bidder-lists");
  expect(wisconsinNotPostedYet(["Eligible Bidders\nA pdf is created with the most current approved eligible bidders for the\nletting. The file is updated and posted each Friday after advertisement, as\nwell as; Monday, Wednesday and Monday before the letting."])).toBe(true);
  expect(wisconsinNotPostedYet([WI1])).toBe(false);
});
