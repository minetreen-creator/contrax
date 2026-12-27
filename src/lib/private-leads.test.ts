import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { excelDay, sheetRecords } from "./xlsx-lite";
import { isPublicOperator, isTradeOnlyPermit, mapBaltCityPermit, mapBaltCountyPermit, mapMocoPermit, mapDcPermit, mapDeqStormwater, mapHenricoPermit, looseDay, mapCvillePermit, mapNorfolkPermit, mapVbPermit, PRIVATE_LEAD_MIN_VALUE } from "./private-leads";
import { mapCharlottePlan, CHARLOTTE_SOURCE } from "./private-leads";
import { mapBostonPermit, BOSTON_SOURCE, csvRowReader } from "./private-leads";

describe("private work readers", () => {
  test("a Norfolk permit becomes a lead with its value, dates and a readable title", () => {
    const l = mapNorfolkPermit({
      permit_number: " B-1 ", address: "1  Main St", type: "Building", work_type: "Alteration", use_type: "Office",
      status: "In Review", application_date: "2026-12-01T00:00:00.000", project_cost: "250000", square_footage: "4000",
    });
    expect(l).toMatchObject({ source: "norfolk_permits", ref: "B-1", locality: "Norfolk", address: "1 Main St", value: 250000, sqft: 4000, status: "In Review", appliedAt: "2026-12-01", issuedAt: null });
    expect(l?.title).toBe("Alteration · Office · Building");
  });

  test("small jobs and rows with no permit number are left out", () => {
    expect(mapNorfolkPermit({ permit_number: "B-2", project_cost: String(PRIVATE_LEAD_MIN_VALUE - 1) })).toBeNull();
    expect(mapNorfolkPermit({ permit_number: "B-3" })).toBeNull();
    expect(mapNorfolkPermit({ project_cost: "900000" })).toBeNull();
  });

  test("a Virginia Beach permit becomes a lead; its text dates are read in either style", () => {
    const l = mapVbPermit({ PermitNumber: "BLD-9", WorkType: "New", WorkDesc: "Shell  building &amp; site", ApplicationDate: "12/3/2026 10:00:00 AM", IssueDate: null, Status: "Active", StreetAddress: "5 Shore Dr", AddressUnit: "B" });
    expect(l).toMatchObject({ source: "vb_permits", ref: "BLD-9", locality: "Virginia Beach", title: "New · Shell building & site", address: "5 Shore Dr B", value: null, appliedAt: "2026-12-03", issuedAt: null, status: "Active" });
    expect(looseDay("2026-11-30T00:00:00")).toBe("2026-11-30");
    expect(looseDay("2026/12/10")).toBe("2026-12-10");
    expect(looseDay("soon")).toBeNull();
    expect(mapVbPermit({ WorkType: "New" })).toBeNull();
  });

  test("Charlottesville: a site plan is kept as an early-stage plan whatever its value; a small commercial permit is left out", () => {
    const plan = mapCvillePermit({ PermitNumber: "SP-1", PermitType: "PL-SITEPLN", WorkDescription: "Final Site Plan", PropertyAddress: "9 Market St", Status: "OPEN", Valuation: 0, AppliedDate: Date.UTC(2026, 11, 1) });
    expect(plan).toMatchObject({ source: "cville_permits", kind: "plan", locality: "Charlottesville", title: "Site plan · Final Site Plan", value: null, appliedAt: "2026-12-01" });
    const permit = mapCvillePermit({ PermitNumber: "B-7", PermitType: "C-BLDG", WorkDescription: "Tenant Upfit", BuildingUseCode: "B - Business", Valuation: 120000 });
    expect(permit).toMatchObject({ kind: "permit", title: "Tenant Upfit · Business", value: 120000 });
    expect(mapCvillePermit({ PermitNumber: "B-8", PermitType: "C-BLDG", Valuation: 900 })).toBeNull();
  });

  test("Henrico: the spreadsheet reader turns a sheet into records, and a commercial permit keeps its owner and contractor", () => {
    const shared = "<sst><si><t>Permit Number</t></si><si><t>Use Type</t></si><si><t>Total Project Value</t></si><si><t>Contractor</t></si><si><t>BLD-1</t></si><si><t>Commercial</t></si><si><t>Acme &amp; Sons</t></si><si><t>Permit Issue Date</t></si></sst>";
    const sheet = '<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c><c r="E1" t="s"><v>7</v></c></row><row r="2"><c r="A2" t="s"><v>4</v></c><c r="B2" t="s"><v>5</v></c><c r="C2"><v>250000</v></c><c r="D2" t="s"><v>6</v></c><c r="E2"><v>46357</v></c></row></sheetData>';
    const recs = sheetRecords(sheet, shared);
    expect(recs).toEqual([{ "Permit Number": "BLD-1", "Use Type": "Commercial", "Total Project Value": "250000", Contractor: "Acme & Sons", "Permit Issue Date": "46357" }]);
    expect(mapHenricoPermit(recs[0])).toMatchObject({ source: "henrico_permits", ref: "BLD-1", locality: "Henrico", value: 250000, contractor: "Acme & Sons", issuedAt: excelDay("46357") });
    expect(excelDay("46357")).toBe("2026-12-01");
    expect(mapHenricoPermit({ "Permit Number": "BLD-2", "Use Type": "Residential", "Total Project Value": "900000" })).toBeNull();
    expect(mapHenricoPermit({ "Permit Number": "BLD-3", "Use Type": "Commercial", "Total Project Value": "100" })).toBeNull();
  });

  test("DEQ stormwater: a private developer's new application is an early-stage lead; public bodies, VDOT and pipeline work are left out", () => {
    const base = { SWC_PERMIT_NO: "VAR10X1", SWC_ACTIVITY: "I", SWC_OPE_NAME: "Oak Lane Development LLC", SWC_OPE_PHONE: "804-555-0100", SWC_LOC_NAME: "Oak Lane Commons", SWC_LOC_CITY: "Ashland", SWC_NATURE: "Retail center", SWC_DISTURB_ACRES: 4.26, SWC_APP_RECD_DT: Date.UTC(2026, 11, 2) };
    expect(mapDeqStormwater(base)).toMatchObject({ source: "va_deq_stormwater", kind: "plan", locality: "Ashland", title: "Oak Lane Commons · Retail center · 4.3 acres disturbed", owner: "Oak Lane Development LLC", contractorPhone: "804-555-0100", appliedAt: "2026-12-02" });
    expect(mapDeqStormwater({ ...base, SWC_OPE_NAME: "County of Hanover" })).toBeNull();
    expect(mapDeqStormwater({ ...base, SWC_OPE_NAME: "Hanover County Public Schools" })).toBeNull();
    expect(mapDeqStormwater({ ...base, SWC_VDOT_OPERATOR_YN: "Y" })).toBeNull();
    expect(mapDeqStormwater({ ...base, SWC_LINEAR_PROJ_YN: "Y" })).toBeNull();
    expect(mapDeqStormwater({ ...base, SWC_ACTIVITY: "T" })).toBeNull();
    expect(isPublicOperator("Richmond Redevelopment and Housing Authority")).toBe(true);
    expect(isPublicOperator("Stanley Martin Homes LLC")).toBe(false);
    expect(mapDeqStormwater({ ...base, SWC_OPE_NAME: "Capital Projects and Programs", SWC_LOC_NAME: "Ettrick Fire Station #12" })).toBeNull();
    expect(mapDeqStormwater({ ...base, SWC_OPE_NAME: "The LandTek Group, LLC", SWC_LOC_NAME: "Bird Athletic Complex Improvements" })).toBeNull();
    expect(mapDeqStormwater({ ...base, SWC_LOC_NAME: "Parkside Marketplace" })).not.toBeNull();
  });

  test("Washington DC: a larger construction permit outside the house zones is kept, with its owner; homes, small jobs and public owners are not", () => {
    const base = { PERMIT_ID: "B2600001", PERMIT_TYPE_NAME: "CONSTRUCTION", PERMIT_SUBTYPE_NAME: "ALTERATION AND REPAIR", APPLICATION_STATUS_NAME: "PERMIT ISSUED", FULL_ADDRESS: "1 K ST NW", DESC_OF_WORK: "Interior tenant fit-out", ZONING: "D-6", OWNER_NAME: "K Street Owner LLC", FEES_PAID: 4200, ISSUE_DATE: Date.UTC(2026, 11, 1) };
    expect(mapDcPermit(base)).toMatchObject({ source: "dc_permits", locality: "Washington, DC", kind: "permit", title: "Alteration and repair · Interior tenant fit-out", owner: "K Street Owner LLC", issuedAt: "2026-12-01", value: null });
    expect(mapDcPermit({ ...base, ZONING: "RF-1" })).toBeNull();
    expect(mapDcPermit({ ...base, ZONING: "RA-2" })).not.toBeNull();
    expect(mapDcPermit({ ...base, FEES_PAID: 90 })).toBeNull();
    expect(mapDcPermit({ ...base, OWNER_NAME: "DISTRICT OF COLUMBIA" })).toBeNull();
    expect(mapDcPermit({ ...base, PERMIT_SUBTYPE_NAME: "FENCE" })).toBeNull();
    expect(mapDcPermit({ ...base, OWNER_NAME: "JONES, MARY B", DESC_OF_WORK: "Convert two family unit to a single family. Kitchen and bathroom remodeling" })).toBeNull();
    expect(mapDcPermit({ ...base, OWNER_NAME: "KABBANI, ZIAD", DESC_OF_WORK: "Interior Tenant Fitout for New Coffee Shop" })).not.toBeNull();
    expect(mapDcPermit({ ...base, DESC_OF_WORK: "Installation of a 244.2kW carport. Separate solar permit applied for" })).toBeNull();
    expect(mapDcPermit({ ...base, DESC_OF_WORK: "Revision to B2601622 affects 280 SqFt" })).toBeNull();
  });

  test("the job never prints a row's details in the public log", () => {
    const job = readFileSync(new URL("../jobs/private-leads-sync.ts", import.meta.url), "utf8");
    const logs = job.split("\n").filter((l) => /console\.(log|warn|error)/.test(l)).join("\n");
    expect(logs).not.toMatch(/\.address|\.ref\b|\.title|permit_number|\.owner|x\.contractor\b(?!\))|contractorPhone/);
  });
});

describe("Montgomery County, Maryland permits", () => {
  const row = { permitno: " 1099001 ", status: "Open", stno: "7500", stname: "OLD GEORGETOWN", suffix: "RD", city: "BETHESDA", zip: "20814", addeddate: "2026-12-10T00:00:00.000", buildingarea: "12000", declaredvaluation: "850000", description: "Interior  alteration of 3rd floor office suite", worktype: "ALTER", usecode: "BUSINESS BUILDING" };
  test("a commercial permit becomes a lead with its address, value and size, and names no one", () => {
    const l = mapMocoPermit(row);
    expect(l).toMatchObject({ source: "moco_permits", ref: "1099001", kind: "permit", locality: "Montgomery County, MD", address: "7500 OLD GEORGETOWN RD, BETHESDA, 20814", value: 850000, sqft: 12000, status: "Open", appliedAt: "2026-12-10", issuedAt: null });
    expect(l?.title).toBe("ALTER · BUSINESS BUILDING · Interior alteration of 3rd floor office suite");
    expect(l?.owner ?? null).toBeNull();
    expect(l?.contractor ?? null).toBeNull();
  });
  test("small jobs, solar, signs and public work are left out", () => {
    expect(mapMocoPermit({ ...row, declaredvaluation: "49999" })).toBeNull();
    expect(mapMocoPermit({ ...row, declaredvaluation: undefined })).toBeNull();
    expect(mapMocoPermit({ ...row, permitno: "" })).toBeNull();
    expect(mapMocoPermit({ ...row, description: "Install rooftop solar array" })).toBeNull();
    expect(mapMocoPermit({ ...row, description: "New illuminated sign for tenant" })).toBeNull();
    expect(mapMocoPermit({ ...row, description: "Renovation of fire station 12" })).toBeNull();
    expect(mapMocoPermit({ ...row, description: "Tenant fit-out for design studio" })).not.toBeNull();
  });
});

describe("Baltimore County and Baltimore City permits", () => {
  const co = { PERMITNO: "C-26-00123", APPL_DATE: 1796083200000, ISSDATE: null, OWNER_NAME: "", P_ADDRESS: "100 W PENNSYLVANIA AVE", ZIP: "21204", LANDUSE_TYPE: "OFFICE", DESC_WORK: "Interior fit-out for medical office", OWNERSHIP: "Private", EST_COST: "$425,000", FLOOR_AREA: "5200", STATUS: "OPEN", CONTRACTOR: null, TYPEDESCRIPTION: "Commercial Alteration", SUBTYPE_DESCRIPTION: "Comm. Alteration - Health/Medical" };
  test("a county commercial permit becomes a lead; text costs are read", () => {
    const l = mapBaltCountyPermit(co);
    expect(l).toMatchObject({ source: "baltco_permits", ref: "C-26-00123", locality: "Baltimore County, MD", address: "100 W PENNSYLVANIA AVE, 21204", value: 425000, sqft: 5200, status: "OPEN", issuedAt: null, owner: null, contractor: null });
    expect(l?.appliedAt).toMatch(/^2026-1[12]-\d\d$/);
    expect(mapBaltCountyPermit({ ...co, CONTRACTOR: "Acme Builders Inc" })?.contractor).toBe("Acme Builders Inc");
  });
  test("county house work, signs, public work and small jobs are left out", () => {
    expect(mapBaltCountyPermit({ ...co, TYPEDESCRIPTION: "Residential New" })).toBeNull();
    expect(mapBaltCountyPermit({ ...co, TYPEDESCRIPTION: "Commercial Sign" })).toBeNull();
    expect(mapBaltCountyPermit({ ...co, SUBTYPE_DESCRIPTION: "Sprinkler" })).toBeNull();
    expect(mapBaltCountyPermit({ ...co, OWNERSHIP: "Public" })).toBeNull();
    expect(mapBaltCountyPermit({ ...co, LANDUSE_TYPE: "PUBLIC SCHOOL OR SCHOOL SITE" })).toBeNull();
    expect(mapBaltCountyPermit({ ...co, EST_COST: "49,000" })).toBeNull();
    expect(mapBaltCountyPermit({ ...co, EST_COST: "" })).toBeNull();
  });
  const ci = { CaseNumber: "COM2026-55501", Description: "Tenant improvement, new restaurant kitchen and dining room", IssuedDate: 1797465600000, Address: "1200 LIGHT ST", ExistingUse: "Vacant House/Building/Structure", ProposedUse: "Restaurant", Cost: 310000, PermitName: "1200 Light St" };
  test("a city permit becomes a lead with its use, cost and issue date, and names no one", () => {
    const l = mapBaltCityPermit(ci);
    expect(l).toMatchObject({ source: "baltcity_permits", ref: "COM2026-55501", locality: "Baltimore City, MD", address: "1200 LIGHT ST", value: 310000, status: "Issued", appliedAt: null });
    expect(l?.issuedAt).toMatch(/^2026-12-\d\d$/);
    expect(l?.title.startsWith("Restaurant · Tenant improvement")).toBe(true);
    expect(l?.owner ?? null).toBeNull();
  });
  test("city houses and public work are left out; apartment buildings stay", () => {
    expect(mapBaltCityPermit({ ...ci, ProposedUse: "Dwelling: Rowhouse" })).toBeNull();
    expect(mapBaltCityPermit({ ...ci, ProposedUse: "Single Family Dwelling" })).toBeNull();
    expect(mapBaltCityPermit({ ...ci, ProposedUse: "Library" })).toBeNull();
    expect(mapBaltCityPermit({ ...ci, PermitName: "CITY HALL TUNNEL WATERPROOFING" })).toBeNull();
    expect(mapBaltCityPermit({ ...ci, Cost: 20000 })).toBeNull();
    expect(mapBaltCityPermit({ ...ci, ProposedUse: "Dwelling: Multi-Family" })).not.toBeNull();
  });
});

