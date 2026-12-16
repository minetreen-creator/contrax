/**
 * PR-1 RESTRUCTURE — source-provenance class map pins.
 *
 * Owner-APPROVED source-to-jurisdiction policy (plan rev 315; sign-off table
 * `shared/source-jurisdiction-signoff-table-2026-09-23.md`). DETERMINISTIC and
 * network-free by construction: every input is a literal or a registry constant
 * imported from the repo. No DATABASE_URL.
 *
 * What it proves:
 *   1. the class map covers EVERY registry label (the 73 collectors + the label
 *      the national pass emits + the 5 legacy/internal labels = 79) and the
 *      derived federal set is the policy's 66;
 *   2. each owner ruling maps to exactly one class (va_evirginia FEDERAL with a
 *      VA scope flag, pennbid STATE(PA), the 51 doors FEDERAL, cities FEDERAL,
 *      chicago/sf/austin LOCAL + award, nys_socrata retired, INTERNAL no badge);
 *   3. the certification rule-3 defect is FIXED and MEASURED: the pre-PR-1
 *      predicate put a NULL federal set-aside into the Small-Business pool; the
 *      class-driven predicate does not (and a genuine state/local NULL still
 *      does, which is the rule's purpose);
 *   4. the award-exclusion predicate + SQL fragment used by the opportunity
 *      surfaces agree with AWARD_TYPE_SOURCES.
 */
import { describe, expect, test } from "bun:test";
import {
  AWARD_EXCLUSION_SQL,
  AWARD_TYPE_SOURCES,
  FEDERAL_LABELS,
  FEDERAL_TRADE_LABELS,
  INTERNAL_SOURCE_LABELS,
  LOCAL_LABELS,
  RETIRED_SOURCES,
  SOURCE_CLASSES,
  STATE_LABELS,
  isAwardTypeSource,
  isRetiredSource,
  resolveSourceClass,
  sourceBadgeLabel,
  sourceBadgeTone,
} from "~/lib/source-class";
import {
  FEDERAL_SOURCE_LABELS,
  NON_STATE_LOCAL_SOURCES,
  certMatches,
  isStateLocalSource,
} from "~/lib/cert-matching";
import { SAM_TRADE_FILTERS } from "~/jobs/sources/sam-gov-trades";
import { CITY_SOURCES } from "~/lib/city-procurement";
import { TAIL_SOURCES } from "~/jobs/runner";
import { US_STATES } from "~/lib/states";

const DOORS = US_STATES.map((c) => c.toLowerCase());

/** The PRE-PR-1 deny-list: only these 13 labels were kept out of the SB pool. */
const PRE_PR1_FEDERAL = new Set<string>([
  "sam_gov",
  "sam_gov_regional",
  ...SAM_TRADE_FILTERS.map((f) => f.name),
]);
/** The rule-3 predicate exactly as it stood before this PR. */
const prePr1IsStateLocal = (sources: string[]) =>
  sources.some((s) => !PRE_PR1_FEDERAL.has(String(s).toLowerCase().trim()));

