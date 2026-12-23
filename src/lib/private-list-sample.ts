/**
 * This week's Private Projects List as the public page shows it: each project described, never
 * named (no freebies, owner 2026-12-17). Every row comes from a county record or a named published
 * report read on 2026-12-17 (owner: "we need more than 26 in the entire state of VA"; "lets get more
 * from the tidewater area and the western part of the state"; "but also more for nothern va"). Hampton Roads was read a second time the same day
 * from the Chesapeake, Hampton and Portsmouth records. A project with no filing or published
 * announcement to point to is left off until one exists (owner 2026-12-17).
 * Some rows already have plan approval, so the page says "found early", not "no builder yet".
 * Pure and client-safe. The homepage reads the count from here.
 */
export const PRIVATE_REGIONS = ["Richmond area", "Northern Virginia", "Hampton Roads", "Western and Southern Virginia"] as const;

export const PRIVATE_SAMPLE: { region: string; what: string; where: string; stage: string }[] = [
  { region: "Richmond area", what: "14,400 sq ft building converted to a 24-hour childcare center", where: "Eastern Henrico", stage: "Rezoning approved in November, opening planned for 2028" },
  { region: "Richmond area", what: "Phased interior renovation of a shopping mall", where: "Chesterfield", stage: "First phase starts in January, later phases ahead" },
  { region: "Richmond area", what: "3,500 sq ft cafe and market build-out", where: "Short Pump", stage: "Planning, opening targeted for summer 2027" },
  { region: "Richmond area", what: "Showroom and restaurant build-out for a national retailer", where: "Short Pump", stage: "Planning" },
  { region: "Richmond area", what: "New 23,200 sq ft retail building, tenants not yet named", where: "Short Pump", stage: "Planned, leasing under way" },
  { region: "Richmond area", what: "About 10 new buildings plus reuse of older ones, with street-level retail", where: "Richmond, West Broad Street", stage: "Preliminary site plan filed in November" },
  { region: "Richmond area", what: "Four warehouses, 641,000 sq ft in all", where: "Henrico, near the airport", stage: "County board vote expected in January" },
  { region: "Richmond area", what: "Two warehouses, more than 313,000 sq ft", where: "Henrico, off Mechanicsville Turnpike", stage: "Plans under county review" },
  { region: "Richmond area", what: "Grocery-anchored retail center on 23 acres, with three outparcels", where: "Hanover", stage: "Zoning amendment requested" },
  { region: "Richmond area", what: "Mixed-use center: a 135,000 sq ft grocery, restaurants, a hospital and up to 1,000 homes", where: "Chesterfield, Hull Street Road", stage: "Rezoning before the county board" },
  { region: "Richmond area", what: "350-unit senior living complex replacing a hotel, about $150 million", where: "Henrico, Virginia Center Parkway", stage: "Rezoning before the county board in December" },
  { region: "Richmond area", what: "New private school campus, kindergarten through 12th grade", where: "Henrico, East Parham Road", stage: "Zoning approved in November" },
  { region: "Richmond area", what: "Outdoor recreation and event venue with pools, courts and a splash pad", where: "Eastern Henrico, Osborne Turnpike", stage: "Rezoning recommended by the planning commission" },
  { region: "Richmond area", what: "Medical office building", where: "Henrico, near West Broad Street", stage: "Plan of development approved in October" },
  { region: "Richmond area", what: "Fitness club building in a new mixed-use district", where: "Western Henrico", stage: "Plan of development approved in October" },
  { region: "Richmond area", what: "Four-story, 110,600 sq ft mixed-use building with shops, plus 250 apartments", where: "Henrico, former church site", stage: "Plan of development on the October agenda" },
  { region: "Richmond area", what: "Seven-story building with 224 apartments, shops and a parking deck", where: "Henrico, Westwood area", stage: "Provisional use permit requested" },
  { region: "Richmond area", what: "Drive-through coffee shop", where: "Henrico, Staples Mill Road", stage: "Plan of development on the October agenda" },
  { region: "Richmond area", what: "New retail building at an existing shopping center, first tenant signed", where: "Henrico", stage: "Under development" },
  { region: "Richmond area", what: "33 for-sale townhomes on a former church site", where: "Richmond, Grove Avenue", stage: "Special use approved in November" },
  { region: "Richmond area", what: "176-unit mid-rise apartment building", where: "Richmond, Manchester", stage: "Planned" },
  { region: "Richmond area", what: "Gas station on 5.57 acres", where: "Chesterfield, Harrowgate Road", stage: "Conditional use heard December 15" },
  { region: "Richmond area", what: "Self-storage facility", where: "Chesterfield, Nature Way", stage: "Zoning case pending" },
  { region: "Richmond area", what: "Contractor yard and offices on 3.43 acres", where: "Chesterfield, Cogbill Road", stage: "Conditional use heard December 15" },
  { region: "Richmond area", what: "Technology park, scaled-down plan in seven development areas", where: "Goochland", stage: "Conditional use application filed December 15" },
  { region: "Richmond area", what: "Two data center buildings on 57 acres", where: "Petersburg", stage: "Rezoning before city council; planning commission recommended against" },
  { region: "Northern Virginia", what: "150,530 sq ft assisted living facility on 5.31 acres", where: "Prince William, Lake Manassas area", stage: "County board hearing January 19" },
  { region: "Northern Virginia", what: "Funeral home on 4.32 acres", where: "Prince William, Potomac district", stage: "Planning commission January 13" },
  { region: "Northern Virginia", what: "256 homes with 20,000 sq ft of retail on 130 acres", where: "Prince William, Nokesville", stage: "Rezoning under review" },
  { region: "Northern Virginia", what: "Fuel station with a drive-through on 4.15 acres", where: "Prince William, Potomac district", stage: "Rezoning under review" },
  { region: "Northern Virginia", what: "5,585 sq ft medical and dental office with a restaurant", where: "Prince William, Dumfries Road", stage: "Rezoning under review" },
  { region: "Northern Virginia", what: "97,925 sq ft self-storage building", where: "Prince William, Occoquan district", stage: "Rezoning under review" },
  { region: "Northern Virginia", what: "Pet care business fitting out an existing shop space", where: "Prince William, Gainesville", stage: "Special use permit under review" },
  { region: "Northern Virginia", what: "Drive-through and carry-out restaurant on 0.79 acres", where: "Prince William, Woodbridge", stage: "Special use permit under review" },
  { region: "Northern Virginia", what: "Small-business industrial space, storage and warehousing on 43 acres", where: "Prince William, Brentsville district", stage: "Rezoning pending" },
  { region: "Northern Virginia", what: "House of worship with warehousing and light industrial on 108 acres", where: "Prince William, Nokesville", stage: "Rezoning pending" },
  { region: "Northern Virginia", what: "150,000 sq ft data center on 4.89 acres", where: "Prince William, Brentsville district", stage: "Rezoning under review" },
  { region: "Northern Virginia", what: "Data center campus on 53 acres", where: "Prince William, Brentsville district", stage: "Rezoning under review" },
  { region: "Northern Virginia", what: "Data centers up to 85 feet with a substation on 42 acres", where: "Prince William, Brentsville district", stage: "Rezoning deferred" },
  { region: "Northern Virginia", what: "Data center space up to 3.8 million sq ft with a substation on 117 acres", where: "Prince William, Brentsville district", stage: "Rezoning pending" },
  { region: "Northern Virginia", what: "Industrial park with data centers on 229 acres", where: "Prince William, Brentsville district", stage: "Rezoning pending" },
  { region: "Northern Virginia", what: "Data centers and a substation on 83 acres", where: "Prince William, Brentsville district", stage: "Rezoning pending" },
  { region: "Northern Virginia", what: "Office complex replaced by up to 1,024 homes with shops on 11 acres", where: "Fairfax, Tysons", stage: "Rezoning approved in December" },
  { region: "Northern Virginia", what: "462 townhouses replacing a hospital campus", where: "Alexandria", stage: "Concept plan with the city" },
  { region: "Northern Virginia", what: "91-unit apartment building replacing three older ones", where: "Alexandria, Arlandria", stage: "City approvals sought late 2026" },
  { region: "Northern Virginia", what: "Indoor sports and events complex at a regional park", where: "Alexandria", stage: "City council vote pending" },
  { region: "Hampton Roads", what: "Childcare center on 2.1 acres beside 661 new homes", where: "Virginia Beach", stage: "Planning commission recommended approval December 9" },
  { region: "Hampton Roads", what: "Six-story mixed-use building", where: "Virginia Beach", stage: "Planning commission recommended approval December 9" },
  { region: "Western and Southern Virginia", what: "40,000 sq ft addition to a 25,000 sq ft medical facility", where: "Botetourt, Daleville", stage: "Announced" },
  { region: "Western and Southern Virginia", what: "Drive-through restaurant or small shop on two lots", where: "Lynchburg, Old Forest Road", stage: "Rezoning approved December 8" },
  { region: "Richmond area", what: "Two new manufacturing plants, 442,000 sq ft and 1.5 million sq ft", where: "Caroline County", stage: "Announced, build-out through 2030" },
  { region: "Northern Virginia", what: "Floor covering wholesale showroom and office on 2.16 acres", where: "Prince William, Brentsville district", stage: "Rezoning pending" },
  { region: "Northern Virginia", what: "183 homes, 124 of them stacked townhomes, on 17.56 acres", where: "Prince William, Woodbridge district", stage: "County board hearing January 19" },
  { region: "Northern Virginia", what: "325 apartments added to a mixed-use district", where: "Prince William, Neabsco district", stage: "Under review" },
  { region: "Northern Virginia", what: "11,500 sq ft office with vehicle service and outside storage", where: "Prince William, Wellington Road", stage: "Rezoning pending" },
  { region: "Northern Virginia", what: "Contractor shop with office and equipment storage on 2.43 acres", where: "Prince William, Brentsville district", stage: "Rezoning pending" },
  { region: "Northern Virginia", what: "Fuel station with a 5,900 sq ft food store", where: "Prince William, Brentsville district", stage: "Special use permit pending" },
  { region: "Northern Virginia", what: "Distribution and fulfillment center on 46 acres", where: "Prince William, Manassas area", stage: "Special use permit pending" },
  { region: "Northern Virginia", what: "Two-story, 98,000 sq ft church built in phases on 19 acres", where: "Prince William, Brentsville district", stage: "Special use permit pending" },
  { region: "Northern Virginia", what: "Church on 9.99 acres", where: "Prince William, Gainesville", stage: "Special use permit pending" },
  { region: "Northern Virginia", what: "Church on 4.2 acres", where: "Prince William, Brentsville district", stage: "Special use permit pending" },
  { region: "Northern Virginia", what: "Temple on 2.12 acres", where: "Prince William, Aden Road", stage: "Special use permit pending" },
  { region: "Northern Virginia", what: "Church with a private school and child day center on 6.83 acres", where: "Prince William, Coles district", stage: "Special use permit pending" },
  { region: "Northern Virginia", what: "Drive-through restaurant at a village shopping plaza", where: "Prince William, Brentsville district", stage: "Special use permit pending" },
  { region: "Northern Virginia", what: "Self-storage facility on 8.27 acres", where: "Prince William, Coles district", stage: "Rezoning pending" },
  { region: "Northern Virginia", what: "Auto service building, 12,100 sq ft with 10 bays", where: "Prince William, Coles district", stage: "Special use permit pending" },
  { region: "Northern Virginia", what: "Industrial park with a data center on 23.82 acres", where: "Prince William, Coles district", stage: "Rezoning pending" },
  { region: "Northern Virginia", what: "Data center on 23.25 acres", where: "Prince William, Manassas area", stage: "Rezoning pending" },
  { region: "Northern Virginia", what: "Community arts center and indoor sports facility, with the rest of a 122-acre site rezoned for mixed use", where: "Loudoun, Ashburn", stage: "Plan announced" },
  { region: "Northern Virginia", what: "100-foot-tall data center on 23 acres", where: "Loudoun, Dulles area", stage: "Land bought in October" },
  { region: "Northern Virginia", what: "40 townhomes with a convenience store, fuel and shop space on 12.5 acres", where: "Spotsylvania", stage: "Planning commission recommended approval" },
  { region: "Northern Virginia", what: "Auto mall for up to 20 vehicle dealers on 4.72 acres", where: "Spotsylvania, Southpoint", stage: "Planning commission hearing in December" },
  { region: "Northern Virginia", what: "11,000 sq ft freestanding emergency room, about $21 million", where: "Stafford, U.S. 17", stage: "Announced" },
  { region: "Northern Virginia", what: "Electrical substation on 9.3 acres", where: "Stafford, Centreport Parkway", stage: "Planning commission recommended approval December 9" },
  { region: "Hampton Roads", what: "46-unit senior apartment building", where: "Virginia Beach", stage: "Planning commission recommended approval December 9" },
  { region: "Hampton Roads", what: "231-unit apartment building", where: "Williamsburg, Quarterpath", stage: "City council approved in December" },
  { region: "Hampton Roads", what: "34 townhomes", where: "Williamsburg, Richmond Road", stage: "City council approved in December" },
  { region: "Hampton Roads", what: "Bank branch on a former restaurant site, 1.64 acres", where: "Newport News, Jefferson Avenue", stage: "Rezoning recommended in October" },
  { region: "Western and Southern Virginia", what: "11,000 sq ft freestanding emergency room with 11 bays, $18 million", where: "Radford", stage: "Announced, opening expected 2028" },
  { region: "Western and Southern Virginia", what: "Several industrial buildings on 244 acres", where: "Frederick County, White Post", stage: "Rezoning approved" },
  { region: "Western and Southern Virginia", what: "99-room, 63,000 sq ft hotel, about $20 million", where: "Henry County, near the speedway", stage: "Construction expected to begin by year end" },
  { region: "Western and Southern Virginia", what: "Restaurant in a converted grocery warehouse", where: "Martinsville", stage: "Opening expected spring or summer 2027" },
  { region: "Western and Southern Virginia", what: "Cabins, tent sites and RV sites on 22 acres", where: "Damascus", stage: "Proposed, depends on a sewer extension" },
  { region: "Western and Southern Virginia", what: "Three or four data centers on 234 acres of a former mine", where: "Russell County", stage: "Under consideration" },
  { region: "Western and Southern Virginia", what: "32 homes on a former drive-in theater site", where: "Christiansburg", stage: "Planning commission recommended approval December 14" },
  { region: "Western and Southern Virginia", what: "Fraternal lodge fitting out two addresses", where: "Christiansburg, North Franklin Street", stage: "Planning commission recommended approval December 14" },
  { region: "Western and Southern Virginia", what: "Townhome development expansion", where: "Christiansburg", stage: "Rezoning recommended December 14" },
  { region: "Western and Southern Virginia", what: "Professional office on 1.58 acres", where: "Pittsylvania County", stage: "Rezoning recommended December 1" },
  { region: "Western and Southern Virginia", what: "21 data centers on nearly 3,000 acres", where: "Pittsylvania County", stage: "Project summary filed in October" },
  { region: "Hampton Roads", what: "62 homes with a 2-acre neighborhood business parcel on 91.6 acres", where: "Chesapeake", stage: "Rezoning heard by the planning commission November 12" },
  { region: "Hampton Roads", what: "Up to 296 homes, townhouses and fourplex condos on 75 acres", where: "Chesapeake", stage: "Rezoning heard by the planning commission November 12" },
  { region: "Hampton Roads", what: "44 homes on 20 acres", where: "Chesapeake", stage: "Rezoning heard by the planning commission November 12" },
  { region: "Hampton Roads", what: "40 homes on Battlefield Boulevard", where: "Chesapeake", stage: "Rezoning before city council in November" },
  { region: "Hampton Roads", what: "Fuel station with a car wash", where: "Chesapeake", stage: "Conditional use permit heard in October" },
  { region: "Hampton Roads", what: "Child day care center", where: "Chesapeake", stage: "Conditional use permit before city council in November" },
  { region: "Hampton Roads", what: "Towing service with a storage yard", where: "Chesapeake, Deep Creek", stage: "Conditional use permit heard in October" },
  { region: "Hampton Roads", what: "Downtown apartment building", where: "Hampton, Barrack Street", stage: "Rezoning headed to public hearing" },
  { region: "Hampton Roads", what: "255 apartments in three four-story buildings on a former cinema site", where: "Hampton, Coliseum Central", stage: "Use permit approved in August" },
  { region: "Hampton Roads", what: "72 apartments on about 3.5 acres", where: "Portsmouth, near Portsmouth Boulevard", stage: "Planning commission recommended against; city council decides" },
];