describe("one trade's paperwork is not a building job (found 2026-12-18)", () => {
  const ci = { CaseNumber: "X1", IssuedDate: 1797465600000, Address: "1 A ST", ProposedUse: "Office", Cost: 300000 };
  test("city permits that open with a trade or an amendment are left out", () => {
    for (const d of ["Install new fire alarm devices for new tenant fit out", "SPRINKLER RENOVATION FOR NEW TENANT FIT OUT", "**** Revision to permit BCCM-25-001118. Modify sprinkler", "Amend permit #BCCM-26-001995 to change the racking", "Replacement of existing high-pressure steam boiler", "Increase existing 200 amp 3 phase service to 1200 amps", "RUN ELECTRICAL CIRCUITS TO EACH BOILER", "Installation of Public Safety DAS / ERCES", "Fire Alarm Electrical Permit for tenant", "Amend issued permit to add a wall", "Permit amendment: revised stair"]) {
      expect(isTradeOnlyPermit(d)).toBe(true);
      expect(mapBaltCityPermit({ ...ci, Description: d })).toBeNull();
    }
    expect(mapBaltCityPermit({ ...ci, ProposedUse: "Alternative Energy System: Commercial", Description: "Rooftop array" })).toBeNull();
  });
  test("a real fit-out that mentions sprinklers further down is kept", () => {
    const d = "Interior tenant fit-out: new partitions, ceilings, finishes, lighting and relocation of sprinkler heads";
    expect(isTradeOnlyPermit(d)).toBe(false);
    expect(mapBaltCityPermit({ ...ci, Description: d })).not.toBeNull();
    expect(isTradeOnlyPermit("**** Related to existing permit COM2024-02083. SCOPE OF WORK: LEVEL II INTERIOR ALTERATIONS")).toBe(false);
  });
  test("Montgomery's e-plans boilerplate is taken off the description", () => {
    const l = mapMocoPermit({ permitno: "9", declaredvaluation: "90000", worktype: "ALTER", usecode: "RESTAURANT", description: "Customer Wants To Use ePlans Interior work only,Convert tenant space to cafe" });
    expect(l?.title).toBe("ALTER · RESTAURANT · Convert tenant space to cafe");
  });
});

import { mapCaryPermit, mapRaleighPermit, RALEIGH_FIELDS } from "./private-leads";

describe("Raleigh and Cary permits (North Carolina)", () => {
  const ral = {
    permitnum: " BLDNR-012345-2026 ", applieddate: 1796083200000, issueddate: null, estprojectcost: 850000, permitclassmapped: "Non-Residential",
    workclassmapped: "Existing", permittypemapped: "Building", statuscurrentmapped: "In Review", proposedworkdescription: "Interior fit-out for a dental office",
    projectname: "Glenwood Dental", originaladdress1: "100 Glenwood Ave", originalzip: "27603", totalsqft: 4200,
    contractorcompanyname: "Acme Builders Inc", contractorphone: "919-555-0100", parcelownername: "Glenwood Holdings LLC", govtownedprop: 0,
  };
  test("a Raleigh commercial permit becomes a lead that names the owner, the contractor and a phone", () => {
    expect(mapRaleighPermit(ral)).toMatchObject({
      source: "raleigh_permits", ref: "BLDNR-012345-2026", locality: "Raleigh, NC", address: "100 Glenwood Ave, 27603", value: 850000, sqft: 4200,
      status: "In Review", appliedAt: "2026-12-01", issuedAt: null, owner: "Glenwood Holdings LLC", contractor: "Acme Builders Inc", contractorPhone: "919-555-0100",
    });
  });
  test("houses, small jobs, public property, cancelled permits and one-trade paperwork are left out", () => {
    expect(mapRaleighPermit({ ...ral, permitclassmapped: "Residential" })).toBeNull();
    expect(mapRaleighPermit({ ...ral, estprojectcost: 49000 })).toBeNull();
    expect(mapRaleighPermit({ ...ral, govtownedprop: 1 })).toBeNull();
    expect(mapRaleighPermit({ ...ral, parcelownername: "City of Raleigh" })).toBeNull();
    expect(mapRaleighPermit({ ...ral, statuscurrentmapped: "Permit Cancelled" })).toBeNull();
    expect(mapRaleighPermit({ ...ral, proposedworkdescription: "Fire alarm replacement" })).toBeNull();
    expect(mapRaleighPermit({ ...ral, permittypemapped: "Electrical" })).toBeNull();
    expect(mapRaleighPermit({ ...ral, permitnum: " " })).toBeNull();
  });
  test("a Cary application reads its own column names", () => {
    const l = mapCaryPermit({ permitnum: "2600001234", applieddate: "2026-11-15", issuedate: "2026-12-02", projectcost: 300000, permitclassmapped: "Non-Residential", description: "Restaurant upfit", ownername: "Kildaire Partners LLC", originaladdress1: "1 Kildaire Farm Rd" });
    expect(l).toMatchObject({ source: "cary_permits", locality: "Cary, NC", value: 300000, appliedAt: "2026-11-15", issuedAt: "2026-12-02", owner: "Kildaire Partners LLC", contractor: null });
  });
  test("the Raleigh reader asks only for columns the mapping reads", () => {
    for (const f of ["permitnum", "estprojectcost", "contractorphone", "govtownedprop"]) expect(RALEIGH_FIELDS.split(",")).toContain(f);
    expect(RALEIGH_FIELDS).not.toContain("contractoremail");
  });
});

import { mapNycFiling, mapPhillyPermit } from "./private-leads";

describe("New York City and Philadelphia", () => {
  const nyc = { job_filing_number: "B00912345-I1", filing_status: "Approved", house_no: "100", street_name: "BROADWAY", borough: "MANHATTAN", owner_s_business_name: "Hudson Realty LLC", initial_cost: "$1,250,000", total_construction_floor_area: "8400", building_type: "Other", job_type: "Alteration", filing_date: "2026-11-20T00:00:00.000", first_permit_date: null };
  test("a New York City filing becomes a lead with its owner, cost and dates, and no contractor", () => {
    expect(mapNycFiling(nyc)).toMatchObject({ source: "nyc_dob_filings", ref: "B00912345-I1", locality: "New York City, NY", address: "100 BROADWAY, MANHATTAN", value: 1250000, sqft: 8400, appliedAt: "2026-11-20", issuedAt: null, owner: "Hudson Realty LLC" });
    expect(mapNycFiling(nyc)?.contractor).toBeUndefined();
  });
  test("houses, small jobs, city property and non-building filings are left out in New York City", () => {
    expect(mapNycFiling({ ...nyc, building_type: "1-2-3 Family" })).toBeNull();
    expect(mapNycFiling({ ...nyc, initial_cost: "20000" })).toBeNull();
    expect(mapNycFiling({ ...nyc, owner_s_business_name: "NYC Housing Authority" })).toBeNull();
    expect(mapNycFiling({ ...nyc, job_type: "Sign" })).toBeNull();
    expect(mapNycFiling({ ...nyc, filing_status: "Withdrawn" })).toBeNull();
  });
  const phl = { permitnumber: "CP-2026-004321", permittype: "Building", permitdescription: "Commercial Building Permit", commercialorresidential: "Commercial", typeofwork: "New Construction", approvedscopeofwork: "Erection of a five-story mixed-use building", permitissuedate: "2026-12-01T15:00:00Z", status: "Issued", contractorname: "Acme Builders Inc", address: "1200 MARKET ST", zip: "19107-1234", opa_owner: "MARKET ST PARTNERS LP" };
  test("a Philadelphia commercial building permit names the contractor; the city gives no cost", () => {
    expect(mapPhillyPermit(phl)).toMatchObject({ source: "philly_permits", ref: "CP-2026-004321", locality: "Philadelphia, PA", address: "1200 MARKET ST, 19107", value: null, issuedAt: "2026-12-01", contractor: "Acme Builders Inc", owner: "MARKET ST PARTNERS LP" });
  });
  test("residential, zoning, denied, city-owned and one-trade permits are left out in Philadelphia", () => {
    expect(mapPhillyPermit({ ...phl, commercialorresidential: "Residential" })).toBeNull();
    expect(mapPhillyPermit({ ...phl, permittype: "Zoning" })).toBeNull();
    expect(mapPhillyPermit({ ...phl, status: "Denied" })).toBeNull();
    expect(mapPhillyPermit({ ...phl, opa_owner: "CITY OF PHILA" })).toBeNull();
    expect(mapPhillyPermit({ ...phl, approvedscopeofwork: "Fire alarm system replacement" })).toBeNull();
    expect(mapPhillyPermit({ ...phl, typeofwork: "Minor Alteration" })).toBeNull();
  });
});

import { mapOrlandoPermit } from "./private-leads";

describe("Orlando, Florida", () => {
  const orl = { permit_number: "BLD2026-12345", application_type: "Building Permit", worktype: "Alteration/Tenant Improvement", permit_address: "100 S ORANGE AVE", property_owner_name: "Orange Ave Holdings LLC", contractor_name: "Acme Builders Inc", contractor_phone_number: "407-555-0100", plan_review_type: "Commercial", estimated_cost: "420000", processed_date: "2026-11-18T00:00:00.000", issue_permit_date: null, project_name: "Restaurant build-out", application_status: "Under Review", square_footage: "3600" };
  test("an Orlando commercial application names the owner, the contractor and a phone", () => {
    expect(mapOrlandoPermit(orl)).toMatchObject({ source: "orlando_permits", ref: "BLD2026-12345", locality: "Orlando, FL", value: 420000, sqft: 3600, appliedAt: "2026-11-18", issuedAt: null, owner: "Orange Ave Holdings LLC", contractor: "Acme Builders Inc", contractorPhone: "407-555-0100" });
  });
  test("houses, small jobs, trade permits, city work and withdrawn applications are left out", () => {
    expect(mapOrlandoPermit({ ...orl, plan_review_type: "Residential 1 & 2 Family" })).toBeNull();
    expect(mapOrlandoPermit({ ...orl, estimated_cost: 12000 })).toBeNull();
    expect(mapOrlandoPermit({ ...orl, application_type: "Electrical Permit" })).toBeNull();
    expect(mapOrlandoPermit({ ...orl, property_owner_name: "City of Orlando" })).toBeNull();
    expect(mapOrlandoPermit({ ...orl, application_status: "Withdrawn" })).toBeNull();
  });
});

import { mapMiamiPermit } from "./private-leads";

describe("City of Miami, Florida", () => {
  const mia = { PermitNumber: "BD26-012345-001", PropertyType: "Commercial", ScopeofWork: "Interior build-out for a new restaurant", TotalCost: "385,000.00", TotalSQFT: 4100, CompanyName: "Acme Builders Inc", DeliveryAddress: "100 BISCAYNE BLVD", IssuedDate: null, PlanCreatedDate: 1796083200000, BuildingPermitStatusDescription: "In Review" };
  test("a Miami commercial permit carries its cost, dates and the contractor's company", () => {
    expect(mapMiamiPermit(mia)).toMatchObject({ source: "miami_permits", ref: "BD26-012345-001", locality: "Miami, FL", value: 385000, sqft: 4100, appliedAt: "2026-12-01", issuedAt: null, contractor: "Acme Builders Inc" });
    expect(mapMiamiPermit({ ...mia, PermitNumber: null, ProcessNumber: "PR-99" })?.ref).toBe("PR-99");
  });
  test("homes, small jobs, cancelled permits and city work are left out", () => {
    expect(mapMiamiPermit({ ...mia, PropertyType: "Residential" })).toBeNull();
    expect(mapMiamiPermit({ ...mia, TotalCost: "9500" })).toBeNull();
    expect(mapMiamiPermit({ ...mia, BuildingPermitStatusDescription: "Cancelled" })).toBeNull();
    expect(mapMiamiPermit({ ...mia, ScopeofWork: "City of Miami fire station renovation" })).toBeNull();
  });
});

import { mapNjPermit } from "./private-leads";

describe("New Jersey, statewide", () => {
  const nj = { pk: "090540013684", comu: "0905", recordid: "40013684", muniname: "HOBOKEN CITY", county: "HUDSON", block: "210", lot: "4.01", permitno: "26-01234", status: "P", permitdate: "2026-11-12T00:00:00.000", permittypedesc: "Alteration", squarefeet: "12000", constcost: "2400000", usegroup: "B", usegroupdesc: "Business", public: null, storage: null };
  test("a New Jersey permit becomes a lead by town, block and lot, with cost and square feet", () => {
    expect(mapNjPermit(nj)).toMatchObject({ source: "nj_dca_permits", ref: "090540013684", locality: "Hoboken City, NJ", address: "Block 210, Lot 4.01, Hudson County", value: 2400000, sqft: 12000, issuedAt: "2026-11-12", title: "Alteration · Business" });
  });
  test("houses, public buildings, certificates and small jobs are left out", () => {
    expect(mapNjPermit({ ...nj, usegroup: "R-5" })).toBeNull();
    expect(mapNjPermit({ ...nj, usegroup: "R-3" })).toBeNull();
    expect(mapNjPermit({ ...nj, usegroup: "R-2" })).not.toBeNull();
    expect(mapNjPermit({ ...nj, public: "X" })).toBeNull();
    expect(mapNjPermit({ ...nj, status: "C" })).toBeNull();
    expect(mapNjPermit({ ...nj, constcost: "4000" })).toBeNull();
  });
});

import { mapHartfordPermit } from "./private-leads";

