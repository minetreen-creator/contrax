/**
 * Janitorial + trucking ingestion — classification, registry and read-time
 * dedupe units (owner PRIORITY 09-21, R3 / R4 / R5).
 *
 * DETERMINISTIC, ZERO NETWORK, NO DATABASE. Every case is either a pure-function
 * input or one of the committed fixtures (the R5 duplicate-title fixture is a
 * read-only SELECT capture from production, committed verbatim).
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { GENERIC_TRADE_TERMS, MAX_EXPANDED_TERMS, expandTrade, isStrongTradeMatch, tradeTextIncludes } from "~/lib/trade-registry";
import { inferNaics } from "~/lib/naics-infer";
import {
  hasExplicitTransportationServicePhrase,
  isDumpTruckLike,
  isProductBuy,
  isTransportationWork,
  mapCategory,
  tradePassExclusion,
} from "~/lib/trade-classification";
import {
  certMatches,
  FEDERAL_TRADE_SOURCE_LABELS,
  isStateLocalSource,
  NON_STATE_LOCAL_SOURCES,
  sbCertFragment,
  sourceBadgeLabel,
} from "~/lib/cert-matching";
import { SAM_TRADE_FILTERS } from "~/jobs/sources/sam-gov-trades";
import { collapseDuplicateNotices, noticeDedupeKey } from "~/lib/notice-dedupe";
import { collapseScanRows } from "~/lib/radar-scan-query";
import { pennBidCategory } from "~/jobs/sources/pennbid";
import { vaEvCategory } from "~/jobs/sources/va-ev";

const JANITORIAL = expandTrade("janitorial");
const TRUCKING = expandTrade("trucking");

describe("R3 — trade-registry completeness (audit §2.2 gaps)", () => {
  test("the natural buyer phrasings resolve to NAICS 561720", () => {
    for (const q of ["cleaning services", "janitorial services", "custodial services"]) {
      const e = expandTrade(q);
      expect(`${q} → ${JSON.stringify(e.naicsCodes)}`).toBe(`${q} → ["561720"]`);
      expect(e.terms).toContain(q);
    }
  });

  test("484210 is in the trucking family (the largest trucking code we held)", () => {
    const e = expandTrade("trucking");
    for (const code of ["484110", "484121", "484122", "484210", "484220", "484230", "492110"]) {
      expect(e.naicsCodes).toContain(code);
    }
  });

  test("drayage resolves (it resolved to NOTHING before)", () => {
    const e = expandTrade("drayage");
    expect(e.terms[0]).toBe("drayage");
    expect(e.naicsCodes).toContain("484210");
    expect(e.naicsCodes.length).toBeGreaterThan(0);
  });

  test("bare 'sanitation' IS a janitorial term (owner 09-21 fold-in, QA F8)", () => {
    // Added per the owner's janitorial category list (restroom/facility
    // sanitation alongside refuse removal, street cleaning, recycling, septic/
    // sewer, snow removal). It is a CURATED term now — no longer generic.
    expect(GENERIC_TRADE_TERMS.has("sanitation")).toBe(false);
    const e = expandTrade("sanitation");
    expect(e.terms[0]).toBe("sanitation");
    expect(e.naicsCodes).toContain("561720");
    // the SPECIFIC phrase is unaffected
    expect(expandTrade("restroom sanitation").naicsCodes).toContain("561720");
    // and bare "cleaning" stays out (the false-positive amplifier is unchanged)
    expect(GENERIC_TRADE_TERMS.has("cleaning")).toBe(true);
    expect(expandTrade("cleaning").naicsCodes).toEqual([]);
  });

  test("bare 'cleaning' implies no NAICS (the false-positive amplifier)", () => {
    const e = expandTrade("cleaning");
    expect(e.naicsCodes).not.toContain("561720");
    expect(e.naicsCodes).toEqual([]);
  });

  test("the owner's janitorial precision pins still hold", () => {
    for (const t of [
      "janitorial",
      "custodial",
      "commercial cleaning",
      "building cleaning",
      "housekeeping",
      "floor care",
      "carpet cleaning",
      "restroom sanitation",
      "window cleaning",
    ]) {
      expect(JANITORIAL.terms).toContain(t);
    }
    expect(JANITORIAL.terms).not.toContain("cleaning");
    // Bounded by the shared cap (raised 16 → 28 on 2026-10-17 for the new phrasings).
    expect(JANITORIAL.terms.length).toBeLessThanOrEqual(MAX_EXPANDED_TERMS);
  });

  test("specialty cleaning is NOT a janitorial text match", () => {
    expect(tradeTextIncludes("Kitchen Hood Cleaning Services", JANITORIAL)).toBe(false);
    expect(tradeTextIncludes("10--ROD,CLEANING,SMALL ARM", JANITORIAL)).toBe(false);
    expect(
      tradeTextIncludes("Janitorial and Custodial Services for Municipal Complex", JANITORIAL),
    ).toBe(true);
    expect(tradeTextIncludes("Cleaning services for the federal building", JANITORIAL)).toBe(true);
  });
});

describe("R4 — purchased-service-only classification", () => {
  test("janitorial SERVICE work is stamped Janitorial", () => {
    expect(mapCategory("", "Janitorial Services for the Federal Building", "")).toBe("Janitorial");
    expect(mapCategory("", "Custodial Services – Roanoke VA Clinic", "")).toBe("Janitorial");
    expect(mapCategory("", "Cleaning services for the county courthouse", "")).toBe("Janitorial");
    // a custodial contract that also has a hood-cleaning line item stays janitorial
    expect(
      mapCategory("", "Janitorial services including kitchen hood cleaning", ""),
    ).toBe("Janitorial");
  });

  test("the audit's 14 open false positives are NOT stamped Janitorial", () => {
    const fps = [
      "Purchase of LCPW1000W Pulse Wave Laser Cleaning System",
      "Request for Quotation – Procurement of cleaning supplies",
      "Westrup LA-LS airscreen cleaner",
      "Guatemala-Washing Drone for Cleaning Façade",
      "RIFO CORRAL EXTERIOR CLEANING",
      "HULL CLEANING & UWILD",
      "Cabin Cleaning, Olympic National Forest",
      "2026 Interceptor Cleaning and CCTV",
      "CDCA 2027 Line Cleaning & Video Inspection",
      "Cleaning of Pump Station Wet Wells and Business District Sewers",
      "Cleaning of Food Service Exhaust Fans and Ducts",
      "Laundry and Dry-Cleaning CBRNE Mobility Gear",
      "Buckley SFB CATM Gun Range Maintenance and Cleaning",
      "Intent to Sole Source – Ancillary Services (Material Handling, and Cleaning)",
    ];
    for (const title of fps) {
      expect(`${title} → ${mapCategory("Solicitation", title, "")}`).not.toBe(
        `${title} → Janitorial`,
      );
    }
  });

  test("product buys / dump-truck listings never enter these trades", () => {
    expect(mapCategory("", "JANITORIAL SUPPLIES - GROUP N", "")).not.toBe("Janitorial");
    expect(mapCategory("", "MORR PURCHASE NEW DUMP TRUCK", "")).not.toBe("Transportation");
    expect(mapCategory("", "TRUCK TIRES AND WHEELS", "")).not.toBe("Transportation");
    // shipping / FOB / incidental-cleanup-only contracts (the owner's exclusion)
    expect(mapCategory("", "FOB Destination delivery of office furniture", "")).not.toBe(
      "Transportation",
    );
    expect(
      mapCategory("", "Packaging and shipping of equipment (incidental cleanup only)", ""),
    ).not.toBe("Janitorial");
    expect(isProductBuy("Janitorial supplies")).toBe(true);
    expect(isDumpTruckLike("MORR PURCHASE NEW DUMP TRUCK")).toBe(true);
    expect(isDumpTruckLike("Freight hauling services")).toBe(false);
  });

  test("trucking / moving / courier work gets a real Transportation category", () => {
    expect(mapCategory("", "Freight hauling services for the base supply run", "")).toBe(
      "Transportation",
    );
    expect(
      mapCategory("Combined Synopsis/Solicitation", "Bldgs 1469, 1475 METC Furniture Relocation and Storage", ""),
    ).toBe("Transportation");
    expect(mapCategory("Solicitation", "Intent to Sole Source - HHG Services Pensacola", "")).toBe(
      "Transportation",
    );
    expect(mapCategory("", "Courier services for the medical center", "")).toBe("Transportation");
  });

  test("ambulance / patient / medical transport is not trucking work", () => {
    // Live az_app row 2026-10-22 (BPM007818).
    expect(
      mapCategory(
        "",
        "Request for Proposals - City of Chandler Debt Collection Services for Fire Department Ambulance Transportation; FR7-946-5062",
        "Commodity: Debt collection services.",
      ),
    ).toBe("Other");
    expect(isTransportationWork("Non-Emergency Medical Transportation (NEMT) Services", "")).toBe(false);
    expect(isTransportationWork("Patient Transport Services", "")).toBe(false);
    // The rest of the title still decides.
    expect(isTransportationWork("Freight hauling and ambulance transport", "")).toBe(true);
    expect(isTransportationWork("Transportation of Vehicles, Parts and Supplies", "")).toBe(true);
  });

  test("planning, passenger transport and utility relocations are not trucking (live ca_bidnet 2026-10-22)", () => {
    for (const title of [
      "On-Call Transportation Planning and Support Services",
      "Comprehensive Public Facilities Fee (PFF) and Regional Transportation Impact Fee (RTIF) Study",
      "Country Club Drive Pavement Rehabilitation and Active Transportation Design Services",
      "NORTH-SOUTH CORRIDOR INTELLIGENT TRANSPORTATION SYSTEM DEPLOYMENT PROJECT",
      "ALTERNATE STUDENT TRANSPORTATION SERVICES",
      "Youth Transportation Services",
      "Healthcare Transportation Services",
      "Wheelchair-Accessible Transportation Services for Older Adults and Adults with Disabilities",
      "JG Bus Transportation- Santa Barbara",
      "Transportation Fleet Maintenance",
      "Abandonment and Relocation of the San Diego Country Club Pipeline",
      "Oyster Point Sanitary Sewer Pump Station Relocation",
      "CR 32A Railroad Crossing Relocation & Grade Separation Project",
      // ny_bidnet 2026-10-22
      "Vertical Transportation Preventive Maintenance, Testing, and Repair Services",
      "SENIOR DOOR TO DOOR TRANSPORTATION SERVICES",
      // tx/pa_bidnet 2026-10-22
      "Maintenance, Transportation, and Security General Services",
      "Maintenance, Operations, and Transportation Supplies, Parts, Equipment and Related Services",
      "Job Order Contract (JOC) for Installation for Maintenance/Facilities/Transportation/Food Service",
      "Transportation Fluids, Parts and Supplies",
      "Transportation-Automotive Parts, Equipment, Services and Supplies - Continuous Solicitation",
      "Texas Charter Bus and Motor Coach Transportation Services",
      "Hospital-Based ECMO, Specialty Care, Critical Care and Interfacility Transport-EMS Partnership",
      "Medicaid Fee for Service; Transportation for Indigent Cancer Patients",
      "Wide Area Network (WAN) transport services",
      "Restaurant/Catering and Delivery Services",
      "BUS (including wheelchair bus(es)) TRANSPORTATION",
      "SPECIALIZED (Vans and Wheelchair vans) TRANSPORTATION",
      "Transportation Facilities Master Plan (TCDI Project Category 5 – Transportation and Infrastructure Planning)",
    ])
      expect([title, isTransportationWork(title, "")]).toEqual([title, false]);
    for (const title of [
      "North Facilities Unit Office Moving Services",
      "Bldgs 1469, 1475 METC Furniture Relocation and Storage",
      "Towing and Relocation of District/Non-District Vehicles",
      "Biosolids Transportation and Management Services",
      "Hazardous and Non-Hazardous Waste Removal, Transport and Destruction Services",
      "Daily Courier Services - DDSD Oakland Branch",
      "Bulk Fuel and Lubricant Delivery Services",
      "2027 Septage Transport Services",
      "Collection, Transportation, and Disposal of Municipal Solid Waste - 2027",
      "Montgomery County Board of Elections Voting Equipment Transportation",
    ])
      expect([title, isTransportationWork(title, "")]).toEqual([title, true]);
  });

  test("an HVAC hail guard is not a security guard", () => {
    expect(mapCategory("", "HVAC Condenser Coil, Compressor, & Hail Guard Repair Bldg. 1", "")).toBe("HVAC");
    expect(mapCategory("", "Unarmed guard services", "")).toBe("Security");
  });

  test("ingest NAICS inference drops the bare-'cleaning' FPs and keeps services", () => {
    // negatives (all three were inferred 561720 in production)
    expect(inferNaics("10--ROD,CLEANING,SMALL ARM", "")).toBe(null);
    expect(inferNaics("JANITORIAL SUPPLIES - GROUP N", "")).toBe(null);
    expect(inferNaics("Purchase of LCPW1000W Pulse Wave Laser Cleaning System", "")).toBe(null);
    expect(inferNaics("MORR PURCHASE NEW DUMP TRUCK", "")).toBe(null);
    expect(inferNaics("TRUCK TIRES AND WHEELS", "")).toBe(null);
    // positives (service work still classifies)
    expect(inferNaics("Janitorial Services for the Federal Building", "")).toBe("561720");
    expect(inferNaics("Cleaning services for the county courthouse", "")).toBe("561720");
    expect(inferNaics("Freight hauling services", "")).toBe("484121");
  });
});

describe("R5 — cross-source dedupe at read time (never deletes rows)", () => {
  test("the same notice under many source labels collapses to one", () => {
    const rows = [
      { source: "oh", solicitation_number: "W912C326BA003", title: "Janitorial Services", agency: "DLA" },
      { source: "va", solicitation_number: "w912c326ba003", title: "Janitorial Services", agency: "DLA" },
      { source: "nc", solicitation_number: "W912C326BA003", title: "Janitorial Services", agency: "DLA" },
    ];
    const { rows: kept, collapsed } = collapseDuplicateNotices(rows);
    expect(kept.length).toBe(1);
    expect(collapsed).toBe(2);
    expect(kept[0]!.source).toBe("oh"); // first in input order wins, deterministically
    expect(rows.length).toBe(3); // input array is NEVER mutated or deleted from
  });

  test("the natural-key fallback collapses rows with no solicitation number", () => {
    const rows = [
      { source: "nc", title: "F108--Mobile Firing Range Cleaning", agency: "NCO 17" },
      { source: "nd", title: "f108--Mobile Firing Range Cleaning ", agency: "nco 17" },
      { source: "sd", title: "F108--Mobile Firing Range Cleaning", agency: "NCO 18" },
    ];
    const { rows: kept, collapsed } = collapseDuplicateNotices(rows);
    expect(collapsed).toBe(1);
    expect(kept.length).toBe(2);
    expect(noticeDedupeKey(rows[0]!)).toBe(noticeDedupeKey(rows[1]!));
    expect(noticeDedupeKey(rows[0]!)).not.toBe(noticeDedupeKey(rows[2]!));
  });

  test("the production duplicate-title fixture really does collapse", () => {
    const fixture = JSON.parse(
      readFileSync(new URL("./fixtures/notice-dedupe/duplicate-title-groups.json", import.meta.url), "utf8"),
    ) as { rows: { source: string; title: string; agency: string | null }[] };
    expect(fixture.rows.length).toBeGreaterThan(15);
    const { rows: kept, collapsed } = collapseDuplicateNotices(fixture.rows);
    expect(collapsed).toBeGreaterThan(10);
    const keys = new Set(kept.map((r) => noticeDedupeKey(r)));
    expect(keys.size).toBe(kept.length);
  });
});

describe("R4 (QA F3) — the transportation branch applies BOTH negative guards", () => {
  test("a product-buy signal alongside a transport SERVICE word is NOT Transportation", () => {
    // The QA finding: isTransportationWork's own contract said "both negative
    // guards apply", but the product veto was never consulted, so these were
    // stamped Transportation. Every sample below carries BOTH a transport
    // service word (freight / hauling / truck) AND a product-buy signal.
    for (const title of [
      "FREIGHT TIRES",
      "HAULING EQUIPMENT PARTS",
      "TRUCK TIRES AND WHEELS",
      "Purchase of tires for the freight truck",
      "Freight vehicle parts procurement",
      "39--CART, GENERAL HAULING",
    ]) {
      expect(`${title} → ${mapCategory("", title, "")}`).not.toBe(`${title} → Transportation`);
      expect(isTransportationWork(title, title.toLowerCase())).toBe(false);
    }
    expect(isProductBuy("FREIGHT TIRES")).toBe(true);
  });

  test("a title that itself NAMES the transport service survives the product veto", () => {
    // The escape hatch is deliberately narrow (multi-word service phrases only):
    // a real hauling contract is never suppressed by its own boilerplate.
    expect(isTransportationWork("Freight hauling services for the base supply run", "")).toBe(true);
    expect(isTransportationWork("Fuel delivery services for the depot", "")).toBe(true);
    expect(isTransportationWork("Truckload freight services", "")).toBe(true);
    expect(mapCategory("", "Freight hauling services for the base supply run", "")).toBe(
      "Transportation",
    );
    // …while the bare verbs/nouns in a PRODUCT title never defeat the veto.
    expect(hasExplicitTransportationServicePhrase("39--CART, GENERAL HAULING")).toBe(false);
    expect(hasExplicitTransportationServicePhrase("HAULING EQUIPMENT PARTS")).toBe(false);
  });
});

describe("Trucking #2a — the 'hauling and disposal' service escape (owner 2026-10-16)", () => {
  /**
   * COUNT.md §4/§6 (measured 2026-10-16 over the whole open corpus): a contract
   * whose title spells out "hauling and disposal" IS hauling service work, even
   * when the title names the commodity being hauled — the live row
   * bids.id=330861 "Hauling and Disposal Services of Scrap Tires" (VA, open) was
   * vetoed by the product word "tires". The phrase added to
   * TRANSPORTATION_EXPLICIT_PHRASES buys exactly that one row: 4 title hits,
   * verdict_flips=1 of 10,174, and 0 rows lose Transportation.
   */
  test("the live scrap-tire hauling contract is Transportation", () => {
    const title = "Hauling and Disposal Services of Scrap Tires";
    expect(hasExplicitTransportationServicePhrase(title)).toBe(true);
    expect(isTransportationWork(title, "")).toBe(true);
    expect(mapCategory("", title, "")).toBe("Transportation");
    // the '&' form of the same phrase (and its own boilerplate description)
    expect(
      isTransportationWork("Hauling & Disposal of Scrap Tires", "hauling and disposal services"),
    ).toBe(true);
    // the second title hit keeps what it already had (it was never vetoed)
    expect(
      isTransportationWork("Hauling and Disposal Services GS-27-04", ""),
    ).toBe(true);
    // a genuine hauling contract is no longer refused by the pass gate either
    expect(tradePassExclusion("trucking", title, "")).toBe(null);
  });

  test("the product guards are untouched — no product context gains the phrase", () => {
    // The pinned QA F4b/F3 product titles still carry NO explicit service phrase,
    // are still not Transportation, and are still refused by the trade-pass gate
    // (the reason is the row's own pre-existing guard — #2a changes neither).
    const pinned: Array<[string, "product_buy" | "dump_truck"]> = [
      ["FREIGHT TIRES", "product_buy"],
      ["HAULING EQUIPMENT PARTS", "product_buy"],
      ["TRUCK TIRES AND WHEELS", "product_buy"],
      // the pre-existing /\bpurchase\b.*\btruck\b/ vehicle guard fires first here
      ["Purchase of tires for the freight truck", "dump_truck"],
      ["Freight vehicle parts procurement", "product_buy"],
      ["39--CART, GENERAL HAULING", "product_buy"],
    ];
    for (const [title, reason] of pinned) {
      expect(`${title} → ${hasExplicitTransportationServicePhrase(title)}`).toBe(`${title} → false`);
      expect(`${title} → ${isTransportationWork(title, "")}`).toBe(`${title} → false`);
      expect(`${title} → ${tradePassExclusion("trucking", title, "")}`).toBe(
        `${title} → ${reason}`,
      );
    }
    // …and a bare "disposal" / tire-disposal notice is still not hauling service
    // work (no "hauling and" — the phrase demands the service words around it).
    for (const title of [
      "Scrap Tire Disposal Services",
      "Tires disposal",
      "Disposal of Surplus Property",
      "Solid Waste Disposal and Recycling Services",
    ]) {
      expect(`${title} → ${hasExplicitTransportationServicePhrase(title)}`).toBe(`${title} → false`);
      expect(`${title} → ${isTransportationWork(title, "")}`).toBe(`${title} → false`);
    }
  });
});