export const PRIVATE_SAMPLE_COUNT = PRIVATE_SAMPLE.length;

/**
 * What kind of building a row is, so a commercial contractor is not misled by a housing project
 * (owner 2026-12-17). Read from the row's own words; null for plain commercial work.
 */
export function privateKind(what: string): string | null {
  const w = what.toLowerCase();
  const housing = /\bhomes\b|townho|apartment|senior living|fourplex/.test(w);
  if (!housing) return null;
  if (/retail|grocery|shops|shop space|convenience store|business parcel|childcare|restaurant/.test(w)) return "Mixed use: housing with commercial";
  if (/apartment|senior living/.test(w)) return "Multifamily housing";
  if (/townho|fourplex/.test(w)) return "Townhomes";
  return "Single-family homes: site work, not commercial build-out";
}

/**
 * What the full list holds, counted on 2026-12-17 (owner: "yes" to showing two counts, not one).
 * One number would mislead: "most have not picked their contractors" is true of the early-stage
 * rows and false of the rest, where the builder or developer is already named.
 *   early    = the projects described on the page, plus Charlottesville's site plans and planning cases
 *   starting = state stormwater filings (site about to start) plus commercial permits in Norfolk,
 *              Virginia Beach and Henrico
 *   named    = the part of "starting" whose record names who is running the job, with a phone number:
 *              the state filings and Henrico. Norfolk's and Virginia Beach's feeds name no one.
 * The readers only add rows (src/jobs/private-leads-sync.ts), so these are floors, and the page says
 * the date. Raise them from the job's own counts; never round up.
 */