describe("Hartford, Connecticut", () => {
  const hfd = { RECORD_ID: "B-26-01234", DESCRIPTION: "Fit-out of second floor for medical offices", DATE_OPENED: "11/10/2026", B1_APP_TYPE_ALIAS: "Commercial Building Permit", RECORD_STATUS: "In Review", PROPERTY_ADDRESS: "100 PEARL ST", PROPERTY_ZIP: "06103", Total_Construction_Cost: 610000, DateIssued: null };
  test("a Hartford commercial permit carries its cost, address and dates", () => {
    expect(mapHartfordPermit(hfd)).toMatchObject({ source: "hartford_permits", ref: "B-26-01234", locality: "Hartford, CT", address: "100 PEARL ST, 06103", value: 610000, appliedAt: "2026-11-10", issuedAt: null });
  });
  test("houses, trade permits, small jobs and city work are left out", () => {
    expect(mapHartfordPermit({ ...hfd, B1_APP_TYPE_ALIAS: "Residential Building Permit" })).toBeNull();
    expect(mapHartfordPermit({ ...hfd, B1_APP_TYPE_ALIAS: "Electrical Permit" })).toBeNull();
    expect(mapHartfordPermit({ ...hfd, Total_Construction_Cost: 8000 })).toBeNull();
    expect(mapHartfordPermit({ ...hfd, DESCRIPTION: "City of Hartford library roof" })).toBeNull();
  });
});

import { nycContractors } from "./private-leads";

test("New York City: the general contractor's permit names the builder; a job with only a trade permit names that firm with its trade", () => {
  const firms = nycContractors([
    { job_filing_number: "B001-I1", applicant_business_name: "Sparks Electric Corp", permittee_s_license_type: "EL", work_type: "Electrical" },
    { job_filing_number: "B001-I1", applicant_business_name: "Acme Builders Inc", permittee_s_license_type: "GC", work_type: "General Construction" },
    { job_filing_number: "B002-I1", applicant_business_name: "Hudson Construction LLC", permittee_s_license_type: "", work_type: "General Construction" },
    { job_filing_number: "B003-I1", applicant_business_name: "Pipe Pros", permittee_s_license_type: "PL", work_type: "Plumbing" },
    { job_filing_number: "B004-I1", applicant_business_name: "N/A", permittee_s_license_type: "GC", work_type: "General Construction" },
  ]);
  expect(firms.get("B001-I1")).toBe("Acme Builders Inc");
  expect(firms.get("B002-I1")).toBe("Hudson Construction LLC");
  expect(firms.get("B003-I1")).toBe("Pipe Pros (Plumbing)");
  expect(firms.has("B004-I1")).toBe(false);
});

import { nycDesigner } from "./private-leads";

test("New York City: the architect or engineer of record is kept, and only a licensed one", () => {
  expect(nycDesigner({ applicant_first_name: "JANE", applicant_last_name: "DOE", applicant_professional_title: "RA" })).toBe("Jane Doe, RA");
  expect(nycDesigner({ applicant_first_name: "Sam", applicant_last_name: "Lee", applicant_professional_title: "PE" })).toBe("Sam Lee, PE");
  expect(nycDesigner({ applicant_first_name: "Pat", applicant_last_name: "Roe", applicant_professional_title: "Expeditor" })).toBeNull();
  expect(nycDesigner({ applicant_professional_title: "RA" })).toBeNull();
  expect(mapNycFiling({ job_filing_number: "B1-I1", initial_cost: "90000", job_type: "Alteration", building_type: "Other", applicant_first_name: "JANE", applicant_last_name: "DOE", applicant_professional_title: "RA" })?.designer).toBe("Jane Doe, RA");
});

import { mapCambridgePermit, mapBuffaloPermit } from "./private-leads";

test("Cambridge: firm and architect are read, houses and small jobs are not", () => {
  const row = { id: 1232800, full_address: "22 Water St, Cambridge, MA 02141", status: "Active", issue_date: "2026-12-18T00:00:00.000", permit_type: "Building: Alteration and Addition", building_use: "Multi Family (3 or more dwelling units)", detailed_description_of_work: "interior common area renovations", total_cost: "1169294.4", gross_square_footage: "411106", firm_name: "JDL Corporate Interiors, INC", licensed_name: "CHRISTOPHER FERRAGAMO", architecture_firm: "Burton Visnick" };
  const lead = mapCambridgePermit(row)!;
  expect(lead.locality).toBe("Cambridge, MA");
  expect(lead.value).toBe(1169294.4);
  expect(lead.contractor).toContain("JDL");
  expect(lead.designer).toBe("Burton Visnick");
  expect(mapCambridgePermit({ ...row, building_use: "Single Family" })).toBeNull();
  expect(mapCambridgePermit({ ...row, total_cost: "20000" })).toBeNull();
  expect(mapCambridgePermit({ ...row, firm_name: null })!.contractor ?? null).toBeNull();
});

test("Buffalo: whole-job permits on non-house property only", () => {
  const row = { apno: "GC26-1", aptype: "GC", issued: "2026-12-01T00:00:00.000", stname: "100 MAIN ST", zip: "14202", applicant: "ACME BUILDERS INC", lictype: "GENERAL CONTRACTOR", value: 250000, descofwork: "Interior renovation of offices", property_class_code: 464 };
  const lead = mapBuffaloPermit(row)!;
  expect(lead.locality).toBe("Buffalo, NY");
  expect(lead.contractor).toBeTruthy();
  expect(mapBuffaloPermit({ ...row, aptype: "HEATING" })).toBeNull();
  expect(mapBuffaloPermit({ ...row, property_class_code: 220 })).toBeNull();
  expect(mapBuffaloPermit({ ...row, lictype: "HOMEOWNER" })!.contractor ?? null).toBeNull();
});

import { mapMiamiDadePermit } from "./private-leads";

test("Miami-Dade County: commercial building permits with owner, contractor, phone and architect", () => {
  const row = { PermitNumber: "2027000001", PermitIssuedDate: "2026-12-17", ApplicationDate: 1778644800000, PermitType: "BLDG", ResidentialCommercial: "C", EstimatedValue: "850000", ApplicationTypeDescription: "ALTERATION INTERIOR", ProposedUseDescription: "OFFICE BUILDING", DetailDescriptionComments: "TENANT BUILD OUT", OwnerName: "KENDALL PLAZA LLC", PropertyAddress: "100 SW 88 ST", ArchitectName: "SMITH ARCHITECTS INC", ContractorName: "ACME BUILDERS INC", ContractorPhone: "(305) 555-0100", SquareFootage: "4200", City: "MIAMI" };
  const lead = mapMiamiDadePermit(row)!;
  expect(lead.locality).toBe("Miami-Dade County, FL");
  expect(lead.value).toBe(850000);
  expect(lead.contractorPhone).toBe("305-555-0100");
  expect(lead.designer).toBeTruthy();
  expect(lead.issuedAt).toBe("2026-12-17");
  expect(mapMiamiDadePermit({ ...row, ResidentialCommercial: "R" })).toBeNull();
  expect(mapMiamiDadePermit({ ...row, EstimatedValue: "3000" })).toBeNull();
  const bare = mapMiamiDadePermit({ ...row, ContractorName: "OWNER", ArchitectName: "NOT LISTED" })!;
  expect(bare.contractor ?? null).toBeNull();
  expect(bare.designer ?? null).toBeNull();
});

import { mapDekalbPermit } from "./private-leads";

test("DeKalb County: commercial applications by declared value, no applicant's name kept", () => {
  const row = { applicationNumber: "3193134", applicationName: "Medi-Cure Adult Day Care", applicationDateTime: 1797638400000, declaredValuation: "75000", comments: "INSTALL ACCESSIBLE PARKING SPACE, AISLE & RAMPS", locationLine1: "1966 MONTREAL RD W", OccupancyTypeDescription: "Institutional", WorkTypeDescription: "County Review", squareFootage: "2244", statusDescription: "Open", processState: "Pre-Screen Review", primaryContactName: "SOMEONE" } as never;
  const lead = mapDekalbPermit(row)!;
  expect(lead.locality).toBe("DeKalb County, GA");
  expect(lead.value).toBe(75000);
  expect(lead.owner ?? null).toBeNull();
  expect(lead.contractor ?? null).toBeNull();
  expect(JSON.stringify(lead)).not.toContain("SOMEONE");
  expect(mapDekalbPermit({ ...(row as object), OccupancyTypeDescription: "Single Family Detached" } as never)).toBeNull();
  expect(mapDekalbPermit({ ...(row as object), declaredValuation: "7800" } as never)).toBeNull();
});

import { parseCharlestonAgenda, charlestonAgendaLinks } from "./private-leads";

test("Charleston: site plans come off an agenda with owner and design firm; plats, public owners and contacts do not", () => {
  const text = [
    "CITY OF CHARLESTON TECHNICAL REVIEW COMMITTEE (TRC) Site Plans and Subdivisions 1/15/2026",
    "#1. WOODFIELD ASHLEY LANDING MIXED USE eReview 09:00 Project Classification: TRC - Site Plan Address: 1010 CONSERVATION PL City Project ID#: TRC-SP2025-000828 Location: WEST ASHLEY Submittal Review #: 3 Primary TMS: C3521100101 Acres: 3.68 # Lots: 1 # Units: 285 Zoning: GB Owner: ASHLEY LANDING EDENS LLC Applicant: SEAMON, WHITESIDE & ASSOCIATES, INC Contact: JANE ROE jroe@example.com Board Approval Required: DRB Council District: 9 Misc notes: Proposed multi-family development",
    "#2. ST. ANDREW'S CAMPUS RENOVATION eReview 09:15 Project Classification: TRC - Site Plan Address: 721 WAPPOO RD City Project ID#: TRC-SP2025-000901 Location: WEST ASHLEY Submittal Review #: 1 Owner: CHARLESTON COUNTY Applicant: HUSSEY GAY BELL Contact: SOMEONE",
    "#3. THOMAS ISLAND SUBDIVISION eReview 09:30 Project Classification: TRC - Preliminary Subdivision Plat Address: CLEMENTS FERRY RD City Project ID#: TRC-SUB2025-000111 Owner: SOME LAND LLC Applicant: AN ENGINEER",
  ].join("\n");
  const leads = parseCharlestonAgenda(text, "2026-01-15");
  expect(leads.length).toBe(1);
  const l = leads[0];
  expect(l.ref).toBe("TRC-SP2025-000828");
  expect(l.kind).toBe("plan");
  expect(l.locality).toBe("Charleston, SC (West Ashley)");
  expect(l.address).toBe("1010 Conservation Pl, Charleston, SC");
  expect(l.title).toContain("Woodfield Ashley Landing Mixed Use");
  expect(l.title).toContain("285 units");
  expect(l.owner).toBeTruthy();
  expect(l.designer).toBeTruthy();
  expect(l.status).toBe("Site plan review 3");
  expect(JSON.stringify(l)).not.toMatch(/JANE ROE|example\.com/i);
});

test("Charleston: only committee agendas are picked from the search page, not results or other boards", () => {
  const html = `<table><tr><td>Dec 17</td><td><a href="/AgendaCenter/ViewFile/Agenda/_12172026-11428">T.R.C. Meeting Agenda</a></td></tr>
<tr><td><a href="/AgendaCenter/ViewFile/Agenda/_12172026-11433">T.R.C. Meeting Results</a></td></tr>
<tr><td><a href="/AgendaCenter/ViewFile/Agenda/_12032026-11380">T.R.C. Meeting Agenda</a></td></tr>
<tr><td><a href="/AgendaCenter/ViewFile/Agenda/_12072026-11390">Design Review Board Agenda</a></td></tr></table>`;
  expect(charlestonAgendaLinks(html)).toEqual([
    { path: "/AgendaCenter/ViewFile/Agenda/_12172026-11428", day: "2026-12-17" },
    { path: "/AgendaCenter/ViewFile/Agenda/_12032026-11380", day: "2026-12-03" },
  ]);
});

import { mapDelawareDevApp, DELAWARE_SOURCE } from "./private-leads";

describe("Delaware approved development plans (owner 2026-12-20)", () => {
  const row = { GLOBALID: "{FC8098B3-D0D4-467D-9D61-6B2587F00459}", OBJECTID: 3756, JURISDICTION: "Dover", PARCEL_ID: "0801800066", R_NR: "NR", R_UNITS: 0, NR_SF: 232000, NOTES: "Dover Industrial Phase 2 Warehouses", RECTYPE: "Approved Dev App", COUNTY: "Kent", P_YEAR: "2025" };
  test("a non-residential plan becomes an early-stage lead with its size, town and parcel", () => {
    const lead = mapDelawareDevApp(row)!;
    expect(lead.source).toBe(DELAWARE_SOURCE);
    expect(lead.kind).toBe("plan");
    expect(lead.ref).toBe("FC8098B3-D0D4-467D-9D61-6B2587F00459");
    expect(lead.locality).toBe("Dover, DE");
    expect(lead.title).toBe("Approved development plan · Dover Industrial Phase 2 Warehouses · 232,000 sq ft non-residential");
    expect(lead.address).toBe("Parcel 0801800066, Dover, DE");
    expect(lead.value).toBeNull();
    expect(lead.sqft).toBe(232000);
    expect(lead.status).toBe("Plan approved 2025");
  });
  test("housing-only plans, tiny plans and public buildings are left out; a county plan names the county", () => {
    expect(mapDelawareDevApp({ ...row, R_NR: "R", R_UNITS: 40, NR_SF: 0 })).toBeNull();
    expect(mapDelawareDevApp({ ...row, NR_SF: 900 })).toBeNull();
    expect(mapDelawareDevApp({ ...row, NOTES: "Town of Smyrna Police Station" })).toBeNull();
    expect(mapDelawareDevApp({ ...row, R_NR: "Mixed", R_UNITS: 25, NR_SF: 0, NOTES: "124 East Main Street" })!.title).toContain("25 homes");
    expect(mapDelawareDevApp({ ...row, JURISDICTION: "New Castle County", COUNTY: "New Castle County" })!.locality).toBe("New Castle County, DE");
  });
});

import { mapHandRead, HAND_READ_SOURCE } from "./private-leads";

describe("projects read by hand from planning agendas (owner 2026-12-20)", () => {
  const all = JSON.parse(readFileSync(new URL("../data/hand-read-projects.json", import.meta.url), "utf8")) as Parameters<typeof mapHandRead>[0][];
  test("every typed-in entry becomes an early-stage lead with a place, a day and its own reference", () => {
    const leads = all.map(mapHandRead);
    expect(leads.every((x) => x != null)).toBe(true);
    expect(new Set(all.map((x) => x.ref)).size).toBe(all.length);
    for (const x of leads) {
      expect(x!.source).toBe(x!.locality.endsWith(", AL") ? "birmingham_al_plans" : x!.locality.endsWith(", VA") ? "va_hand_plans" : HAND_READ_SOURCE);
      expect(x!.kind).toBe("plan");
      expect(x!.value).toBeNull();
      expect(x!.locality).toMatch(/, (ME|NH|RI|SC|GA|CT|MA|PA|FL|NC|DE|NY|AL|OH|TX|CO|TN|MO|VA)$/);
    }
  });
  test("a Virginia entry goes to the Virginia list (owner 2026-12-26)", () => {
    expect(mapHandRead({ ...all[0], ref: "va-richmond-test", locality: "Richmond, VA" })!.source).toBe("va_hand_plans");
  });
  test("an entry without a day or a state is refused", () => {
    expect(mapHandRead({ ...all[0], seen: "December 3" })).toBeNull();
    expect(mapHandRead({ ...all[0], locality: "Manchester" })).toBeNull();
  });
});

