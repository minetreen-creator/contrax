/**
 * County and city Bonfire boards (owner 2026-10-27: "we need more counties like
 * them" after Broward). Each buyer's public BPRO-style open-opportunities list,
 * read with the shared reader (pacing, open-status, deadline and
 * purchased-service guards). The tenant was confirmed by its portal page title
 * in the 2026-10-27 capture (fixtures/county-bonfire). No detail documents, private
 * opportunities, or registration are accessed.
 */
import type { FetchResult } from "../runner";
import { bonfireAgencyName, fetchBonfireBids, parseBonfire, type BonfireConfig, type BonfirePayload } from "./bonfire-public";

type Board = { tenant: string; source: string; stateName: string; place: string; buyer: string; idPrefix: string; location?: string };

/** Department names are prefixed with the buyer's place unless they already name it. */
function boardConfig(b: Board): BonfireConfig {
  return {
    source: b.source,
    host: `https://${b.tenant}.bonfirehub.com`,
    idPrefix: b.idPrefix,
    stateName: b.stateName,
    locationName: b.location ?? b.buyer.replace(/, ([A-Za-z ]+)$/, (_, st: string) => `, ${STATE_ABBR[st] ?? st}`).replace(/^(City|Town) of /, ""),
    buyerName: b.buyer,
    portalName: `the ${b.buyer} procurement portal (Bonfire)`,
    agencyName: (dept) => {
      const name = bonfireAgencyName(dept, b.buyer);
      return name === b.buyer || name.includes(b.place) ? name : `${b.place} ${name}`;
    },
  };
}

const STATE_ABBR: Record<string, string> = {
  Texas: "TX", Florida: "FL", Georgia: "GA", Tennessee: "TN", Arizona: "AZ", Missouri: "MO", Maryland: "MD", Colorado: "CO",
  Ohio: "OH", Idaho: "ID", "New Mexico": "NM", "New York": "NY", "South Carolina": "SC",
  Michigan: "MI", California: "CA", "North Carolina": "NC", "West Virginia": "WV", Indiana: "IN",
};

