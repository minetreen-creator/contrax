import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { capTitle, goodsOnly, hideHolder, homeEndingTitle, namesHolder, pickHomeEnding, LOCAL_ENDING_SOURCES, localEndingRows, localEndingUrl, localEndingView, matchesTrade } from "./local-ending-contracts";

const src = (k: string) => LOCAL_ENDING_SOURCES.find((s) => s.key === k)!;

test("each source asks its own data service for the end-date window", () => {
  const u = new URL(localEndingUrl(src("richmond_va"), "2026-12-08", "2027-06-08"));
  expect(u.origin + u.pathname).toBe("https://data.richmondgov.com/resource/xqn7-jvv2.json");
  expect(u.searchParams.get("$where")).toBe("effective_to >= '2026-12-08T00:00:00.000' AND effective_to <= '2027-06-08T23:59:59.000'");
  expect(u.searchParams.get("$order")).toBe("effective_to ASC");
  expect(localEndingUrl(src("montgomery_county_md"), "2026-12-08", "2027-06-08")).toContain("expiration+%3E%3D");
});

test("rows read back from the real shapes of Richmond and Montgomery County", () => {
  const rich = localEndingRows(src("richmond_va"), [{ agency_department: "Public Works", contract_number: "25000010095", contract_value: "0", supplier: "Sodexo Operations, LLC", description: "IFB_230003595_Vending Machine Services / DPW", effective_to: "2027-01-10T00:00:00.000" }, { description: "", effective_to: "2027-01-10T00:00:00.000" }, { description: "No date" }]);
  expect(rich).toEqual([{ source: "richmond_va", jurisdiction: "City of Richmond", state: "VA", number: "25000010095", department: "Public Works", vendor: "Sodexo Operations, LLC", description: "IFB_230003595_Vending Machine Services / DPW", endDate: "2027-01-10", amount: null, buyer: null }]);
  const moco = localEndingRows(src("montgomery_county_md"), [{ contractno: "1164446", buyerfirst: "Kalaria", buyerlast: "Obasi", buyeremail: "Kalaria.Obasi@montgomerycountymd.gov", contractdesc: "National Fire Protection Agency (NFPA) Code Books", vendor: "LehrBooks LLC", deptname: "Department of Permitting Services", expiration: "2027-01-08T00:00:00.000" }]);
  expect(moco[0]!.buyer).toEqual({ name: "Kalaria Obasi", email: "Kalaria.Obasi@montgomerycountymd.gov" });
  expect(moco[0]!.endDate).toBe("2027-01-08");
  expect(localEndingRows(src("chicago_il"), { message: "Service unavailable" })).toEqual([]);
});

test("the viewing rule: a visitor gets three rows with no holder, a member ten with it, Professional all with the buyer", () => {
  const all = Array.from({ length: 14 }, (_, i) => ({ source: "montgomery_county_md", jurisdiction: "Montgomery County", state: "MD", number: String(i), department: "D", vendor: `Vendor ${i}`, description: "Custodial services", endDate: "2027-01-08", amount: null, buyer: { name: "A Buyer", email: "a@b.gov" } }));
  const v = localEndingView(all, "visitor", 10);
  expect(v.count).toBe(14);
  expect(v.rows.length).toBe(3);
  expect(JSON.stringify(v.rows)).not.toContain("Vendor");
  expect(JSON.stringify(v.rows)).not.toContain("a@b.gov");
  const p = localEndingView(all, "paying", 10);
  expect(p.rows.length).toBe(10);
  expect(p.rows[0]!.vendor).toBe("Vendor 0");
  expect(p.rows[0]!.buyer).toBeNull();
  const pro = localEndingView(all, "pro", 10);
  expect(pro.rows.length).toBe(14);
  expect(pro.rows[0]!.buyer).toEqual({ name: "A Buyer", email: "a@b.gov" });
});