export const PRIVATE_COUNTS_AS_OF = "December 20";
/** Charleston, SC site plans under city review (54), Delaware approved development plans (78) and the hand-read planning board projects in Maine, New Hampshire, Rhode Island, Florida, Georgia, North Carolina and Long Island, NY (70), and Birmingham, AL (24), plus the City of Charlotte's commercial development plans (300), as stored after the 2026-12-20 syncs: early-stage, like the Virginia plans. */
export const PRIVATE_NEW_STATES_EARLY = 54 + 78 + 70 + 300 + 24;
export const PRIVATE_EARLY_COUNT = PRIVATE_SAMPLE.length + 32 + PRIVATE_NEW_STATES_EARLY;
/** State filings, Norfolk, Virginia Beach, Henrico, and (owner 2026-12-17: "should we also do DC?" then "yes") Washington DC: 424. */
export const PRIVATE_DC_COUNT = 424;
/**
 * Maryland (owner 2026-12-18, "yes"): Montgomery County 288, Baltimore County 86, Baltimore City 217, as
 * stored that morning. Baltimore City was 267 for about an hour, until fire alarm, sprinkler and
 * boiler permits and amendments were taken out. None name an owner or builder.
 */
export const PRIVATE_MD_COUNT = 288 + 86 + 217;
/**
 * The states added on 2026-12-20 (owner: "I also want to go into NC and SC"; "we can add GA, FL, PA
 * and NY"; "Might as well add the entire eastern seaboard"), as stored after that day's sync run:
 * Raleigh 245 and Cary 34 (North Carolina), Philadelphia 644, New York City 7,962, New Jersey
 * statewide 3,144, Miami 273 and Orlando 342. Of those, the ones that name a contractor: Raleigh
 * 212, Cary 24, Philadelphia 643, Miami 271, Orlando 275. New York City and New Jersey name none.
 */
