/**
 * Central Virginia businesses that sell to contractors, for the sponsor-spot email (owner
 * 2026-11-30: "at least 25 emails ... locally here in Central VA"). Kept beside the job, not in
 * src/lib, so the list adds nothing to the server bundle.
 *
 * Like ./supplier-leads.ts, these names came from directory and search results and general
 * knowledge of the area, and the web addresses were NOT each read by hand: some will be wrong. So a
 * business is only written to when its own site loads, carries its name, and publishes an address
 * at its own domain (see ./sponsor-outreach.ts). Local and regional firms only, no national chains.
 *
 * [name, website, what it sells]
 */
export const SPONSOR_LEADS: readonly (readonly [string, string, string])[] = [
  // Equipment, lifts and rental
  ["Virginia Forklift", "virginiaforklift.com", "Equipment"],
  ["A. M. Davis", "amdavis.com", "Equipment"],
  ["W. O. Grubb Crane Rental", "wogrubb.com", "Equipment"],
  ["James River Equipment", "jamesriverequipment.com", "Equipment"],
  ["McClung-Logan Equipment", "mcclung-logan.com", "Equipment"],
  ["Rish Equipment", "rish.com", "Equipment"],
  ["Carter Machinery", "cartermachinery.com", "Equipment"],
  ["Bobcat of Richmond", "bobcatofrichmond.com", "Equipment"],
  ["Scaffolding Solutions", "scaffoldingsolutions.com", "Equipment"],
  ["Carters Power Equipment", "carterspowerequipment.com", "Equipment"],
  ["Aalpha Forming Systems", "aalphaformingsystems.com", "Equipment"],
  // Building materials and supply
  ["Ragsdale Building Supply", "ragsdalebuildingsupply.com", "Building supply"],
  ["Siewers Lumber", "siewers.com", "Building supply"],
  ["Pleasants Hardware", "pleasantshardware.com", "Building supply"],
  ["Massey Builders Supply", "masseybuilderssupply.com", "Building supply"],
  ["Ruffin & Payne", "ruffinpayne.com", "Building supply"],
  ["Hopewell Builders Supply", "hopewellbuilderssupply.com", "Building supply"],
  ["Thacker Ace Hardware", "thackerace.com", "Building supply"],
  ["Luck Stone", "luckstone.com", "Building supply"],
  ["S. B. Cox", "sbcoxinc.com", "Building supply"],
  ["Chaney Enterprises", "chaneyenterprises.com", "Building supply"],
  ["Atlantic Industrial Supply", "atlanticindustrialsupply.com", "Building supply"],
  ["Dominion Electric Supply", "dominionelectric.com", "Building supply"],
  ["Electrical Equipment Company", "eecoonline.com", "Building supply"],
  ["Quality Building Products", "qualitybuildingproducts.com", "Building supply"],
  // Trucks, trailers and tires
  ["Colonial Truck", "colonialtruck.com", "Trucks and trailers"],
  ["Virginia Truck Center", "virginiatruckcenter.com", "Trucks and trailers"],
  ["Excel Truck Group", "exceltg.com", "Trucks and trailers"],
  ["Truck Enterprises", "truckenterprises.com", "Trucks and trailers"],
  ["Truck Service of Virginia", "truckserviceofva.com", "Trucks and trailers"],
  ["The Trailer Outlet", "thetraileroutlet.net", "Trucks and trailers"],
  ["Lawrence Trailer and Truck Equipment", "lawrencetrailer.com", "Trucks and trailers"],
  ["Hal Cole Truck & Trailer Sales", "halcole.com", "Trucks and trailers"],
  ["Goodman Truck & Tractor", "goodmantruckandtractor.com", "Trucks and trailers"],
  ["Tri-City Truck Accessories", "tricitytruckaccessories.com", "Trucks and trailers"],
  ["Motion Trailer Worx", "mtxtrailerworx.com", "Trucks and trailers"],
  ["Colony Tire", "colonytire.com", "Trucks and trailers"],
  // Insurance and bonding
  ["Bankers Insurance", "bankersinsurance.net", "Insurance and bonding"],
  ["The Hilb Group", "hilbgroup.com", "Insurance and bonding"],
  ["Scott Insurance", "scottins.com", "Insurance and bonding"],
  ["Towne Insurance", "towneinsurance.com", "Insurance and bonding"],
  // Accounting for contractors
  ["Keiter", "keitercpa.com", "Accounting"],
  ["Brown Edwards", "becpas.com", "Accounting"],
  ["PBMares", "pbmares.com", "Accounting"],
  ["Mitchell Wiggins", "mitchellwiggins.com", "Accounting"],
  ["Harris, Hardy & Johnstone", "hhjcpa.com", "Accounting"],
  ["Meadows Urquhart Acree & Cook", "muacllp.com", "Accounting"],
  ["Wells Coleman", "wellscoleman.com", "Accounting"],
  ["Yount, Hyde & Barbour", "yhbcpa.com", "Accounting"],
  // Fuel, signs and site services
  ["Woodfin", "askwoodfin.com", "Fuel and site services"],
  ["Parker Oil", "parkeroilcompany.com", "Fuel and site services"],
  ["Quarles", "quarlesinc.com", "Fuel and site services"],
  ["Holiday Signs", "holidaysigns.com", "Fuel and site services"],
  ["TFC Recycling", "tfcrecycling.com", "Fuel and site services"],
];