test("trade words pick the right contracts", () => {
  expect(matchesTrade("Custodial Services for County Libraries", "janitorial", "janitorial")).toBe(true);
  expect(matchesTrade("NFPA Code Books", "janitorial", "janitorial")).toBe(false);
  expect(matchesTrade("HVAC Maintenance", "hvac", "hvac")).toBe(true);
  expect(matchesTrade("Waste hauling", "waste-collection", "waste")).toBe(true);
});

test("the section is on the ending-contracts page and the masking runs on the server", () => {
  const page = readFileSync(new URL("../routes/recompetes.tsx", import.meta.url), "utf8");
  expect(page).toContain("localEndingView(");
  expect(page).toContain("{LOCAL_ENDING_HEADING}");
  expect(page.indexOf("localEndingView(")).toBeLessThan(page.indexOf("export const Route"));
});

test("phrases that only look like the trade do not match (owner 2026-12-08)", () => {
  for (const d of ["Uniform Dry Cleaning Services", "IT Data Cleaning and Migration", "Sewer Cleaning and Televising", "Catch Basin Cleaning", "Air Duct Cleaning"]) expect(matchesTrade(d, "janitorial", "janitorial")).toBe(false);
  expect(matchesTrade("Janitorial Services and Uniform Dry Cleaning", "janitorial", "janitorial")).toBe(true);
  expect(matchesTrade("Carpet Cleaning for County Offices", "janitorial", "janitorial")).toBe(true);
  for (const d of ["Cybersecurity Services Assessment", "Information Security Services", "School Crossing Guard Services"]) expect(matchesTrade(d, "security-guard", "security guard")).toBe(false);
  expect(matchesTrade("Unarmed Security Guard Services", "security-guard", "security guard")).toBe(true);
  for (const d of ["Employee Background Check Services", "Decision Tree Software License"]) expect(matchesTrade(d, "landscaping", "landscaping")).toBe(false);
  expect(matchesTrade("Grounds Maintenance and Mowing", "landscaping", "landscaping")).toBe(true);
});

test("Cook County, Austin and San Francisco read back from their real shapes, one row per contract", () => {
  const cook = localEndingRows(src("cook_county_il"), [
    { contract_number: "2045-18244C", vendor_name: "URT E & R TOWING INC", amount: "170000.00", description: "MECHANICAL AND AUTO BODY REPAIRS FOR COUNTY HIGHWAY", lead_department: "1500.COUNTY HIGHWAY DEPARTMENT", end_date: "2026-12-17T00:00:00.000" },
    { contract_number: "2045-18244C", vendor_name: "URT E & R TOWING INC", amount: "20000.00", description: "MECHANICAL AND AUTO BODY REPAIRS (INCREASE)", lead_department: "1500.COUNTY HIGHWAY DEPARTMENT", end_date: "2026-12-17T00:00:00.000" },
  ]);
  expect(cook.length).toBe(1);
  expect(cook[0]).toMatchObject({ jurisdiction: "Cook County", state: "IL", department: "COUNTY HIGHWAY DEPARTMENT", vendor: "URT E & R TOWING INC", amount: 170000, endDate: "2026-12-17" });
  const austin = localEndingRows(src("austin_tx"), [{ doc_id: "NA220000050", doc_dscr: "INDUSTRIAL-GRADE ICE COOLERS RENTAL SERVICES & 10LB ICE BAGS", contract_contact_nm: "Central Purchasing Office Receptionist", contract_contact_email_ad: "purchinfo@austintexas.gov", ma_prch_lmt_am: "330000", efend_dt: "2026-12-08T00:00:00.000Z", cat_dscr: "Non-Professional Services", lgl_nm: "ICEWORKS" }]);
  expect(austin[0]).toMatchObject({ vendor: "ICEWORKS", amount: 330000, endDate: "2026-12-08", buyer: { name: "Central Purchasing Office Receptionist", email: "purchinfo@austintexas.gov" } });
  const sf = src("san_francisco_ca");
  expect(new URL(localEndingUrl(sf, "2026-12-08", "2027-06-08")).searchParams.get("$where")).toContain("AND project_team_constituent = 'Prime Contractor'");
  expect(localEndingRows(sf, [{ contract_no: "1000034723", contract_title: "PW VL Pave Renov No.74 & Swr", department: "DPW Public Works", prime_contractor: "ESQUIVEL GRADING & PAVING INC", agreed_amt: "666155", term_end_date: "2026-12-08T00:00:00.000" }])[0]).toMatchObject({ vendor: "ESQUIVEL GRADING & PAVING INC", state: "CA", amount: 666155 });
  expect(LOCAL_ENDING_SOURCES.map((s) => s.state).sort()).toEqual(["CA", "DC", "IL", "IL", "MD", "MI", "TX", "VA"]);
});