// Added later the same day (owner: "we need as many sources as we can for all listed states"), as
// stored after the 10 AM sync: Miami-Dade County 242, Cambridge MA 136, Buffalo NY 84, Hartford CT 87,
// DeKalb County GA 295. Naming a contractor: Miami-Dade 242, Cambridge 121, Buffalo 74, and 1,604 New
// York City filings matched to an approved permit. Hartford and DeKalb name none.
// Boston, MA 762 as stored after its first read on the afternoon of 2026-12-20 (owner: "East Coast gaps"). It names no contractor.
// West Coast as stored after its first read on 2026-12-21: Seattle 580, San Francisco 947, Los Angeles 1,082, San Diego 337.
export const PRIVATE_NEW_STATES_COUNT = 245 + 34 + 644 + 7962 + 3144 + 273 + 342 + 242 + 136 + 84 + 87 + 295 + 762 + 580 + 947 + 1082 + 337
  // First reads on 2026-12-21: Sacramento 161, Portland, OR 225, Nashville 603, Louisville 170.
  + 161 + 225 + 603 + 170
  // Columbus, OH 288 on its first read, 2026-12-21.
  + 288
  // Cleveland 153 and Knoxville 50 on their first full reads, 2026-12-21.
  + 153 + 50
  // Cincinnati 205 on its first full read, 2026-12-21.
  + 205
  // Texas, 2026-12-21: Austin 197, Dallas 508.
  + 197 + 508
  // Houston 513 and Chicago 962, 2026-12-21.
  + 513 + 962
  // Durham 177, 2026-12-21.
  + 177
  // Detroit 209, 2026-12-21.
  + 209
  // City of Atlanta 565, 2026-12-21 (DeKalb County's 295 were already counted).
  + 565
  // Denver 310, 2026-12-21.
  + 310
  // Chattanooga 145, 2026-12-21.
  + 145
  // Gwinnett County 309 (Atlanta market), 2026-12-21.
  + 309
  // Phoenix market 614 (city planning applications 439, Mesa 89, Tempe 86), 2026-12-22.
  + 614
  // Minneapolis 210, 2026-12-22.
  + 210
  // Kansas City, MO 302, 2026-12-22 (no contractor named).
  + 302
  // Tucson 140 and Henderson, NV 109, 2026-12-22.
  + 140 + 109
  // San Jose 265 (175 name the contractor), 2026-12-22.
  + 265
  // Greenville, SC 25 (20 name the contractor), 2026-12-22. Charleston's 54 plans were already counted.
  + 25
  // New Orleans 137 (109 name the contractor), 2026-12-23.
  + 137
  // Fort Worth 340, in the Dallas market, 2026-12-23.
  + 340
  // LA County 95, in the Los Angeles market, 2026-12-23.
  + 95;