describe("SOURCE_CLASSES — the approved class map (policy R8)", () => {
  test("132 entries: original 79 plus the NC, Maryland, Virginia eVA, Texas ESBD, Florida MFMP, California eProcure, Pennsylvania eMarketplace, Colorado VSS, Ohio DOT, NYS Contract Reporter, Michigan SIGMA, six Periscope, Georgia GPR, West Virginia wvOASIS, Kentucky VSS, Alabama DOT lettings, Alaska DOT&PF lettings, Delaware directory, SC Business Opportunities, Iowa Bid Opportunities, Louisiana LaPAC, Indiana IDOA, Montana eMACS, Vermont Business Registry, Tennessee CPO, Nebraska SPB, Missouri MOVERS, Connecticut CTsource, Arizona APP, Washington WEBS, Utah U3P, Mississippi DFA, three Minnesota (MnDOT, eAdvert, Admin QuestCDN), Oklahoma OMES, Kansas, New Mexico eProNM, Idaho (IPRO, ITD), Wisconsin VendorNet, the two Texas Bonfire tenants (TxDOT, UT Tyler) the four Texas university JAGGAER tenants (UH, TAMU, Texas Tech, UTSA) and Rhode Island (OSP, external board) classifications, the four Virginia locality CivicEngage boards and the two Virginia locality Bonfire portals (Fairfax County, City of Alexandria)", () => {
    // 152 (merge base) + 4 from main (#663/#664: Boston, Mobile AL, DC PASS,
    // Montgomery County MD) + 1 from #666 (sd_dot) + 1 from #667 (sd_bidnet) + 1
    // from this branch (nh_bidnet) = 159.
    // + 2 USPS mail-route trade passes (owner 2026-10-16).
    // Count measured from the real merged module (rebase of #669 onto main @ #718).
    // + Botetourt County and three Virginia university portals (2026-10-17).
    // + BidNet Direct's California Purchasing Group (ca_bidnet) — the fourth
    //   config of the shared BidNet engine, 2026-10-21 (175 → 176).
    // + BidNet Direct's Empire State Purchasing Group (ny_bidnet) — the fifth
    //   config of the shared BidNet engine, 2026-10-22 (176 → 177).
    // + BidNet Direct's Florida Purchasing Group (fl_bidnet), 2026-10-22 (177 → 178).
    // + BidNet Direct's North Carolina Purchasing Group (nc_bidnet), 2026-10-22 (178 → 179).
    // + BidNet Direct's Texas, Ohio and Pennsylvania Purchasing Groups
    //   (tx_bidnet, oh_bidnet, pa_bidnet), 2026-10-22 (179 → 182).
    // + the 38 remaining BidNet Direct purchasing groups (<st>_bidnet), 2026-10-22 (182 → 220).
    // + the five Virginia IT SAM.gov passes (sam_naics_*_va), 2026-10-23 (220 → 225).
    // + Broward County's BPRO Bonfire board (fl_broward_bonfire), 2026-10-27 (225 → 226).
    // + ten county/city Bonfire boards (county-bonfire-boards.ts), 2026-10-27 (226 → 236).
    // + eighteen county/city CivicEngage boards (county-civicengage-boards.ts), 2026-10-27 (236 → 254).
    // + twelve Arizona Bonfire and CivicEngage boards, 2026-10-27 (254 → 266).
    // + eleven Missouri Bonfire and CivicEngage boards, 2026-10-27 (266 → 277).
    // + eight Indiana CivicEngage boards, 2026-10-27 (277 → 285).
    // + fourteen New Jersey CivicEngage boards, 2026-10-28 (285 → 299).
    // + Port Authority of NY & NJ Bonfire board, 2026-10-28 (299 → 300).
    // + Puerto Rico ASG portal, 2026-10-28 (300 → 301).
    // + Miami-Dade County construction solicitations, 2026-10-29 (301 → 302).
    // + Tempe Bonfire, Mesa Engineering and Maricopa County BidNet, 2026-10-29 (302 → 305).
    // + 22 Bonfire and 11 CivicEngage county/city boards, 2026-10-30 (305 → 338).
    // + 7 Bonfire and 27 CivicEngage NC, GA and WV boards, 2026-10-30 (338 → 372).
    // + 16 Tennessee CivicEngage boards, 2026-10-30 (372 → 388).
    // + 11 Bonfire and 8 CivicEngage Florida boards, 2026-10-30 (388 → 407).
    // + 2 Bonfire and 4 CivicEngage Indiana boards, 2026-10-30 (407 → 413).
    // + 41 Bonfire and 83 CivicEngage Texas boards, 2026-11-03 (413 → 537).
    // + City of San Antonio, 2026-11-03 (537 → 538).
    // + City of Houston (Beacon), 2026-11-03 (538 → 539).
    // + City of Columbia, SC (IonWave), 2026-11-08 (1090 → 1091).
    // + City of Toledo (PlanetBids), 2026-11-08 (1091 → 1092).
    // + 6 more PlanetBids agencies (San Diego city/airport/port, Valley Water, SacRT, Metroparks Toledo), 2026-11-08 (1092 → 1098).
    // + 3 Texas city IonWave boards (Plano, Irving, Georgetown), 2026-11-09 (1110 → 1113).
    // + City of New Braunfels on Beacon, 2026-11-10 (1113 → 1114).
    // + 185 county and city CivicEngage boards from the 2026-11-13 scan and Maine VSS (1114 → 1300).
    // + five school-district Bonfire portals, 2026-11-13 (1300 → 1358).
    // + nine Florida Bonfire portals, 2026-11-14 (1358 → 1367).
    // + three Florida IonWave boards, 2026-11-14 (1367 → 1370).
    // + Palm Beach County Schools (BidNet) and Pasco County Schools (IonWave), 2026-11-14 (1370 → 1372).
    // + City of West Palm Beach, 2026-11-14 (1372 → 1373).
    // + Palm Bay, Sebastian (Bonfire), Pompano Beach (IonWave), 2026-11-14 (1373 → 1376).
    // + Long Beach Transit, NCTD, Port of Long Beach, Burbank airport (PlanetBids), 2026-11-15 (1376 → 1380).
    // + VendorLink: the shared Florida board and three agency-run copies, 2026-11-16 (1380 → 1384).
    // + agency_direct: solicitations a government posts with Contrax itself, 2026-12-02 (1429 → 1430).
    // + oh_cleveland: City of Cleveland invitations to bid, 2026-12-03 (1430 → 1431).
    // + va_loudoun_plan_holders: Loudoun County plan holders lists, 2026-12-09 (1489 → 1490).
    // + va_henrico: Henrico County's own bid page, 2026-12-10 (1490 → 1491).
    // + md_baltimore: the City of Baltimore's own bid page, 2026-12-13 (1491 → 1492).
    // + hi_hands: Hawaii's public notices list (HANDS), 2026-12-16 (1492 → 1493).
    // + 78 smaller city and town bid boards, 2026-12-16 (1493 → 1571).
    expect(Object.keys(SOURCE_CLASSES).length).toBe(1570); // al_shelby_county removed 2026-12-16
  });

  test("every registry label is classified (no collector is unclassified)", () => {
    const registry = [
      ...DOORS,
      "sam_gov",
      "cities",
      "pennbid",
      "va_evirginia",
      ...SAM_TRADE_FILTERS.map((f) => f.name),
      ...TAIL_SOURCES.map((s) => s.name),
    ];
    for (const label of registry) {
      expect(`${label}=${label in SOURCE_CLASSES}`).toBe(`${label}=true`);
    }
    // sam_gov_regional has no registry entry of its own — the trap this map must
    // not fall into (sam_gov's fetchFn emits it).
    expect("sam_gov_regional" in SOURCE_CLASSES).toBe(true);
    // the 73 collectors: the tail registry (7) already includes the retired
    // nys_socrata label, which PR-1 removed from TAIL_SOURCES, so the live
    // registry is 72 collectors = 73 labels minus the retired one. va_eva
    // (Virginia's eVA portal), tx_esbd (Texas ESBD), fl_mfmp (Florida MFMP) and
    // ca_eprocure (California Cal eProcure), pa_dgs_emarketplace
    // (Pennsylvania eMarketplace), co_vss (Colorado VSS), oh_odot (Ohio DOT
    // lettings), ny_nyscr (NYS Contract Reporter) and mi_sigma (Michigan SIGMA)
    // were added as tail sources, then the six Periscope marketplaces (MA, NJ,
    // IL, OR, NV, AR), ga_gpr (Georgia Procurement Registry), wv_oasis
    // (West Virginia wvOASIS), ky_vss (Kentucky VSS), al_aldot (Alabama DOT lettings)
    // de_mmp (Delaware Bid Solicitation Directory), sc_scbo (SC Business Opportunities)
    // ia_das (Iowa Bid Opportunities), la_lapac (Louisiana LaPAC), in_idoa (Indiana IDOA)
    // mt_emacs (Montana eMACS), vt_vbr (Vermont Business Registry), tn_cpo (Tennessee CPO)
    // ne_das (Nebraska State Purchasing Bureau), mo_movers (Missouri MOVERS),
    // ct_webprocure (Connecticut CTsource), az_app (Arizona Procurement Portal)
    // wa_webs (Washington WEBS), ut_bonfire (Utah U3P / Bonfire), ms_dfa (Mississippi DFA)
    // mn_mndot, mn_connex, mn_questcdn (Minnesota) ok_omes (Oklahoma), ks_sok (Kansas), nm_epronm (New Mexico), id_ipro and id_itd (Idaho), wi_vendornet (Wisconsin
    // VendorNet — the first browser-rendered source in the registry) and
    // tx_txdot_bonfire + tx_uttyler_bonfire (Texas Bonfire tenants, batch 3a) and the
    // four Texas university JAGGAER tenants (batch 3b), ri_osp and ri_external (Rhode Island),
    // the four Virginia locality CivicEngage boards and the two Virginia locality Bonfire
    // portals (Fairfax County, City of Alexandria) — 2026-10-08, and ak_dotpf
    // (Alaska DOT&PF construction bid calendar) — 2026-10-08.
    // + the three Chicago-area Bonfire portals (Cook County, CPS, Cook County Health) — 2026-10-09.
    // + the City of Chicago DPS weekly Bid Opportunity List — 2026-10-09.
    // + the Sacramento Public Library Bonfire portal — 2026-10-09.
    // + Mobile, AL public bid board (main #664); North Carolina eVP (live, replacing the 2026-09-30 snapshot) — 2026-10-11.
    // + District of Columbia OCP PASS solicitations (DC Open Data) — 2026-10-11.
    // + Montgomery County, MD open-data solicitations — 2026-10-11.
    // + SDDOT highway bid lettings (South Dakota's only registered bid source;
    //   the state's ServiceNow procurement portal publishes no dated records) — 2026-10-12.
    // + BidNet Direct's South Dakota Purchasing Group (sd_bidnet) — the state's
    //   GENERAL-procurement surface, a third-party aggregator, 2026-10-12.
    // + BidNet Direct's New Hampshire Purchasing Group (nh_bidnet) — NH's only
    //   readable bid surface (every nh.gov host answers 403 to ingestion), a
    //   third-party aggregator, 2026-10-12.
    // 76 (merge base) + 5 from main (#663/#664) + 1 from #666 (sd_dot) + 1 from #667
    // (sd_bidnet) + 1 from this branch (nh_bidnet) = 84.
    // + Gastonia, NC (City page) and Gaston County (CivicEngage board) — 2026-10-12.
    // + City of Dallas Bonfire portal — 2026-10-12.
    // + Worthington OH current municipal RFP page — 2026-10-12.
    // Count measured from the real merged module (rebase of #669 onto main @ #718).
    // + Botetourt County and three Virginia university portals (2026-10-17).
    // + BidNet Direct's California Purchasing Group (ca_bidnet) — the fourth
    //   config of the shared BidNet engine, 2026-10-21 (98 → 99).
    // + BidNet Direct's Empire State Purchasing Group (ny_bidnet) — the fifth
    //   config of the shared BidNet engine, 2026-10-22 (99 → 100).
    // + BidNet Direct's Florida Purchasing Group (fl_bidnet), 2026-10-22 (100 → 101).
    // + BidNet Direct's North Carolina Purchasing Group (nc_bidnet), 2026-10-22 (101 → 102).
    // + BidNet Direct's Texas, Ohio and Pennsylvania Purchasing Groups
    //   (tx_bidnet, oh_bidnet, pa_bidnet), 2026-10-22 (102 → 105).
    // + the 38 remaining BidNet Direct purchasing groups (<st>_bidnet), 2026-10-22 (105 → 143).
    // + Broward County's BPRO Bonfire board (fl_broward_bonfire), 2026-10-27 (143 → 144).
    // + ten county/city Bonfire boards (county-bonfire-boards.ts), 2026-10-27 (144 → 154).
    // + eighteen county/city CivicEngage boards (county-civicengage-boards.ts), 2026-10-27 (154 → 172).
    // + twelve Arizona Bonfire and CivicEngage boards, 2026-10-27 (172 → 184).
    // + eleven Missouri Bonfire and CivicEngage boards, 2026-10-27 (184 → 195).
    // + eight Indiana CivicEngage boards, 2026-10-27 (195 → 203).
    // + fourteen New Jersey CivicEngage boards, 2026-10-28 (203 → 217).
    // + Port Authority of NY & NJ Bonfire board, 2026-10-28 (217 → 218).
    // + Puerto Rico ASG portal, 2026-10-28 (218 → 219).
    // + Miami-Dade County construction solicitations, 2026-10-29 (219 → 220).
    // + Tempe Bonfire, Mesa Engineering and Maricopa County BidNet, 2026-10-29 (220 → 223).
    // + 22 Bonfire and 11 CivicEngage county/city boards, 2026-10-30 (223 → 256).
    // + 7 Bonfire and 27 CivicEngage NC, GA and WV boards, 2026-10-30 (256 → 290).
    // + 16 Tennessee CivicEngage boards, 2026-10-30 (290 → 306).
    // + 11 Bonfire and 8 CivicEngage Florida boards, 2026-10-30 (306 → 325).
    // + 2 Bonfire and 4 CivicEngage Indiana boards, 2026-10-30 (325 → 331).
    // + 41 Bonfire and 83 CivicEngage Texas boards, 2026-11-03 (331 → 455).
    // + City of San Antonio, 2026-11-03 (455 → 456).
    // + City of Houston (Beacon), 2026-11-03 (456 → 457); − tn_cpo and
    // il_chicago_dps, retired 2026-11-03 (their sites refuse the sync) → 455.
    // + City of Columbia, SC (IonWave), 2026-11-08 (1006 → 1007).
    // + City of Toledo (PlanetBids), 2026-11-08 (1007 → 1008).
    // + 6 more PlanetBids agencies, 2026-11-08 (1008 → 1014).
    // + 3 Texas city IonWave boards (Plano, Irving, Georgetown), 2026-11-09 (1026 → 1029).
    // + City of New Braunfels on Beacon, 2026-11-10 (1029 → 1030).
    // + 185 county and city CivicEngage boards from the 2026-11-13 scan and Maine VSS (1030 → 1216).
    // + five school-district Bonfire portals, 2026-11-13 (1216 → 1274).
    // + nine Florida Bonfire portals, 2026-11-14 (1274 → 1283).
    // + three Florida IonWave boards, 2026-11-14 (1283 → 1286).
    // + Palm Beach County Schools (BidNet) and Pasco County Schools (IonWave), 2026-11-14 (1286 → 1288).
    // + City of West Palm Beach, 2026-11-14 (1288 → 1289).
    // + Palm Bay, Sebastian (Bonfire), Pompano Beach (IonWave), 2026-11-14 (1289 → 1292).
    // + Long Beach Transit, NCTD, Port of Long Beach, Burbank airport (PlanetBids), 2026-11-15 (1292 → 1296).
    // + VendorLink: the shared Florida board and three agency-run copies, 2026-11-16 (1296 → 1300).
    // + City of Cleveland invitations to bid, 2026-12-03 (1343 → 1344).
    // + Loudoun County plan holders lists, 2026-12-09 (1402 → 1403).
    // + Henrico County, 2026-12-10 (1403 → 1404).
    // + City of Baltimore, 2026-12-13 (1404 → 1405).
    // + Hawaii's public notices list (HANDS), 2026-12-16 (1405 → 1406).
    // + 78 smaller city and town bid boards, 2026-12-16 (1406 → 1484).
    expect(TAIL_SOURCES.length).toBe(1483); // al_shelby_county removed 2026-12-16
  });

  test("every city registry entry the product fetches is LOCAL with a city name", () => {
    for (const city of CITY_SOURCES) {
      expect(`${city.name}=${resolveSourceClass(city.name)}`).toBe(`${city.name}=local`);
      expect(SOURCE_CLASSES[city.name]!.city!.length).toBeGreaterThan(0);
    }
  });

  test("the 51 state-name doors are FEDERAL with search-scope metadata (R2)", () => {
    expect(DOORS.length).toBe(51);
    for (const door of DOORS) {
      const rec = SOURCE_CLASSES[door]!;
      expect(`${door}=${rec.class}`).toBe(`${door}=federal`);
      expect(rec.searchScope).toBe("state-name-keyword");
      expect(String(rec.scopeState)).toBe(door.toUpperCase());
    }
  });

  test("the 11 trade passes are FEDERAL and the literals match SAM_TRADE_FILTERS", () => {
    expect([...FEDERAL_TRADE_LABELS].sort()).toEqual(
      SAM_TRADE_FILTERS.map((f) => f.name).sort(),
    );
    for (const f of SAM_TRADE_FILTERS) {
      expect(`${f.name}=${resolveSourceClass(f.name)}`).toBe(`${f.name}=federal`);
    }
  });

  test("the derived federal set is the policy's 66 labels", () => {
    // 66 + the two USPS mail-route trade passes (owner 2026-10-16) + the five
    // Virginia IT passes (owner 2026-10-23).
    expect(FEDERAL_LABELS.size).toBe(76);
    // cert-matching derives FEDERAL_SOURCE_LABELS from FEDERAL_TRADE + FEDERAL
    expect(FEDERAL_SOURCE_LABELS.size).toBe(76);
    for (const label of FEDERAL_LABELS) expect(FEDERAL_SOURCE_LABELS.has(label)).toBe(true);
    // …and the 53 SAM-derived "state" collectors are inside it (owner ruling f)
    for (const label of [...DOORS, "cities", "va_evirginia"]) {
      expect(`${label}=${FEDERAL_SOURCE_LABELS.has(label)}`).toBe(`${label}=true`);
    }
  });
});

