import { expect, test } from "bun:test";
import { csvRowReader, mapMadisonPermit, MADISON_SOURCE, type PrivateLead } from "./private-leads";

const file = `\ufeffPermitNumber,Reportable_Data1,Issuance_Date,Business_Name,B1_ADDRESS1,B1_CITY,B1_STATE,B1_ZIP,B1_OWNER_FULL_NAME,B1_MAIL_ADDRESS2,B1_MAIL_CITY,B1_MAIL_STATE,Parcel,ADDRESS,Reportable_Data,JOB,BLDG_SQFT,estcost,TOTAL_FEE,TOTAL_PAY,DWELL
BLDNCC-2026-14176,FIVE AND MORE FAMILY,10/28/2026,THRESHOLD BUILDS LLC,2020 EASTWOOD DR,MADISON,WI,53704,"999 PARK STREET, LLC",2020 EASTWOOD DR,MADISON,WI,070926202353,"856 W LAKESIDE ST
MADISON, WI 53715",FIVE AND MORE FAMILY,New Building,"124,200","$10,340,000","$11,106","$11,106",54
BLDNRC-2026-00001,SINGLE FAMILY RESIDENCES,10/01/2026,SOME HOMES LLC,1 A ST,MADISON,WI,53704,PAT SMITH,1 A ST,MADISON,WI,1,"1 A ST
MADISON, WI 53704",SINGLE FAMILY RESIDENCES,New Building,"3,000","$650,000",$1,$1,1
BLDNCC-2026-00002,PUBLIC WORKS & UTILITIES,10/02/2026,BUILDER INC,1 B ST,MADISON,WI,53704,CITY OF MADISON,1 B ST,MADISON,WI,2,"2 B ST
MADISON, WI 53704",PUBLIC WORKS & UTILITIES,New Building,"9,000","$900,000",$1,$1,0
FIVE AND MORE FAMILY,"2,676,576","$711,305.00",,,,,,,,,,,,,,,,,,
BLDRPR-2026-20999,STORES/MERCANTILE,09/09/2026,Pat Smith,1830 HOBBS RD,DELAVAN,WI,53115,Jo Doe,101 E MAIN ST,MT HOREB,WI,071007209169,"1827 E WASHINGTON AVE
MADISON, WI 53704",STORES/MERCANTILE,,,"$1,250,000","$13,750","$13,750",
`;

test("Madison: big commercial and apartment permits are kept with the builder; houses, public work and subtotal lines stay out (owner 2026-12-28)", () => {
  const kept: PrivateLead[] = [];
  const rd = csvRowReader((rec) => { const l = mapMadisonPermit(rec); if (l) kept.push(l); });
  rd.push(file.replace(/^\uFEFF/, ""));
  rd.end();
  expect(kept.map((k) => k.ref)).toEqual(["BLDNCC-2026-14176", "BLDRPR-2026-20999"]);
  const a = kept[0];
  expect([a.source, a.locality, a.value, a.sqft, a.issuedAt, a.address, a.contractor, a.title]).toEqual([MADISON_SOURCE, "Madison, WI", 10340000, 124200, "2026-10-28", "856 W Lakeside St, Madison, WI", "THRESHOLD BUILDS LLC", "New Building · Five and More Family"]);
  expect(a.owner).toBe("999 PARK STREET, LLC");
  // Names that do not read as a business are not stored.
  expect([kept[1].contractor, kept[1].owner, kept[1].title]).toEqual([undefined, undefined, "Repair or replacement · Stores/Mercantile"]);
});

const summary = `B1_ALT_ID,Reportable_Data,Address_Part_Address_Line,BLDG_SQFT,Textbox9,Total_Pay,Textbox13,Owner_Full_Name,Owner_Address_Line,Detailed_Description,Issuance_Date,ContractorBusiness,ContractorAddress_Line
BLDRPR-2026-23692,SERVICE & REPAIR GARAGES,4313 NAKOOSA TRL,0,"$146,061",$517,0,RAZZLE DAZZLE INVESTMENTS,"LLC, W10670 SPRING RIDGE CT, LODI, WI 53555",TPO ROOF LAYOVER,10/08/2026,COMMERCIAL NATION ROOFING,"111 INTERSTATE BLVD, EDGERTON, WI 53534"
BLDRPR-2026-24729,SERVICE & REPAIR GARAGES,5309 REGENT ST,0,"$14,000",$154,0,"BLISS, GAIL K","5309 REGENT ST, MADISON, WI 53705-4626",TEAR OFF AND REROOF,10/16/2026,OWNER,
BLDNCC-2026-11111,"OFFICE, BANK, PROFESSIONAL",1 S PINCKNEY ST,"4,200","$210,000",$900,0,PAT SMITH,"1 A ST, MADISON, WI",Tenant build-out for new office suite call 608-555-1212,11/03/2026,OWNER,
BLDRPR-2026-22222,CONDOMINIUMS,2 B ST,0,"$90,000",$1,0,SOME CONDO ASSN INC,"2 B ST, MADISON, WI",REROOF,11/04/2026,ROOFER INC,
`;

test("Madison: the full construction summary adds mid-size commercial jobs with the city's description (owner 2026-12-28)", () => {
  const kept: PrivateLead[] = [];
  const rd = csvRowReader((rec) => { const l = mapMadisonPermit(rec); if (l) kept.push(l); });
  rd.push(summary);
  rd.end();
  expect(kept.map((k) => k.ref)).toEqual(["BLDRPR-2026-23692", "BLDNCC-2026-11111"]);
  expect([kept[0].title, kept[0].value, kept[0].address, kept[0].contractor, kept[0].owner, kept[0].issuedAt]).toEqual(["TPO ROOF LAYOVER · Service & Repair Garages", 146061, "4313 Nakoosa Trl, Madison, WI", "COMMERCIAL NATION ROOFING", "RAZZLE DAZZLE INVESTMENTS LLC", "2026-10-08"]);
  // "OWNER" as the builder means self-built: nothing is stored; a phone number in the description is dropped.
  expect([kept[1].contractor, kept[1].owner, kept[1].sqft]).toEqual([undefined, undefined, 4200]);
  expect(kept[1].title).toBe("Tenant build-out for new office suite call · Office, Bank, Professional");
});