import { mapVaEarly } from "./private-leads";
import { PRIVATE_SAMPLE } from "./private-list-sample";

test("the Virginia early projects the homepage counts are stored for the emailed list, one row each (owner 2026-12-20)", () => {
  const leads = PRIVATE_SAMPLE.map(mapVaEarly);
  expect(leads.every((x) => x != null && x.kind === "plan" && x.locality.endsWith(", VA"))).toBe(true);
  expect(new Set(leads.map((x) => x!.ref)).size).toBe(PRIVATE_SAMPLE.length);
});

import { nycContractorLicenses, nycLicensePhones, sameBusiness, nycLicenseKey } from "./private-leads";

describe("New York City business phones from the license list (owner 2026-12-20)", () => {
  test("the license behind the chosen firm is found, general contractor first", () => {
    const m = nycContractorLicenses([
      { job_filing_number: "B1", applicant_business_name: "ABC PLUMBING", permittee_s_license_type: "MP", work_type: "Plumbing", applicant_license: "001234" },
      { job_filing_number: "B1", applicant_business_name: "BIG BUILD CORP", permittee_s_license_type: "GC", work_type: "General Construction", applicant_license: "0627522" },
    ]);
    expect(m.get("B1")).toBe("627522");
    expect(nycLicenseKey("GC-0627522")).toBe("627522");
  });
  test("a phone is kept only as ten digits, and a match needs the same business", () => {
    const phones = nycLicensePhones([
      { license_number: "627522", business_name: "BIG BUILD CORP", business_phone_number: "7185551234" },
      { license_number: "627522", business_name: "OTHER TRADE LLC", business_phone_number: "2125550000" },
      { license_number: "111111", business_name: "NO PHONE INC", business_phone_number: "555" },
    ]);
    expect(phones.get("627522|big build corp")).toEqual({ phone: "718-555-1234", business: "BIG BUILD CORP" });
    expect(phones.has("111111|no phone inc")).toBe(false);
    expect(sameBusiness("BIG BUILD CORP", "Big Build Corporation")).toBe(true);
    expect(sameBusiness("OTHER TRADE LLC", "Big Build Corp")).toBe(false);
  });
});

// Owner 2026-12-20: "East Coast gaps". Boston's approved permits file.
test("Boston keeps larger commercial permits, drops houses, trades and public owners, and never stores a person as owner", () => {
  const base = { permitnumber: "ALT1700001", worktype: "INTREN", permittypedescr: "Long Form/Alteration Permit", description: "Interior Renovation", comments: "Fit out third floor office suite", declared_valuation: "$250,000.00", issued_date: "2026-12-01 10:00:00", status: "Open", occupancytype: "Comm", sq_feet: "12000", address: "100 Summer St", city: "Boston", zip: "02110", owner: "SUMMER STREET PROPERTIES LLC", applicant: "Pat Example" };
  const lead = mapBostonPermit(base)!;
  expect(lead.source).toBe(BOSTON_SOURCE);
  expect(lead.value).toBe(250000);
  expect(lead.address).toBe("100 Summer St, Boston, MA 02110");
  expect(lead.issuedAt).toBe("2026-12-01");
  expect(lead.owner).toBeTruthy();
  expect(JSON.stringify(lead)).not.toContain("Pat Example");
  expect(mapBostonPermit({ ...base, owner: "JANE Q RESIDENT" })!.owner).toBeNull();
  expect(mapBostonPermit({ ...base, occupancytype: "1-2FAM" })).toBeNull();
  expect(mapBostonPermit({ ...base, declared_valuation: "4000" })).toBeNull();
  expect(mapBostonPermit({ ...base, permittypedescr: "Electrical Permit" })).toBeNull();
  expect(mapBostonPermit({ ...base, owner: "CITY OF BOSTON" })).toBeNull();
});

test("the CSV row reader handles quotes, commas and line breaks across chunks", () => {
  const got: Record<string, string>[] = [];
  const r = csvRowReader((row) => got.push(row));
  const text = 'PermitNumber,Comments,Declared_Valuation\r\nA1,"New roof, with ""green"" deck\nand rails","$1,000.00"\r\nA2,plain,5';
  for (let i = 0; i < text.length; i += 7) r.push(text.slice(i, i + 7));
  r.end();
  expect(got).toEqual([
    { permitnumber: "A1", comments: 'New roof, with "green" deck\nand rails', declared_valuation: "$1,000.00" },
    { permitnumber: "A2", comments: "plain", declared_valuation: "5" },
  ]);
});

// Owner 2026-12-20: "test it" (Charlotte). The city's commercial land development plans.
test("Charlotte keeps private commercial plans and leaves out schools, city work and withdrawn cases", () => {
  const base = { ProjectNumber: "LDCP-2026-00830", ProjectName: "1304 Berryhill Multifamily", ProjectType: "Land Development Construction Plan", OpenDate: 1797206400000, Status: "In Progress", Address: "1304 BERRYHILL RD, CHARLOTTE, NC 28208", Category: "Active" };
  const lead = mapCharlottePlan(base)!;
  expect(lead.source).toBe(CHARLOTTE_SOURCE);
  expect(lead.kind).toBe("plan");
  expect(lead.title).toBe("Land development construction plan · 1304 Berryhill Multifamily");
  expect(lead.address).toBe("1304 BERRYHILL RD, CHARLOTTE, NC 28208");
  expect(lead.appliedAt).toMatch(/^2026-12-/);
  expect(mapCharlottePlan({ ...base, ProjectName: "CMS New Middle School #3" })).toBeNull();
  expect(mapCharlottePlan({ ...base, ProjectName: "City of Charlotte Hartley Street Facility" })).toBeNull();
  expect(mapCharlottePlan({ ...base, Status: "Withdrawn" })).toBeNull();
  expect(mapCharlottePlan({ ...base, ProjectType: "LandDevelopment - Targeted Question Review" })).toBeNull();
  expect(mapCharlottePlan({ ...base, ProjectType: "Pre-Submittal Meeting - Urban" })!.title).toContain("Pre-submittal meeting");
});

test("West Coast readers keep commercial work and drop houses, small jobs and public work", async () => {
  const m = await import("./private-leads");
  const s = m.mapSeattlePermit({ permitnum: "7175886-CN", permitclass: "Commercial", permittypedesc: "Addition/Alteration", description: "Tenant improvement for a new restaurant", estprojectcost: "200000.0000", applieddate: "2026-12-18T00:00:00.000", statuscurrent: "Additional Info Requested", originaladdress1: "9743 HOLMAN RD NW", originalzip: "98117", contractorcompanyname: "ACME BUILDERS LLC" });
  expect([s?.source, s?.locality, s?.value, s?.appliedAt, s?.address]).toEqual(["seattle_wa_permits", "Seattle, WA", 200000, "2026-12-18", "9743 HOLMAN RD NW, Seattle, WA 98117"]);
  expect(m.mapSeattlePermit({ permitnum: "1", permitclass: "Single Family/Duplex", estprojectcost: 900000 })).toBeNull();
  const f = m.mapSfPermit({ permit_number: "202612010001", permit_type_definition: "additions alterations or repairs", description: "Office tenant improvement, floors 4 and 5", status: "filed", filed_date: "2026-12-01T10:00:00.000", estimated_cost: "750000.0", proposed_use: "office", street_number: "100", street_name: "Pine", street_suffix: "St", zipcode: "94111" });
  expect([f?.locality, f?.value, f?.address, f?.status]).toEqual(["San Francisco, CA", 750000, "100 Pine St, San Francisco, CA 94111", "Filed"]);
  expect(m.mapSfPermit({ permit_number: "2", estimated_cost: "900000", proposed_use: "1 family dwelling" })).toBeNull();
  expect(m.mapSfPermit({ permit_number: "3", estimated_cost: "20000", proposed_use: "office" })).toBeNull();
  const l = m.mapLaPermit({ permit_nbr: "26010-10000-01234", primary_address: "600 S Spring St", zip_code: "90014", permit_type: "Bldg-New", permit_sub_type: "Apartment", use_desc: "Apartment", issue_date: "2026-12-10T00:00:00.000", square_footage: "84000", status_desc: "Issued", valuation: "21000000", work_desc: "New 7-story 96 unit apartment building" });
  expect([l?.locality, l?.value, l?.sqft, l?.issuedAt]).toEqual(["Los Angeles, CA", 21000000, 84000, "2026-12-10"]);
  expect(m.mapLaPermit({ permit_nbr: "x", permit_type: "Bldg-New", permit_sub_type: "1 or 2 Family Dwelling", valuation: "900000" })).toBeNull();
  const d = m.mapSanDiegoApproval({ APPROVAL_ID: "3301234", APPROVAL_TYPE: "Building Permit", APPROVAL_STATUS: "Issued", APPROVAL_SCOPE: "New 4-story mixed use building with 60 units and retail", APPROVAL_VALUATION: "18500000", ADDRESS_JOB: "1234 Fifth Ave", APPROVAL_CREATE_DATE: "2026-11-30", APPROVAL_PERMIT_HOLDER: "Harbor Builders Inc" });
  expect([d?.locality, d?.value, d?.address, d?.appliedAt, d?.contractor != null]).toEqual(["San Diego, CA", 18500000, "1234 Fifth Ave, San Diego, CA", "2026-11-30", true]);
  expect(m.mapSanDiegoApproval({ approval_id: "9", approval_type: "Combination Building Permit", approval_valuation: "900000" })).toBeNull();
  expect(m.mapSanDiegoApproval({ approval_id: "8", approval_type: "Building Permit", approval_valuation: "300000", approval_scope: "ADU and kitchen remodel at single family residence", approval_permit_holder: "Jane Doe" })).toBeNull();
});

test("Portland, OR keeps commercial building permits of the minimum value and drops trade permits (owner 2026-12-21)", async () => {
  const m = await import("./private-leads");
  const p = m.mapPortlandOrPermit({ APPLICATION: "2026-088260-000-00-CO", STATUS: "Application", HOUSE: "  1500", DIRECTION: "SE", PROPSTREET: "96TH", STREETTYPE: "AVE", PERMIT: "Commercial Building Permit", TYPE: "Storage", WORK_DESCRIPTION: "New Construction", DESCRIPTION: "New storage building with site work", SUBMITTEDVALUATION: 260000, FINALVALUATION: 0, TOTALSQFT: 0, CREATEDATE: 1796342963000 });
  expect([p?.source, p?.locality, p?.value, p?.address, p?.sqft, p?.appliedAt]).toEqual(["portland_or_permits", "Portland, OR", 260000, "1500 SE 96TH AVE, Portland, OR", null, "2026-12-04"]);
  expect(m.mapPortlandOrPermit({ APPLICATION: "2026-1-ET", PERMIT: "Electrical Permit", SUBMITTEDVALUATION: 900000 })).toBeNull();
  expect(m.mapPortlandOrPermit({ APPLICATION: "2026-2-CO", PERMIT: "Commercial Building Permit", SUBMITTEDVALUATION: 10000 })).toBeNull();
});

test("Sacramento keeps commercial permits of the minimum value with the contractor, and drops houses and temp power (owner 2026-12-21)", async () => {
  const m = await import("./private-leads");
  const s = m.mapSacramentoPermit({ Type: "Commercial", Sub_Type: "Tenant Improvement", Category: "Office", Application: "COM-2612345", Status_Date: "10/14/2026", Current_Status: "Issued", Address: "1215 K ST", ZIP: "95814", Project_Sq_Ft: 8200, Valuation: 640000, Contractor: "RIVER CITY BUILDERS INC", Work_Desc: "Tenant improvement of second floor office suite" });
  expect([s?.source, s?.locality, s?.value, s?.sqft, s?.issuedAt, s?.address, s?.contractor != null]).toEqual(["sacramento_ca_permits", "Sacramento, CA", 640000, 8200, "2026-10-14", "1215 K ST, Sacramento, CA 95814", true]);
  expect(m.mapSacramentoPermit({ Type: "Residential", Application: "RES-1", Valuation: 900000 })).toBeNull();
  expect(m.mapSacramentoPermit({ Type: "Commercial", Sub_Type: "New Temp Power", Application: "COM-2", Valuation: 90000 })).toBeNull();
  expect(m.mapSacramentoPermit({ Type: "Commercial", Sub_Type: "Minor", Application: "COM-3", Valuation: 6500 })).toBeNull();
});

test("Nashville and Louisville keep commercial permits of the minimum value (owner 2026-12-21)", async () => {
  const m = await import("./private-leads");
  const n = m.mapNashvillePermit({ Permit__: "2026071234", Permit_Type_Description: "Building Commercial - Rehab", Permit_Subtype_Description: "Restaurant (Fast Food)", Date_Entered: 1796342963000, Date_Issued: 1797000000000, Const_Cost: 420000, Address: "500 CHURCH ST", City: "NASHVILLE", Contact: "MUSIC CITY BUILDERS LLC", Purpose: "Interior rehab for new restaurant tenant", ZIP: "37219" });
  expect([n?.source, n?.locality, n?.value, n?.address, n?.contractor != null, n?.title]).toEqual(["nashville_tn_permits", "Nashville, TN", 420000, "500 CHURCH ST, Nashville, TN 37219", true, "Rehab · Restaurant (Fast Food) · Interior rehab for new restaurant tenant"]);
  expect(m.mapNashvillePermit({ Permit__: "1", Permit_Type_Description: "Building Residential - New", Const_Cost: 900000 })).toBeNull();
  expect(m.mapNashvillePermit({ Permit__: "2", Permit_Type_Description: "Building Commercial - Rehab", Const_Cost: 420000, Contact: "John Smith" })?.contractor).toBeNull();
  const l = m.mapLouisvillePermit({ PERMIT_NUMBER: "26BL3607", PERMIT_TYPE: "Commercial New", PERMIT_STATUS: "Issued", CONTRACTOR: "PINNACLE PROPERTIES", SQFT: 6200, PROJECT_COSTS: 650000, ADDRESS: "421 BENJAMIN LN, 101", CITY: "LYNDON", ZIPCODE: "40222-0000", ISSUE_DATE: 1797000000000 });
  expect([l?.source, l?.locality, l?.value, l?.sqft, l?.address]).toEqual(["louisville_ky_permits", "Louisville, KY", 650000, 6200, "421 BENJAMIN LN, 101, Lyndon, KY 40222"]);
  expect(m.mapLouisvillePermit({ PERMIT_NUMBER: "x", PERMIT_TYPE: "Residential Alteration", PROJECT_COSTS: 900000 })).toBeNull();
});