describe("the owner's per-item rulings (exceptions a–e)", () => {
  test("va_evirginia is FEDERAL with a VA search-origin scope, never state/local", () => {
    const rec = SOURCE_CLASSES["va_evirginia"]!;
    expect(rec.class).toBe("federal");
    expect(rec.searchScope).toBe("state-pop");
    expect(rec.scopeState).toBe("VA");
    expect(sourceBadgeLabel("va_evirginia")).toBe("Federal");
    expect(isStateLocalSource(["va_evirginia"])).toBe(false);
  });

  test("pennbid is STATE (PA), badged as a state — not a city", () => {
    expect(resolveSourceClass("pennbid")).toBe("state");
    expect(SOURCE_CLASSES["pennbid"]!.scopeState).toBe("PA");
    expect(sourceBadgeLabel("pennbid")).toBe("State (PA)");
    expect(sourceBadgeTone("pennbid")).toBe("state");
    expect(isStateLocalSource(["pennbid"])).toBe(true);
  });

  test("the cities keyword pass is FEDERAL despite its name (R3/C1)", () => {
    expect(resolveSourceClass("cities")).toBe("federal");
    expect(SOURCE_CLASSES["cities"]!.searchScope).toBe("city-keyword");
  });

  test("chicago/sf/austin are LOCAL + award (ruling d); nyc/la are LOCAL + opportunity", () => {
    expect([...AWARD_TYPE_SOURCES].sort()).toEqual([
      "austin_open_data",
      "chicago_open_data",
      "md_emma_awards",
      "sf_open_data",
    ]);
    for (const s of ["austin_open_data", "chicago_open_data", "sf_open_data"]) {
      expect(`${s}=${resolveSourceClass(s)}`).toBe(`${s}=local`);
      expect(SOURCE_CLASSES[s]!.recordType).toBe("award");
      expect(isAwardTypeSource(s)).toBe(true);
    }
    for (const s of ["nyc_open_data", "la_open_data"]) {
      expect(SOURCE_CLASSES[s]!.recordType).toBe("opportunity");
      expect(isAwardTypeSource(s)).toBe(false);
    }
    expect(isAwardTypeSource("oh_dayton")).toBe(false);
    expect(SOURCE_CLASSES["oh_dayton"]!.recordType).toBe("opportunity");
  });

  test("nys_socrata is RETIRED (ruling c) — class retained, never displayed as merely empty", () => {
    expect(isRetiredSource("nys_socrata")).toBe(true);
    expect(SOURCE_CLASSES["nys_socrata"]!.class).toBe("state");
    // + tn_cpo and il_chicago_dps (2026-11-03: their sites answer 403 to the sync).
    expect([...RETIRED_SOURCES].sort()).toEqual(["il_chicago_dps", "nyc_socrata", "nys_socrata", "tn_cpo"]);
  });

  test("the doors keep their 2-letter names — the class is recorded separately (ruling e)", () => {
    expect(SOURCE_CLASSES["oh"]!.class).toBe("federal");
    expect(SOURCE_CLASSES["oh"]!.city).toBe(undefined);
    expect(SOURCE_CLASSES["oh_dayton"]!.city).toBe("Dayton");
  });
});