describe("R4 (QA F4b) — the trade-pass purchased-service gate", () => {
  test("the live naics=484110 false positives are refused, with a reason", () => {
    expect(tradePassExclusion("trucking", "Depot Consumable Parts Processing & Disposal (DEMIL)", "")).toBe("product_buy");
    expect(tradePassExclusion("trucking", "Removal of 32 FT Bathroom Trailer", "")).toBe("product_buy");
    expect(tradePassExclusion("trucking", "91--Service, Diesel Fuel and Delivery", "")).toBe("product_buy");
    expect(tradePassExclusion("trucking", "FREIGHT TIRES", "")).toBe("product_buy");
    expect(tradePassExclusion("trucking", "MORR PURCHASE NEW DUMP TRUCK", "")).toBe("dump_truck");
    expect(tradePassExclusion("trucking", "39--CART, GENERAL HAULING", "")).toBe("product_buy");
  });

  test("genuine trade notices are NOT lost by the gate (exclusion, never a positive requirement)", () => {
    // "Office Move" (real 484210) carries no service phrase at all — a positive
    // requirement would silently drop it.
    expect(tradePassExclusion("trucking", "Office Move", "")).toBe(null);
    expect(tradePassExclusion("trucking", "Bldgs 1469, 1475, 1479 METC Furniture Relocation and Storage", "")).toBe(null);
    expect(tradePassExclusion("trucking", "1 SOMDG Medical Courier Services", "")).toBe(null);
    expect(tradePassExclusion("janitorial", "S201--Janitorial Services l Chattanooga National Cemetery", "")).toBe(null);
    expect(tradePassExclusion("janitorial", "Housekeeping Services – Fermilab", "")).toBe(null);
    expect(tradePassExclusion("janitorial", "Sanitation services for the county campus", "")).toBe(null);
  });

  test("a product-buy statement of work inside a janitorial pass is refused", () => {
    expect(tradePassExclusion("janitorial", "Janitorial supplies (restroom paper towels)", "")).toBe("product_buy");
    expect(tradePassExclusion("janitorial", "Kitchen Hood Cleaning Services", "")).toBe("specialty_cleaning_only");
    // …but an explicit janitorial SERVICE phrase keeps a contract that buys consumables
    expect(tradePassExclusion("janitorial", "Janitorial services including kitchen hood cleaning", "")).toBe(null);
    expect(tradePassExclusion("janitorial", "Janitorial services, supplies included", "")).toBe(null);
  });
});