const BOARDS: Board[] = [
  { tenant: "harriscountytx", source: "tx_harris_bonfire", stateName: "Texas", place: "Harris County", buyer: "Harris County, Texas", idPrefix: "harriscountytxbonfire" },
  { tenant: "hillsboroughcounty", source: "fl_hillsborough_bonfire", stateName: "Florida", place: "Hillsborough County", buyer: "Hillsborough County, Florida", idPrefix: "hillsboroughcountybonfire" },
  { tenant: "forsythco", source: "ga_forsyth_bonfire", stateName: "Georgia", place: "Forsyth County", buyer: "Forsyth County, Georgia", idPrefix: "forsythcobonfire" },
  { tenant: "columbiacountyga", source: "ga_columbia_bonfire", stateName: "Georgia", place: "Columbia County", buyer: "Columbia County, Georgia", idPrefix: "columbiacountygabonfire" },
  { tenant: "monroecounty-fl", source: "fl_monroe_bonfire", stateName: "Florida", place: "Monroe County", buyer: "Monroe County, Florida", idPrefix: "monroecountyflbonfire" },
  { tenant: "mcgtn", source: "tn_montgomery_bonfire", stateName: "Tennessee", place: "Montgomery County", buyer: "Montgomery County, Tennessee", idPrefix: "mcgtnbonfire" },
  { tenant: "co-hood-tx", source: "tx_hood_bonfire", stateName: "Texas", place: "Hood County", buyer: "Hood County, Texas", idPrefix: "cohoodtxbonfire" },
  { tenant: "parkercountytx", source: "tx_parker_bonfire", stateName: "Texas", place: "Parker County", buyer: "Parker County, Texas", idPrefix: "parkercountytxbonfire" },
  { tenant: "cityofalpharetta", source: "ga_alpharetta_bonfire", stateName: "Georgia", place: "Alpharetta", buyer: "City of Alpharetta, Georgia", idPrefix: "cityofalpharettabonfire" },
  { tenant: "dentoncounty", source: "tx_denton_bonfire", stateName: "Texas", place: "Denton County", buyer: "Denton County, Texas", idPrefix: "dentoncountybonfire" },
  // Arizona (owner 2026-10-27: "we need arizona sources").
  { tenant: "yumaaz", source: "az_yuma_bonfire", stateName: "Arizona", place: "Yuma", buyer: "City of Yuma, Arizona", idPrefix: "yumaazbonfire" },
  { tenant: "buckeyeaz", source: "az_buckeye_bonfire", stateName: "Arizona", place: "Buckeye", buyer: "City of Buckeye, Arizona", idPrefix: "buckeyeazbonfire" },
  { tenant: "maricopa", source: "az_mcccd_bonfire", stateName: "Arizona", place: "Maricopa County Community Colleges", buyer: "Maricopa County Community Colleges", idPrefix: "maricopabonfire", location: "Maricopa County, AZ" },
  { tenant: "prescottvalleyaz", source: "az_prescott_valley_bonfire", stateName: "Arizona", place: "Prescott Valley", buyer: "Town of Prescott Valley, Arizona", idPrefix: "prescottvalleyazbonfire" },
  { tenant: "peoriaaz", source: "az_peoria_bonfire", stateName: "Arizona", place: "Peoria", buyer: "City of Peoria, Arizona", idPrefix: "peoriaazbonfire" },
  { tenant: "scottsdaleaz", source: "az_scottsdale_bonfire", stateName: "Arizona", place: "Scottsdale", buyer: "City of Scottsdale, Arizona", idPrefix: "scottsdaleazbonfire" },
  { tenant: "goodyearaz", source: "az_goodyear_bonfire", stateName: "Arizona", place: "Goodyear", buyer: "City of Goodyear, Arizona", idPrefix: "goodyearazbonfire" },
  { tenant: "tempe-gov", source: "az_tempe_bonfire", stateName: "Arizona", place: "Tempe", buyer: "City of Tempe, Arizona", idPrefix: "tempegovbonfire" },
  { tenant: "pinalcountyaz", source: "az_pinal_bonfire", stateName: "Arizona", place: "Pinal County", buyer: "Pinal County, Arizona", idPrefix: "pinalcountyazbonfire" },
  { tenant: "sedonaaz", source: "az_sedona_bonfire", stateName: "Arizona", place: "Sedona", buyer: "City of Sedona, Arizona", idPrefix: "sedonaazbonfire" },
  // Missouri (owner 2026-10-27).
  { tenant: "kcmo", source: "mo_kansas_city_bonfire", stateName: "Missouri", place: "Kansas City", buyer: "City of Kansas City, Missouri", idPrefix: "kcmobonfire" },
  { tenant: "stlouiscountymo", source: "mo_st_louis_county_bonfire", stateName: "Missouri", place: "St. Louis County", buyer: "St. Louis County, Missouri", idPrefix: "stlouiscountymobonfire" },
  { tenant: "jacksongov", source: "mo_jackson_county_bonfire", stateName: "Missouri", place: "Jackson County", buyer: "Jackson County, Missouri", idPrefix: "jacksongovbonfire" },
  { tenant: "jeffersoncitymo", source: "mo_jefferson_city_bonfire", stateName: "Missouri", place: "Jefferson City", buyer: "City of Jefferson City, Missouri", idPrefix: "jeffersoncitymobonfire" },
  { tenant: "slps", source: "mo_slps_bonfire", stateName: "Missouri", place: "Saint Louis Public Schools", buyer: "Saint Louis Public Schools", idPrefix: "slpsbonfire", location: "St. Louis, MO" },
  // More Bonfire buyers (owner 2026-10-30: "we need those bonfire counties", "what about SC").
  { tenant: "harfordcountymd", source: "md_harford_bonfire", stateName: "Maryland", place: "Harford County", buyer: "Harford County, Maryland", idPrefix: "harfordcountymdbonfire" },
  { tenant: "mdstad", source: "md_stadium_authority_bonfire", stateName: "Maryland", place: "Maryland Stadium Authority", buyer: "Maryland Stadium Authority", idPrefix: "mdstadbonfire", location: "Baltimore, MD" },
  { tenant: "bouldercounty", source: "co_boulder_county_bonfire", stateName: "Colorado", place: "Boulder County", buyer: "Boulder County, Colorado", idPrefix: "bouldercountybonfire" },
  { tenant: "akronohio", source: "oh_akron_bonfire", stateName: "Ohio", place: "Akron", buyer: "City of Akron, Ohio", idPrefix: "akronohiobonfire" },
  { tenant: "cincinnati-oh", source: "oh_cincinnati_bonfire", stateName: "Ohio", place: "Cincinnati", buyer: "City of Cincinnati, Ohio", idPrefix: "cincinnatiohbonfire" },
  { tenant: "westerville", source: "oh_westerville_bonfire", stateName: "Ohio", place: "Westerville", buyer: "City of Westerville, Ohio", idPrefix: "westervillebonfire" },
  { tenant: "galvestoncountytx", source: "tx_galveston_county_bonfire", stateName: "Texas", place: "Galveston County", buyer: "Galveston County, Texas", idPrefix: "galvestoncountytxbonfire" },
  { tenant: "cityoflewisville", source: "tx_lewisville_bonfire", stateName: "Texas", place: "Lewisville", buyer: "City of Lewisville, Texas", idPrefix: "cityoflewisvillebonfire" },
  { tenant: "lubbock", source: "tx_lubbock_county_bonfire", stateName: "Texas", place: "Lubbock County", buyer: "Lubbock County, Texas", idPrefix: "lubbockbonfire" },
  { tenant: "reevescounty", source: "tx_reeves_county_bonfire", stateName: "Texas", place: "Reeves County", buyer: "Reeves County, Texas", idPrefix: "reevescountybonfire" },
  { tenant: "cityofhutchins", source: "tx_hutchins_bonfire", stateName: "Texas", place: "Hutchins", buyer: "City of Hutchins, Texas", idPrefix: "cityofhutchinsbonfire" },
  { tenant: "meridiancity", source: "id_meridian_bonfire", stateName: "Idaho", place: "Meridian", buyer: "City of Meridian, Idaho", idPrefix: "meridiancitybonfire" },
  { tenant: "muskegoncounty", source: "mi_muskegon_county_bonfire", stateName: "Michigan", place: "Muskegon County", buyer: "Muskegon County, Michigan", idPrefix: "muskegoncountybonfire" },
  { tenant: "solanocounty", source: "ca_solano_county_bonfire", stateName: "California", place: "Solano County", buyer: "Solano County, California", idPrefix: "solanocountybonfire" },
  { tenant: "cochise", source: "az_cochise_county_bonfire", stateName: "Arizona", place: "Cochise County", buyer: "Cochise County, Arizona", idPrefix: "cochisebonfire" },
  { tenant: "bannockcounty", source: "id_bannock_county_bonfire", stateName: "Idaho", place: "Bannock County", buyer: "Bannock County, Idaho", idPrefix: "bannockcountybonfire" },
  { tenant: "bernco", source: "nm_bernalillo_county_bonfire", stateName: "New Mexico", place: "Bernalillo County", buyer: "Bernalillo County, New Mexico", idPrefix: "berncobonfire" },
  // New Mexico (owner 2026-11-08: "need new construction jobs in NM"), captured 2026-11-08.
  { tenant: "cabq", source: "nm_albuquerque_bonfire", stateName: "New Mexico", place: "Albuquerque", buyer: "City of Albuquerque", idPrefix: "cabqbonfire", location: "Albuquerque, NM" },
  { tenant: "mckinleycounty", source: "nm_mckinley_county_bonfire", stateName: "New Mexico", place: "McKinley County", buyer: "McKinley County, New Mexico", idPrefix: "mckinleycountybonfire" },
  { tenant: "rocklandgov", source: "ny_rockland_county_bonfire", stateName: "New York", place: "Rockland County", buyer: "Rockland County, New York", idPrefix: "rocklandgovbonfire" },
  { tenant: "alleghenycountydhs", source: "pa_allegheny_dhs_bonfire", stateName: "Pennsylvania", place: "Allegheny County", buyer: "Allegheny County Department of Human Services", idPrefix: "alleghenycountydhsbonfire", location: "Allegheny County, PA" },
  { tenant: "cobbk12", source: "ga_cobb_schools_bonfire", stateName: "Georgia", place: "Cobb County School District", buyer: "Cobb County School District", idPrefix: "cobbk12bonfire", location: "Cobb County, GA" },
  { tenant: "fairfaxcountyeda", source: "va_fairfax_eda_bonfire", stateName: "Virginia", place: "Fairfax County", buyer: "Fairfax County Economic Development Authority", idPrefix: "fairfaxcountyedabonfire", location: "Fairfax County, VA" },
  { tenant: "charlestoncounty", source: "sc_charleston_county_bonfire", stateName: "South Carolina", place: "Charleston County", buyer: "Charleston County, South Carolina", idPrefix: "charlestoncountybonfire" },
  // North Carolina, Georgia and West Virginia (owner 2026-10-30: "and NC", "and GA", "then WVA").
  { tenant: "wake", source: "nc_wake_county_bonfire", stateName: "North Carolina", place: "Wake County", buyer: "Wake County, North Carolina", idPrefix: "wakebonfire" },
  { tenant: "charlottenc", source: "nc_charlotte_bonfire", stateName: "North Carolina", place: "Charlotte", buyer: "City of Charlotte, North Carolina", idPrefix: "charlottencbonfire" },
  { tenant: "chathamcountyga", source: "ga_chatham_county_bonfire", stateName: "Georgia", place: "Chatham County", buyer: "Chatham County, Georgia", idPrefix: "chathamcountygabonfire" },
  { tenant: "floydcountyga", source: "ga_floyd_county_bonfire", stateName: "Georgia", place: "Floyd County", buyer: "Floyd County, Georgia", idPrefix: "floydcountygabonfire" },
  { tenant: "roswellgov", source: "ga_roswell_bonfire", stateName: "Georgia", place: "Roswell", buyer: "City of Roswell, Georgia", idPrefix: "roswellgovbonfire" },
  { tenant: "pauldingk12", source: "ga_paulding_schools_bonfire", stateName: "Georgia", place: "Paulding County Schools", buyer: "Paulding County Schools", idPrefix: "pauldingk12bonfire", location: "Paulding County, GA" },
  { tenant: "marshall", source: "wv_marshall_university_bonfire", stateName: "West Virginia", place: "Marshall University", buyer: "Marshall University", idPrefix: "marshallbonfire", location: "Huntington, WV" },
  // Florida (owner 2026-10-30: "Yes" to a Florida board hunt after "IT services, FL" returned 5 matches).
  { tenant: "pascocountyfl", source: "fl_pasco_county_bonfire", stateName: "Florida", place: "Pasco County", buyer: "Pasco County, Florida", idPrefix: "pascocountyflbonfire" },
  { tenant: "indianriver", source: "fl_indian_river_county_bonfire", stateName: "Florida", place: "Indian River County", buyer: "Indian River County, Florida", idPrefix: "indianriverbonfire" },
  { tenant: "talgov", source: "fl_tallahassee_bonfire", stateName: "Florida", place: "Tallahassee", buyer: "City of Tallahassee, Florida", idPrefix: "talgovbonfire" },
  { tenant: "fau", source: "fl_fau_bonfire", stateName: "Florida", place: "Florida Atlantic University", buyer: "Florida Atlantic University", idPrefix: "faubonfire", location: "Boca Raton, FL" },
  { tenant: "ucf", source: "fl_ucf_bonfire", stateName: "Florida", place: "University of Central Florida", buyer: "University of Central Florida", idPrefix: "ucfbonfire", location: "Orlando, FL" },
  { tenant: "leeschools", source: "fl_lee_schools_bonfire", stateName: "Florida", place: "The School District of Lee County", buyer: "The School District of Lee County", idPrefix: "leeschoolsbonfire", location: "Lee County, FL" },
  { tenant: "sunrisefl", source: "fl_sunrise_bonfire", stateName: "Florida", place: "Sunrise", buyer: "City of Sunrise, Florida", idPrefix: "sunriseflbonfire" },
  { tenant: "plantation", source: "fl_plantation_bonfire", stateName: "Florida", place: "Plantation", buyer: "City of Plantation, Florida", idPrefix: "plantationbonfire" },
  { tenant: "duvalschools", source: "fl_duval_schools_bonfire", stateName: "Florida", place: "Duval County Public Schools", buyer: "Duval County Public Schools", idPrefix: "duvalschoolsbonfire", location: "Jacksonville, FL" },
  { tenant: "fgcu", source: "fl_fgcu_bonfire", stateName: "Florida", place: "Florida Gulf Coast University", buyer: "Florida Gulf Coast University", idPrefix: "fgcubonfire", location: "Fort Myers, FL" },
  { tenant: "jaxport", source: "fl_jaxport_bonfire", stateName: "Florida", place: "JAXPORT", buyer: "JAXPORT (Jacksonville Port Authority)", idPrefix: "jaxportbonfire", location: "Jacksonville, FL" },
  // Indiana (owner 2026-10-30: "sure" to an Indiana board hunt after "IT services, IN" returned 2 matches).
  { tenant: "indygo", source: "in_indygo_bonfire", stateName: "Indiana", place: "IndyGo", buyer: "IndyGo (Indianapolis Public Transportation Corporation)", idPrefix: "indygobonfire", location: "Indianapolis, IN" },
  { tenant: "fwcs", source: "in_fort_wayne_schools_bonfire", stateName: "Indiana", place: "Fort Wayne Community Schools", buyer: "Fort Wayne Community Schools", idPrefix: "fwcsbonfire", location: "Fort Wayne, IN" },
  // Texas (owner 2026-11-03: "we need more construction bids in TX"; captured 2026-11-03).
  { tenant: "fortworthtexas", source: "tx_fort_worth_bonfire", stateName: "Texas", place: "Fort Worth", buyer: "City of Fort Worth, Texas", idPrefix: "fortworthtexasbonfire" },
  { tenant: "arlingtontx", source: "tx_arlington_bonfire", stateName: "Texas", place: "Arlington", buyer: "City of Arlington, Texas", idPrefix: "arlingtontxbonfire" },
  { tenant: "friscotexas", source: "tx_frisco_bonfire", stateName: "Texas", place: "Frisco", buyer: "City of Frisco, Texas", idPrefix: "friscotexasbonfire" },
  { tenant: "mckinneytexas", source: "tx_mckinney_bonfire", stateName: "Texas", place: "McKinney", buyer: "City of McKinney, Texas", idPrefix: "mckinneytexasbonfire" },
  { tenant: "cor", source: "tx_richardson_bonfire", stateName: "Texas", place: "Richardson", buyer: "City of Richardson, Texas", idPrefix: "corbonfire" },
  { tenant: "roundrocktexas", source: "tx_round_rock_bonfire", stateName: "Texas", place: "Round Rock", buyer: "City of Round Rock, Texas", idPrefix: "roundrocktexasbonfire" },
  { tenant: "leandertx", source: "tx_leander_bonfire", stateName: "Texas", place: "Leander", buyer: "City of Leander, Texas", idPrefix: "leandertxbonfire" },
  { tenant: "templetx", source: "tx_temple_bonfire", stateName: "Texas", place: "Temple", buyer: "City of Temple, Texas", idPrefix: "templetxbonfire" },
  { tenant: "brownsvilletx", source: "tx_brownsville_bonfire", stateName: "Texas", place: "Brownsville", buyer: "City of Brownsville, Texas", idPrefix: "brownsvilletxbonfire" },
  { tenant: "amarillo", source: "tx_amarillo_bonfire", stateName: "Texas", place: "Amarillo", buyer: "City of Amarillo, Texas", idPrefix: "amarillobonfire" },
  { tenant: "cosatx", source: "tx_san_angelo_bonfire", stateName: "Texas", place: "San Angelo", buyer: "City of San Angelo, Texas", idPrefix: "cosatxbonfire" },
  { tenant: "schertz", source: "tx_schertz_bonfire", stateName: "Texas", place: "Schertz", buyer: "City of Schertz, Texas", idPrefix: "schertzbonfire" },
  { tenant: "wylietexas", source: "tx_wylie_bonfire", stateName: "Texas", place: "Wylie", buyer: "City of Wylie, Texas", idPrefix: "wylietexasbonfire" },
  { tenant: "southlake", source: "tx_southlake_bonfire", stateName: "Texas", place: "Southlake", buyer: "City of Southlake, Texas", idPrefix: "southlakebonfire" },
  { tenant: "fortbendcountytx", source: "tx_fort_bend_county_bonfire", stateName: "Texas", place: "Fort Bend County", buyer: "Fort Bend County, Texas", idPrefix: "fortbendcountytxbonfire" },
  { tenant: "wilco", source: "tx_williamson_county_bonfire", stateName: "Texas", place: "Williamson County", buyer: "Williamson County, Texas", idPrefix: "wilcobonfire" },
  { tenant: "johnsoncountytx", source: "tx_johnson_county_bonfire", stateName: "Texas", place: "Johnson County", buyer: "Johnson County, Texas", idPrefix: "johnsoncountytxbonfire" },
  { tenant: "austinisd", source: "tx_austin_isd_bonfire", stateName: "Texas", place: "Austin Independent School District", buyer: "Austin Independent School District", idPrefix: "austinisdbonfire", location: "Austin, TX" },
  { tenant: "dallasisd", source: "tx_dallas_isd_bonfire", stateName: "Texas", place: "Dallas Independent School District", buyer: "Dallas Independent School District", idPrefix: "dallasisdbonfire", location: "Dallas, TX" },
  { tenant: "nisd", source: "tx_northside_isd_bonfire", stateName: "Texas", place: "Northside Independent School District", buyer: "Northside Independent School District", idPrefix: "nisdbonfire", location: "San Antonio, TX" },
  { tenant: "saisd", source: "tx_san_antonio_isd_bonfire", stateName: "Texas", place: "San Antonio Independent School District", buyer: "San Antonio Independent School District", idPrefix: "saisdbonfire", location: "San Antonio, TX" },
  { tenant: "cfisd", source: "tx_cypress_fairbanks_isd_bonfire", stateName: "Texas", place: "Cypress-Fairbanks Independent School District", buyer: "Cypress-Fairbanks Independent School District", idPrefix: "cfisdbonfire", location: "Harris County, TX" },
  { tenant: "fortbendisd", source: "tx_fort_bend_isd_bonfire", stateName: "Texas", place: "Fort Bend Independent School District", buyer: "Fort Bend Independent School District", idPrefix: "fortbendisdbonfire", location: "Sugar Land, TX" },
  { tenant: "garlandisd", source: "tx_garland_isd_bonfire", stateName: "Texas", place: "Garland Independent School District", buyer: "Garland Independent School District", idPrefix: "garlandisdbonfire", location: "Garland, TX" },
  { tenant: "risd", source: "tx_richardson_isd_bonfire", stateName: "Texas", place: "Richardson Independent School District", buyer: "Richardson Independent School District", idPrefix: "risdbonfire", location: "Richardson, TX" },
  { tenant: "kleinisd", source: "tx_klein_isd_bonfire", stateName: "Texas", place: "Klein Independent School District", buyer: "Klein Independent School District", idPrefix: "kleinisdbonfire", location: "Harris County, TX" },
  { tenant: "hayscisd", source: "tx_hays_cisd_bonfire", stateName: "Texas", place: "Hays CISD", buyer: "Hays Consolidated Independent School District", idPrefix: "hayscisdbonfire", location: "Kyle, TX" },
  { tenant: "ccisd", source: "tx_corpus_christi_isd_bonfire", stateName: "Texas", place: "Corpus Christi Independent School District", buyer: "Corpus Christi Independent School District", idPrefix: "ccisdbonfire", location: "Corpus Christi, TX" },
  { tenant: "dfwairport", source: "tx_dfw_airport_bonfire", stateName: "Texas", place: "Dallas Fort Worth International Airport", buyer: "Dallas Fort Worth International Airport", idPrefix: "dfwairportbonfire", location: "DFW Airport, TX" },
  { tenant: "lcra", source: "tx_lcra_bonfire", stateName: "Texas", place: "Lower Colorado River Authority", buyer: "Lower Colorado River Authority (LCRA)", idPrefix: "lcrabonfire", location: "Austin, TX" },
  { tenant: "sara-tx", source: "tx_san_antonio_river_authority_bonfire", stateName: "Texas", place: "San Antonio River Authority", buyer: "San Antonio River Authority", idPrefix: "saratxbonfire", location: "San Antonio, TX" },
  { tenant: "ntmwd", source: "tx_ntmwd_bonfire", stateName: "Texas", place: "North Texas Municipal Water District", buyer: "North Texas Municipal Water District", idPrefix: "ntmwdbonfire", location: "Wylie, TX" },
  { tenant: "dart", source: "tx_dart_bonfire", stateName: "Texas", place: "Dallas Area Rapid Transit", buyer: "Dallas Area Rapid Transit (DART)", idPrefix: "dartbonfire", location: "Dallas, TX" },
  { tenant: "utsystem", source: "tx_ut_system_bonfire", stateName: "Texas", place: "The University of Texas System", buyer: "The University of Texas System", idPrefix: "utsystembonfire", location: "Austin, TX" },
  { tenant: "utexas", source: "tx_ut_austin_bonfire", stateName: "Texas", place: "The University of Texas at Austin", buyer: "The University of Texas at Austin", idPrefix: "utexasbonfire", location: "Austin, TX" },
  { tenant: "utdallas", source: "tx_ut_dallas_bonfire", stateName: "Texas", place: "The University of Texas at Dallas", buyer: "The University of Texas at Dallas", idPrefix: "utdallasbonfire", location: "Richardson, TX" },
  { tenant: "utrgv", source: "tx_utrgv_bonfire", stateName: "Texas", place: "The University of Texas Rio Grande Valley", buyer: "The University of Texas Rio Grande Valley", idPrefix: "utrgvbonfire", location: "Edinburg, TX" },
  { tenant: "uthscsa", source: "tx_ut_health_san_antonio_bonfire", stateName: "Texas", place: "UT Health San Antonio", buyer: "UT Health San Antonio", idPrefix: "uthscsabonfire", location: "San Antonio, TX" },
  { tenant: "tccd", source: "tx_tarrant_county_college_bonfire", stateName: "Texas", place: "Tarrant County College District", buyer: "Tarrant County College District", idPrefix: "tccdbonfire", location: "Fort Worth, TX" },
  { tenant: "hccs", source: "tx_houston_city_college_bonfire", stateName: "Texas", place: "Houston City College", buyer: "Houston City College", idPrefix: "hccsbonfire", location: "Houston, TX" },
  { tenant: "delmar", source: "tx_del_mar_college_bonfire", stateName: "Texas", place: "Del Mar College", buyer: "Del Mar College", idPrefix: "delmarbonfire", location: "Corpus Christi, TX" },
  // Virginia, captured 2026-11-04 (owner: "we need more construction bids in VA").
  { tenant: "fauquiercounty", source: "va_fauquier_county_bonfire", stateName: "Virginia", place: "Fauquier County", buyer: "Fauquier County, Virginia", idPrefix: "fauquiercountybonfire" },
  { tenant: "fcps", source: "va_fairfax_schools_bonfire", stateName: "Virginia", place: "Fairfax County Public Schools", buyer: "Fairfax County Public Schools", idPrefix: "fcpsbonfire", location: "Fairfax County, VA" },
  { tenant: "pwcs", source: "va_prince_william_schools_bonfire", stateName: "Virginia", place: "Prince William County Schools", buyer: "Prince William County Schools", idPrefix: "pwcsbonfire", location: "Prince William County, VA" },
  { tenant: "cnu", source: "va_cnu_bonfire", stateName: "Virginia", place: "Christopher Newport University", buyer: "Christopher Newport University", idPrefix: "cnubonfire", location: "Newport News, VA" },
  { tenant: "chesterfield", source: "va_chesterfield_county_bonfire", stateName: "Virginia", place: "Chesterfield County", buyer: "Chesterfield County, Virginia", idPrefix: "chesterfieldbonfire" },
  { tenant: "loudounwater", source: "va_loudoun_water_bonfire", stateName: "Virginia", place: "Loudoun Water", buyer: "Loudoun Water", idPrefix: "loudounwaterbonfire", location: "Loudoun County, VA" },
  { tenant: "apsva", source: "va_arlington_schools_bonfire", stateName: "Virginia", place: "Arlington Public Schools", buyer: "Arlington Public Schools", idPrefix: "apsvabonfire", location: "Arlington, VA" },
  // California, captured 2026-11-04 (owner: "I can branch out" → "dl all 3").
  { tenant: "lawa", source: "ca_lawa_bonfire", stateName: "California", place: "Los Angeles World Airports", buyer: "Los Angeles World Airports (LAWA)", idPrefix: "lawabonfire", location: "Los Angeles, CA" },
  { tenant: "actransit", source: "ca_ac_transit_bonfire", stateName: "California", place: "AC Transit", buyer: "AC Transit (Alameda-Contra Costa Transit District)", idPrefix: "actransitbonfire", location: "Oakland, CA" },
  { tenant: "sutter", source: "ca_sutter_county_bonfire", stateName: "California", place: "Sutter County", buyer: "Sutter County, California", idPrefix: "sutterbonfire" },
  { tenant: "ventura", source: "ca_ventura_county_bonfire", stateName: "California", place: "County of Ventura", buyer: "County of Ventura, California", idPrefix: "venturabonfire", location: "Ventura County, CA" },
  { tenant: "egusd", source: "ca_elk_grove_schools_bonfire", stateName: "California", place: "Elk Grove Unified School District", buyer: "Elk Grove Unified School District", idPrefix: "egusdbonfire", location: "Elk Grove, CA" },
  { tenant: "alamedacounty", source: "ca_alameda_county_bonfire", stateName: "California", place: "Alameda County", buyer: "Alameda County, California", idPrefix: "alamedacountybonfire" },
  { tenant: "yolocounty", source: "ca_yolo_county_bonfire", stateName: "California", place: "Yolo County", buyer: "Yolo County, California", idPrefix: "yolocountybonfire" },
  { tenant: "cityofirvine", source: "ca_irvine_bonfire", stateName: "California", place: "Irvine", buyer: "City of Irvine, California", idPrefix: "cityofirvinebonfire" },
  { tenant: "oaklandca", source: "ca_oakland_capital_bonfire", stateName: "California", place: "Oakland", buyer: "City of Oakland, Capital Contracts Division", idPrefix: "oaklandcabonfire", location: "Oakland, CA" },
  { tenant: "cityofwestminster", source: "ca_westminster_bonfire", stateName: "California", place: "Westminster", buyer: "City of Westminster, California", idPrefix: "cityofwestminsterbonfire", location: "Westminster, CA" },
  // New Jersey (and two school districts found on the way), captured 2026-11-04.
  { tenant: "njhmfa", source: "nj_hmfa_bonfire", stateName: "New Jersey", place: "New Jersey Housing and Mortgage Finance Agency", buyer: "New Jersey Housing and Mortgage Finance Agency", idPrefix: "njhmfabonfire", location: "Trenton, NJ" },
  { tenant: "sussex", source: "nj_sussex_county_bonfire", stateName: "New Jersey", place: "County of Sussex", buyer: "County of Sussex, New Jersey", idPrefix: "sussexbonfire", location: "Sussex County, NJ" },
  { tenant: "ocean", source: "nj_ocean_county_college_bonfire", stateName: "New Jersey", place: "Ocean County College", buyer: "Ocean County College", idPrefix: "oceanbonfire", location: "Toms River, NJ" },
  { tenant: "mcua", source: "nj_mcua_bonfire", stateName: "New Jersey", place: "Middlesex County Utilities Authority", buyer: "Middlesex County Utilities Authority", idPrefix: "mcuabonfire", location: "Sayreville, NJ" },
  { tenant: "raritanval", source: "nj_raritan_valley_cc_bonfire", stateName: "New Jersey", place: "Raritan Valley Community College", buyer: "Raritan Valley Community College", idPrefix: "raritanvalbonfire", location: "Branchburg, NJ" },
  { tenant: "rcbc", source: "nj_rcbc_bonfire", stateName: "New Jersey", place: "Rowan College at Burlington County", buyer: "Rowan College at Burlington County", idPrefix: "rcbcbonfire", location: "Mount Laurel, NJ" },
  { tenant: "hcpss", source: "md_howard_schools_bonfire", stateName: "Maryland", place: "Howard County Public School System", buyer: "Howard County Public School System", idPrefix: "hcpssbonfire", location: "Howard County, MD" },
  { tenant: "ccsd", source: "nv_clark_county_schools_bonfire", stateName: "Nevada", place: "Clark County School District", buyer: "Clark County School District", idPrefix: "ccsdbonfire", location: "Las Vegas, NV" },
  // Washington and Idaho, captured 2026-11-04.
  { tenant: "cityofvancouver", source: "wa_vancouver_bonfire", stateName: "Washington", place: "Vancouver", buyer: "City of Vancouver, Washington", idPrefix: "cityofvancouverbonfire", location: "Vancouver, WA" },
  { tenant: "adacounty", source: "id_ada_county_bonfire", stateName: "Idaho", place: "Ada County", buyer: "Ada County, Idaho", idPrefix: "adacountybonfire", location: "Ada County, ID" },
  { tenant: "clarkcountywa", source: "wa_clark_county_bonfire", stateName: "Washington", place: "Clark County", buyer: "Clark County, Washington", idPrefix: "clarkcountywabonfire", location: "Clark County, WA" },
  { tenant: "renton", source: "wa_renton_bonfire", stateName: "Washington", place: "Renton", buyer: "City of Renton, Washington", idPrefix: "rentonbonfire", location: "Renton, WA" },
  { tenant: "portofeverett", source: "wa_port_of_everett_bonfire", stateName: "Washington", place: "Port of Everett", buyer: "Port of Everett", idPrefix: "portofeverettbonfire", location: "Everett, WA" },
  { tenant: "tacoma", source: "wa_tacoma_schools_bonfire", stateName: "Washington", place: "Tacoma Public Schools", buyer: "Tacoma Public Schools", idPrefix: "tacomaschoolsbonfire", location: "Tacoma, WA" },
  { tenant: "lwsd", source: "wa_lake_washington_schools_bonfire", stateName: "Washington", place: "Lake Washington School District", buyer: "Lake Washington School District", idPrefix: "lwsdbonfire", location: "Redmond, WA" },
  { tenant: "nsd", source: "wa_northshore_schools_bonfire", stateName: "Washington", place: "Northshore School District", buyer: "Northshore School District", idPrefix: "nsdbonfire", location: "Bothell, WA" },
  { tenant: "westada", source: "id_west_ada_schools_bonfire", stateName: "Idaho", place: "West Ada School District", buyer: "West Ada School District", idPrefix: "westadabonfire", location: "Meridian, ID" },
  // North Carolina universities, captured 2026-11-05 (owner: "more bids ... in NC").
  { tenant: "ncsu", source: "nc_ncsu_bonfire", stateName: "North Carolina", place: "NC State University", buyer: "NC State University", idPrefix: "ncsubonfire", location: "Raleigh, NC" },
  { tenant: "wcu", source: "nc_wcu_bonfire", stateName: "North Carolina", place: "Western Carolina University", buyer: "Western Carolina University", idPrefix: "wcubonfire", location: "Cullowhee, NC" },
  // Big-city, school, transit and university portals (owner 2026-11-05: janitorial across the country).
  { tenant: "buffaloschools", source: "ny_buffalo_schools_bonfire", stateName: "New York", place: "Buffalo Public Schools", buyer: "Buffalo Public Schools", idPrefix: "buffaloschoolsbonfire", location: "Buffalo, NY" },
  { tenant: "nfta", source: "ny_nfta_bonfire", stateName: "New York", place: "Niagara Frontier Transportation Authority", buyer: "Niagara Frontier Transportation Authority", idPrefix: "nftabonfire", location: "Buffalo, NY" },
  { tenant: "columbus", source: "oh_columbus_bonfire", stateName: "Ohio", place: "Columbus", buyer: "City of Columbus, Ohio", idPrefix: "columbusbonfire", location: "Columbus, OH" },
  { tenant: "detroit", source: "mi_detroit_bonfire", stateName: "Michigan", place: "Detroit", buyer: "City of Detroit, Michigan", idPrefix: "detroitbonfire", location: "Detroit, MI" },
  { tenant: "aps", source: "ga_atlanta_schools_bonfire", stateName: "Georgia", place: "Atlanta Public Schools", buyer: "Atlanta Public Schools", idPrefix: "apsbonfire", location: "Atlanta, GA" },
  { tenant: "pdx", source: "or_portland_state_bonfire", stateName: "Oregon", place: "Portland State University", buyer: "Portland State University", idPrefix: "pdxbonfire", location: "Portland, OR" },
  { tenant: "ua", source: "ak_university_of_alaska_bonfire", stateName: "Alaska", place: "University of Alaska", buyer: "University of Alaska", idPrefix: "uabonfire", location: "Anchorage, AK" },
  { tenant: "famu", source: "fl_famu_bonfire", stateName: "Florida", place: "Florida A&M University", buyer: "Florida A&M University", idPrefix: "famubonfire", location: "Tallahassee, FL" },
  { tenant: "stonybrook", source: "ny_stony_brook_bonfire", stateName: "New York", place: "Stony Brook University", buyer: "Stony Brook University", idPrefix: "stonybrookbonfire", location: "Stony Brook, NY" },
  { tenant: "tps", source: "oh_toledo_schools_bonfire", stateName: "Ohio", place: "Toledo Public Schools", buyer: "Toledo Public Schools", idPrefix: "tpsbonfire", location: "Toledo, OH" },
  { tenant: "dps", source: "oh_dayton_schools_bonfire", stateName: "Ohio", place: "Dayton Public Schools", buyer: "Dayton Public Schools", idPrefix: "dpsbonfire", location: "Dayton, OH" },
  { tenant: "grps", source: "mi_grand_rapids_schools_bonfire", stateName: "Michigan", place: "Grand Rapids Public Schools", buyer: "Grand Rapids Public Schools", idPrefix: "grpsbonfire", location: "Grand Rapids, MI" },
  { tenant: "sou", source: "or_southern_oregon_university_bonfire", stateName: "Oregon", place: "Southern Oregon University", buyer: "Southern Oregon University", idPrefix: "soubonfire", location: "Ashland, OR" },
  // PA, IL, KY portals, captured 2026-11-05 (owner: "add more state and local boards").
  { tenant: "alleghenycounty", source: "pa_allegheny_county_bonfire", stateName: "Pennsylvania", place: "Allegheny County", buyer: "Allegheny County, Pennsylvania", idPrefix: "alleghenycountybonfire", location: "Pittsburgh, PA" },
  // Pennsylvania (owner 2026-11-07: "Yes do Pennsylvania, Virginia and Ohio"); captured 2026-11-07.
  { tenant: "montcopa", source: "pa_montgomery_county_bonfire", stateName: "Pennsylvania", place: "Montgomery County", buyer: "Montgomery County, Pennsylvania", idPrefix: "montcopabonfire", location: "Montgomery County, PA" },
  { tenant: "pgh2o", source: "pa_pwsa_bonfire", stateName: "Pennsylvania", place: "Pittsburgh Water", buyer: "Pittsburgh Water and Sewer Authority", idPrefix: "pgh2obonfire", location: "Pittsburgh, PA" },
  { tenant: "flypittsburgh", source: "pa_pit_airport_bonfire", stateName: "Pennsylvania", place: "Pittsburgh International Airport", buyer: "Allegheny County Airport Authority (Pittsburgh International Airport)", idPrefix: "flypittsburghbonfire", location: "Pittsburgh, PA" },
  { tenant: "pha", source: "pa_pha_bonfire", stateName: "Pennsylvania", place: "Philadelphia Housing Authority", buyer: "Philadelphia Housing Authority", idPrefix: "phabonfire", location: "Philadelphia, PA" },
  // Arkansas (owner 2026-11-07: "Add Arkansas city and county boards").
  { tenant: "littlerock", source: "ar_little_rock_bonfire", stateName: "Arkansas", place: "Little Rock", buyer: "City of Little Rock", idPrefix: "littlerockbonfire", location: "Little Rock, AR" },
  { tenant: "joliet", source: "il_joliet_bonfire", stateName: "Illinois", place: "Joliet", buyer: "City of Joliet, Illinois", idPrefix: "jolietbonfire", location: "Joliet, IL" },
  { tenant: "owensboro", source: "ky_owensboro_bonfire", stateName: "Kentucky", place: "Owensboro", buyer: "City of Owensboro, Kentucky", idPrefix: "owensborobonfire", location: "Owensboro, KY" },
  { tenant: "lexingtonky", source: "ky_lexington_bonfire", stateName: "Kentucky", place: "Lexington", buyer: "Lexington-Fayette Urban County Government", idPrefix: "lexingtonkybonfire", location: "Lexington, KY" },
  { tenant: "covingtonky", source: "ky_covington_bonfire", stateName: "Kentucky", place: "Covington", buyer: "City of Covington, Kentucky", idPrefix: "covingtonkybonfire", location: "Covington, KY" },
  // School districts (owner 2026-11-13, "add ... school district boards"): Bonfire portals confirmed by page title.
  { tenant: "laredoisd", source: "tx_laredo_isd_bonfire", stateName: "Texas", place: "Laredo ISD", buyer: "Laredo Independent School District", idPrefix: "laredoisdbonfire", location: "Laredo, TX" },
  { tenant: "rochesterschools", source: "mn_rochester_schools_bonfire", stateName: "Minnesota", place: "Rochester Public Schools", buyer: "Rochester Public Schools", idPrefix: "rochesterschoolsbonfire", location: "Rochester, MN" },
  { tenant: "stlucieschools", source: "fl_st_lucie_schools_bonfire", stateName: "Florida", place: "St. Lucie Public Schools", buyer: "St. Lucie School District", idPrefix: "stlucieschoolsbonfire", location: "St. Lucie County, FL" },
  { tenant: "fultonschools", source: "ga_fulton_schools_bonfire", stateName: "Georgia", place: "Fulton County Schools", buyer: "Fulton County Schools", idPrefix: "fultonschoolsbonfire", location: "Fulton County, GA" },
  { tenant: "wicomicoschools", source: "md_wicomico_schools_bonfire", stateName: "Maryland", place: "Wicomico County Public Schools", buyer: "Wicomico County Public Schools", idPrefix: "wicomicoschoolsbonfire", location: "Wicomico County, MD" },
  // Big buyers (owner 2026-11-13, "we need a lot more bid sources"): found by a read-only scan of
  // 3,131 candidate tenants for the largest cities, counties, districts, transit and colleges; each
  // confirmed by its portal page title.
  { tenant: "wichita", source: "ks_wichita_bonfire", stateName: "Kansas", place: "Wichita", buyer: "City of Wichita, Kansas", idPrefix: "wichitabonfire", location: "Wichita, KS" },
  // Owner 2026-11-29 ("Find more cities"): each portal answered ContraxBot with its own page title that day
  // ("Portal — Open Opportunities - City of Olathe, KS", "... - City of Bend"); Olathe listed 5 open.
  { tenant: "olatheks", source: "ks_olathe_bonfire", stateName: "Kansas", place: "Olathe", buyer: "City of Olathe, Kansas", idPrefix: "olatheksbonfire", location: "Olathe, KS" },
  { tenant: "bendoregon", source: "or_bend_bonfire", stateName: "Oregon", place: "Bend", buyer: "City of Bend, Oregon", idPrefix: "bendoregonbonfire", location: "Bend, OR" },
  // Owner 2026-11-30 ("start on those": boards around Cicero, Illinois, for a member looking for guard work there).
  // Each open list answered ContraxBot that night: the Park District listed 6 open, the CTA 9; the Kane County
  // Forest Preserve's own bids page names kaneforest.bonfirehub.com and had none open.
  { tenant: "chicagoparkdistrict", source: "il_chicago_parks_bonfire", stateName: "Illinois", place: "Chicago Park District", buyer: "Chicago Park District", idPrefix: "chicagoparkdistrictbonfire", location: "Chicago, IL" },
  { tenant: "transitchicago", source: "il_cta_bonfire", stateName: "Illinois", place: "Chicago Transit Authority", buyer: "Chicago Transit Authority", idPrefix: "transitchicagobonfire", location: "Chicago, IL" },
  { tenant: "kaneforest", source: "il_kane_forest_bonfire", stateName: "Illinois", place: "Kane County", buyer: "Forest Preserve District of Kane County", idPrefix: "kaneforestbonfire", location: "Kane County, IL" },
  // Owner 2026-11-30 ("agreed": fill thin large states, starting with New York, New Jersey and
  // Pennsylvania). Each portal answered ContraxBot that night with its own page title ("Portal —
  // Open Opportunities - Suffolk County Government", "... - Delaware County, PA", and so on).
  { tenant: "suffolkcountyny", source: "ny_suffolk_county_bonfire", stateName: "New York", place: "Suffolk County", buyer: "Suffolk County, New York", idPrefix: "suffolkcountynybonfire", location: "Suffolk County, NY" },
  { tenant: "nycsca", source: "ny_nyc_sca_bonfire", stateName: "New York", place: "New York City School Construction Authority", buyer: "New York City School Construction Authority", idPrefix: "nycscabonfire", location: "New York, NY" },
  { tenant: "delcopa", source: "pa_delaware_county_bonfire", stateName: "Pennsylvania", place: "Delaware County", buyer: "Delaware County, Pennsylvania", idPrefix: "delcopabonfire", location: "Delaware County, PA" },
  { tenant: "philasd", source: "pa_philadelphia_schools_bonfire", stateName: "Pennsylvania", place: "School District of Philadelphia", buyer: "School District of Philadelphia", idPrefix: "philasdbonfire", location: "Philadelphia, PA" },
  { tenant: "hacp", source: "pa_pittsburgh_housing_bonfire", stateName: "Pennsylvania", place: "Housing Authority of the City of Pittsburgh", buyer: "Housing Authority of the City of Pittsburgh", idPrefix: "hacpbonfire", location: "Pittsburgh, PA" },
  { tenant: "metra", source: "il_metra_bonfire", stateName: "Illinois", place: "Metra", buyer: "Metra (Northeast Illinois Commuter Railroad)", idPrefix: "metrabonfire", location: "Chicago, IL" },
  { tenant: "psta", source: "fl_psta_bonfire", stateName: "Florida", place: "PSTA", buyer: "Pinellas Suncoast Transit Authority", idPrefix: "pstabonfire", location: "Pinellas County, FL" },
  { tenant: "sandysprings", source: "ga_sandy_springs_bonfire", stateName: "Georgia", place: "Sandy Springs", buyer: "City of Sandy Springs, Georgia", idPrefix: "sandyspringsbonfire", location: "Sandy Springs, GA" },
  { tenant: "ccc", source: "il_city_colleges_bonfire", stateName: "Illinois", place: "City Colleges of Chicago", buyer: "City Colleges of Chicago", idPrefix: "cccbonfire", location: "Chicago, IL" },
  { tenant: "siouxfalls", source: "sd_sioux_falls_bonfire", stateName: "South Dakota", place: "Sioux Falls", buyer: "City of Sioux Falls, South Dakota", idPrefix: "siouxfallsbonfire", location: "Sioux Falls, SD" },
  { tenant: "waukeshacounty", source: "wi_waukesha_county_bonfire", stateName: "Wisconsin", place: "Waukesha County", buyer: "Waukesha County, Wisconsin", idPrefix: "waukeshacountybonfire", location: "Waukesha County, WI" },
  { tenant: "comalisd", source: "tx_comal_isd_bonfire", stateName: "Texas", place: "Comal ISD", buyer: "Comal Independent School District", idPrefix: "comalisdbonfire", location: "Comal County, TX" },
  { tenant: "cityofnampa", source: "id_nampa_bonfire", stateName: "Idaho", place: "Nampa", buyer: "City of Nampa, Idaho", idPrefix: "nampabonfire", location: "Nampa, ID" },
  { tenant: "graniteschools", source: "ut_granite_schools_bonfire", stateName: "Utah", place: "Granite School District", buyer: "Granite School District", idPrefix: "graniteschoolsbonfire", location: "Salt Lake County, UT" },
  { tenant: "mesquiteisd", source: "tx_mesquite_isd_bonfire", stateName: "Texas", place: "Mesquite ISD", buyer: "Mesquite Independent School District", idPrefix: "mesquiteisdbonfire", location: "Mesquite, TX" },
  { tenant: "pcc", source: "or_portland_cc_bonfire", stateName: "Oregon", place: "Portland Community College", buyer: "Portland Community College", idPrefix: "pccbonfire", location: "Portland, OR" },
  { tenant: "umass", source: "ma_umass_bonfire", stateName: "Massachusetts", place: "University of Massachusetts", buyer: "University of Massachusetts", idPrefix: "umassbonfire", location: "Massachusetts" },
  // 2026-11-14 Florida scan (owner: "Florida coverage is very thin"): 1,163 Bonfire names checked, these are new.
  { tenant: "tampabaywater", source: "fl_tampa_bay_water_bonfire", stateName: "Florida", place: "Tampa Bay Water", buyer: "Tampa Bay Water", idPrefix: "tampabaywaterbonfire", location: "Clearwater, FL" },
  { tenant: "marionfl", source: "fl_marion_county_bonfire", stateName: "Florida", place: "Marion County", buyer: "Marion County, Florida", idPrefix: "marionflbonfire", location: "Marion County, FL" },
  { tenant: "panamacity", source: "fl_panama_city_bonfire", stateName: "Florida", place: "Panama City", buyer: "City of Panama City, Florida", idPrefix: "panamacitybonfire", location: "Panama City, FL" },
  { tenant: "palmcoastgov", source: "fl_palm_coast_bonfire", stateName: "Florida", place: "Palm Coast", buyer: "City of Palm Coast, Florida", idPrefix: "palmcoastgovbonfire", location: "Palm Coast, FL" },
  { tenant: "gohart", source: "fl_hart_bonfire", stateName: "Florida", place: "HART", buyer: "Hillsborough Area Regional Transit (HART)", idPrefix: "gohartbonfire", location: "Tampa, FL" },
  { tenant: "suwanneecountyfl", source: "fl_suwannee_county_bonfire", stateName: "Florida", place: "Suwannee County", buyer: "Suwannee County, Florida", idPrefix: "suwanneecountyflbonfire", location: "Suwannee County, FL" },
  { tenant: "tavaresfl", source: "fl_tavares_bonfire", stateName: "Florida", place: "Tavares", buyer: "City of Tavares, Florida", idPrefix: "tavaresflbonfire", location: "Tavares, FL" },
  { tenant: "daviefl", source: "fl_davie_bonfire", stateName: "Florida", place: "Davie", buyer: "Town of Davie, Florida", idPrefix: "davieflbonfire", location: "Davie, FL" },
  { tenant: "floridapoly", source: "fl_florida_poly_bonfire", stateName: "Florida", place: "Florida Polytechnic University", buyer: "Florida Polytechnic University", idPrefix: "floridapolybonfire", location: "Lakeland, FL" },
  // Owner 2026-11-14 ("1" / "add whatever you find"): Florida board scan; portal titles confirmed
  // ("City of Palm Bay Florida", "City of Sebastian, FL"), 3 and 2 open at scan.
  { tenant: "palmbayflorida", source: "fl_palm_bay_bonfire", stateName: "Florida", place: "Palm Bay", buyer: "City of Palm Bay, Florida", idPrefix: "palmbayflbonfire", location: "Palm Bay, FL" },
  { tenant: "cityofsebastian", source: "fl_sebastian_bonfire", stateName: "Florida", place: "Sebastian", buyer: "City of Sebastian, Florida", idPrefix: "sebastianflbonfire", location: "Sebastian, FL" },
  // 2026-12-07: portal names checked for SC, VA, GA and TX; each confirmed by its portal page title.
  { tenant: "hiltonheadislandsc", source: "sc_hilton_head_bonfire", stateName: "South Carolina", place: "Hilton Head Island", buyer: "Town of Hilton Head Island, South Carolina", idPrefix: "hiltonheadislandscbonfire", location: "Hilton Head Island, SC" },
  { tenant: "oconeesc", source: "sc_oconee_county_bonfire", stateName: "South Carolina", place: "Oconee County", buyer: "Oconee County, South Carolina", idPrefix: "oconeescbonfire", location: "Oconee County, SC" },
  { tenant: "henricova", source: "va_henrico_county_bonfire", stateName: "Virginia", place: "Henrico County", buyer: "Henrico County, Virginia", idPrefix: "henricovabonfire", location: "Henrico County, VA" },
  { tenant: "cityofsouthfultonga", source: "ga_south_fulton_bonfire", stateName: "Georgia", place: "South Fulton", buyer: "City of South Fulton, Georgia", idPrefix: "southfultongabonfire", location: "South Fulton, GA" },
  { tenant: "co-newton-ga", source: "ga_newton_county_bonfire", stateName: "Georgia", place: "Newton County", buyer: "Newton County, Georgia", idPrefix: "newtoncountygabonfire", location: "Newton County, GA" },
  { tenant: "rockdaleschools", source: "ga_rockdale_schools_bonfire", stateName: "Georgia", place: "Rockdale County School District", buyer: "Rockdale County School District", idPrefix: "rockdaleschoolsbonfire", location: "Rockdale County, GA" },
  { tenant: "cherokeek12", source: "ga_cherokee_schools_bonfire", stateName: "Georgia", place: "Cherokee County School District", buyer: "Cherokee County School District", idPrefix: "cherokeek12bonfire", location: "Cherokee County, GA" },
  { tenant: "henryk12", source: "ga_henry_schools_bonfire", stateName: "Georgia", place: "Henry County Schools", buyer: "Henry County Schools", idPrefix: "henryk12bonfire", location: "Henry County, GA" },
  { tenant: "hallco", source: "ga_hall_schools_bonfire", stateName: "Georgia", place: "Hall County Schools", buyer: "Hall County Schools", idPrefix: "hallcobonfire", location: "Hall County, GA" },
  { tenant: "pflugervilletx", source: "tx_pflugerville_bonfire", stateName: "Texas", place: "Pflugerville", buyer: "City of Pflugerville, Texas", idPrefix: "pflugervilletxbonfire", location: "Pflugerville, TX" },
  { tenant: "burlesontx", source: "tx_burleson_bonfire", stateName: "Texas", place: "Burleson", buyer: "City of Burleson, Texas", idPrefix: "burlesontxbonfire", location: "Burleson, TX" },
  { tenant: "brazoriacounty", source: "tx_brazoria_county_bonfire", stateName: "Texas", place: "Brazoria County", buyer: "Brazoria County, Texas", idPrefix: "brazoriacountybonfire", location: "Brazoria County, TX" },
  { tenant: "kaufmanisd", source: "tx_kaufman_isd_bonfire", stateName: "Texas", place: "Kaufman ISD", buyer: "Kaufman Independent School District", idPrefix: "kaufmanisdbonfire", location: "Kaufman, TX" },
  { tenant: "rockwallisd", source: "tx_rockwall_isd_bonfire", stateName: "Texas", place: "Rockwall ISD", buyer: "Rockwall Independent School District", idPrefix: "rockwallisdbonfire", location: "Rockwall, TX" },
  { tenant: "co-potter-tx", source: "tx_potter_county_bonfire", stateName: "Texas", place: "Potter County", buyer: "Potter County, Texas", idPrefix: "pottercountytxbonfire", location: "Potter County, TX" },
];

export const COUNTY_BONFIRE_CONFIGS: readonly BonfireConfig[] = BOARDS.map(boardConfig);

export function countyBonfireConfig(source: string): BonfireConfig {
  const cfg = COUNTY_BONFIRE_CONFIGS.find((c) => c.source === source);
  if (!cfg) throw new Error(`unknown county Bonfire source ${source}`);
  return cfg;
}

export function parseCountyBonfire(source: string, payload: BonfirePayload, now = Date.now()) {
  return parseBonfire(countyBonfireConfig(source), payload, now);
}

/** One scheduled entry per board, so each source fails and reports on its own. */
export const COUNTY_BONFIRE_SOURCES: readonly { name: string; fetchFn: (now?: number) => Promise<FetchResult> }[] =
  COUNTY_BONFIRE_CONFIGS.map((cfg) => ({
    name: cfg.source,
    fetchFn: (now: number = Date.now()) => fetchBonfireBids(cfg, now),
  }));