test("Columbus and Cleveland keep commercial permits and never read a person's name (owner 2026-12-21)", async () => {
  const m = await import("./private-leads");
  const c = m.mapColumbusPermit({ B1_ALT_ID: "ALTC2647031", B1_PER_TYPE: "Commercial", B1_PER_SUB_TYPE: "Structural", B1_PER_CATEGORY: "Alteration", SITE_ADDRESS: "960 HILLIARD & ROME RD", B1_SITUS_ZIP: "43228", PERMIT_STATUS: "Permit Issued", APPLICANT_BUS_NAME: null, SQFT: 3615, G3_VALUE_TTL: 1500000, ISSUED_DT: 1797570000000, VALUE_DESC: "Additions, Alterations and Conversions" });
  expect([c?.source, c?.locality, c?.value, c?.sqft, c?.address, c?.contractor]).toEqual(["columbus_oh_permits", "Columbus, OH", 1500000, 3615, "960 HILLIARD & ROME RD, Columbus, OH 43228", null]);
  expect(m.mapColumbusPermit({ B1_ALT_ID: "FCO1", B1_PER_TYPE: "Commercial", B1_PER_CATEGORY: "Final Certificate of Occupancy", G3_VALUE_TTL: 900000 })).toBeNull();
  expect(m.COLUMBUS_FIELDS).not.toContain("APPLICANT_FULL_NAME");
  const v = m.mapClevelandPermit({ PERMIT_ID: "B26012345", PRIMARY_ADDRESS: "1300 E 9 ST, CLEVELAND, OH, 44114", PERMIT_SUBTYPE: "Commercial", PERMIT_CATEGORY: "Alteration", WORK_DESCRIPTION: "Interior alteration for office tenant on floors 5 and 6", CONTRATOR_BUSINESS_NAME: "LAKEFRONT BUILDERS INC", JOB_VALUE: 800000, ISSUE_DATE: 1797000000000 });
  expect([v?.source, v?.locality, v?.value, v?.address, v?.contractor != null]).toEqual(["cleveland_oh_permits", "Cleveland, OH", 800000, "1300 E 9 ST, CLEVELAND, OH 44114", true]);
  expect(m.mapClevelandPermit({ PERMIT_ID: "E1", PERMIT_SUBTYPE: "Commercial", PERMIT_CATEGORY: "Electrical", JOB_VALUE: 900000 })).toBeNull();
  expect(m.CLEVELAND_FIELDS).not.toContain("CONTRACTOR_NAME");
  expect(m.mapClevelandPermit({ PERMIT_ID: "BCB26-1", PERMIT_SUBTYPE: "Building Permits", PERMIT_CATEGORY: "Commercial Building", USE_GROUP_1: "B Business", JOB_VALUE: 332313 })?.value).toBe(332313);
  expect(m.mapClevelandPermit({ PERMIT_ID: "BCB26-2", PERMIT_SUBTYPE: "Building Permits", PERMIT_CATEGORY: "Commercial Building", USE_GROUP_1: "R-3 Residential", JOB_VALUE: 130000 })).toBeNull();
  expect(m.mapClevelandPermit({ PERMIT_ID: "BCE26-3", PERMIT_SUBTYPE: "Building Permits", PERMIT_CATEGORY: "Commercial Electrical", JOB_VALUE: 525000 })).toBeNull();
  const ci = m.mapCincinnatiPermit({ permitnum: "2026P09001", description: "Interior alteration for restaurant tenant", issueddate: "2026-12-01T00:00:00.000", originaladdress1: "700 WALNUT ST", originalzip: "45202", permitclass: "OBC", statuscurrent: "Permit Issued", workclass: "Alteration", companyname: "Example Builders Inc", estprojectcostdec: "450000" });
  expect([ci?.source, ci?.locality, ci?.value, ci?.address, ci?.contractor != null]).toEqual(["cincinnati_oh_permits", "Cincinnati, OH", 450000, "700 Walnut St, Cincinnati, OH 45202", true]);
  expect(m.mapCincinnatiPermit({ permitnum: "2026P1", permitclass: "RCO", estprojectcostdec: "900000" })).toBeNull();
  const au = m.mapAustinPermit({ permit_number: "2026-162856 BP", work_class: "Addition and Remodel", permit_class: "C-1000 Commercial Remodel", description: "Interior remodel of restaurant", issue_date: "2026-12-18T00:00:00.000", status_current: "Active", total_job_valuation: "750000", original_address1: "901 BARTON SPRINGS RD", original_zip: "78704", contractor_company_name: "Example Builders LLC" });
  expect([au?.source, au?.locality, au?.value, au?.address, au?.contractor != null]).toEqual(["austin_tx_permits", "Austin, TX", 750000, "901 Barton Springs Rd, Austin, TX 78704", true]);
  expect(m.mapAustinPermit({ permit_number: "1", total_job_valuation: "20000" })).toBeNull();
  expect(m.AUSTIN_FIELDS).not.toContain("full_name");
  const da = m.mapDallasPermit({ permit_number: "COM-NEW-26-000123", permit_type: "Commercial New Construction Permit", issued_date: "12/18/26", work_description: "New retail shell building", street_address: "1500 MAIN ST", zip_code: "75201", area: "12000" }, "2026-08-23");
  expect([da?.source, da?.locality, da?.issuedAt, da?.sqft, da?.address]).toEqual(["dallas_tx_permits", "Dallas, TX", "2026-12-18", 12000, "1500 Main St, Dallas, TX 75201"]);
  expect(m.mapDallasPermit({ permit_number: "2", permit_type: "Commercial Alteration Addition Permit", issued_date: "12/18/26", area: "400" }, "2026-08-23")).toBeNull();
  expect(m.mapDallasPermit({ permit_number: "3", permit_type: "Commercial New Construction Permit", issued_date: "1/5/26" }, "2026-08-23")).toBeNull();
  expect(m.mapDallasPermit({ permit_number: "4", permit_type: "Residential Plumbing Permit", issued_date: "12/18/26" }, "2026-08-23")).toBeNull();
  const ho = m.mapHoustonReportRow({ zip: "77002", date: "46359", type: "Building Pmt", project: "26098765", address: "600 TRAVIS ST 6910", comments: "HIGH-RISE EXPAND OFFICE TO 4335 SF 1-75-1-B-A-100%SPK-FA 2021 IBC" }, "2026-08-23");
  expect([ho?.source, ho?.locality, ho?.issuedAt, ho?.sqft, ho?.address, ho?.title]).toEqual(["houston_tx_permits", "Houston, TX", "2026-12-03", 4335, "600 Travis St 6910, Houston, TX 77002", "High-Rise Expand Office To 4335 Sf"]);
  expect(m.mapHoustonReportRow({ zip: "77004", date: "12/3/2026", type: "Building Pmt", project: "26011111", address: "3323 WICHITA ST", comments: "SF RESIDENTIAL REMODEL/ADDITION 1-2-5-R3-B 2021 IRC" }, "2026-08-23")).toBeNull();
  expect(m.mapHoustonReportRow({ zip: "77002", date: "12/3/2026", type: "Building Pmt", project: "26022222", address: "910 LOUISIANA ST", comments: "1,410 SQ. FT. HI-RISE RESTAURANT REMODEL 1-50-1-A2-A 2021 IBC" }, "2026-08-23")).toBeNull();
  expect(m.mapHoustonReportRow({ zip: "77003", date: "12/4/2026", type: "Building Pmt", project: "26033333", address: "100 MAIN ST", comments: "NEW SHELL BUILDING FOR FUTURE RETAIL 1-1-2-SH-B 2021 IBC" }, "2026-08-23")?.sqft).toBeNull();
  expect(m.houstonReportLinks('<a href="https://www.houstonpermittingcenter.org/sites/g/files/nwywnm431/files/2026-08/Aug%2017-23.xlsx">a</a><a href="https://view.officeapps.live.com/op/view.aspx?src=https%3A%2F%2Fwww.houstonpermittingcenter.org%2Fsites%2Fg%2Ffiles%2Fnwywnm431%2Ffiles%2F2026-12%2FNov%252030%2520-%2520Dec%25206.xlsx&amp;wdOrigin=BROWSELINK">b</a><a href="https://www.houstonpermittingcenter.org/sites/g/files/nwywnm431/files/2026-06/June%201_7.xlsx">c</a><a href="/media/11111">d</a>', "2026-08")).toEqual(["https://www.houstonpermittingcenter.org/sites/g/files/nwywnm431/files/2026-08/Aug%2017-23.xlsx", "https://www.houstonpermittingcenter.org/sites/g/files/nwywnm431/files/2026-12/Nov%2030%20-%20Dec%206.xlsx"]);
  const ch = m.mapChicagoPermit({ permit_: "101090873", permit_type: "PERMIT - RENOVATION/ALTERATION", permit_status: "ACTIVE", issue_date: "2026-12-18T00:00:00.000", application_start_date: "2026-11-18T00:00:00.000", street_number: "2501", street_direction: "N", street_name: "DAMEN AVE", work_description: "SELF CERT: INTERIOR BUILDOUT OF A CREDIT UNION IN AN EXISTING SPACE", reported_cost: "1185000", contact_1_type: "SELF CERT ARCHITECT", contact_1_name: "DOE, PAT R", contact_2_type: "CONTRACTOR-GENERAL CONTRACTOR", contact_2_name: "EXAMPLE-MARSH INC", contact_3_type: "OWNER OCCUPIED", contact_3_name: "EXAMPLE FEDERAL CREDIT UNION" });
  expect([ch?.source, ch?.locality, ch?.value, ch?.address, ch?.issuedAt, ch?.contractor != null, ch?.owner != null]).toEqual(["chicago_il_permits", "Chicago, IL", 1185000, "2501 N Damen Ave, Chicago, IL", "2026-12-18", true, true]);
  expect(JSON.stringify(ch)).not.toContain("Doe");
  expect(m.mapChicagoPermit({ permit_: "2", permit_type: "PERMIT - NEW CONSTRUCTION", reported_cost: "2000000", work_description: "SC 2019 CBC: NEW CONSTRUCTION OF A FULLY SPRINKLERED SFR (3) STORY. OCCUPANCY GROUP R-5" })).toBeNull();
  expect(m.mapChicagoPermit({ permit_: "3", permit_type: "PERMIT - RENOVATION/ALTERATION", reported_cost: "550000", work_description: "REPLACE CATWALK IN RECYCLING FACILITY", contact_1_type: "OWNER", contact_1_name: "CITY OF CHICAGO | DEPARTMENT OF FLEET" })).toBeNull();
  expect(m.mapChicagoPermit({ permit_: "4", permit_type: "PERMIT - RENOVATION/ALTERATION", reported_cost: "90000", work_description: "OFFICE BUILDOUT", contact_1_type: "OWNER", contact_1_name: "SMITH, JOHN" })?.owner).toBeNull();
  const du = m.mapDurhamPermit({ PermitNum: "26105292", ISSUE_DATE: 1797379200000, DESCRIPTION: "Interior alteration for office tenant", BLDB_ACTIVITY: "I_ALT", BLD_Cost: 272560, SQFT_FLOOR: 23280, TYPE: "NON_RESI", Occupancy: "Business" }, new Map([["26105292", "100 MAIN ST"]]));
  expect([du?.source, du?.locality, du?.value, du?.sqft, du?.address]).toEqual(["durham_nc_permits", "Durham, NC", 272560, 23280, "100 Main St, Durham, NC"]);
  expect(m.mapDurhamPermit({ PermitNum: "1", TYPE: "RESI", BLD_Cost: 575696 })).toBeNull();
  expect(m.DURHAM_FIELDS).not.toContain("COMMENTS");
  const html = "<table><tr><th>ATS NUMBER</th></tr><tr><td>DA-1</td><td>L-1</td><td>Pittston</td><td>Example Storage, LLC</td><td>Self-Storage Facility</td><td>U-18</td><td>2</td><td>Pending</td><td>2026-12-01</td><td></td><td></td><td></td></tr><tr><td>HQ9-2</td><td></td><td>Camden</td><td>Pat Example</td><td>Shoreline Stabilization</td><td>1</td><td>2</td><td>Pending</td><td>2026-12-02</td><td></td><td></td><td>LAKE</td></tr></table>";
  const me = m.maineDepRows(html).map((x) => m.mapMaineDepRow(x, "2026-08-23"));
  expect(me.length).toBe(2);
  expect(m.maineDepRows("<table><tr><td>DA-9<td>L<td>Saco<td>Example Co LLC<td>Warehouse<td>1<td>2<td>Pending<td>2026-12-01<td><td><td></table>")[0]?.description).toBe("Warehouse");
  expect(m.maineDepRows(`<script>var d = [["DA-8","L","Bath","Example Co LLC","Hotel","1","2","Pending","2026-12-01","","",""]];</script>`)[0]?.town).toBe("Bath");
  expect(m.maineDepShape("<table><tr><th>x</th></tr></table>")).toContain("1 tr, 0 td");
  expect([me[0]?.source, me[0]?.locality, me[0]?.kind, me[0]?.appliedAt, me[0]?.title]).toEqual(["maine_dep_permits", "Pittston, ME", "plan", "2026-12-01", "Self-Storage Facility"]);
  expect(me[1]).toBeNull();
  expect(m.mapMaineDepRow({ ats: "A", license: "", town: "Saco", applicant: "Example Dock Co LLC", description: "Pier and float", status: "Pending", received: "2026-12-01", accepted: "", concluded: "" }, "2026-08-23")).toBeNull();
  const de = m.mapDetroitPermit({ record_id: "BLD2026-00801", address: "6701 W FORT ST", submitted_date: "2026-05-12", issued_date: "2026-12-14", work_description: "Revision for 275,000 sq ft manufacturing building", permit_type: "Alter Revision", proposed_use_type: "High-impact Manufacturing Facility", use_group: "F-1 306.2", amt_estimated_contractor_cost: 14336087, zip_code: "48209" });
  expect([de?.source, de?.locality, de?.value, de?.sqft, de?.address, de?.issuedAt]).toEqual(["detroit_mi_permits", "Detroit, MI", 14336087, 275000, "6701 W Fort St, Detroit, MI 48209", "2026-12-14"]);
  expect(m.mapDetroitPermit({ record_id: "RES2026-04049", amt_estimated_contractor_cost: 325000 })).toBeNull();
  expect(m.mapDetroitPermit({ record_id: "BLD2026-01750", amt_estimated_contractor_cost: 675000, use_group: "R-3 310.5", proposed_use_type: "Townhouses (4 Units)" })).toBeNull();
  expect(m.mapDetroitPermit({ record_id: "BLD2026-01604", amt_estimated_contractor_cost: 1600000, proposed_use_type: "Public Park", work_description: "Phase I site work" })).toBeNull();
  const k = m.mapKnoxvillePermit({ PERMITNUMBER: "BP-2026-633", PERMITVALUE: 3175000, DESCRIPTION: "Mercantile", PERMITSOURCE: "Town of Farragut", PERMITTYPE: "CO", CLASSWORK: "New", LANDUSE: "Commercial", ADDRESS: "171 West End Avenue", RESNONRES: "Non-Res", DATEISSUED: 1790208000000, OWNER: "N/A", CONTRACTOR: "Pat Example of RTC General Contractors" });
  expect([k?.source, k?.locality, k?.value, k?.owner, k?.address]).toEqual(["knoxville_tn_permits", "Farragut, TN", 3175000, null, "171 West End Avenue, Farragut, TN"]);
  expect(String(k?.contractor).toLowerCase()).toContain("rtc general contractors");
  expect(String(k?.contractor).toLowerCase()).not.toContain("pat");
  expect(m.mapKnoxvillePermit({ PERMITNUMBER: "26-B1", PERMITVALUE: 90000, RESNONRES: "Non-Res", PERMITTYPE: "CO", LANDUSE: "Commercial", CONTRACTOR: "Leann Berry" })?.contractor).toBeNull();
  expect(m.mapKnoxvillePermit({ PERMITNUMBER: "26-B2", PERMITVALUE: 900000, RESNONRES: "Res", PERMITTYPE: "SFR" })).toBeNull();
  expect(m.mapKnoxvillePermit({ PERMITNUMBER: "IBC-1", PERMITVALUE: 15900000, RESNONRES: "Non-Res", PERMITTYPE: "CO", OWNER: "KNOXVILLES COMMUNITY DEV CORP" })).toBeNull();
});