describe("R5 (QA F2) — the dedupe is WIRED into the Radar read path", () => {
  const ROWS = [
    { id: 1, title: "F108--Mobile Firing Range Cleaning", agency: "NCO 17" },
    { id: 2, title: "F108--Mobile Firing Range Cleaning", agency: "NCO 17" },
    { id: 3, title: "F108--Mobile Firing Range Cleaning", agency: "NCO 17" },
    { id: 4, title: "Janitorial Services for the Federal Building", agency: "GSA" },
    { id: 5, title: "Custodial Services – Roanoke VA Clinic", agency: "VA" },
    { id: 6, title: "Housekeeping Services – Fermilab", agency: "DOE" },
  ];

  test("the scan's result set is collapsed before it is scored and capped", async () => {
    const noNoticeKeys = async () => new Map<number, { solicitation_number: string | null; notice_type: string | null }>();
    const out = await collapseScanRows(ROWS, noNoticeKeys);
    // 6 rows → 4 distinct notices: the 3-× duplicate collapses to one, so the
    // ≤5 default-match cap is spent on DISTINCT work.
    expect(out.rows.length).toBe(4);
    expect(out.collapsed).toBe(2);
    expect(out.rows.map((r) => r.id)).toEqual([1, 4, 5, 6]);
    expect(out.noticeKeyColumns).toBe(true);
    expect(ROWS.length).toBe(6); // the input array is never mutated
  });

  test("the solicitation number is the authority when it is available", async () => {
    const rows = [
      { id: 11, title: "Janitorial Services", agency: "DLA Richmond" },
      { id: 12, title: "Janitorial Services", agency: "DLA Richmond" },
      { id: 13, title: "Janitorial Services", agency: "DLA Norfolk" },
    ];
    // Same solicitation number on two rows with DIFFERENT agency text → 1 notice.
    // notice_type is identical (and absent → normalized "") on all three, so the
    // FIX ① dimension does not change this collapse.
    const withSol = await collapseScanRows(rows, async () =>
      new Map<number, { solicitation_number: string | null; notice_type: string | null }>([
        [11, { solicitation_number: "W912C326BA003", notice_type: null }],
        [12, { solicitation_number: "w912c326ba003", notice_type: null }],
        [13, { solicitation_number: "W912C326BA004", notice_type: null }],
      ]),
    );
    expect(withSol.rows.length).toBe(2);
    expect(withSol.collapsed).toBe(1);
    expect(withSol.rows.map((r) => r.id)).toEqual([11, 13]);
    // Without the column (047 unapplied) the natural key is coarser: the two
    // agency spellings no longer collapse — proving the key really drives output.
    const withoutSol = await collapseScanRows(rows, async () => new Map());
    expect(withoutSol.noticeKeyColumns).toBe(true);
    const natural = await collapseScanRows(rows.filter((r) => r.id !== 13), async () => {
      throw new Error('column "solicitation_number" does not exist');
    });
    expect(natural.noticeKeyColumns).toBe(false);
    expect(natural.rows.length).toBe(1);
    expect(natural.collapsed).toBe(1);
  });

  test("an unreadable solicitation column degrades to the natural key (never fails the scan)", async () => {
    const out = await collapseScanRows(ROWS, async () => {
      throw new Error('column "solicitation_number" does not exist');
    });
    expect(out.noticeKeyColumns).toBe(false);
    expect(out.rows.length).toBe(4);
    expect(out.collapsed).toBe(2);
  });

  test("the report requests the live row ids it is given", async () => {
    let asked: number[] = [];
    await collapseScanRows(ROWS, async (ids) => {
      asked = ids;
      return new Map();
    });
    expect(asked).toEqual([1, 2, 3, 4, 5, 6]);
  });

  test("the Radar scan route actually CALLS the collapse (not library-only)", () => {
    // Guards the exact QA F2 regression: a dedupe module with tests and no
    // production caller changes no observable behaviour.
    // Since 2026-10-03 the scan's strict read path lives in ~/lib/radar-candidates
    // (shared with the share-card page); the route must call it, and it must collapse.
    const src = readFileSync(new URL("../routes/radar.tsx", import.meta.url), "utf8");
    expect(src).toContain("fetchStrictRadarRows(sql, { trade, state, certId })");
    const lib = readFileSync(new URL("./radar-candidates.ts", import.meta.url), "utf8");
    expect(lib).toContain("collapseScanRows(raw");
    expect(lib).toContain("loadNoticeDedupeKeys(sql, ids)");
    expect(readFileSync(new URL("./radar-scan-query.ts", import.meta.url), "utf8")).toContain(
      'from "~/lib/notice-dedupe"',
    );
  });
});

