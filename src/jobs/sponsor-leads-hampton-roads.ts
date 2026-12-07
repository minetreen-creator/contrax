/**
 * Hampton Roads businesses that sell to contractors, for the sponsor-spot email: the second list,
 * after ./sponsor-leads.ts (Central Virginia) was used up. Names came from directory and search
 * results; the web addresses were NOT each read by hand, so some will be wrong. A business is only
 * written to when its own site loads, carries its name, and publishes an address at its own domain
 * (see ./sponsor-outreach.ts). Local and regional firms only, no national chains.
 *
 * [name, website, what it sells]
 */
export const HAMPTON_ROADS_SPONSOR_LEADS: readonly (readonly [string, string, string])[] = [
  // Building materials and supply
  ["Batchelder & Collins", "757brick.com", "Building supply"],
  ["Kempsville Building Materials", "kempsvillebuildingmaterials.com", "Building supply"],
  ["Taylor's Do it Center", "taylorsdoit.com", "Building supply"],
  ["Yukon Lumber", "yukonlumber.com", "Building supply"],
  ["Waterfront Lumber", "waterfrontlumber.com", "Building supply"],
  ["Princess Anne Pile & Lumber", "princessannepile.com", "Building supply"],
  ["Hampton Roads Fastener & Construction Supply", "hrfastener.com", "Building supply"],
  ["Reliance Contractor Supply", "reliancecontractorsupply.com", "Building supply"],
  ["Coastal Hardware", "coastalhardwareinc.com", "Building supply"],
  ["Capital Concrete", "capitalconcreteinc.com", "Building supply"],
  ["Kenseal Construction Products", "kenseal.com", "Building supply"],
  // Equipment, lifts and rental
  ["Anchor Scaffolding & Ladder", "anchorscaffolding.com", "Equipment"],
  ["Hampton Roads Crane & Rigging", "hrcrane.com", "Equipment"],
  ["Sure Set Saw", "suresetsaw.com", "Equipment"],
  ["GeoQuip", "geoquip.com", "Equipment"],
  ["Western Branch Diesel", "wbdiesel.com", "Equipment"],
  ["Bay Disposal", "baydisposal.com", "Equipment"],
  // Work trucks
  ["Wilbar Truck Equipment", "wilbartruck.com", "Work trucks"],
  ["TMI Truck & Equipment", "tmitrucks.com", "Work trucks"],
  ["Tidewater Fleet Supply", "tidewaterfleetsupply.com", "Work trucks"],
  // Plans and printing
  ["Business Document Solutions", "bdsolutionsinc.com", "Plans and printing"],
  ["Hackworth", "hackworth.co", "Plans and printing"],
  // Insurance and bonding
  ["S. L. Nusbaum Insurance Agency", "nusbauminsurance.com", "Insurance and bonding"],
  ["Southeastern Insurance Services", "southeasterninsurance.com", "Insurance and bonding"],
  ["Walls Insurance Agency", "wallsinsurance.com", "Insurance and bonding"],
  ["Towne Insurance", "towneinsurance.com", "Insurance and bonding"],
  // Staffing
  ["Reliance Staffing", "reliancestaffing.com", "Staffing"],
];