test("Atlanta: commercial and multi-family permits only, public work out, no names stored (owner 2026-12-21)", async () => {
  const m = await import("./private-leads");
  const a = m.mapAtlantaPermit({ RecordID: "BB-202610200", Name: "RETAIL SUITE 500 (LC)", Opend: 1797465600000, Use_: "Commercial", Subtype: "Alteration", TypeCombo: "Commercial Alteration", Address: "999 PEACHTREE ST NE, ATLANTA, GA 00000", Status_1: "Routed for Review", StatusDate: 1797552000000, JobValue: 510000, GrpdStatus: "Submitted/In Review" });
  expect([a?.source, a?.locality, a?.value, a?.address, a?.appliedAt, a?.issuedAt, a?.status]).toEqual(["atlanta_ga_permits", "Atlanta, GA", 510000, "999 Peachtree St NE, Atlanta, GA", "2026-12-17", null, "Routed for Review"]);
  expect(a?.title).toBe("Commercial Alteration · RETAIL SUITE 500 (LC)");
  expect([a?.owner, a?.contractor]).toEqual([undefined, undefined]);
  expect(m.mapAtlantaPermit({ RecordID: "BB-1", Use_: "Residential", JobValue: 900000 })).toBeNull();
  const b = m.mapAtlantaPermit({ RecordID: "BB-202610300", Name: "OFFICE BUILD OUT", Opend: 1797465600000, Use_: "Multi Family", TypeCombo: "Multi Family New", Address: "10 MAIN ST SW, ATLANTA, GA 30303", Status_1: "Issued", StatusDate: 1797552000000, JOB_VALUE: 2500000.4, JobValue: "2500000", statusP: "Issued" });
  expect([b?.value, b?.issuedAt, b?.address]).toEqual([2500000, "2026-12-18", "10 Main St SW, Atlanta, GA 30303"]);
  expect(m.mapAtlantaPermit({ RecordID: "BB-9", Use_: "Commercial", JOB_VALUE: 90000, Status_1: "Approved", StatusDate: 1797552000000, statusP: "Under Review (not issued)" })?.issuedAt).toBeNull();
  expect(m.mapAtlantaPermit({ RecordID: "BB-2", Use_: "Commercial", JobValue: 20000 })).toBeNull();
  expect(m.mapAtlantaPermit({ RecordID: "BB-3", Use_: "Commercial", JobValue: 69621647, Name: "MARTA Five Points Station Transformation" })).toBeNull();
});

test("Chattanooga: commercial building permits only, columns found by name, company contractors only (owner 2026-12-21)", async () => {
  const m = await import("./private-leads");
  const rec = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [m.chattKey(k), v]));
  const a = m.mapChattanoogaPermit(rec({ PermitNum: "B-26-2317", Description: "New retail shell building", AppliedDate: "2026-11-30 00:00:00 UTC", IssuedDate: "", OriginalAddress1: "104 MARKET ST", OriginalZip: "37,402", PermitClass: "Commercial Building Permit", PermitType: "Commercial", StatusCurrent: "Active", EstProjectCostDec: "1250000.00", TotalSqFt: "8000", ContractorCompanyName: "R Walls, Inc." }), "2026-08-23");
  expect([a?.source, a?.locality, a?.value, a?.sqft, a?.address, a?.appliedAt, a?.contractor]).toEqual(["chattanooga_tn_permits", "Chattanooga, TN", 1250000, 8000, "104 Market St, Chattanooga, TN 37402", "2026-11-30", "R Walls, Inc."]);
  const base = { PermitNum: "B-1", AppliedDate: "2026-11-30", PermitClass: "Commercial Building Permit", PermitType: "Commercial", EstProjectCost: "90000" };
  expect(m.mapChattanoogaPermit(rec({ ...base, PermitType: "Residential" }), "2026-08-23")).toBeNull();
  expect(m.mapChattanoogaPermit(rec({ ...base, AppliedDate: "2025-01-02" }), "2026-08-23")).toBeNull();
  expect(m.mapChattanoogaPermit(rec({ ...base, EstProjectCost: "30000" }), "2026-08-23")).toBeNull();
  expect(m.mapChattanoogaPermit(rec({ ...base, ContractorCompanyName: "SMITH, JOHN" }), "2026-08-23")?.contractor).toBeUndefined();
  expect(m.mapChattanoogaPermit(rec({ ...base, EstProjectCost: "" }), "2026-08-23")?.value).toBeNull();
});

test("Denver: commercial construction permits with the contractor company; exempt and cancelled rows out (owner 2026-12-21)", async () => {
  const m = await import("./private-leads");
  const d = m.mapDenverPermit({ PERMIT_NUM: "2026-COMMCON-0000831", DATE_ISSUED: 1797465600000, DATE_RECEIVED: 1777680000000, ADDRESS: "507 N Acoma St", CLASS: "New Building", UNITS: "82", VALUATION: 17576312, CONTRACTOR_NAME: "R.G. BRINKMANN COMPANY DBA BRINKMANN CONSTRUCTORS", EXEMPT: "0", NEIGHBORHOOD: "Baker" });
  expect([d?.source, d?.locality, d?.value, d?.title, d?.address, d?.issuedAt, d?.contractor]).toEqual(["denver_co_permits", "Denver, CO", 17576312, "New Building · 82 units · Baker", "507 N Acoma St, Denver, CO", "2026-12-17", "R.G. BRINKMANN COMPANY DBA BRINKMANN CONSTRUCTORS"]);
  expect(m.mapDenverPermit({ PERMIT_NUM: "X-1", VALUATION: 900000, EXEMPT: "1" })).toBeNull();
  expect(m.mapDenverPermit({ PERMIT_NUM: "X-2", VALUATION: 900000, CANCEL: 1797465600000 })).toBeNull();
  expect(m.mapDenverPermit({ PERMIT_NUM: "X-3", VALUATION: 20000 })).toBeNull();
  expect(m.mapDenverPermit({ PERMIT_NUM: "X-4", VALUATION: 900000, CONTRACTOR_NAME: "JOHN Q SMITH" })?.contractor).toBeUndefined();
});

test("Gwinnett County: weekly report links, one block per permit as the PDF really stores it, commercial permits of the floor or more (owner 2026-12-21)", async () => {
  const m = await import("./private-leads");
  const html = '<a href="/documents/d/gwinnett-county/gwinnett-county-building-permits-issued-11-23-26-11-27-26">a</a><a href="https://www.gwinnettcounty.gov/documents/d/gwinnett-county/gwinnett-county-building-permits-issued-11-16-26-11-20-26?download=true">b</a><a href="/documents/d/gwinnett-county/gwinnett-county-building-permits-issued-11-16-26-11-20-26">c</a><a href="/documents/d/gwinnett-county/zoning-map">z</a>';
  expect(m.gwinnettReportLinks(html)).toEqual(["/documents/d/gwinnett-county/gwinnett-county-building-permits-issued-11-23-26-11-27-26", "/documents/d/gwinnett-county/gwinnett-county-building-permits-issued-11-16-26-11-20-26"]);
  const labels = "R75ZONING DISTRICT:CONTRACTOR:\nCENSUS TRACT:\nCOMM/RES: USE:\nTYPE OF WORK:\nBLOCK:\nLOT:\nNO. OF UNITS:\n";
  const house = "ST ADDRESS, CITY: 4487 OLD COUNTRY WAY, SNELLVILLE\nSUBDIVISION: COUNTRY MANOR\n" + labels + "4487 Old Country WayPROJECT:11/20/2026ISSUED ON6028 151PARCEL #BLD2026-03649CASE NUMBER\nTENANT:\nESTIMATED COST:\nUNHEATED AREA:\nHEATED AREA:\nElectrical Only\nSingle Family HouseResidential\n$5,000.00\nELITE ELECTRIC SOLUTIONS\n2315 Benji Blvd SE\nConyers, GA 30013\n7705551212\nSewer/Septic:\nUSE OF CONST.: Service Upgrade to 200amp\nSewer/Septic:\nCity Limit (TNC\nONLY):\nCENSUS CODE:\nPRINTED ON: 11/23/2026REPORT: BUILDING PERMITS ISSUED\nTOTAL PERMITS ISSUED: 194\n";
  const shop = "ST ADDRESS, CITY: 1200 NORTHBROOK PKWY, SUWANEE\nSUBDIVISION:\n" + labels.replace("R75", "M1") + "BANNERBUZZPROJECT:11/19/2026ISSUED ON7125 015PARCEL #COMBLD2025-\n02616\nCASE NUMBER\nTENANT:\nESTIMATED COST:\nUNHEATED AREA:\nHEATED AREA:\nInterior Finish\nIndustrial FactoryCommercial\n437 Alterations (Non-Res)\n12000\n$230,250.00\nBANNERBUZZ\nACME BUILDERS\nGROUP LLC\n100 Main St\nDuluth, GA 30096\n6785551212\nSewer/Septic: Sewer\nUSE OF CONST.: Interior finish for new tenant\n";
  const small = shop.replace("COMBLD2025-\n02616", "COMBLD2026-02056").replace("$230,250.00", "$23,250.00");
  const pages = m.gwinnettPages(house + shop + small);
  expect(pages.length).toBe(3);
  expect(pages.map(m.gwinnettCase)).toEqual(["BLD2026-03649", "COMBLD2025-02616", "COMBLD2026-02056"]);
  const leads = pages.map((p) => m.mapGwinnettPage(p, "2026-11-23")).filter(Boolean);
  expect(leads.length).toBe(1);
  expect([leads[0]?.ref, leads[0]?.value, leads[0]?.address, leads[0]?.issuedAt, leads[0]?.contractor]).toEqual(["COMBLD2025-02616", 230250, "1200 Northbrook Pkwy, Suwanee, GA", "2026-11-19", "ACME BUILDERS GROUP LLC"]);
  expect(leads[0]?.title).toBe("Commercial Industrial Factory · Interior Finish · BANNERBUZZ · Interior finish for new tenant");
});

test("Phoenix market sources: city planning applications, Mesa commercial permits, Tempe permits (owner 2026-12-21)", async () => {
  const m = await import("./private-leads");
  const p = m.mapPhoenixApp({ ID: "Z-55-26", NAME: "Camelback Retail Center", ADDRESS: "2400 E CAMELBACK RD", STATUS: "In Review", APPLICATION_TYPE: "Rezoning", SUBTYPE: "Planned Unit Development", EXISTING_ZONING: "C-1", PROPOSED_ZONING: "PUD", HEARING_DATE: 1799020800000, CREATED_DATE: 1797465600000 });
  expect([p?.source, p?.kind, p?.locality, p?.address, p?.appliedAt, p?.status]).toEqual(["phoenix_az_plans", "plan", "Phoenix, AZ", "2400 E Camelback Rd, Phoenix, AZ", "2026-12-17", "Hearing 2027-01-04"]);
  expect(p?.title).toBe("Rezoning · Planned Unit Development · Camelback Retail Center · Zoning C-1 to PUD");
  expect(m.mapPhoenixApp({ ID: "ZA-1", APPLICATION_TYPE: "Zoning Adjustment", SUBTYPE: "Variance" })).toBeNull();
  expect(m.mapPhoenixApp({ ID: "Z-2", APPLICATION_TYPE: "Rezoning", PROPOSED_ZONING: "R1-6" })).toBeNull();
  const me = m.mapMesaPermit({ permit_number: "PMT26-20000", property_address: "7102 E BASELINE RD", status: "Issued", description_of_work: "New retail shell building", permit_type: "COM", type_of_work: "New Commercial", total_square_feet: "9000", contractor_name: "DESERT BUILDERS LLC", issued_date: "2026-12-01T00:00:00.000" });
  expect([me?.source, me?.locality, me?.sqft, me?.issuedAt, me?.contractor, me?.value]).toEqual(["mesa_az_permits", "Mesa, AZ", 9000, "2026-12-01", "DESERT BUILDERS LLC", null]);
  expect(m.mapMesaPermit({ permit_number: "PMT26-1", permit_type: "RES", type_of_work: "New" })).toBeNull();
  expect(m.mapMesaPermit({ permit_number: "PMT26-2", permit_type: "COM", type_of_work: "Other Commercial", total_square_feet: "0" })).toBeNull();
  const te = m.mapTempePermit({ PermitNum: "BP261234", Description: "Tenant improvement for office", IssuedDateDtm: 1797465600000, PermitClass: "437 - Additions and Alterations - Non-Residential", PermitTypeDesc: "Building Permit", OriginalAddress1: "60 E RIO SALADO PKWY", OriginalZip: "85281", EstProjectCost: 750000, ContractorCompanyName: "VALLEY CONSTRUCTION INC" });
  expect([te?.source, te?.value, te?.address, te?.issuedAt, te?.contractor]).toEqual(["tempe_az_permits", 750000, "60 E Rio Salado Pkwy, Tempe, AZ 85281", "2026-12-17", "VALLEY CONSTRUCTION INC"]);
  expect(te?.title).toBe("Additions and Alterations - Non-Residential · Tenant improvement for office");
  expect(m.mapTempePermit({ PermitNum: "BP1", EstProjectCost: 900000, PermitClass: "434 - Additions or Alterations - Residential" })).toBeNull();
  expect(m.mapTempePermit({ PermitNum: "BP2", EstProjectCost: 900000, PermitClass: "113 - Guesthouse" })).toBeNull();
  expect(m.mapTempePermit({ PermitNum: "BP3", EstProjectCost: 9000000, PermitClass: "330 - Commercial Buildings" })?.value).toBe(9000000);
  for (const kind of ["Lot Combination", "Plat", "Variance", "Water and Sewer Appeals", "Final Site Plan Model Home or Construction Trailer", "Individual Lot Plot Plan Review (1-2 Unit - Not Eligible for HP Sites)"]) expect([kind, m.mapPhoenixApp({ ID: "X-1", APPLICATION_TYPE: kind })]).toEqual([kind, null]);
  for (const kind of ["Preliminary Site Plan", "Final Site Plan without Preliminary Site Plan Approval", "Pre-Application - Development", "General Plan Amendment"]) expect([kind, m.mapPhoenixApp({ ID: "X-2", APPLICATION_TYPE: kind })?.kind]).toEqual([kind, "plan"]);
});