export const PRIVATE_NEW_STATES_NAMED = 212 + 24 + 643 + 271 + 275 + 242 + 121 + 74 + 1604 + 300 + 116 + 224 + 77 + 171 + 175 + 20 + 109;
export const PRIVATE_STARTING_COUNT = 351 + 251 + 241 + 79 + PRIVATE_DC_COUNT + PRIVATE_MD_COUNT + PRIVATE_NEW_STATES_COUNT;
export const PRIVATE_NAMED_COUNT = 351 + 79 + PRIVATE_NEW_STATES_NAMED;
export const PRIVATE_TOTAL_COUNT = PRIVATE_EARLY_COUNT + PRIVATE_STARTING_COUNT;
export const privateNumber = (n: number): string => n.toLocaleString("en-US");

/**
 * A few of the "site starting" rows, described the same way with the names taken out (owner
 * 2026-12-17, after a visitor from Arlington looked at the page and left: add the Northern Virginia
 * state filings). These come from the state's construction site filings and are ALREADY counted in
 * PRIVATE_STARTING_COUNT, so they are a separate list and never add to PRIVATE_SAMPLE or the counts.
 * No filer's name, no street number: that is the paid list.
 */
export const PRIVATE_STARTING_SAMPLE: { what: string; where: string; stage: string }[] = [
  { what: "Mixed-use building with shops and apartments, plus a commercial building, on 2.2 acres", where: "Arlington, Clarendon", stage: "Site permit issued" },
  { what: "Apartment building on 1.6 acres", where: "Arlington, Crystal City", stage: "Filed with the state December 15; start planned for January" },
  { what: "Apartment community remodel and site work, two phases", where: "Arlington, Columbia Pike area", stage: "One phase permitted, one filed December 2" },
  { what: "Residential development on 1.9 acres", where: "Alexandria, South Van Dorn Street area", stage: "Filed with the state December 15; start planned for January" },
  { what: "Housing built beside a church, 3 acres", where: "Fairfax County, Leesburg Pike near Falls Church", stage: "Site permit issued; start planned for late December" },
  { what: "Parking garage, first phase of a larger site, 5.4 acres", where: "Fairfax County, Wilson Boulevard near Falls Church", stage: "Site permit issued" },
  { what: "Mixed-use building with shops and apartments on 1.9 acres", where: "Vienna, Maple Avenue", stage: "Site permit issued" },
  { what: "35 townhomes, 116 two-over-two homes and an apartment building on 15.6 acres", where: "Fairfax County, Chantilly", stage: "Site permit issued" },
  { what: "Residential blocks on about 6 acres, two filings", where: "Fairfax County, Reston", stage: "One permitted, one in review; starts planned for January and February" },
  { what: "Residential development on 11.6 acres", where: "Fairfax County, Vienna area", stage: "Site permit issued; start planned for January" },
  { what: "Cottage homes on 5.7 acres", where: "Fairfax, Arlington Boulevard", stage: "Site permit issued" },
  { what: "Residential development on 6.4 acres", where: "Fairfax, Jermantown Road", stage: "Site permit issued" },
];