describe("INTERNAL labels and unclassified labels (R6 / C7)", () => {
  test("md_dc, the demo/seed/fixture feeds and the dead NYC export are INTERNAL", () => {
    for (const label of ["md_dc", "contrax-demo", "seed", "fixture_test", "nyc_socrata"]) {
      expect(`${label}=${resolveSourceClass(label)}`).toBe(`${label}=internal`);
      expect(sourceBadgeLabel(label)).toBe(""); // ruling 1: no badge at all
      expect(sourceBadgeTone(label)).toBe("internal");
      expect(isStateLocalSource([label])).toBe(false);
    }
    expect(INTERNAL_SOURCE_LABELS.has("md_dc")).toBe(true);
    expect(LOCAL_LABELS.has("md_dc")).toBe(false);
    expect(STATE_LABELS.has("md_dc")).toBe(false);
  });

  test("an UNCLASSIFIED label is INTERNAL, never state/local by default (C7)", () => {
    expect(resolveSourceClass("some_future_portal")).toBe("internal");
    expect(sourceBadgeLabel("some_future_portal")).toBe("");
    expect(isStateLocalSource(["some_future_portal"])).toBe(false);
    expect(isStateLocalSource([""])).toBe(false);
    expect(isStateLocalSource(["  PA  "])).toBe(false);
    expect(sourceBadgeLabel("  SAM_GOV  ")).toBe("Federal"); // btrim + lowercase
    expect(SOURCE_CLASSES["MD_DC".toLowerCase()]!.class).toBe("internal");
  });

  test("the SQL award exclusion matches AWARD_TYPE_SOURCES", () => {
    expect(AWARD_EXCLUSION_SQL).toContain("NOT IN");
    for (const s of AWARD_TYPE_SOURCES) expect(AWARD_EXCLUSION_SQL).toContain(`'${s}'`);
    expect(AWARD_EXCLUSION_SQL).not.toContain("nyc_open_data");
  });
});