test("Minneapolis and Kansas City: commercial building permits; public owners, trade and inspection permits out; companies only (owner 2026-12-22)", async () => {
  const m = await import("./private-leads");
  const a = m.mapMinneapolisPermit({ permitNumber: "BLDG1188155", Display: "108 3RD ST N", applicantName: "Jaeger Construction", permitType: "Commercial", occupancyType: "Comm", workType: "Remodel", status: "Issued", permit_Value: 3700000, comments: "shell remodel of building including new stairs", issueDate: 1796394146000, fullName: "NOKOMIS PROPERTIES COM LLC", Neighborhoods_Desc: "Downtown West" });
  expect([a?.source, a?.locality, a?.value, a?.address, a?.issuedAt, a?.owner, a?.contractor]).toEqual(["minneapolis_mn_permits", "Minneapolis, MN", 3700000, "108 3rd St N, Minneapolis, MN", "2026-12-04", "NOKOMIS PROPERTIES COM LLC", "Jaeger Construction"]);
  expect(a?.title).toBe("Commercial Remodel · Downtown West · shell remodel of building including new stairs");
  expect(m.mapMinneapolisPermit({ permitNumber: "B2", permitType: "Commercial", permit_Value: 2696200, fullName: "HENNEPIN COUNTY", comments: "HENNEPIN COUNTY PUBLIC SAFETY FACILITY INTERIOR REMODEL" })).toBeNull();
  expect(m.mapMinneapolisPermit({ permitNumber: "B3", permitType: "Mechanical", permit_Value: 2329470 })).toBeNull();
  expect(m.mapMinneapolisPermit({ permitNumber: "B4", permitType: "Commercial", permit_Value: 900000, fullName: "JANE Q PUBLIC", applicantName: "JOHN SMITH" })?.owner).toBeUndefined();
  const kc = { permit_number: "CPBC-2026-01334", application_date: "2026-10-01T09:00:00.000", issue_date: "2026-12-18T10:00:00.000", valuation: "0.0000", square_feet: "0.00", project: "The Lincoln Building", permit_type: "CPPU - Building (Commercial)", work_class: "Renovation", permit_status: "Issued", main_address_line1: "1601 E 18th St", main_address_line2: "Kansas City, MO 64108" };
  const k = m.mapKansasCityPermit(kc);
  expect([k?.source, k?.locality, k?.value, k?.sqft, k?.address, k?.issuedAt]).toEqual(["kansas_city_mo_permits", "Kansas City, MO", null, null, "1601 E 18th St, Kansas City, MO 64108", "2026-12-18"]);
  expect(k?.title).toBe("Building (Commercial) · Renovation · The Lincoln Building");
  expect(m.mapKansasCityPermit({ ...kc, project: "Target Store T-1436 Rooftop RTU Replacement" })).toBeNull();
  expect(m.mapKansasCityPermit({ ...kc, work_class: "Grading Only", project: "Skyview Crossing Residential - 2nd Plat Development" })?.title).toContain("Grading Only");
  expect(m.mapKansasCityPermit({ ...kc, work_class: "Other" })).toBeNull();
  expect(m.mapKansasCityPermit({ ...kc, permit_type: "CPPU - Building (Residential)", work_class: "Single Family - New" })).toBeNull();
  expect(m.mapKansasCityPermit({ permit_number: "CVEL-2020-00135", valuation: "41900000", permit_type: "CPPU - Elevator Periodic (Commercial)", work_class: "Passenger" })).toBeNull();
  expect(m.mapKansasCityPermit({ permit_number: "SS15-T2721", valuation: "560000", permit_type: "PW - Traffic Control", work_class: "Traffic Control for Construction" })).toBeNull();
  expect(m.mapKansasCityPermit({ permit_number: "CITO-T918", valuation: "16829332", permit_type: "CPPU - Temporary Certificate of Occupancy", work_class: "Temporary Certificate of Occupancy (Commercial)" })).toBeNull();
});

test("Tucson and Henderson: commercial building work; public work, small jobs and people's names out (owner 2026-12-22)", async () => {
  const m = await import("./private-leads");
  const t = m.mapTucsonPermit({ NUMBER: "TC-COM-0626-00973", ADDRESS: "75 N 5TH AV", STATUS: "Issued", TYPE: "Commercial Building", WORKCLASS: "Commercial New Building Permit", APPLYDATE: 1782527856000, ISSUEDATE: 1797552000000, VALUE: 14039190, SQUAREFEET: 66305, PROJECTNAME: "The Moxy Hotel", DESCRIPTION: "New 6-story hotel" });
  expect([t?.source, t?.locality, t?.value, t?.sqft, t?.address, t?.issuedAt]).toEqual(["tucson_az_permits", "Tucson, AZ", 14039190, 66305, "75 N 5th Av, Tucson, AZ", "2026-12-18"]);
  expect(t?.title).toBe("Commercial New Building · The Moxy Hotel · New 6-story hotel");
  expect(m.mapTucsonPermit({ NUMBER: "T2", WORKCLASS: "Commercial New Building Permit", VALUE: 1513630, PROJECTNAME: "Temporary Fire Station 3", ISSUEDATE: 1797206400000 })).toBeNull();
  expect(m.mapTucsonPermit({ NUMBER: "T3", WORKCLASS: "Commercial Addition/Alteration Permit", VALUE: 20000, ISSUEDATE: 1797206400000 })).toBeNull();
  const h = m.mapHendersonPermit({ CASENUMBER: "BCOM2026373606", STATUS: "Done", WORKCLASS: "Remodel", APPLICATIONDATE: 1768348800000, ISSUEDATE: 1772582400000, DESCRIPTION: "Cabinets to Go | Interior Remodel", MAIN_ADDRESS_LINE1: "581 W SUNSET RD", MAIN_ADDRESS_LINE2: "HENDERSON, NV", OWNER: "SUNSET PLAZA LLC" });
  expect([h?.source, h?.locality, h?.value, h?.address, h?.appliedAt, h?.owner]).toEqual(["henderson_nv_permits", "Henderson, NV", null, "581 W Sunset Rd, Henderson, NV", "2026-01-14", "SUNSET PLAZA LLC"]);
  expect(m.mapHendersonPermit({ CASENUMBER: "BCOM2026378513", STATUS: "Done", WORKCLASS: "Incident Repair", DESCRIPTION: "Incident Repair", MAIN_ADDRESS_LINE1: "220 E HORIZON DR A" })).toBeNull();
  expect(m.mapHendersonPermit({ CASENUMBER: "BCOM2026378073", STATUS: "Cancelled", WORKCLASS: "Remodel", DESCRIPTION: "Store", MAIN_ADDRESS_LINE1: "540 MARKS ST" })).toBeNull();
  expect(m.mapHendersonPermit({ CASENUMBER: "BSFD2026402831", STATUS: "Issued", WORKCLASS: "New", DESCRIPTION: "House", MAIN_ADDRESS_LINE1: "1 A ST" })).toBeNull();
  expect(m.mapHendersonPermit({ CASENUMBER: "BCOM2026000001", STATUS: "Issued", WORKCLASS: "Remodel", DESCRIPTION: "Suite 110 Interior Remodel", MAIN_ADDRESS_LINE1: "1 A ST", OWNER: "JANE Q PUBLIC" })?.owner).toBeUndefined();
});

test("Tallahassee: commercial buildings only; the fee-as-cost column is not a value; no person's name is read (owner 2026-12-22)", async () => {
  const m = await import("./private-leads");
  const base = { PermitNum: "TCB260123", Description: "Midtown Retail Shell", AppliedDate: 1797616800000, IssuedDate: null, StatusCurrent: "PENDING", OriginalAddress1: "1300 N ADAMS ST", OriginalCity: "Tallahassee", PermitClassMapped: "Store Mercantile", PermitTypeMapped: "New", PermitTypeDesc: "BI : Commercial Building Permit", TotalSqFt: 7352, ContractorCompanyName: "HANNON CONSTRUCTION COMPANY LLC", ProjectName: "Midtown Retail Shell" };
  const t = m.mapTallahasseePermit(base);
  expect([t?.source, t?.locality, t?.value, t?.sqft, t?.address, t?.appliedAt, t?.contractor]).toEqual(["tallahassee_fl_permits", "Tallahassee, FL", null, 7352, "1300 N Adams St, Tallahassee, FL", "2026-12-18", "HANNON CONSTRUCTION COMPANY LLC"]);
  expect(m.TALLAHASSEE_FIELDS).not.toMatch(/FullName|Phone|Email/);
  expect(m.mapTallahasseePermit({ ...base, PermitTypeDesc: "BI : Residential Building Permit" })).toBeNull();
  expect(m.mapTallahasseePermit({ ...base, PermitClassMapped: "One Family Detached" })).toBeNull();
  expect(m.mapTallahasseePermit({ ...base, PermitTypeDesc: "Commercial Cell Tower", PermitClassMapped: "Cell Tower" })).toBeNull();
  expect(m.mapTallahasseePermit({ ...base, ProjectName: "FSU Dining Hall", Description: "FSU Dining Hall" })).toBeNull();
  expect(m.mapTallahasseePermit({ ...base, ContractorCompanyName: "SMITH, JOHN" })?.contractor).toBeUndefined();
});

test("San Jose: commercial permits with value and company contractor; houses and the applicant column stay out (owner 2026-12-22)", async () => {
  const m = await import("./private-leads");
  const base = { FOLDERNUM: "2026-149630-CI", ADDRESS: "321  PARK AV  , SAN JOSE CA 95110", WORKDESC: "Tenant Improvement", SUBDESC: "Office", ISSUEDATE: 1797811200000, PERMITVALUE: 2400000, SQUAREFOOT: 18000, CONTRACTOR: "DEVCON CONSTRUCTION INC   " };
  const t = m.mapSanJosePermit(base);
  expect([t?.source, t?.locality, t?.value, t?.sqft, t?.address, t?.issuedAt, t?.contractor, t?.title]).toEqual(["san_jose_ca_permits", "San Jose, CA", 2400000, 18000, "321 Park Av, San Jose, CA", "2026-12-21", "DEVCON CONSTRUCTION INC", "Tenant Improvement · Office"]);
  expect(m.mapSanJosePermit({ ...base, SUBDESC: "Single-Family" })).toBeNull();
  expect(m.mapSanJosePermit({ ...base, SUBDESC: "ADU Accessory Dwelling Unit" })).toBeNull();
  expect(m.mapSanJosePermit({ ...base, WORKDESC: "ReRoof" })).toBeNull();
  expect(m.mapSanJosePermit({ ...base, PERMITVALUE: 20000 })).toBeNull();
  expect(m.mapSanJosePermit({ ...base, CONTRACTOR: "JOHN Q SMITH" })?.contractor).toBeUndefined();
  expect(m.SAN_JOSE_FIELDS).not.toMatch(/APPLICANT/);
});

test("Sioux Falls: commercial building work only; trade permits repeating the job value stay out (owner 2026-12-22)", async () => {
  const m = await import("./private-leads");
  const base = { PERMITNUMBER: "Permit-CB-415585-2026", MAINADDRESS: "5478 S Loop Pl, Sioux Falls, SD 57108", PERMITTYPE: "Commercial Building", PERMITSTATUS: "Issued", WORKCLASS: "New", APPLYDATE: 1793218190000, ISSUEDATE: 1794564007000, VALUATION: 784876, contractor_name: "Journey Group Companies" };
  const t = m.mapSiouxFallsPermit(base);
  expect([t?.source, t?.locality, t?.value, t?.address, t?.issuedAt, t?.title]).toEqual(["sioux_falls_sd_permits", "Sioux Falls, SD", 784876, "5478 S Loop Pl, Sioux Falls, SD", "2026-11-13", "Commercial building · New"]);
  expect(m.mapSiouxFallsPermit({ ...base, WORKCLASS: "Mechanical" })).toBeNull();
  expect(m.mapSiouxFallsPermit({ ...base, PERMITTYPE: "Residential Building" })).toBeNull();
  expect(m.mapSiouxFallsPermit({ ...base, PERMITSTATUS: "Withdrawn" })).toBeNull();
  expect(m.mapSiouxFallsPermit({ ...base, WORKCLASS: "New \u2013 Group Home" })?.title).toBe("Commercial building · New - Group Home");
});

test("Greenville SC: commercial building permits with value, company owner and contractor (owner 2026-12-22)", async () => {
  const m = await import("./private-leads");
  const base = { PERMIT_NUM: "2600004520", PERMIT_TYPE: "BLDC", APPLICDATE: 20261012, APPLIC_DESCRIPTION: "COMMERCIAL, NEW OTHER", BP_STATUS: "IS", STREETADDRESS: "0 SWANSGATE PL", PERMIT_VALUATION: 850000, OWNER_NAME: "SWANSGATE HOLDINGS LLC", CONTRACTOR_NAME: "HARPER GENERAL CONTRACTORS INC", NewIssueDate: 1794546000000, PERMIT_COMMENTS: "New clubhouse building" };
  const t = m.mapGreenvillePermit(base);
  expect([t?.source, t?.locality, t?.value, t?.address, t?.appliedAt, t?.issuedAt, t?.owner, t?.contractor, t?.status]).toEqual(["greenville_sc_permits", "Greenville, SC", 850000, "Swansgate Pl, Greenville, SC", "2026-10-12", "2026-11-13", "SWANSGATE HOLDINGS LLC", "HARPER GENERAL CONTRACTORS INC", "Issued"]);
  expect(m.mapGreenvillePermit({ ...base, PERMIT_TYPE: "DEMC" })).toBeNull();
  expect(m.mapGreenvillePermit({ ...base, PERMIT_VALUATION: 5000 })).toBeNull();
  expect(m.mapGreenvillePermit({ ...base, OWNER_NAME: "CITY OF GREENVILLE" })).toBeNull();
  expect(m.mapGreenvillePermit({ ...base, OWNER_NAME: "JANE DOE" })?.owner).toBeUndefined();
  expect(m.GREENVILLE_FIELDS).not.toMatch(/OWNER_ADDR|CONT_ADDR|ZIP/);
});