/**
 * A spread of the described sample across its regions, in turn, so the homepage does not show one
 * area only (2026-12-20: all six cards were Richmond-area). Real rows, in their stored order.
 */
export function privateSampleSpread(count: number, skip = 0): { region: string; what: string; where: string; stage: string }[] {
  const rest = PRIVATE_SAMPLE.slice(skip);
  const byRegion = PRIVATE_REGIONS.map((region) => rest.filter((p) => p.region === region));
  const out: { region: string; what: string; where: string; stage: string }[] = [];
  for (let i = 0; out.length < count && byRegion.some((list) => i < list.length); i++) {
    for (const list of byRegion) if (i < list.length && out.length < count) out.push(list[i]);
  }
  return out;
}

/**
 * Owner 2026-12-20 ("2,3,4,5" on megaprojects): what the list holds in each state, so a megaproject
 * page can say how many smaller private jobs sit around the big one. Floors from the same job counts
 * as above; a state with no reader is left out, so nothing is claimed there.
 */
export const PRIVATE_STATE_FLOORS: Record<string, number> = {
  VA: PRIVATE_EARLY_COUNT + PRIVATE_STARTING_COUNT - PRIVATE_DC_COUNT - PRIVATE_MD_COUNT - PRIVATE_NEW_STATES_COUNT - PRIVATE_NEW_STATES_EARLY,
  DC: PRIVATE_DC_COUNT,
  MD: PRIVATE_MD_COUNT,
  NC: 245 + 34 + 300 + 177,
  PA: 644,
  NY: 7962 + 84 + 20,
  NJ: 3144,
  FL: 273 + 342 + 242,
  MA: 136 + 762,
  CT: 87,
  GA: 1169,
  CO: 310,
  AZ: 754,
  NV: 109,
  MN: 210,
  MO: 302,
  SC: 54 + 25,
  LA: 137,
  DE: 78,
  AL: 24,
  WA: 580,
  CA: 947 + 1082 + 337 + 161 + 265 + 95,
  OR: 225,
  TN: 798,
  TX: 1218 + 340,
  IL: 962,
  MI: 209,
  KY: 170,
  OH: 646,
};

/** The line a megaproject in that state carries, or null where the list has nothing to point at. PURE. */
export function megaListTie(state: string, stateName: string): string | null {
  const n = PRIVATE_STATE_FLOORS[(state || "").toUpperCase()];
  if (!n) return null;
  return `This is one job. The Private Projects List has ${privateNumber(n)} more private projects in ${stateName} as of ${PRIVATE_COUNTS_AS_OF}: the smaller ones a local contractor can win, with who is building and who to call where the record gives it.`;
}