describe("the certificate rule-3 defect — BEFORE and AFTER (owner ruling f)", () => {
  test("BEFORE: a NULL set-aside from a SAM-derived label entered the SMB pool", () => {
    // The pre-PR-1 deny-list held only 13 labels, so every one of the 53
    // SAM-derived labels below was read as a pursuable state/local posting.
    for (const label of ["oh", "al", "wy", "cities", "va_evirginia", "md_dc"]) {
      expect(`${label}=${prePr1IsStateLocal([label])}`).toBe(`${label}=true`);
    }
  });

  test("AFTER: a federal NULL set-aside is never a state/local opportunity", () => {
    for (const label of ["sam_gov", "sam_gov_regional", "oh", "al", "wy", "cities", "va_evirginia"]) {
      expect(`${label}=${certMatches(null, [label], "sb")}`).toBe(`${label}=null`);
    }
    // …including the 11 trade passes and the retired federal-sync label
    for (const f of SAM_TRADE_FILTERS) {
      expect(`${f.name}=${certMatches(null, [f.name], "sb")}`).toBe(`${f.name}=null`);
    }
    expect(certMatches(null, ["md_dc"], "sb")).toBe(null);
  });

  test("AFTER: a genuine state/local NULL set-aside is still pursuable (rule 3 kept)", () => {
    expect(certMatches(null, ["pennbid"], "sb")).toBe("include");
    expect(certMatches(null, ["oh_dayton"], "sb")).toBe("include");
    expect(certMatches(null, ["chicago_open_data"], "sb")).toBe("include");
    expect(certMatches(null, ["nyc_open_data"], "sb")).toBe("include");
    expect(certMatches(null, [], "sb")).toBe(null);
  });

  test("the sb SQL window still excludes every known non-state-local label", () => {
    // SUPERSET contract: the window's deny-list must cover the 66 federal + the
    // 5 internal labels, so the JS rule (authoritative) never sees a federal
    // NULL row it would have to drop one by one.
    // 68 federal (incl. the two USPS mail-route passes, 2026-10-16) + 5 internal
    // + the five Virginia IT passes (2026-10-23).
    expect(NON_STATE_LOCAL_SOURCES.size).toBe(81);
    for (const label of FEDERAL_SOURCE_LABELS) expect(NON_STATE_LOCAL_SOURCES.has(label)).toBe(true);
    for (const label of INTERNAL_SOURCE_LABELS) expect(NON_STATE_LOCAL_SOURCES.has(label)).toBe(true);
    expect(NON_STATE_LOCAL_SOURCES.has("pennbid")).toBe(false);
    expect(NON_STATE_LOCAL_SOURCES.has("oh_dayton")).toBe(false);
  });

  test("the badge is class-driven for every corpus label shape", () => {
    expect(sourceBadgeLabel("sam_gov")).toBe("Federal");
    expect(sourceBadgeLabel("sam_naics_561720")).toBe("Federal");
    expect(sourceBadgeLabel("nyc_open_data")).toBe("New York City");
    expect(sourceBadgeLabel("chicago_open_data")).toBe("Chicago");
    expect(sourceBadgeLabel("la_open_data")).toBe("Los Angeles");
    expect(sourceBadgeLabel("sf_open_data")).toBe("San Francisco");
    expect(sourceBadgeLabel("austin_open_data")).toBe("Austin");
    expect(sourceBadgeLabel("oh_dayton")).toBe("Dayton");
    expect(sourceBadgeLabel(null)).toBe("");
    expect(sourceBadgeLabel(undefined)).toBe("");
  });
});

 test("NC and Maryland public imports retain state provenance and separate awards", () => {
 for (const [source,state] of [["hi_hands","HI"],["ri_osp","RI"],["ri_external","RI"],["az_app","AZ"],["wa_webs","WA"],["ut_bonfire","UT"],["ms_dfa","MS"],["mn_mndot","MN"],["mn_connex","MN"],["mn_questcdn","MN"],["ok_omes","OK"],["ks_sok","KS"],["nm_epronm","NM"],["id_ipro","ID"],["id_itd","ID"],["nc_evp","NC"],["md_emma","MD"],["md_emma_awards","MD"],["va_eva","VA"],["tx_esbd","TX"],["fl_mfmp","FL"],["ca_eprocure","CA"],["pa_dgs_emarketplace","PA"],["co_vss","CO"],["oh_odot","OH"],["ny_nyscr","NY"],["mi_sigma","MI"],["ma_commbuys","MA"],["nj_njstart","NJ"],["il_bidbuy","IL"],["or_oregonbuys","OR"],["nv_nevadaepro","NV"],["ar_arbuy","AR"],["ga_gpr","GA"],["wv_oasis","WV"],["ky_vss","KY"],["al_aldot","AL"],["ak_dotpf","AK"],["dc_pass","DC"],["de_mmp","DE"],["sc_scbo","SC"],["ia_das","IA"],["la_lapac","LA"],["in_idoa","IN"],["mt_emacs","MT"],["vt_vbr","VT"],["tn_cpo","TN"],["ne_das","NE"]]) {
 expect(resolveSourceClass(source)).toBe("state");
 expect(SOURCE_CLASSES[source]!.scopeState).toBe(state);
 }
 expect(isAwardTypeSource("md_emma")).toBe(false);
 expect(isAwardTypeSource("md_emma_awards")).toBe(true);
 expect(SOURCE_CLASSES["md_emma_awards"]!.recordType).toBe("award");
 });

 test("Boston public board retains local Massachusetts provenance", () => {
   expect(resolveSourceClass("ma_boston")).toBe("local");
   expect(SOURCE_CLASSES["ma_boston"]!.scopeState).toBe("MA");
   expect(sourceBadgeLabel("ma_boston")).toBe("Boston");
   expect(isAwardTypeSource("ma_boston")).toBe(false);
 });

 test("Mobile public board retains local Alabama provenance", () => {
 expect(resolveSourceClass("al_mobile")).toBe("local");
 expect(SOURCE_CLASSES["al_mobile"]!.scopeState).toBe("AL");
 expect(sourceBadgeLabel("al_mobile")).toBe("Mobile");
 expect(isAwardTypeSource("al_mobile")).toBe(false);
 });