test("New Orleans: building permits with value, company owner and contractor; homes, public owners and people stay out (owner 2026-12-23)", async () => {
  const m = await import("./private-leads");
  const base = { numstring: "26-30111-RENO", address: "6700 PLAZA DR", owner: "6700 Plaza Drive LLC", description: "Interior renovation of existing office floor", type: "Renovation (Structural or Non-structural)", code: "RENO", filingdate: "2026-10-02T09:00:00.000", issuedate: "2026-12-01T10:00:00.000", currentstatus: "Permit Issued", landuse: "Business Use", landuseshort: "COMM", bldgarea: "12000.0", constrval: "850000.0", contractors: "Strategic Support Corporation Inc." };
  const t = m.mapNewOrleansPermit(base);
  expect([t?.source, t?.locality, t?.value, t?.sqft, t?.address, t?.appliedAt, t?.issuedAt, t?.owner, t?.contractor]).toEqual(["new_orleans_la_permits", "New Orleans, LA", 850000, 12000, "6700 Plaza Dr, New Orleans, LA", "2026-10-02", "2026-12-01", "6700 Plaza Drive LLC", "Strategic Support Corporation Inc."]);
  expect(m.mapNewOrleansPermit({ ...base, landuseshort: "RSFD", landuse: "Single Family" })).toBeNull();
  expect(m.mapNewOrleansPermit({ ...base, code: "HVAC" })).toBeNull();
  expect(m.mapNewOrleansPermit({ ...base, constrval: "9000" })).toBeNull();
  expect(m.mapNewOrleansPermit({ ...base, owner: "Housing Authority of New Orleans, Idb - LGD Rental Ii LLC" })).toBeNull();
  expect(m.newOrleansOwner("Hri Redemptorist LLC, Society of Redemptorist %Rev Byron Miller")).toBe("Hri Redemptorist LLC");
  expect(m.newOrleansOwner("Cobalt Construction, Inc")).toBe("Cobalt Construction, Inc");
  expect(m.newOrleansOwner("David Andrew Daniels Trust")).toBeNull();
  expect(m.newOrleansOwner("Andronaco Peter")).toBeNull();
  expect(m.NEW_ORLEANS_FIELDS).not.toMatch(/applicant/);
});

test("Fort Worth: commercial building permits with project name, value and company owner; review-only addresses and public owners stay out (owner 2026-12-23)", async () => {
  const m = await import("./private-leads");
  const base = { Permit_No: "PB26-16344", Permit_Type: "Commercial Building Permit", Permit_SubType: "New", B1_SPECIAL_TEXT: "X TEAM /// Club Car Wash Operating, LLC", B1_WORK_DESC: "Ground-up automated tunnel car wash with vacuum stalls", Address: "13951 SENDERA RANCH BLVD", Owner_Full_Name: "DIAMONDBACK HOLDINGS LLC", File_Date: 1797552000000, Current_Status: "Plan Review", Status_Date: 1797897600000, JobValue: 2564072, Use_Type: "Sales and Service", Specific_Use: "Auto Wash", SqFt: null };
  const t = m.mapFortWorthPermit(base);
  expect([t?.source, t?.locality, t?.value, t?.address, t?.appliedAt, t?.issuedAt, t?.owner, t?.status]).toEqual(["fort_worth_tx_permits", "Fort Worth, TX", 2564072, "13951 Sendera Ranch Blvd, Fort Worth, TX", "2026-12-18", null, "DIAMONDBACK HOLDINGS LLC", "Plan Review"]);
  expect(t?.title).toContain("Club Car Wash Operating, LLC");
  expect(t?.title).not.toMatch(/x team/i);
  expect(m.mapFortWorthPermit({ ...base, Address: "26060062 FOR REVIEW ONLY WAY" })?.address).toBeNull();
  expect(m.mapFortWorthPermit({ ...base, Permit_Type: "Residential Building Permit" })).toBeNull();
  expect(m.mapFortWorthPermit({ ...base, Current_Status: "Withdrawn" })).toBeNull();
  expect(m.mapFortWorthPermit({ ...base, Owner_Full_Name: "CITY OF FORT WORTH" })).toBeNull();
  expect(m.mapFortWorthPermit({ ...base, Owner_Full_Name: "SMITH JOHN" })?.owner).toBeUndefined();
  expect(m.mapFortWorthPermit({ ...base, Current_Status: "Issued" })?.issuedAt).toBe("2026-12-22");
});

test("LA County: commercial and multifamily building cases with address and valuation; reroofs, antennas, void and house cases stay out (owner 2026-12-23)", async () => {
  const m = await import("./private-leads");
  const base = { CASENUMBER: "UNC-BLDC260829000934", CASENAME: "Unincorporated Building Commercial", WORKCLASS_NAME: "Addition/Alteration/TI", STATUS: "In Review", DESCRIPTION: "RESTAURANT 2ND FLOOR ADDITION 1500 S.F", PROJECT_NAME: null, STAT_CLASS: "Add, Alt, Repair Commercial Bldg, Signs, Racks", MAIN_ADDRESS: "18295 Colima Road, Rowland Heights CA 91748", APPLY_DATE: 1787990400000, ISSUANCE_DATE: null, PERMIT_VALUATION: 200000 };
  const t = m.mapLaCountyPermit(base);
  expect([t?.source, t?.locality, t?.value, t?.address, t?.appliedAt, t?.issuedAt, t?.status]).toEqual(["la_county_ca_permits", "Rowland Heights, CA (LA County)", 200000, "18295 Colima Road, Rowland Heights, CA", "2026-08-29", null, "In Review"]);
  expect(t?.owner).toBeUndefined();
  expect(t?.contractor).toBeUndefined();
  expect(m.mapLaCountyPermit({ ...base, CASENAME: "Westlake Village Building Commercial" })).not.toBeNull();
  expect(m.mapLaCountyPermit({ ...base, CASENAME: "Unincorporated Building Multifamily" })?.title).toMatch(/^Multifamily/);
  expect(m.mapLaCountyPermit({ ...base, CASENAME: "Unincorporated Building Residential" })).toBeNull();
  expect(m.mapLaCountyPermit({ ...base, CASENAME: "Unincorporated Electrical" })).toBeNull();
  expect(m.mapLaCountyPermit({ ...base, STATUS: "Void" })).toBeNull();
  expect(m.mapLaCountyPermit({ ...base, PERMIT_VALUATION: 30000 })).toBeNull();
  expect(m.mapLaCountyPermit({ ...base, DESCRIPTION: "TEAR OFF EXISTING ROOF ON COMMERCIAL BUILDING, 22 SQS" })).toBeNull();
  expect(m.mapLaCountyPermit({ ...base, DESCRIPTION: "MODIFICATIONS TO AN EXISTING VERIZON WIRELESS UNMANNED FACILITY" })).toBeNull();
  expect(m.LA_COUNTY_FIELDS).not.toMatch(/owner|applicant|contractor/i);
});

test("Las Vegas: commercial permits of $50,000 or more with value, contractor and company owner; walls, small jobs, public owners and people's names stay out (owner 2026-12-26)", async () => {
  const m = await import("./private-leads");
  const row = { APNO: "C26-02032", APTYPE: "Com", WORKTYPE: "TI", APPLICANT: "ACME BUILDERS INC", BLDGAPPLSTATUS: "Issued", ISSDTTM: 1796169600000, DECLVLTN: 550000, STNO: 750, PREDIR: "S", STNAME: "RAMPART", SUFFIX: "BLVD", LEGALOWNER: "RAMPART CENTER LLC", CODE_ANALYSIS: "OCCDESC Small Assembly (&lt;50 occ.) - TI" };
  const t = m.mapLasVegasPermit(row);
  expect([t?.source, t?.locality, t?.value, t?.address, t?.appliedAt, t?.issuedAt, t?.owner, t?.contractor, t?.title]).toEqual(["las_vegas_nv_permits", "Las Vegas, NV", 550000, "750 S Rampart Blvd, Las Vegas, NV", null, "2026-12-02", "RAMPART CENTER LLC", "ACME BUILDERS INC", "Commercial Tenant improvement · Small Assembly (under 50 occ.)"]);
  expect(m.mapLasVegasPermit({ ...row, WORKTYPE: "WallFence" })).toBeNull();
  expect(m.mapLasVegasPermit({ ...row, DECLVLTN: 20000 })).toBeNull();
  expect(m.mapLasVegasPermit({ ...row, APNO: "R26-08651", APTYPE: "Res" })).toBeNull();
  expect(m.mapLasVegasPermit({ ...row, LEGALOWNER: "CITY OF LAS VEGAS" })).toBeNull();
  expect(m.mapLasVegasPermit({ ...row, BLDGAPPLSTATUS: "Cancelled" })).toBeNull();
  const person = m.mapLasVegasPermit({ ...row, LEGALOWNER: "JANE Q PUBLIC", APPLICANT: "JOHN DOE" });
  expect([person?.owner, person?.contractor]).toEqual([undefined, undefined]);
});

test("Little Rock: commercial building permits with value, size, dates and a company contractor; houses, small jobs and people's names stay out (owner 2026-12-26)", async () => {
  const m = await import("./private-leads");
  const row = { PermitNumber: "202618180", ProjectDesc: "Tenant Finish Out Farmers Merchant Bank", AppDate: "2026-10-02T11:38:03", PermitIssueDate: 1794472514000, PermitStatus: "Open", PropertyAddress: "17410 Chenal Pkwy, Little Rock, AR 72223", BldUseCode: "COMM", BldUseDesc: "COMMERCIAL", WorkClassMapped: "ALTERATION", PermitType: "BLD", SquareFeet: 5650, LandUseDesc: null, DECLVLTN: 500000, Contractor: "REES CONST,LLC" };
  const t = m.mapLittleRockPermit(row);
  expect([t?.source, t?.locality, t?.value, t?.sqft, t?.address, t?.appliedAt, t?.issuedAt, t?.contractor, t?.title]).toEqual(["little_rock_ar_permits", "Little Rock, AR", 500000, 5650, "17410 Chenal Pkwy, Little Rock, AR", "2026-10-02", "2026-11-12", "REES CONST,LLC", "Commercial Alteration · Tenant Finish Out Farmers Merchant Bank"]);
  expect(m.mapLittleRockPermit({ ...row, BldUseCode: "RES1", BldUseDesc: "SINGLE FAMILY/DUPLEX" })).toBeNull();
  expect(m.mapLittleRockPermit({ ...row, DECLVLTN: 20000 })).toBeNull();
  expect(m.mapLittleRockPermit({ ...row, PermitType: "ELE" })).toBeNull();
  expect(m.mapLittleRockPermit({ ...row, PermitStatus: "Void" })).toBeNull();
  expect(m.mapLittleRockPermit({ ...row, Contractor: "JOHN DOE" })?.contractor).toBeUndefined();
  expect(m.mapLittleRockPermit({ ...row, PermitIssueDate: null })?.issuedAt).toBeNull();
});

import { mapBatonRougePermit } from "./private-leads";
test("Baton Rouge: commercial building permits of $50,000 or more with value, company owner and contractor; signs, occupancy, small jobs, public owners and people stay out (owner 2026-12-26)", () => {
  const base = { permitnumber: "186125", permittype: "Existing Bldg - Remodel Only (C)", designation: "Commercial", projectdescription: "Remodel of an existing retail space", squarefootage: "4200", projectvalue: "80000", creationdate: "2026-11-02T00:00:00.000", issueddate: "2026-12-22T00:00:00.000", streetaddress: "7300 PERKINS RD", city1: "BATON ROUGE", ownername: "Perkins Rowe Associates LLC", contractorname: "Retail Fixture Installation, LLC" };
  const t = mapBatonRougePermit(base);
  expect([t?.source, t?.locality, t?.value, t?.sqft, t?.address, t?.appliedAt, t?.issuedAt, t?.owner, t?.contractor]).toEqual(["baton_rouge_la_permits", "Baton Rouge, LA", 80000, 4200, "7300 Perkins Rd, Baton Rouge, LA", "2026-11-02", "2026-12-22", "Perkins Rowe Associates LLC", "Retail Fixture Installation, LLC"]);
  expect(t?.title).toBe("Existing building: Remodel Only · Remodel of an existing retail space");
  expect(mapBatonRougePermit({ ...base, permittype: "Sign Permit (C)" })).toBeNull();
  expect(mapBatonRougePermit({ ...base, permittype: "Occupancy Permit (C)" })).toBeNull();
  expect(mapBatonRougePermit({ ...base, projectvalue: "20000" })).toBeNull();
  expect(mapBatonRougePermit({ ...base, designation: "Residential" })).toBeNull();
  expect(mapBatonRougePermit({ ...base, ownername: "City of Baton Rouge" })).toBeNull();
  const person = mapBatonRougePermit({ ...base, ownername: "John Smith", contractorname: "John Smith" });
  expect([person?.owner, person?.contractor]).toEqual([undefined, undefined]);
});

import { mapCollinPermit, mapArlingtonPermit } from "./private-leads";
test("Collin County (Plano, Frisco, McKinney, Allen): commercial permits of $50,000 or more with company owner and builder; houses, small jobs and public owners stay out (owner 2026-12-26)", () => {
  const base = { permitid: "991", permitnum: "B26-1", permittypedescr: "New Construction", permitissueddate: "2026-12-10T00:00:00.000", permitissuedby: "FRISCO CITY", permitvalue: "8000000", permitbldgarea: "30542", permitbuildername: "Lone Star Construction LLC", proprescom: "Commercial", propownername: "FM423 25-ACRE PARTNERS LLC", situsconcat: "13810 FM 423, FRISCO, TX 75033", situscity: "FRISCO" };
  const t = mapCollinPermit(base);
  expect([t?.source, t?.locality, t?.title, t?.value, t?.sqft, t?.address, t?.issuedAt, t?.owner, t?.contractor]).toEqual(["collin_county_tx_permits", "Frisco, TX", "Commercial new construction", 8000000, 30542, "13810 Fm 423, Frisco, TX", "2026-12-10", "FM423 25-ACRE PARTNERS LLC", "Lone Star Construction LLC"]);
  expect(mapCollinPermit({ ...base, proprescom: "Residential" })).toBeNull();
  expect(mapCollinPermit({ ...base, permittypedescr: "Miscellaneous" })).toBeNull();
  expect(mapCollinPermit({ ...base, permitvalue: "10000" })).toBeNull();
  expect(mapCollinPermit({ ...base, propownername: "FRISCO ISD" })).toBeNull();
  const person = mapCollinPermit({ ...base, propownername: "John Smith", permitbuildername: "MERITAGE #L335-E" });
  expect([person?.owner, person?.contractor]).toEqual([undefined, undefined]);
});
test("Arlington, TX: commercial permits of $50,000 or more; carports, houses and small jobs stay out (owner 2026-12-26)", () => {
  const base = { FOLDERYEAR: "26", FOLDERSEQUENCE: "023792", FOLDERTYPE: "CP", STATUSDESC: "Issued", ISSUEDATE: Date.UTC(2026, 11, 21, 15), InDate: Date.UTC(2026, 2, 3, 15), SUBDESC: "Business", WORKDESC: "New Construction", FOLDERNAME: "5101 S COLLINS STREET", ConstructionValuationDeclared: 42000000, MainUse: "Business Office" };
  const t = mapArlingtonPermit(base);
  expect([t?.source, t?.ref, t?.locality, t?.title, t?.value, t?.address, t?.appliedAt, t?.issuedAt, t?.owner, t?.contractor]).toEqual(["arlington_tx_permits", "26-023792", "Arlington, TX", "Commercial new construction · Business Office", 42000000, "5101 S Collins Street, Arlington, TX", "2026-03-03", "2026-12-21", undefined, undefined]);
  expect(mapArlingtonPermit({ ...base, SUBDESC: "Utility & Misc.", MainUse: "Carports" })).toBeNull();
  expect(mapArlingtonPermit({ ...base, FOLDERTYPE: "RP" })).toBeNull();
  expect(mapArlingtonPermit({ ...base, ConstructionValuationDeclared: 20000 })).toBeNull();
});