test("supplies and uniform rental are not janitorial work (rows seen on the live page)", () => {
  expect(matchesTrade("Work uniforms, rental, cleaning, and related materials", "janitorial", "janitorial")).toBe(false);
  expect(matchesTrade("Miscellaneous Cleaning Supplies", "janitorial", "janitorial")).toBe(false);
  expect(matchesTrade("Heavy Duty Residential Cleaning Services for Seniors and Disabled", "janitorial", "janitorial")).toBe(true);
});

test("the homepage shows three contracts from three governments, with time left and no holder", () => {
  const now = Date.parse("2026-12-08T12:00:00Z");
  const row = (source: string, number: string, endDate: string, amount: number | null, description = "Grounds maintenance services") => ({ source, jurisdiction: source, state: "VA", number, department: "D", vendor: "Secret Holder Inc", description, endDate, amount, buyer: { name: "B", email: "b@x.gov" } });
  const picked = pickHomeEnding([
    row("richmond_va", "1", "2026-12-20", 900000), // too soon
    row("richmond_va", "2", "2027-03-01", 50000),
    row("richmond_va", "3", "2027-02-01", 400000),
    row("cook_county_il", "4", "2027-04-10", 120000),
    row("austin_tx", "5", "2027-01-20", null),
    row("san_francisco_ca", "6", "2027-02-15", 800000, "PUC_CLP_NRG_7622_FY27"), // a code, not a description
    row("montgomery_county_md", "7", "2028-01-01", 999999), // too far out
  ], now);
  expect(picked.map((p) => p.key)).toEqual(["austin_tx-5", "richmond_va-3", "cook_county_il-4"]);
  expect(JSON.stringify(picked)).not.toContain("Secret Holder");
  expect(JSON.stringify(picked)).not.toContain("b@x.gov");
  const home = readFileSync(new URL("../routes/index.tsx", import.meta.url), "utf8");
  expect(home).toContain("{HOME_ENDING_HEADING}");
  expect(home.indexOf("{HOME_ENDING_HEADING}")).toBeLessThan(home.indexOf("function ClosesPill"));
});

test("Detroit is an ArcGIS layer: its own query shape, rows inside attributes, dates as milliseconds", () => {
  const det = src("detroit_mi");
  const u = new URL(localEndingUrl(det, "2026-12-08", "2027-06-08"));
  expect(u.pathname.endsWith("/FeatureServer/0/query")).toBe(true);
  expect(u.searchParams.get("where")).toBe("end_date >= DATE '2026-12-08' AND end_date <= DATE '2027-06-08' AND status = 'Open'");
  expect(u.searchParams.get("f")).toBe("json");
  expect(u.searchParams.get("returnGeometry")).toBe("false");
  const rows = localEndingRows(det, { features: [
    { attributes: { amount: 50000, description: "To provide community relationship-building for the strategic plan.", supplier: "JFM CONSULTING GROUP INC", end_date: 1807488000000, number: "6007824" } },
    { attributes: { amount: 2800, description: "Provide braiding service at a recreation center.", supplier: "Girl Talk Consulting LLC", end_date: null, number: "3094485" } },
  ] });
  expect(rows.length).toBe(1);
  expect(rows[0]).toMatchObject({ jurisdiction: "City of Detroit", state: "MI", vendor: "JFM CONSULTING GROUP INC", amount: 50000, endDate: "2027-04-12", number: "6007824" });
  expect(localEndingRows(det, { error: { message: "bad" } })).toEqual([]);
});