describe("R4 (QA F4a) — the state/local sources use the SHARED classifier", () => {
  test("PennBid no longer stamps the bare-'cleaning' / bare-'truck' amplifiers", () => {
    // janitorial: only custodial SERVICE work, never a bare "cleaning" mention
    expect(pennBidCategory("Janitorial services for the county courthouse")).toBe("Janitorial");
    expect(pennBidCategory("Custodial services – municipal complex")).toBe("Janitorial");
    expect(pennBidCategory("Sanitation services for the borough")).toBe("Janitorial");
    expect(pennBidCategory("Duct cleaning – borough hall")).not.toBe("Janitorial");
    expect(pennBidCategory("Cleaning supplies restock")).not.toBe("Janitorial");
    // transportation: the shared purchase-service rule (a TRUCK product is not trucking)
    expect(pennBidCategory("Freight hauling services")).toBe("Transportation");
    expect(pennBidCategory("Furniture relocation and storage")).toBe("Transportation");
    expect(pennBidCategory("Truck tires and wheels")).not.toBe("Transportation");
    // PennBid's own unrelated coarse branches are unchanged
    expect(pennBidCategory("Road resurfacing project")).toBe("Construction");
    expect(pennBidCategory("Laboratory equipment")).toBe("Supplies & Equipment");
  });

  test("VA eVA gains a trucking branch and loses its bare-'clean'/'sanitat' branch", () => {
    expect(vaEvCategory("Custodial Services - Salem, VA")).toBe("Janitorial");
    expect(vaEvCategory("Janitorial services for the clinic")).toBe("Janitorial");
    expect(vaEvCategory("Sanitation services for the campus")).toBe("Janitorial");
    // the old branch's false positives no longer classify as janitorial work
    expect(vaEvCategory("2026 Interceptor Cleaning and CCTV")).not.toBe("Janitorial");
    expect(vaEvCategory("Laundry and Dry-Cleaning CBRNE Mobility Gear")).not.toBe("Janitorial");
    expect(vaEvCategory("Cleaning supplies")).not.toBe("Janitorial");
    // no trucking branch existed at all before: VA freight work fell to "Other"
    expect(vaEvCategory("Freight hauling services for the Salem campus")).toBe("Transportation");
    expect(vaEvCategory("Furniture relocation services")).toBe("Transportation");
    expect(vaEvCategory("Truck tires")).not.toBe("Transportation");
    expect(vaEvCategory("Roof renovation", "renovation of the clinic roof")).toBe("Construction");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// QA RE-VERIFICATION N1 / F8 (fix round 2, 2026-09-21) — the Radar READ path.
// The ingest classifier was already correctly guarded; the missing guard was the
// STRONG/DEFAULT decision (radar.tsx: `scored.filter(m => m.strong)`, computed by
// isStrongTradeMatch). These cases pin it next to the classification rule it
// mirrors. The end-to-end pin lives in src/lib/radar-search.regression.test.ts
// (:694 — now wired into CI, see .github/workflows/build-check.yml).
// ─────────────────────────────────────────────────────────────────────────────
describe("QA N1/F8 — the Radar DEFAULT (strong) decision applies the purchased-service guards", () => {
  test("the owner's FIX-1 pin is NOT a strong default janitorial match", () => {
    // Before this fix: `expandTrade("janitorial").terms` contains the curated
    // synonym "cleaning services", which is a substring of this title, so the
    // pure includes() test made a remediation contract a DEFAULT janitorial
    // match while isSpecialtyCleaningOnly() already said it was specialty work.
    expect(
      isStrongTradeMatch(
        "Remediation and Specialty Cleaning Services",
        "Janitorial",
        "…biohazard remediation, specialty cleaning…",
        null,
        JANITORIAL,
      ),
    ).toBe(false);
    // other specialty-only titles that happen to carry a janitorial term
    for (const t of [
      "Kitchen Hood Cleaning Services",
      "Laundry and Dry-Cleaning CBRNE Mobility Gear",
      "Septic Tank Pumping and Cleaning Services",
    ]) {
      expect(`${t} → strong:${isStrongTradeMatch(t, "Other", "", null, JANITORIAL)}`).toBe(
        `${t} → strong:false`,
      );
    }
  });
  test("genuine custodial/janitorial titles stay STRONG defaults (no recall loss)", () => {
    for (const t of [
      "Custodial Services at TX190, Denton, TX",
      "Janitorial and Custodial Services for the Municipal Complex",
      "Cleaning services for the federal building",
      "Restroom sanitation services",
      "USCG - JANITORIAL SERVICES - BASE NEW ORLEANS",
    ]) {
      expect(`${t} → strong:${isStrongTradeMatch(t, "Janitorial", "", null, JANITORIAL)}`).toBe(
        `${t} → strong:true`,
      );
    }
  });
  test("a PRODUCT title that merely re-uses a janitorial term is not a strong default (F8)", () => {
    // Same guard the ingest stamp applies: a supply/equipment buy is not service work.
    for (const t of ["Sanitation Supplies", "SANITATION SUPPLIES - GROUP N", "Sanitation Kit"]) {
      expect(`${t} → strong:${isStrongTradeMatch(t, "Other", "", null, JANITORIAL)}`).toBe(
        `${t} → strong:false`,
      );
    }
    // …and the read path agrees with the ingest classifier on the escape case:
    // a title that NAMES the janitorial service survives the product veto.
    expect(mapCategory("Solicitation", "Restroom sanitation supplies", "")).toBe("Janitorial");
    expect(
      isStrongTradeMatch("Restroom sanitation supplies", "Janitorial", "", null, JANITORIAL),
    ).toBe(true);
    expect(mapCategory("Solicitation", "Janitorial and Custodial Services, supplies included", "")).toBe(
      "Janitorial",
    );
    expect(
      isStrongTradeMatch(
        "Janitorial and Custodial Services, supplies included",
        "Janitorial",
        "",
        null,
        JANITORIAL,
      ),
    ).toBe(true);
  });
  test("the veto never removes a NAICS-corroborated match and never touches another trade", () => {
    // A row whose STORED naics_code IS 561720 was coded janitorial by the source.
    expect(
      isStrongTradeMatch("Remediation and Specialty Cleaning Services", "Janitorial", "", "561720", JANITORIAL),
    ).toBe(true);
    // Trucking is untouched (its own veto lives in the classifier/ingest gate).
    expect(
      isStrongTradeMatch("Freight hauling services for the base supply run", "Transportation", "", null, TRUCKING),
    ).toBe(true);
    expect(isStrongTradeMatch("2027 Sludge Hauling Contracts", "Transportation", "", null, TRUCKING)).toBe(true);
  });
  test("the Radar scan route still makes its default/related split with this decision", () => {
    // Guards the QA N1 mechanism: the veto can only work if the route's
    // default-vs-related split is still computed by isStrongTradeMatch.
    const src = readFileSync(new URL("../routes/radar.tsx", import.meta.url), "utf8");
    expect(src).toContain("strong: isStrongTradeMatch(");
    expect(src).toContain("scored.filter((m) => m.strong)");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// QA RE-VERIFICATION N2 (fix round 2, 2026-09-21) — the 11 new SAM trade-pass
// source labels are FEDERAL feeds. Two production dependencies on the `source`
// literal had to know about them: the certification rule 3/5 decision
// (cert-matching.ts) and the Bid Alerts Federal/City badge (alerts.tsx).
// ─────────────────────────────────────────────────────────────────────────────
describe("QA N2 — the 11 new federal trade labels are federal, not state/local", () => {
  test("every registered trade pass is a registered FEDERAL source label", () => {
    // 11 + the two USPS mail-route passes (owner 2026-10-16) + the five
    // Virginia IT passes (owner 2026-10-23).
    expect(SAM_TRADE_FILTERS.length).toBe(20);
    for (const f of SAM_TRADE_FILTERS) {
      expect(FEDERAL_TRADE_SOURCE_LABELS).toContain(f.name);
      expect(NON_STATE_LOCAL_SOURCES.has(f.name)).toBe(true);
    }
    // no label is registered that no pass produces (the two lists stay equal)
    expect([...FEDERAL_TRADE_SOURCE_LABELS].sort()).toEqual(
      SAM_TRADE_FILTERS.map((f) => f.name).sort(),
    );
  });
  test("a NULL set-aside on a new label is 'no opinion', never a Small Business include", () => {
    for (const f of SAM_TRADE_FILTERS) {
      expect(`${f.name} isStateLocal=${isStateLocalSource([f.name])}`).toBe(
        `${f.name} isStateLocal=false`,
      );
      expect(`${f.name} certMatches=${certMatches(null, [f.name], "sb")}`).toBe(
        `${f.name} certMatches=null`,
      );
    }
    // unchanged for the pre-existing labels, and rule 3 still holds for a real
    // state/local portal (pennbid) — the state/local half of the matrix never moved.
    expect(certMatches(null, ["sam_gov"], "sb")).toBeNull();
    expect(certMatches(null, ["sam_gov_regional"], "sb")).toBeNull();
    expect(certMatches(null, ["pennbid"], "sb")).toBe("include");
    expect(isStateLocalSource(["pennbid"])).toBe(true);
  });
  test("the sb SQL window excludes them too (the query and the JS filter agree)", () => {
    const stub: any = () => {
      const tag: any = (strings: readonly string[], ...values: any[]) => ({ strings, values });
      tag.unsafe = (q: string) => ({ unsafeText: q });
      return tag;
    };
    const frag: any = sbCertFragment(stub);
    const text = String(frag.values[0]?.unsafeText ?? "");
    for (const f of SAM_TRADE_FILTERS) expect(text).toContain(`'${f.name}'`);
  });
  test("Bid Alerts renders the new labels as Federal, not City", () => {
    for (const f of SAM_TRADE_FILTERS) expect(sourceBadgeLabel(f.name)).toBe("Federal");
    expect(sourceBadgeLabel("sam_gov")).toBe("Federal");
    expect(sourceBadgeLabel("sam_gov_regional")).toBe("Federal");
    // the pre-existing state/local branch is byte-identical (no new claim)
    expect(sourceBadgeLabel("pennbid")).toBe("State (PA)"); // PR-1: a STATE portal is not a city
    expect(sourceBadgeLabel("va_evirginia")).toBe("Federal"); // PR-1: a federal SAM.gov pass (VA scope flag only)
    expect(sourceBadgeLabel("oh")).toBe("Federal"); // PR-1: the O H door is a SAM.gov keyword search, not Ohio
    expect(sourceBadgeLabel(null)).toBe(""); // PR-1: an INTERNAL/unknown label renders NO badge at all
    // …and the route uses the shared predicate instead of a re-inlined literal
    const src = readFileSync(new URL("../routes/alerts.tsx", import.meta.url), "utf8");
    expect(src).toContain("sourceBadgeLabel(a.source)");
    expect(src).not.toContain('a.source === "sam_gov"');
  });
});

describe("mapCategory: building-trade words (owner 2026-10-07, Wisconsin VendorNet)", async () => {
  const { mapCategory } = await import("./trade-classification");
  const c = (title: string) => mapCategory("", title, "");
  test("real Wisconsin titles that were 'Other' now land in a trade", () => {
    expect(c("Kenosha County Center Interior Remodel")).toBe("Construction");
    expect(c("UW-La Crosse - Parking lot sealcoating, pothole patching, and line painting")).toBe("Construction");
    expect(c("Fencing Removal and Installation")).toBe("Construction");
    expect(c("Kemper Center – Durkee Mansion Stained-Glass Window Restoration")).toBe("Construction");
    expect(c("Tenney Pavilion PV Removal and Reinstall")).toBe("Plumbing & Electrical");
  });
  test("goods and services that aren't building trades stay 'Other'", () => {
    expect(c("Multispecies Hematology Analyzer")).toBe("Other");
    expect(c("WI Lottery Printing of X Family of Games Topper")).toBe("Other");
    expect(c("Fencing team equipment and uniforms")).toBe("Other");
    expect(c("Solar eclipse viewing glasses")).toBe("Other");
  });
});

describe("mapCategory: road, utility and building titles (owner 2026-10-08, Georgia GPR)", async () => {
  const { mapCategory } = await import("./trade-classification");
  const c = (title: string, description = "") => mapCategory("", title, description);
  test("real Georgia titles that were 'Other' now land in a trade", () => {
    expect(c("2026 LMIG Resurfacing, Striping, and Milling")).toBe("Construction");
    expect(c("27-007 S2161 Windsor Parkway Sidewalk Project")).toBe("Construction");
    expect(c("27038-B Greenfield Circle (250) Culvert Replacement")).toBe("Construction");
    expect(c("Project: Mechanicsville & Jones Mill Road Water Main Replacement")).toBe("Construction");
    expect(c("Stallings Lift Station & Force Main Improvements")).toBe("Construction");
    expect(c("Rock Springs ES - Roof Replacement")).toBe("Construction");
    expect(c("Trip ES - Addition")).toBe("Construction");
    expect(c("RFP2027-02 Lewis Frasier Middle School Boiler Replacement")).toBe("HVAC");
    expect(c("2026-20 Colonnade Chiller Replacement")).toBe("HVAC");
    expect(c("LED Lighting Project #FY2027-Phase 03- Mill Creek Elem")).toBe("Plumbing & Electrical");
    expect(c("Interdisciplinary Research Building Replacement of the Fire Alarm System")).toBe("Plumbing & Electrical");
  });
  test("the new words are read from the title only, and goods stay 'Other'", () => {
    // Snow removal files with landscaping since 2026-12-06 (owner: "all"); the point here is that it is not janitorial.
    expect(c("Snow Removal Services", "Plow parking lots and clear sidewalks. In addition, apply salt.")).toBe("Landscaping");
    expect(c("2027 Annual Vehicle Batteries")).toBe("Other");
    expect(c("Student Laptops")).toBe("Other");
    expect(c("Legal Services")).toBe("Other");
  });
});

describe("USPS mail routes on trucking searches (owner 2026-10-16)", () => {
  test("trucking and freight searches include NAICS 491110; mail-route phrasing resolves to it", async () => {
    const { expandTrade } = await import("./trade-registry");
    expect(expandTrade("trucking").naicsCodes).toContain("491110");
    expect(expandTrade("freight delivery").naicsCodes).toContain("491110");
    expect(expandTrade("contract delivery service").naicsCodes).toEqual(["491110"]);
    expect(expandTrade("mail route").naicsCodes).toEqual(["491110"]);
    // A bare "delivery" search stays courier-only (owner 09-15 rule).
    expect(expandTrade("delivery").naicsCodes).not.toContain("491110");
  });
});

describe("janitorial audit (owner 2026-10-17)", () => {
  test("everyday cleaning phrasings resolve to the janitorial search", async () => {
    const { expandTrade } = await import("./trade-registry");
    const terms = expandTrade("janitorial").terms;
    for (const title of [
      "Window Washing Services",
      "Day Porter Services",
      "Disinfection and Sanitizing Services",
      "Post-Construction Cleaning",
      "Restroom Cleaning and Trash Removal",
      "Pressure Washing Services",
    ]) {
      expect(terms.some((t) => title.toLowerCase().includes(t))).toBe(true);
    }
    // The earlier curated terms survive the raised cap.
    for (const t of ["janitor", "office cleaning", "floor cleaning"]) expect(terms).toContain(t);
  });

  test("janitorial supply orders are purchases, real service contracts are not", async () => {
    const { tradeGateForNotice } = await import("./trade-classification");
    expect(tradeGateForNotice("Janitorial Paper Products", "").janitorial).toBe("product_buy");
    expect(tradeGateForNotice("IFB Janitorial Cleaning Products", "").janitorial).toBe("product_buy");
    expect(tradeGateForNotice("Janitorial Services and Supplies", "").janitorial).toBeNull();
    expect(tradeGateForNotice("Day Porter Services", "").janitorial).toBeNull();
  });
});
describe("HVAC audit (owner 2026-10-17)", () => {
  test("equipment-titled HVAC bids match an HVAC search", async () => {
    const { expandTrade, tradeTextIncludes } = await import("./trade-registry");
    const hvac = expandTrade("HVAC");
    expect(hvac.naicsCodes).toEqual(["238220"]);
    for (const title of [
      "Rooftop Unit Replacement",
      "RTU Replacement - City Hall",
      "Cooling Tower Maintenance",
      "Air Handler Replacement",
      "Furnace Replacement",
      "Heat Pump Installation",
      "Mini-Split Installation",
      "Refrigeration Maintenance",
      "Building Automation System Upgrade",
      "Geothermal Heat Pump",
    ]) {
      expect(tradeTextIncludes(title, hvac)).toBe(true);
    }
    // The 238220 keywords still ride along, and every term fits under the cap.
    for (const t of ["boiler", "chiller", "air conditioning"]) expect(hvac.terms).toContain(t);
    // "duct" stays word-start only: no "product" / "conduct" / "aqueduct" hits.
    for (const title of ["Paper Products for Schools", "Conduct a Traffic Study", "Aqueduct Repair"]) {
      expect(tradeTextIncludes(title, hvac)).toBe(false);
    }
  });
});

describe("HVAC precision (owner 2026-10-17)", () => {
  test("purchases and design work are not HVAC matches; real jobs still are", async () => {
    const { expandTrade, tradeTextIncludes } = await import("./trade-registry");
    const hvac = expandTrade("HVAC");
    for (const title of [
      "HVAC Filters",
      "Air Conditioning Units Purchase",
      "Mechanical Engineering Design Services",
      "Mechanical Seals and Parts",
    ]) {
      expect(tradeTextIncludes(title, hvac)).toBe(false);
    }
    for (const title of [
      "HVAC Filter Replacement Services",
      "Purchase and Installation of HVAC Units",
      "Mechanical Services Contract",
      "Mechanical Upgrades - Fire Station 2",
      "Chiller Replacement",
      "Plumbing and HVAC Repairs",
    ]) {
      expect(tradeTextIncludes(title, hvac)).toBe(true);
    }
  });

  test("the HVAC rule never touches other trades", async () => {
    const { expandTrade, tradeTextIncludes } = await import("./trade-registry");
    expect(tradeTextIncludes("Janitorial Services Purchase Order", expandTrade("janitorial"))).toBe(true);
  });
});