test("DC reads its published contract rows once each, with the commodity line and the contracting officer", () => {
  const dc = src("washington_dc");
  expect(new URL(localEndingUrl(dc, "2026-12-08", "2027-06-08")).searchParams.get("where")).toContain("AND CONTRACTSTATUS = 'Published'");
  const row = { AGENCY_NAME: "Department of Public Works", CONTRACTAMOUNT: 1000000, ENDDATE: 1796706000000, CONTRACTNUMBER: "CW131490", TITLE: "NAPA - Parts, Services, and Integrated Business Solutions", DESCRIPTION: " ", SUPPLIER: "Genuine Parts", CONTRACTINGOFFICER: "A Officer", CONTRACTINGOFFICEREMAIL: "A.Officer@dc.gov" };
  const rows = localEndingRows(dc, { features: [
    { attributes: { ...row, COMMODITYDESCRIPTION: "Maintenance and Repair, Engine Services" } },
    { attributes: { ...row, COMMODITYDESCRIPTION: "Maintenance and Repair, Emission System" } },
  ] });
  expect(rows.length).toBe(1);
  expect(rows[0]).toMatchObject({ jurisdiction: "District of Columbia", state: "DC", department: "Department of Public Works", vendor: "Genuine Parts", amount: 1000000, endDate: "2026-12-08", description: "NAPA - Parts, Services, and Integrated Business Solutions (Maintenance and Repair, Engine Services)", buyer: { name: "A Officer", email: "a.officer@dc.gov" } });
});

test("a contract to buy goods is not work in a service trade (rows seen on the live DC page)", () => {
  const liners = "FY25 DCSS INDUSTRIAL SUPPLIES AND APPERAL (Bags and Liners, Plastic: Garbage Can Liners, Janitor Cart Liners, Linen Hamper )";
  expect(goodsOnly(liners)).toBe(true);
  expect(matchesTrade(liners, "janitorial", "janitorial")).toBe(false);
  expect(matchesTrade("Concrete supplies", "construction", "construction")).toBe(false);
  // Work that also names goods stays, and so does plain work.
  expect(matchesTrade("FY25 DCSS Jackpot Janitorial Commercial Service (Plumbing Equipment and Fixtures, Maintenance and Repair)", "janitorial", "janitorial")).toBe(true);
  expect(matchesTrade("Custodial services and supplies for county buildings", "janitorial", "janitorial")).toBe(true);
  expect(matchesTrade("Janitorial for the main library", "janitorial", "janitorial")).toBe(true);
  // IT sells goods too.
  expect(matchesTrade("Network hardware and parts", "it-services", "it services")).toBe(true);
});

test("the homepage card shortens a slash-separated contract description to what it is", () => {
  expect(homeEndingTitle("IFB #210009110 / Annual Services Contract / Department of Public Utilities / Annual Maintenance and Repair Contract / Initial Period Two (2) Years with Four (4) - One (1) year renewal options.")).toBe("Annual Services Contract · Department of Public Utilities");
  expect(homeEndingTitle("IFB / Non Capital Construction Services / Department of Public Utilities / Stormwater and Wastewater Systems Maintenance and Repair Annual Services Contract / Initial Term Two (2) Years with Four (4) - One (1) Year renewals.")).toBe("Non Capital Construction Services · Department of Public…");
  expect(homeEndingTitle("IFB No. 260010843 / DPU / High Voltage Tree Trimming / 1 Year Initial Term with (2) Two Year Renewal Options.")).toBe("DPU · High Voltage Tree Trimming");
  // Plain descriptions and ones with a single slash are left as written.
  expect(homeEndingTitle("Local Pavement Restoration Citywide")).toBe("Local Pavement Restoration Citywide");
  expect(homeEndingTitle("Welding, Fabricating and Machine Services/Req. 210001051/Term: 2 yr base")).toBe("Welding, Fabricating and Machine Services");
});

test("the homepage card skips a shared purchasing ceiling and a description that names the holder", () => {
  const now = Date.parse("2026-12-08T12:00:00Z");
  const row = (source: string, number: string, amount: number, description: string, vendor: string) => ({ source, jurisdiction: source, state: "DC", number, department: "D", vendor, description, endDate: "2027-05-17", amount, buyer: null });
  expect(namesHolder("DCKT-FY25-Cintas (DPW) (RENTAL OF UNIFORMS FOR MEN AND WOMEN)", "Cintas Corporation No. 2")).toBe(true);
  expect(namesHolder("Local Pavement Restoration Citywide", "Fort Myer Construction Corporation")).toBe(false);
  const picked = pickHomeEnding([
    row("washington_dc", "1", 2_000_000_000, "Citywide cooperative purchasing vehicle for services", "Some Holder Inc"),
    row("washington_dc", "2", 5_000_000, "DCKT-FY25-Cintas (DPW) janitorial services", "Cintas Corporation No. 2"),
    row("washington_dc", "3", 82_900_000, "Local Pavement Restoration Citywide", "Fort Myer Construction Corporation"),
  ], now);
  expect(picked.map((p) => p.key)).toEqual(["washington_dc-3"]);
});

test("a visitor's row has the holder's name covered inside the description; a member's does not", () => {
  expect(hideHolder("DCKT-FY25-Cintas (DPW) (RENTAL OF UNIFORMS FOR MEN AND WOMEN)", "Cintas Corporation No. 2")).toBe("(company hidden) (DPW) (RENTAL OF UNIFORMS FOR MEN AND WOMEN)");
  expect(hideHolder("Nuisance Abatement Services - Discovery Construction LLC (Lead Abatement Services)", "Discovery Construction LLC")).toBe("Nuisance Abatement Services - (company hidden) Construction LLC (Lead Abatement Services)");
  expect(hideHolder("Local Pavement Restoration Citywide", "Fort Myer Construction Corporation")).toBe("Local Pavement Restoration Citywide");
  const all = [{ source: "washington_dc", jurisdiction: "District of Columbia", state: "DC", number: "1", department: "D", vendor: "Cintas Corporation No. 2", description: "DCKT-FY25-Cintas uniform services", endDate: "2027-05-17", amount: 5, buyer: null }];
  expect(localEndingView(all, "visitor", 10).rows[0]!.description).toBe("(company hidden) uniform services");
  expect(localEndingView(all, "paying", 10).rows[0]!.description).toBe("DCKT-FY25-Cintas uniform services");
});

test("the homepage card drops a trailing bracketed note from a title", () => {
  expect(homeEndingTitle("Local Pavement Restoration Citywide (Construction, Street (Major and Residential)(Includes Reconstruction))")).toBe("Local Pavement Restoration Citywide");
  expect(homeEndingTitle("PUC SEWPCP NEW HEADWORKS FCLTY")).toBe("PUC SEWPCP NEW HEADWORKS FCLTY");
  // Too short to stand alone without its note, so it is left whole.
  expect(homeEndingTitle("Paving (Phase 2 of the east side)")).toBe("Paving (Phase 2 of the east side)");
});

test("a homepage card title fits one line: no leading spec number, cut at a word", () => {
  const chicago = homeEndingTitle("SPEC #1283195: AIS 2023 Job Order Contract for General Construction Zone 5 Loop area bounded by Kinzie St. and Roosevelt Rd.");
  expect(chicago).toBe("AIS 2023 Job Order Contract for General Construction Zone 5…");
  expect(chicago.length).toBeLessThanOrEqual(61);
  expect(capTitle("Local Pavement Restoration Citywide")).toBe("Local Pavement Restoration Citywide");
  expect(capTitle("IFB No. 260010843 - High Voltage Tree Trimming")).toBe("High Voltage Tree Trimming");
  // A title that is only a number is left as it is.
  expect(capTitle("Contract 6004444")).toBe("Contract 6004444");
  expect(homeEndingTitle("Welding, Fabricating and Machine Services/Req. 210001051/Term: 2 yr base w/ 2 two-year renewal options.")).toBe("Welding, Fabricating and Machine Services");
});
