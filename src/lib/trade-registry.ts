/**
 * Trade-query normalization registry (owner 2026-09-06/07).
 *
 * A PURE, reusable, generic industry-keyed expansion layer that maps a
 * plain-English trade term ("trucking") to procurement synonyms ("freight
 * hauling") + NAICS codes (484121/484122) BEFORE matching happens, so the Radar
 * engine, the periodic match-alert sender, and bid-alerts can match the way
 * procurement writers actually phrase solicitations — not just the literal
 * word an end user typed.
 *
 * Design contract (owner-exact, non-negotiable):
 *   - PURE module: NO ~/db import, NO server fns, NO node:*, NO process.env at
 *     import time. Importable from server fns, client components,
 *     job runners, and future surfaces alike. SQL fragments
 *     are built by CALLERS via tradeKeywordPred(sqlFactory, expansion) — the
 *     caller passes its own sql factory (the `~/db` value), mirroring
 *     open-bids.ts keywordPred.
 *   - The ORIGINAL query is ALWAYS preserved: display locales, storage, and
 *     analytics keep the verbatim user input. Expansion drives only the
 *     NON-NAICS keyword branch.
 *   - isNaics is derived ONLY from the ORIGINAL trade (a 6-digit code is never
 *     expanded — exact NAICS equality stays on the original input, 30pt in
 *     the radar scorer).
 *   - Honest provenance: every match records WHICH expansion actually caused it
 *     (matchedConcept = the synonym that hit, e.g. "freight hauling" /
 *     conceptLabel = the human industry label, e.g. "Trucking/Hauling" /
 *     matchedNaics = the implied code, e.g. "484121") so a why-line can say
 *     "Why it matches: Trucking/Hauling · SDVOSB · Under $1M" and NEVER
 *     pretend the literal word "trucking" appeared in the solicitation.
 *   - Injection-safe: expanded terms are registry-sourced constants (never raw
 *     input), and every term is bound as a ${…} parameter via the tagged
 *     template — never string-interpolated into SQL.
 *
 * Matcher semantics (documented decision): SUBSTRING across the expanded term
 * set — this mirrors today's radar 22pt path (`title.includes(trade)`), the
 * sender's `text.includes(trade)`, and bid-alerts' `text.includes(category)`.
 * Word/phrase-BOUNDARY matching remains the naics-infer classifier's job (it
 * runs on bid TEXT for inference, not on user queries). The registry is
 * GENERIC and industry-keyed: TRADE_ALIASES maps an industry key → {synonyms,
 * naics}, overlaid on the existing NAICS inference keyword map so every code
 * stays representable and the seed industry is not special-cased anywhere in
 * the engines.
 */

import { NAICS_NAMES } from "~/lib/naics-names";
import { NAICS_INFER_MAP, isFigurativeLandscapeOnly } from "~/lib/naics-infer";
import {
  hasExplicitJanitorialServicePhrase,
  isHvacNonWork,
  isConstructionNonWork,
  isConstructionTitle,
  isFinancialCustody,
  isJanitorialService,
  isProductBuy,
  isSpecialtyCleaningOnly,
  withoutSanitationBuyer,
} from "~/lib/trade-classification";

/** The Construction trade's search (its general-building NAICS code is the
 *  marker; no other registry entry carries 236220). */
export function isConstructionExpansion(expansion: TradeExpansion): boolean {
  return !expansion.isNaics && expansion.naicsCodes.includes("236220");
}

/** A federal product listing: a numeric supply-class prefix ("16--ACTUATOR") or a stock number. */
const PRODUCT_LISTING_RE = /^\s*(?:\d{2,4}\s*--|nsn[\s:#]*\d{4}-?\d{2}-?\d{3}-?\d{4})/i;
/** POSIX form of the supply-class prefix, for the SQL candidate filter. */
export const PRODUCT_LISTING_SQL_RE = "^\\s*[0-9]{2,4}\\s*--";

/** True for the goods search ("commodity", "commodities", "goods"): the one search that WANTS product buys. */
export function isGoodsExpansion(expansion: TradeExpansion): boolean {
  return !expansion.isNaics && expansion.terms.includes("commodities") && expansion.terms.includes("furnish and deliver");
}

/** How long a radar `trade` input may be — ONE definition everywhere (owner
 *  09-07: the 64-vs-120 mismatch is fixed by this single constant; every
 *  storage/capture/display surface applies it). */
export const MAX_TRADE_LENGTH = 120;

/** Cap on the number of expanded keyword terms applied per trade (defensive —
 *  a registry entry is small, but never let an accidental blow-up widen a
 *  query with dozens of OR branches).
 *
 *  RAISED 12 → 16 (owner PRIORITY 09-21, R3/R4). The janitorial entry's curated
 *  phrases plus its NAICS code's infer keywords now total 15, and the trucking
 *  entry's 15 synonyms plus "long haul" total 16. At the old cap of 12 the
 *  matcher SILENTLY DROPPED trailing terms — measured on the pre-change
 *  registry: a "trucking" scan lost "dry van", "flatbed" and "long haul", and a
 *  "janitorial" scan lost "janitor", "floor cleaning" and "office cleaning".
 *  Raising the cap therefore only ADDS match terms (recall can only grow); it
 *  never removes one, and 16 still bounds the OR-branch count.
 *
 *  RAISED 16 → 28 (owner 2026-10-17): the janitorial entry gained eight
 *  everyday phrasings (window washing, day porter, …), taking it to 26 terms;
 *  at 16 they would have been silently dropped, exactly as above.
 *
 *  RAISED 28 → 64 (owner 2026-10-30, "IT services, FL" returned 5 matches):
 *  the IT entry grew to 58 phrases; at 28 its new ones were dropped the same
 *  silent way. trade-term-cap.test.ts now fails if any entry outgrows the cap.
 *
 *  RAISED 64 → 128 (owner 2026-11-03, "we need more construction bids in TX",
 *  "increase the limit"): the construction entry grew by the job titles Texas
 *  buyers post (sidewalk, lift station, HMAC overlay, fire station, …). */
export const MAX_EXPANDED_TERMS = 128;
/** The old cap, still applied to the NAICS infer-map keywords (see expandTradeSingle). */
const INFER_TERMS_CAP = 64;

/**
 * Spanish trade terms (owner 2026-10-28: Puerto Rico's ASG portal posts every
 * title in Spanish). Added AFTER the English list and outside its
 * MAX_EXPANDED_TERMS cap, so no English term is displaced. Accent-free stems
 * ("construcci" for construcción/construccion) where a word has an accent, and
 * phrases where a single word is too broad ("seguridad" alone is in agency
 * names; "guardias de seguridad" is the service).
 */
export const SPANISH_TRADE_TERMS: Readonly<Record<string, readonly string[]>> = {
  construction: [
    "construcci", "remodelaci", "rehabilitaci", "demolici", "restauraci",
    "impermeabilizaci", "pavimentaci", "asfalto", "techado",
  ],
  "janitorial-cleaning-services": ["limpieza", "conserjer"],
  "landscaping-grounds": [
    "jardiner", "desyerbo", "mantenimiento de áreas verdes", "mantenimiento de areas verdes", "corte de grama", "poda de árboles", "poda de arboles",
  ],
  "hvac-mechanical": ["acondicionado", "acondicionadores de aire", "climatizaci", "refrigeraci"],
  "security-guards-patrol": ["guardias de seguridad", "servicios de seguridad", "vigilancia"],
  "trucking-hauling": ["acarreo"],
  "solid-waste-collection": ["desperdicios", "recogido de basura"],
};
export const MAX_SPANISH_TERMS = 12;

/**
 * OWNER PRECISION CONSTRAINT (09-07) — structurally enforced.
 *
 * Ultra-generic trade words that are NEVER sufficient alone as a match term.
 * Expansion must increase recall while REQUIRING meaningful category/NAICS
 * evidence; a bare generic word ("transport", "delivery") that could appear in
 * ANY solicitation must never carry a match by itself.
 *
 * Enforcement is single-point: expandTrade() filters these out of
 * expansion.terms, so tradeTextIncludes / tradeProvenanceFor /
 * tradeKeywordPred all inherit the rule for free — no downstream matcher can
 * ever match on a generic word alone, even if a FUTURE registry entry lists
 * one as a synonym. The evidence paths stay open: specific terms
 * (freight, truckload, hauling, ltl, ...) match on text, and the implied
 * NAICS codes match via the naics_code = ANY() branch.
 *
 * Deliberately NOT blocked: "freight" (specific trucking/NAICS-484121 word,
 * not generic to procurement) and specific multi-word phrases that merely
 * CONTAIN a generic word ("freight transportation", "delivery service",
 * "motor carrier" — phrase-substring hits are specific enough to keep).
 * The visitor's VERBATIM original term is also never filtered (terms[0]) —
 * a literal query keeps today's precision/behavior; only ADDED synonyms are
 * subject to the blocklist. When in doubt, this list errs toward precision.
 */
export const GENERIC_TRADE_TERMS: Set<string> = new Set([
  "transport",
  "transportation",
  "delivery",
  "deliveries",
  "deliver",
  "delivering",
  "shipping",
  "ship",
  "shipped",
  "moving",
  "move",
  "mover",
  "movers",
  "carrier",
  "carriers",
  "truck",
  "trucks",
  "logistics",
  "cleaning",
  // OWNER 09-21 (R3, audit §2.2 + QA F8 fold-in): bare "sanitation" was held
  // OUT of every synonym set while the audit's precision work was in progress.
  // It is now a CURATED janitorial term (the owner's category list names
  // sanitation as janitorial work), so it is no longer listed here; the
  // purchased-service-only guards that keep the amplifier risk bounded live in
  // trade-classification.ts (product-buy + specialty-cleaning vetoes) and in
  // purchasedServiceVeto below. The SPECIFIC phrase "restroom sanitation" and
  // bare "cleaning" are unchanged: "cleaning" stays generic here.
  "service",
  "services",
  "support",
  "supply",
  "supplies",
]);

/** A registry entry: one industry key → procurement synonyms + NAICS codes. */
export interface TradeAliasEntry {
  /** Display key for the why-line ("Trucking/Hauling") — honest, generic. */
  label: string;
  /** Case-insensitive expansion terms (lowercased at use). */
  synonyms: string[];
  /** 6-digit NAICS codes implied by the industry (all must exist in
   *  NAICS_NAMES — validated at module load so a typo fails fast). */
  naics: string[];
  /** OWNER 09-15 (arrangement-intent): when true, ONLY exact synonym hits
   *  resolve to this entry — the first-word prefix STEM never applies. Used by
   *  the Logistics trade: NAICS 488510 "Freight Transportation Arrangement" is
   *  for businesses that ARRANGE freight (brokers/forwarders/3PLs), so 488510
   *  must bind only for the exact arrangement phrases ("freight broker",
   *  "freight forwarder", "3PL", "third party logistics", …). A generic
   *  "freight <noun>" query must NOT inherit this entry via the stem — bare
   *  "freight" is a CARRIER business (trucking), not an arranger. */
  exactOnly?: boolean;
}
/**
 * RELATED-work concept terms (owner v6.1): adjacent work is NEVER a default
 * janitorial/trucking match — these terms drive ONLY the explicitly labeled
 * "Related opportunities" section. Remediation/specialty cleaning and
 * epoxy-floor installation are NOT substitutes for routine custodial services,
 * so they must never satisfy a "janitorial" search; they surface in the
 * related section when their row is open and located in the requested state.
 */
export const RELATED_TRADE_TERMS: Record<string, string[]> = {
  janitorial: [
    "remediation",
    "specialty cleaning",
    "epoxy",
    "floor coating",
    "floor installation",
    "abatement",
    "mold remediation",
  ],
  trucking: [
    "moving services",
    "warehousing",
    "storage and distribution",
    "equipment relocation",
    // Owner 2026-11-07: VDOT's M7B snow contracts hire trucks with plows, often from
    // owner-operators; towing is adjacent hauling work. Related only, never a default
    // trucking match. ("debris removal" was left out: it pulled in grass-cutting jobs.)
    "m7b",
    "m-7b",
    "snow removal equipment",
    "emergency towing",
    "towing services",
  ],
};
// "hauling" is the other word trucking contractors search with.
RELATED_TRADE_TERMS.hauling = RELATED_TRADE_TERMS.trucking;

/**
 * GENERIC industry-keyed expansion registry — seeded with the
 * trucking/hauling/logistics vertical (owner spec), overlaid on the infer map:
 * a `synonym` is matched when it equals a curated infer keyword OR the
 * industry's own term list; the NAICS set comes from the infer map's codes
 * plus the industry's explicit codes. Adding a NEW industry = adding one entry
 * here — engines, sender, bid-alerts, and provenance all light up without any
 * engine change.
 */
export const TRADE_ALIASES: Record<string, TradeAliasEntry> = {
  "trucking-hauling": {
    label: "Trucking/Hauling",
    synonyms: [
      "trucking",
      "hauling",
      "truck",
      "truckload",
      "ltl",
      "less than truckload",
      "freight",
      "freight shipping",
      "freight hauling",
      "freight transportation",
      "motor carrier",
      "equipment transport",
      "dry van",
      "flatbed",
      // OWNER 09-21 (R3, audit §2.2): "drayage" resolved to NOTHING before this
      // change, although it is literal motor-freight/port-haulage language (and
      // a real PSC V112 notice we hold: "Justification & Approval for Drayage
      // Services in Germany").
      "drayage",
      // Owner 2026-11-07 ("Recent search only showed 6 trucking bids in VA"): hauling work
      // that public buyers word without "trucking" (VDOT "Delivered Aggregate", "Roll-Off
      // Dumpster Rentals", biosolids). "...hauling" titles already match "hauling". A truck or
      // dumpster BUY stays out via serviceTradeMismatch / isProductBuy.
      "delivered aggregate",
      "dump truck",
      "roll-off",
      "roll off",
      "biosolids",
    ],
    // Owner 09-13 breadth expansion: full trucking-adjacent NAICS family. All
    // codes are present in NAICS_NAMES (module-load validation enforces it).
    // Owner 09-14 task: + 484220 Specialized Freight (except Used Goods)
    // Trucking, Local (real code) — "hauling" is registered as a searchable
    // Trucking term (it already resolves here via the synonym list) and now also
    // implies the LOCAL specialized-freight code 484220 alongside the kept
    // codes 484110/484121/484122/484230. 492110 stays (owner-ratified 09-13
    // breadth): 492110 is therefore deliberately implied by BOTH trucking and
    // the Delivery trade below — 492110-family rows on a TRUCKING scan keep
    // their documented "Related logistics — courier delivery" subtype, while on
    // a DELIVERY scan they are the intended default (see tradeExpresslyCourier).
    // Owner 09-15: the term "logistics" was REMOVED from this entry's synonyms
    // (it is its own trade now, implying 488510 only) and "delivery service" was
    // MOVED to the Delivery trade (so a bare "delivery" query can never stem
    // into the trucking code set) — the freight-trucking codes stay exactly as
    // they were. Key renamed trucking-hauling-logistics → trucking-hauling to
    // match what the entry now covers.
    // Owner 2026-10-16: + 491110 so USPS mail-route (CDS) contracts, which carry
    // no trucking words in their titles, appear on a trucking search.
    naics: ["484110", "484121", "484122", "484210", "484220", "484230", "492110", "491110"],
  },
  // Owner 09-13 (radar zero-results): janitorial vertical. The term set is the
  // owner's exact curated procurement language — deliberately NO bare
  // "cleaning" (ultra-generic: "ROD,CLEANING,SMALL ARM" is munitions work, not
  // janitorial). The precision filter below (GENERIC_TRADE_TERMS) enforces the
  // same rule structurally for every registry entry.
  "janitorial-cleaning-services": {
    label: "Janitorial/Cleaning",
    synonyms: [
      "janitorial",
      // OWNER 09-21 (R3, audit §2.2): the three most natural buyer phrasings all
      // resolved to NOTHING before this change ("cleaning services" was the
      // worst gap — the phrasing a buyer actually types). They are placed early
      // so they can never be pushed out of the expansion cap.
      "janitorial services",
      "custodial services",
      "cleaning services",
      "custodial",
      "commercial cleaning",
      "building cleaning",
      "housekeeping",
      "floor care",
      "carpet cleaning",
      "restroom sanitation",
      // OWNER 09-21 trade-term fold-in (QA F8): bare "sanitation" is a
      // janitorial term per the owner's category list (restroom/facility
      // sanitation with refuse removal, street cleaning, recycling, septic/
      // sewer and snow removal). It is a CURATED term here (and no longer in
      // GENERIC_TRADE_TERMS), so a "sanitation" scan resolves to this entry and
      // implies 561720. The purchased-service-only guards still hold on the
      // other side: the classification veto (isProductBuy + the specialty-only
      // veto) keeps "sanitation supplies"/"septic tank sanitation" out of the
      // Janitorial CATEGORY (trade-classification.ts), and a text hit is
      // vetoed by purchasedServiceVeto below exactly like "cleaning services".
      "sanitation",
      "window cleaning",
      // OWNER 2026-10-17 (janitorial audit): everyday city / school-district
      // phrasings that matched nothing before ("Window Washing Services", "Day
      // Porter Services", "Disinfection and Sanitizing Services", "Post-
      // Construction Cleaning", "Restroom Cleaning and Trash Removal",
      // "Pressure Washing Services").
      "window washing",
      "day porter",
      "disinfection",
      "sanitizing",
      "post-construction cleaning",
      "restroom cleaning",
      "pressure washing",
      "power washing",
      // Owner 2026-11-05 (Elite Labor, NC commercial cleaning).
      "high dusting",
      "floor stripping",
      "floor waxing",
      "floor maintenance",
      "carpet shampoo",
      // Owner 2026-11-08 (Ohio janitorial check): "Trauma Cleaning IDIQ" (crime-scene /
      // biohazard cleanup) is specialty cleaning work that matched nothing.
      "trauma cleaning",
      "biohazard cleaning",
      "crime scene cleaning",
      // Owner 2026-11-30 (his janitorial list): the title phrases not already here. "office cleaning" is
      // left out: it pulled the office-administration search into janitorial, and "cleaning services"
      // already catches those titles.
      "strip and wax",
      "porter service",
    ],
    naics: ["561720"],
  },
  /**
   * OWNER 2026-10-17 — HVAC (audit). Until now an "HVAC" scan used only the
   * NAICS 238220 infer keywords, which miss the equipment words public bids are
   * titled with: "Rooftop Unit Replacement", "RTU Replacement", "Cooling Tower
   * Maintenance", "Air Handler Replacement", "Furnace Replacement", "Heat Pump
   * Installation", "Mini-Split Installation", "Refrigeration Maintenance",
   * "Building Automation System Upgrade", "Geothermal Heat Pump". Same NAICS;
   * the 238220 keywords still ride along (recall can only grow).
   */
  /**
   * OWNER 2026-11-02 ("lets stick to just welding"): a Waco welder searched
   * "Welding" from Facebook. Welding bids are titled "Welding Services",
   * "Welding and Fabrication", "Metal Fabrication", "Welding Repair". NAICS
   * 238120 (structural steel contractors) is the closest trade code. No bare
   * "fabrication" (it is also data, document and claims fabrication).
   */
  "welding-fabrication": {
    label: "Welding & Metal Work",
    synonyms: [
      "welding",
      "welder",
      "welders",
      "welding services",
      "welding repair",
      "metal fabrication",
      "steel fabrication",
      "welding and fabrication",
      "fabrication and welding",
      "structural steel",
      // Owner 2026-11-02 ("so how do we get more welding jobs"): governments
      // post the job, not the word "welding". Specific metal-work phrases only;
      // no bare "metal", "steel", "gate" or "guardrail" (steel purchases and
      // highway guardrail installs are not welding-shop work).
      "handrail",
      "handrails",
      "hand rail",
      "railing",
      "railings",
      "steel stair",
      "steel stairs",
      "metal stair",
      "metal stairs",
      "ornamental iron",
      "wrought iron",
      "iron fence",
      "iron fencing",
      "metal gate",
      "metal gates",
      "steel gate",
      "steel gates",
      "miscellaneous metals",
      "misc metals",
      "steel repair",
      "steel repairs",
      "tank repair",
      "container repair",
      "dumpster repair",
      "trailer repair",
      "steel grating",
      "metal grating",
      "catwalk",
    ],
    naics: ["238120"],
  },
  /**
   * Excavation & Site Work (owner 2026-11-03: a Greenwood, SC visitor searched
   * "Excavation" in SC and got 2 matches). With no entry, excavation fell back
   * to a short NAICS 238910 word list and missed the way governments post the
   * job: site work, clearing and grubbing, culverts, ditches, trenching,
   * drainage, ponds, water and sewer mains. Phrases only; no bare "pipe",
   * "drain" or "pond". Equipment buys and rentals are vetoed below.
   */
  // Owner 2026-11-04: a Seattle visitor searched "Flooring · WA" and got 6. The
  // trade only knew flooring / floor covering / floor installation / terrazzo,
  // so "Purchase and Install of Carpet", "VCT Replacement" or "Gym Floor
  // Refinishing" never matched. Carpet CLEANING stays out (serviceTradeMismatch).
  "flooring": {
    label: "Flooring",
    synonyms: [
      "flooring",
      "floor covering",
      "floor coverings",
      "floor installation",
      "floor replacement",
      "floor repair",
      "floor refinishing",
      "floor resurfacing",
      "floor coating",
      "epoxy floor",
      "carpet",
      "carpeting",
      "carpet tile",
      "vinyl tile",
      "vinyl flooring",
      "luxury vinyl",
      "lvt",
      "vct",
      "sheet vinyl",
      "resilient flooring",
      "rubber flooring",
      "ceramic tile",
      "porcelain tile",
      "floor tile",
      "tile flooring",
      "hardwood floor",
      "wood floor",
      "gym floor",
      "gymnasium floor",
      "polished concrete",
      "terrazzo",
      // Owner 2026-11-04 (a $5 flooring customer, WA/ID/MT): a building's
      // "- Tiling" bid package is floor and wall tile work.
      "tiling",
      "tile work",
      "tile installation",
    ],
    naics: ["238330"],
  },
  "excavation-sitework": {
    label: "Excavation & Site Work",
    synonyms: [
      "excavation",
      "excavating",
      "earthwork",
      "earth work",
      "site work",
      "sitework",
      "site preparation",
      "site prep",
      "site development",
      "site improvements",
      "grading",
      "regrading",
      "land clearing",
      "clearing and grubbing",
      "grubbing",
      "dirt work",
      "fill dirt",
      "backfill",
      "trenching",
      "culvert",
      "culverts",
      "ditch cleaning",
      "ditch maintenance",
      "ditching",
      "drainage improvement",
      "drainage improvements",
      "drainage repair",
      "storm drain",
      "storm sewer",
      "stormwater pipe",
      "detention pond",
      "retention pond",
      "pond construction",
      "water main",
      "sewer main",
      "sewer line",
      "water line installation",
      "underground utility",
      "underground utilities",
      "erosion control",
    ],
    naics: ["238910"],
  },
  "hvac-mechanical": {
    label: "HVAC",
    synonyms: [
      "hvac",
      "heating and cooling",
      "rooftop unit",
      "rtu",
      "cooling tower",
      "air handler",
      "furnace",
      "heat pump",
      "mini-split",
      "mini split",
      "refrigeration",
      "building automation",
      "geothermal",
      // Owner 2026-11-07: "Computer Room Air Conditioner (CRAC) System Replacement".
      "air conditioner",
    ],
    naics: ["238220"],
  },
  /**
   * OWNER 09-15/09-16 — LANDSCAPING → NAICS 561730 Landscaping Services
   * (real Census code, owner's everyday-service set).
   *
   * Same curated procurement treatment janitorial already had: the language
   * procurement actually uses for this work ("lawn care", "lawn mowing",
   * "grounds maintenance", "snow removal", …) resolves HERE, to 561730, and to
   * no other code. The synonym set is deliberately a SUPERSET of the
   * pre-existing naics-infer keywords for 561730 (landscaping, landscape,
   * landscaper, lawn, grounds maintenance, grounds keeping, snow removal), so a
   * "landscaping" scan keeps every term it already matched on — recall can only
   * grow, never shrink — and the first-word stem additionally lets the real
   * query forms "landscaping services" / "snow plowing" / "lawn mowing" resolve.
   *
   * Precision note (same rule as janitorial, which keeps no bare "cleaning"):
   * the generic words are already structurally filtered by GENERIC_TRADE_TERMS
   * (whole-term match), and no synonym here is a word that could carry a match
   * on its own outside landscape work.
   */
  "landscaping-grounds": {
    label: "Landscaping/Grounds",
    synonyms: [
      "landscaping",
      "landscape",
      "landscaper",
      "lawn",
      "lawn care",
      "lawn maintenance",
      "lawn mowing",
      "grounds maintenance",
      "grounds keeping",
      "groundskeeping",
      "snow removal",
      // Owner 2026-11-23 ("check snow"): winter is when a landscaper plows. Of 19 open snow service
      // jobs in Pennsylvania, 12 were missing from a landscaping search because their titles say
      // "Snow & Ice Removal" or "Snow Plowing", not "snow removal". Services only: none of these
      // phrases matches a salt, ice-melt or equipment purchase.
      "snow plowing",
      "snow and ice removal",
      "snow & ice removal",
      "snow and ice control",
      "snow & ice control",
      // Owner 2026-10-27: mowing, tree and brush titles carry no "lawn" or
      // "landscap" (e.g. "Landfill Vegetation Mowing and Brush Removal").
      "mowing",
      "tree trimming",
      "tree removal",
      "tree replacement",
      "brush removal",
      // Owner 2026-11-07 (trade search check): grounds work worded without "landscap"/"lawn".
      "irrigation system",
      "irrigation maintenance",
      "irrigation repair",
      "irrigation services",
      "herbicide",
      "turf management",
      "athletic field maintenance",
      "litter removal",
      "litter pickup",
      "litter abatement",
      "vegetation management",
      "debrushing",
    ],
    naics: ["561730"],
  },
  /**
   * OWNER 09-15/09-16 — SECURITY GUARDS → NAICS 561612 Security Guards and
   * Patrol Services (real Census code, owner's everyday-service set).
   *
   * `exactOnly` (the same mechanism the owner's 09-15 arrangement-intent ruling
   * put on Logistics/488510). "security" on its own is GENERIC: it is a
   * category stamp on everything from market research to food delivery — those
   * are exactly the rows #387 had to demote — and the prefix stem on "guard"
   * would also drag in guardrail/guard-station procurement, which is
   * construction work, not protective services. So this trade binds ONLY for
   * the exact guard-intent phrases below; a bare "security" (or "guards",
   * "patrol") query keeps EXACTLY today's behavior (verbatim-text matching plus
   * the pre-existing 561612 infer keywords), and nothing can inherit this entry
   * through the stem.
   *
   * SEPARATION — 561612 vs 561621 (owner 09-15):
   *   561612 Security Guards and Patrol Services = PEOPLE who guard
   *     (guards / officers / patrols / armed / unarmed / badge guards);
   *   561621 Security Systems Services = SYSTEMS
   *     (security systems, access control, CCTV, surveillance, alarm systems).
   * Not one synonym here mentions a system, an alarm, access control, CCTV or
   * surveillance, and no 561621 phrase is an exact synonym of this entry — so
   * the two payloads are disjoint in BOTH directions (proven at payload level
   * in the regression suite).
   *
   * The list is deliberately held at 8 phrases: expansion terms are capped at
   * MAX_EXPANDED_TERMS (12) and the two guard phrases that are ALSO infer
   * keywords ("security guard", "armed guard") additionally inherit the infer
   * keyword set — keeping the curated list at 8 means no previously-matched term
   * is ever pushed out of the cap. Plural/query variants of a multi-word phrase
   * ("security officers", "armed guards") are covered by substring matching of
   * the singular term; the plural QUERY forms users actually type are listed.
   */
  "security-guards-patrol": {
    label: "Security Guards/Patrol",
    exactOnly: true,
    synonyms: [
      "security guard",
      "security guards",
      "security officer",
      "guard services",
      "armed guard",
      "armed guards",
      "unarmed guard",
      "badge guard",
      // Owner 2026-11-07: "Unarmed Security Services", "24 Hour Armed Security Services".
      "armed security",
      "unarmed security",
      // Owner 2026-11-08 (a "security guard" search in Ohio found 0 while "2027 Security Services
      // at Recreation Centers, Pools, and Playgrounds" was open): guard work named by the place
      // guarded, and escort/patrol/event wording. Never bare "security services" (IT security).
      "security services at",
      // Owner 2026-11-09 (Georgia security guard read 0 in-state): Athens-Clarke "On-Site Security
      // Services Task Order Contract", City of Atlanta "On Call P.O.S.T Certified Security Services".
      "on-site security services",
      "onsite security services",
      "on site security services",
      "certified security services",
      "security escort",
      "security escorts",
      "security patrol",
      "event security",
      // Owner 2026-11-28 ("we need more security guard jobs nationwide"): open guard jobs the page
      // did not show: "Security Services for Silas Bronson & Branch Libraries" (CT), "Car Park
      // Facility Roving Security Services" (MO), "Temporary Security Staffing" (NYC), "Site Security
      // Services" (CO), "Alarm System Monitoring, Maintenance & Guard Service" (MO). Still never bare
      // "security services"; computer security under these phrases is dropped in serviceTradeMismatch.
      "security services for",
      "roving security",
      "security staffing",
      "site security services",
      "guard service",
      // Owner 2026-11-30 (his list, for a guard search near Cicero, Illinois): patrol, watchman,
      // crossing guard and fire watch work. "security guard", "unarmed" and "armed security" were
      // already here. These match on every source, the Bonfire boards included.
      "patrol service",
      "patrol services",
      "watchman",
      "crossing guard",
      "fire watch",
      // His second list the same night: patrol and post wording used around Chicago.
      "roving patrol",
      "mobile patrol",
      "access control officer",
      "station security",
      "protective service",
    ],
    naics: ["561612"],
  },
  /**
   * OWNER 09-16 — FACILITIES SUPPORT → NAICS 561210 Facilities Support Services
   * (real Census code; the 4th of the owner's five everyday-service codes named
   * 09-15 — the set the old 120-code datalist window cut off).
   *
   * Same curated procurement treatment janitorial/landscaping/security already
   * had: the language procurement actually uses for base/facility OPERATIONS
   * MANAGEMENT ("facilities support", "facilities management", "integrated
   * facilities", "base operations support", …) resolves HERE, to 561210, and to
   * no other code. The first-word stem additionally lets the real query forms
   * ("facilities support services", "facility operations services", "base
   * operations support services") resolve, exactly as landscaping's stem
   * resolves "snow plowing".
   *
   * SUPERSET of the pre-existing 561210 infer keywords (recall can only grow):
   * four of the five are curated synonyms here — facilities support, facilities
   * management, building maintenance, integrated facilities. The fifth,
   * "janitorial management", is deliberately NOT repeated in this entry even
   * though the infer map maps it to 561210: its first word is a stem into the
   * JANITORIAL entry ("janitorial"), so making it an exact synonym here would
   * (a) strip 561720 from that phrase and (b) pull 561210 into a plain "janitor"
   * query — the exact bleed this entry must not create. It keeps resolving to
   * 561210 through the infer map, unchanged (pinned in the regression suite), and
   * the superset rule's purpose still holds structurally: every curated
   * facilities phrase's expansion carries all five 561210 infer keywords,
   * because the implied code 561210 pulls its infer keyword list (asserted).
   *
   * SEPARATION — 561210 vs 561720 (janitorial) vs 561110 (office admin):
   *   561210 = BROAD base-operations / facility-operations MANAGEMENT
   *     (facilities / facility management, integrated facilities, facilities
   *     and base operations, facilities maintenance, building maintenance);
   *   561720 Janitorial Services = the CLEANING work itself
   *     (custodial, commercial cleaning, floor care, restroom sanitation,
   *     window cleaning, …);
   *   561110 Office Administrative Services = office admin
   *     (office administrative, administrative services, office services).
   * Not one synonym here is a cleaning-service phrase and not one 561720/561110
   * phrase is an exact synonym of this entry, so the payloads are disjoint in
   * BOTH directions (proven at payload level in the regression suite).
   *
   * Precision: no synonym is a bare "facilities" or "maintenance" (the same rule
   * that keeps janitorial free of bare "cleaning") — every term is a compound
   * phrase procurement actually writes, and GENERIC_TRADE_TERMS structurally
   * filters whole-term generics out of the match set. The list is held at 8
   * compound phrases so that no OTHER query's 12-term expansion cap is disturbed
   * — the 437-query before/after diff shows zero code losses and zero term
   * losses everywhere except the one documented phrase below.
   *
   * DOCUMENTED SIDE EFFECT of exact-hit-wins (see expandTrade): "building
   * maintenance" is BOTH a curated synonym here and a first-word stem into the
   * janitorial entry ("building cleaning"). As an exact curated phrase it now
   * binds exactly — 561210 + 561790 (its two pre-existing infer owners) — so the
   * 561720 that it used to inherit through that stem is gone, which is what the
   * infer map always said this phrase is (building maintenance is not janitorial
   * cleaning). No cleaning-only query and no janitorial match TERM changed: the
   * regression suite pins both this binding and the untouched 561720 payload.
   */
  /**
   * OWNER 2026-10-02 — LAUNDRY/LINEN → NAICS 812320 Drycleaning and Laundry
   * Services, 812331 Linen Supply, 812332 Industrial Launderers (real codes).
   *
   * A real Radar visitor searched "Laundry services" nationwide and found 3
   * matches: with no curated entry the query was verbatim text only and implied
   * no NAICS code. Government laundry and linen contracts (VA medical centers,
   * military installations, corrections) are written as "laundry services",
   * "linen services", "linen supply", "uniform rental", "dry cleaning".
   *
   * Precision: no bare "linen" (a DLA supply line "LINEN, BED" is a product
   * buy, not a service) and no bare "uniform" (uniform PURCHASES are apparel).
   * Laundry stays out of the Janitorial category (trade-classification.ts
   * already treats laundry as a different purchased service).
   */
  "laundry-linen": {
    label: "Laundry/Linen",
    synonyms: [
      "laundry",
      "laundry services",
      "linen services",
      "linen service",
      "linen supply",
      "industrial laundry",
      "uniform rental",
      "dry cleaning",
    ],
    naics: ["812320", "812331", "812332"],
  },
  // Owner 2026-12-06 ("all"): elevator and pest-control contracts are recurring service work that
  // sat in "Other" (106 and 49 open state and local bids that day). Phrase-only, so neither stems.
  "elevator-services": {
    label: "Elevator Maintenance/Repair",
    exactOnly: true,
    synonyms: [
      "elevator maintenance",
      "elevator repair",
      "elevator repairs",
      "elevator service",
      "elevator services",
      "elevator modernization",
      "elevator inspection",
      "elevator and escalator",
      "escalator maintenance",
      "elevator",
    ],
    naics: ["238290"],
  },
  "pest-control": {
    label: "Pest Control",
    exactOnly: true,
    synonyms: [
      "pest control",
      "pest control services",
      "pest management",
      "integrated pest management",
      "exterminating",
      "extermination",
      "exterminator",
      "termite control",
      "termite treatment",
      "mosquito control",
      "rodent control",
    ],
    naics: ["561710"],
  },
  "facilities-support-services": {
    label: "Facilities Support/Operations",
    synonyms: [
      "facilities support",
      "facilities management",
      "facility management",
      "integrated facilities",
      "facilities operations",
      "facilities maintenance",
      "building maintenance",
      "base operations support",
    ],
    naics: ["561210"],
  },

  /**
   * OWNER 09-16 — SOLID WASTE COLLECTION → NAICS 562111 Solid Waste Collection
   * (real Census code; the 5th and last of the owner's five everyday-service
   * codes named 09-15).
   *
   * `exactOnly` — the same mechanism the owner's 09-15 arrangement-intent ruling
   * put on Logistics/488510 and #391 put on Security Guards. "waste" is a prefix
   * stem onto everything waste-adjacent (waste management, hazardous waste,
   * wastewater, waste disposal) and "trash"/"garbage" are single generic nouns,
   * so 562111 binds ONLY for the exact collection/hauling phrases below: a bare
   * "waste" query keeps EXACTLY today's behavior (no code implied) and nothing
   * can inherit this entry through the stem.
   *
   * SUPERSET: the synonym set contains every pre-existing 562111 infer keyword
   * (solid waste, waste collection, waste hauling, trash, garbage, refuse,
   * rubbish), so a "solid waste" scan keeps every term it already matched on —
   * recall can only grow — plus the collection phrases procurement uses. The
   * list is deliberately held at MAX_EXPANDED_TERMS (12), the same cap
   * discipline Security Guards applies: every entry is BOTH a curated match term
   * and a query form, and a 13th term would push a real term (and a pre-existing
   * infer keyword) out of the cap on some queries. Longer/shorter variants users
   * type ("waste collection services") still match by substring of the shorter
   * phrase once it resolves.
   *
   * SEPARATION — 562111 vs the other 562x codes:
   *   562111 = collection/hauling of MUNICIPAL SOLID WASTE (trash, garbage,
   *     refuse, rubbish, solid waste collection/hauling);
   *   562112 = HAZARDOUS waste collection, 562119 = other waste collection;
   *   562212 / 562219 = landfill and waste DISPOSAL;
   *   562920 = recycling / materials recovery.
   * Not one synonym here mentions hazardous, disposal, landfill or recycling,
   * and no 5621xx-other / 5622xx / 5629xx phrase is an exact synonym of this
   * entry — the payloads are disjoint in BOTH directions (proven at payload
   * level in the regression suite).
   */
  "solid-waste-collection": {
    label: "Solid Waste/Collection",
    exactOnly: true,
    synonyms: [
      "solid waste",
      "solid waste collection",
      "municipal solid waste",
      "waste collection",
      "waste hauling",
      "trash",
      "trash collection",
      "garbage",
      "garbage collection",
      "refuse",
      "refuse collection",
      "rubbish",
      // Owner 2026-11-07: container service worded without "waste".
      "roll-off",
      "roll off",
      "dumpster",
      "recycling collection",
    ],
    naics: ["562111"],
  },
  /**
   * OWNER 09-15 — DELIVERY → NAICS 492110 (Couriers and Express Delivery
   * Services). The DEFAULT implied code for delivery work is 492110 ONLY.
   *
   * The freight-trucking 484xxx codes are deliberately NOT part of default
   * delivery: a "delivery" search must never silently become a trucking search.
   * Freight delivery is modeled by the explicit SUB-TERM entry directly below
   * ("freight delivery"), which adds the 484xxx freight-trucking codes on top of
   * 492110 — using the registry's existing lookup (direct synonym hit), the same
   * mechanism every other trade uses. No new machinery.
   *
   * "delivery service" MOVED here from the trucking entry (owner 09-15): while it
   * lived in trucking, the documented stem rule ("delivery" is the first word of
   * the "delivery service" synonym) made a bare "delivery" query pull the whole
   * trucking set — exactly the coupling the owner asked to remove.
   */
  "delivery-couriers": {
    label: "Delivery/Couriers",
    synonyms: [
      "delivery",
      "deliveries",
      "courier",
      "couriers",
      "courier service",
      "courier services",
      "express delivery",
      "package delivery",
      "parcel delivery",
      "delivery service",
      "delivery services",
    ],
    naics: ["492110"],
  },
  /**
   * OWNER 09-15 — FREIGHT DELIVERY sub-term: the CONDITIONAL half of the
   * Delivery trade. When — and only when — the selected work is FREIGHT delivery
   * ("freight delivery" / "freight delivery service(s)"), the freight-trucking
   * codes 484110/484121/484122/484220/484230 ride ALONGSIDE the delivery
   * default 492110 (the owner's "freight delivery adds the 484xxx codes").
   *
   * Nothing else changes: the term is an ordinary registry entry, so
   * expandTrade's existing direct-synonym lookup resolves it and the freight
   * codes are already validated against NAICS_NAMES at module load.
   */
  "freight-delivery": {
    label: "Freight Delivery",
    synonyms: [
      "freight delivery",
      "freight delivery service",
      "freight delivery services",
    ],
    naics: ["492110", "484110", "484121", "484122", "484220", "484230", "491110"],
  },
  /**
   * OWNER 2026-10-16 — USPS MAIL ROUTES → NAICS 491110. Contract Delivery
   * Service (CDS) / highway contract routes are hauled by small trucking and
   * courier operators, but their titles read "Contract Delivery Service (CDS)
   * HCR 935C2 Palmdale CA", so they need their own phrasing to be found.
   */
  "usps-mail-routes": {
    label: "USPS Mail Routes",
    synonyms: [
      "mail route",
      "mail routes",
      "mail hauling",
      "mail haul",
      "mail contract",
      "contract delivery service",
      "highway contract route",
      "postal route",
      "usps route",
      "usps contract",
    ],
    naics: ["491110"],
  },
  /**
   * OWNER 09-14/09-15 — LOGISTICS → NAICS 488510 Freight Transportation
   * Arrangement (real code, registered in NAICS_NAMES).
   *
   * "logistics" is its OWN trade from 09-15 on. It was a synonym inside the
   * trucking entry during the 09-13 breadth fix; it was removed there so the
   * term resolves to exactly ONE trade instead of two (trucking keeps all of its
   * codes — nothing else about trucking changed).
   *
   * STRICT SEPARATION (owner add-on 09-15): 488510 is the ONLY code implied
   * here. Logistics is NOT warehousing — 493110 is never added to a logistics
   * scan — and the Warehousing trade below never adds 488510. The two verticals
   * do not imply each other in either direction.
   *
   * ARRANGEMENT-INTENT ONLY (owner 09-15 ruling): NAICS 488510 is for businesses
   * that ARRANGE freight transportation (brokers / forwarders / 3PLs) — a
   * trucking company CARRIES freight. So this entry is `exactOnly`: 488510 binds
   * ONLY for the exact arrangement phrases below ("freight broker", "freight
   * brokerage", "freight forwarder", "freight forwarding", "3PL", "third party
   * logistics" / "third-party logistics", "freight transportation arrangement").
   * Bare "freight" and generic "freight <noun>" queries ("freight delivery",
   * "freight shipping", "freight hauling", "freight transportation") are
   * CARRIER intent and resolve to Trucking/Delivery with NO 488510 — the stem
   * rule can never pull this entry in.
   */
  "logistics-freight-arrangement": {
    label: "Logistics",
    exactOnly: true,
    synonyms: [
      "logistics",
      "freight transportation arrangement",
      "freight forwarding",
      "freight forwarder",
      "freight broker",
      "freight brokerage",
      "third party logistics",
      "third-party logistics",
      "3pl",
    ],
    naics: ["488510"],
  },
  /**
   * OWNER 09-15 — WAREHOUSING → NAICS 493110 General Warehousing and Storage.
   *
   * Warehousing is its own trade: "warehousing" (and the storage/distribution
   * language procurement actually uses) resolves HERE, to 493110, and is never
   * defaulted to logistics (488510 is not in this entry's naics list, and no
   * logistics synonym stems off these terms). 493110 stays available for
   * warehousing work exactly as the owner asked.
   */
  "warehousing-storage": {
    label: "Warehousing/Storage",
    synonyms: [
      "warehousing",
      "warehouse",
      "warehouses",
      "storage",
      "storage services",
      "distribution center",
      "distribution centers",
      "order fulfillment",
    ],
    naics: ["493110"],
  },
  // Owner 2026-10-23 ("we need more IT contracts in VA"): /contracts-in/virginia/
  // it-services listed 11 bids. Buyers title IT work "software", "cloud",
  // "help desk", "network services", "ERP"…, none of which the 541512/541519
  // keyword lists carried, so eVA rows (no NAICS) never matched; the federal
  // IT codes 541511/541513/518210 were missing too. exactOnly: only an IT
  // search resolves here, never a stem of another trade.
  "it-services": {
    label: "IT services",
    synonyms: [
      "it services",
      "information technology",
      "information technology services",
      "it support",
      "managed it services",
      "it managed services",
      "it staffing",
      "it consulting",
      "software",
      "software development",
      "software maintenance",
      "cloud services",
      "cloud computing",
      "cloud migration",
      "saas",
      "erp",
      "help desk",
      "service desk",
      "network services",
      "network infrastructure",
      "systems integration",
      "data center",
      "computer services",
      "technology services",
      // Owner 2026-10-30: a Fort Lauderdale visitor searched "IT services, FL"
      // and got 5 matches. Florida's MFMP rows carry no NAICS, and common IT
      // titles matched nothing: "Electronic Health Record (EHR) System",
      // "Cloud-Based Communications Platform", "Website Redesign and Hosting",
      // "Microsoft 365 Licenses", "IT Staff Augmentation", "Laptops and
      // Desktops". Specific phrases only: a bare "system", "platform" or
      // "management system" would pull in HVAC, stormwater and alarm work.
      "it staff",
      "cloud-based",
      "cloud based",
      "web hosting",
      "and hosting",
      "hosting services",
      "website",
      "web development",
      "web design",
      "web portal",
      "online portal",
      "microsoft 365",
      "office 365",
      "software licenses",
      "software license",
      "electronic health record",
      "ehr system",
      "case management system",
      "learning management system",
      "records management system",
      "document management system",
      "asset management system",
      "content management system",
      "customer relationship management",
      "crm system",
      "data analytics",
      "business intelligence",
      "computer hardware",
      "computer equipment",
      "laptops",
      "desktop computers",
      "network equipment",
      "wireless network",
    ],
    naics: ["541511", "541512", "541513", "541519", "518210"],
    exactOnly: true,
  },
  // Owner 2026-10-24: a Huntsville, AL visitor searched "construction" and got
  // 0 matches while the Alabama page counted 32 open construction-tagged bids.
  // Bare "construction" matched only titles containing the word, and the
  // category tag alone is too weak to trust, so Army work titled "Replace
  // Switchgear" or "Roof Replacement Bldg 5405" (Redstone Arsenal) never
  // matched. The federal construction NAICS codes (the same set the
  // construction spending pages use) plus the words buyers title construction
  // work with. exactOnly, so "construction cleaning" never stems into it.
  // Single specialty-trade words (roofing, paving, demolition, masonry) are
  // left out: a roofer searching "roofing" must not get every construction bid.
  "construction": {
    label: "Construction",
    // Title matching is by substring, so "construction" already covers "road
    // construction" etc. and "renovation" covers "renovations": no slot is
    // spent on those (the expansion is capped at MAX_EXPANDED_TERMS).
    synonyms: [
      "construction",
      "general contractor",
      "renovation",
      "design-build",
      "design build",
      "roof replacement",
      "reroofing",
      "repaving",
      "resurfacing",
      "widening",
      "intersection improvement",
      "drainage improvement",
      "storm shelter",
      "barracks",
      "bridge replacement",
      "site work",
      "sitework",
      "building repairs",
      "facility repairs",
      // Owner 2026-10-27 (new Arizona and county boards): titles that are
      // construction but carry none of the words above. Phrases only.
      "crack seal",
      "crack fill",
      "chip seal",
      "pavement replacement",
      "pavement marking",
      "manhole",
      "roof repair",
      "restroom upgrade",
      // Owner 2026-11-03 ("we need more construction bids in TX", "max inputs",
      // "increase the limit"): the job titles Texas cities, counties, ISDs and
      // TxDOT post that carried none of the phrases above.
      "sidewalk",
      "lift station",
      "ada improvement",
      "fire station",
      "park improvement",
      "concrete repair",
      "concrete replacement",
      "concrete paving",
      "building addition",
      "remodel",
      "parking garage",
      "parking lot",
      "hmac",
      // Owner 2026-11-04 ("we need more construction bids in VA"): VDOT's
      // paving schedules name the mix, not the word "paving".
      "plant mix",
      "latex modified",
      "cape seal",
      "slurry seal",
      "hot mix",
      "overlay",
      "seal coat",
      "sealcoat",
      "micro surfacing",
      "street rehabilitation",
      "street improvement",
      "street reconstruction",
      "road improvement",
      "reconstruction",
      "culvert",
      "low water crossing",
      "curb and gutter",
      "restroom facility",
      "water main",
      "waterline",
      "water line replacement",
      "sewer line",
      "sanitary sewer",
      "storm sewer",
      "wastewater treatment plant",
      "water treatment plant",
      "elevated storage tank",
      "ground storage tank",
      "pump station",
      "force main",
      "utility relocation",
      "retaining wall",
      "bridge rehabilitation",
      "detention pond",
      "drainage",
      "channel improvement",
      "hike and bike",
      "splash pad",
      "athletic field",
      "finish out",
      "finish-out",
      "buildout",
      "build-out",
      "tenant improvement",
      "asbestos abatement",
      "waterproofing",
      "foundation repair",
      "masonry",
      "paving",
      "asphalt",
      "site improvement",
      "facility improvement",
      "capital improvement",
      "taxiway",
      "runway",
      "hangar",
      "boat ramp",
      "bulkhead",
      "dredging",
    ],
    naics: ["236210", "236220", "237110", "237310", "237990", "238990"],
    exactOnly: true,
  },
  // Owner 2026-10-23: Virginia's Executive Directive 6 (statewide cyber plan,
  // Cyber Consortium) makes cybersecurity work a trade worth its own pages.
  // Phrase-only (no NAICS: cyber work is billed under the general IT codes,
  // which would pull in every IT bid) and exactOnly, so a "security guard" or
  // "information technology" search never stems into these terms.
  "cybersecurity": {
    label: "Cybersecurity",
    synonyms: [
      "cybersecurity",
      "cyber security",
      "cyber",
      "information security",
      "penetration testing",
      "vulnerability assessment",
      "vulnerability scanning",
      "managed security services",
      "intrusion detection",
      "endpoint protection",
      "zero trust",
    ],
    naics: [],
    exactOnly: true,
  },
  // Owner 2026-11-07 ("Zero results for a few bids"): a Virginia contractor's
  // "camera installation", "low voltage" and "cable installation" Radar searches
  // found nothing, though "cctv" / "access control" did. Plain-English camera
  // phrases now reach the same security-systems family (561621, NAICS for
  // security system installers). exactOnly, so "security guard" never stems in.
  "security-cameras": {
    label: "Security Cameras/Access Control",
    synonyms: [
      "security cameras",
      "security camera",
      "camera installation",
      "camera installations",
      "camera system",
      "camera systems",
      "surveillance cameras",
      "surveillance camera",
      "video surveillance",
      "access control",
      "cctv",
    ],
    naics: ["561621"],
    exactOnly: true,
  },
  // Owner 2026-11-07 ("Do 1,2"): the 60-day Radar search log showed these trades
  // matching only their literal word ("siding", "gutters", "insulation", "well
  // service" found 0-3 bids), and "window replacement" stemmed into janitorial
  // (its "window cleaning"). Each now has the phrases bids actually use.
  // Owner 2026-11-07 (trade search check): electrical, plumbing and painting searches only had their
  // NAICS infer words, so generator, lighting, signal, backflow, water heater and recoating jobs were
  // missed. Phrase-only (exactOnly) so a stem never widens them.
  "electrical-contracting": {
    label: "Electrical",
    synonyms: [
      "electrical", "electrician", "electrical contractor", "electrical services", "electrical repairs",
      "electrical wiring", "wiring", "electrical systems",
      "generator installation", "generator repair", "generator replacement", "generator maintenance",
      "generator inspection", "emergency generator", "standby generator", "diesel generator",
      "transformer replacement", "switchgear", "street lighting", "lighting retrofit", "lighting upgrade",
      "lighting improvements", "led lighting", "traffic signal", "signalization",
      // Owner 2026-11-09 (North Carolina electrical read 0 in-state; Texas missed about a third):
      // "Temporary Generator Connections", "Interior Lighting Installation Upgrades", "Ag and Event
      // Center Lighting Project", "Generators Preventative Maintenance and Repairs Services", "West
      // Airfield Lighting Vault", TxDOT "Safety Lighting at Intersection", "Lighting Maintenance".
      "generator connection", "generator connections", "generator preventative maintenance",
      "generators preventative maintenance", "generator preventive maintenance", "airfield lighting",
      "safety lighting", "roadway lighting", "lighting installation", "lighting maintenance", "lighting project",
    ],
    naics: ["238210"],
    exactOnly: true,
  },
  "plumbing-contracting": {
    label: "Plumbing",
    synonyms: [
      "plumbing", "plumber", "plumbing services", "plumbing repairs", "backflow", "water heater",
      "pipe repair", "pipe replacement", "pipe and valve", "valve replacement", "fixture replacement",
      "drain cleaning", "sewer line repair",
    ],
    naics: ["238220"],
    exactOnly: true,
  },
  "painting-coatings": {
    label: "Painting/Coatings",
    synonyms: [
      "painting", "painter", "paint", "coatings", "recoating", "protective coating", "floor coating",
      "tank coating", "sandblasting", "abrasive blasting", "wall covering",
    ],
    naics: ["238320"],
    exactOnly: true,
  },
  "siding-gutters": {
    label: "Siding/Gutters",
    synonyms: [
      "siding", "vinyl siding", "siding replacement", "siding installation",
      "gutters", "gutter", "gutter replacement", "gutter installation", "downspouts",
      "soffit", "fascia",
    ],
    naics: ["238170"],
    exactOnly: true,
  },
  "insulation": {
    label: "Insulation",
    synonyms: [
      "insulation", "insulation contractor", "spray foam", "spray foam insulation",
      "blown insulation", "attic insulation", "pipe insulation", "mechanical insulation",
    ],
    naics: ["238310"],
    exactOnly: true,
  },
  "windows-doors": {
    label: "Windows/Doors",
    synonyms: [
      "windows", "window replacement", "window installation", "replacement windows",
      "windows and doors", "storefront", "storefront glazing", "curtain wall",
    ],
    naics: ["238150"],
    exactOnly: true,
  },
  "drywall": {
    label: "Drywall",
    synonyms: [
      "drywall", "drywall installation", "sheetrock", "drywall repair", "drywall finishing",
      "gypsum board", "gypsum wallboard",
    ],
    naics: ["238310"],
    exactOnly: true,
  },
  // Owner 2026-12-03: a Newport News visitor searched 238350 and then "Finish carpentry" in
  // Virginia and saw 0 matches both times. Public bids rarely say "carpentry"; they name the work.
  "carpentry": {
    label: "Carpentry",
    synonyms: [
      "carpentry", "finish carpentry", "trim carpentry", "carpenter", "carpenters", "woodwork",
      "millwork", "casework", "cabinetry", "cabinet installation", "cabinet replacement",
      "kitchen cabinets", "countertop", "countertops", "door replacement", "door installation",
      "interior doors", "wood doors", "doors and frames", "doors and hardware", "trim work",
      "wood trim", "handrail", "wood paneling",
    ],
    naics: ["238350"],
    exactOnly: true,
  },
  // Water wells. Phrase-only: water well drilling shares 237110 with every water
  // and sewer line job.
  "water-wells": {
    label: "Water Wells",
    synonyms: [
      "well service", "well drilling", "water well", "water wells", "well pump",
      "well pumps", "water well rehabilitation", "well abandonment", "well plugging",
    ],
    naics: [],
    exactOnly: true,
  },
  // Low-voltage and structured cabling work (data, voice, fiber). Phrase-only:
  // its NAICS (238210) is every electrical contract, which would swamp the trade.
  "low-voltage-cabling": {
    label: "Low Voltage/Structured Cabling",
    synonyms: [
      "low voltage",
      "low-voltage",
      "low voltage cabling",
      "low voltage wiring",
      "structured cabling",
      "data cabling",
      "network cabling",
      "cable installation",
      "cabling",
      "fiber optic cabling",
      "fiber optic installation",
      "telecommunications cabling",
      "voice and data cabling",
      "cat6",
      // Owner 2026-11-08 (a "low voltage" search in Virginia found 0 while "camera installation"
      // found 17): camera, access control, intrusion and fiber jobs are low-voltage work too.
      "access control",
      "security camera",
      "camera system",
      "intrusion detection",
      "intrusion, monitoring",
      "fiber optic network",
    ],
    naics: [],
    exactOnly: true,
  },
  // Owner 2026-11-16: a visitor searched "Commodity" in California and got 0 matches. Purchasing
  // offices call goods buys "commodities", so the word (and "goods") now finds supply and
  // equipment purchases. Exact phrases only: a specific search such as "office supplies" keeps
  // its own narrow meaning and never widens into every goods buy.
  "goods-commodities": {
    label: "Goods/Commodities",
    synonyms: [
      "commodity",
      "commodities",
      "goods",
      "purchase of",
      "equipment purchase",
      "supply and delivery",
      "supply and deliver",
      "furnish and deliver",
      "materials and supplies",
      "supplies and equipment",
    ],
    naics: [],
    exactOnly: true,
  },
};

/** 6-digit NAICS code (strict, per the existing /^\d{6}$/ convention). */
const NAICS_RE = /^\d{6}$/;


/** All NAICS codes named by the registry (validated against NAICS_NAMES). */
const REGISTRY_NAICS: string[] = Object.values(TRADE_ALIASES).flatMap((e) => e.naics);
for (const code of REGISTRY_NAICS) {
  if (!NAICS_RE.test(code) || !NAICS_NAMES[code]) {
    throw new Error(`[trade-registry] bad NAICS code in TRADE_ALIASES: "${code}"`);
  }
}

/**
 * OWNER 09-15 (canonical code presentation): every 6-digit NAICS code the
 * registry implies — deduped, in first-seen order. A code can legitimately be
 * implied by MORE THAN ONE trade (492110 is in both Trucking and Delivery),
 * so any surface presenting "the codes for my trade" must render it ONCE; this
 * list is the deduped source for such surfaces (e.g. the Radar trade-field
 * datalist suggestions, which append these so 492110/488510/493110 and the
 * 484xxx freight codes are always selectable under their canonical
 * NAICS_NAMES title). Presentation-only — matching/scoring never reads it.
 */
export const REGISTRY_IMPLIED_NAICS: string[] = REGISTRY_NAICS.filter(
  (c, i, a) => a.indexOf(c) === i,
);

/**
 * The full expandable keyword index: every NAICS inference keyword (the curated
 * override lists, one per code) PLUS the registry's industry synonyms. Maps a
 * keyword → the concept(s) it implies ({code, label}), so a hit can report
 * REAL provenance. Built once at module load.
 */
export const TRADE_KEYWORD_MAP: Record<string, { code: string; label: string }[]> = {};
for (const [code, entry] of Object.entries(NAICS_INFER_MAP)) {
  for (const kw of entry.keywords) {
    const key = kw.toLowerCase();
    (TRADE_KEYWORD_MAP[key] ??= []).push({ code, label: entry.title });
  }
}
for (const entry of Object.values(TRADE_ALIASES)) {
  for (const kw of entry.synonyms) {
    const key = kw.toLowerCase();
    (TRADE_KEYWORD_MAP[key] ??= []).push(
      ...entry.naics.map((code) => ({ code, label: entry.label })),
    );
  }
}

export interface TradeExpansion {
  /** The visitor's verbatim input — NEVER rewritten. */
  original: string;
  /** True when the ORIGINAL input was itself a 6-digit NAICS code — expansion
   *  is then disabled by design (exact-code semantics stay on the original). */
  isNaics: boolean;
  /** Expanded, deduped, lowercased keyword terms (non-NAICS branch only).
   *  Includes the original term first; never includes a 6-digit code. */
  terms: string[];
  /** 6-digit NAICS codes implied by the expansion (empty when the original was
   *  itself a code — exact equality covers that case, and empty for trades
   *  with no curated expansion). */
  naicsCodes: string[];
}

/**
 * Expand a radar trade query into the matching keyword + NAICS sets.
 *
 * Rules (owner-exact):
 *   - original is ALWAYS preserved verbatim.
 *   - A 6-digit original → isNaics true, terms=[], naicsCodes=[] (exact
 *     equality against the stored original elsewhere).
 *   - Otherwise the expansion pulls the industry entry (trucking →
 *     Trucking/Hauling: freight/truckload/logistics + 484121/484122/488510)
 *     and falls back to the infer-map keywords whose curated synonym set
 *     contains the query (e.g. "truckload" → 484121), so the registry behaves
 *     generically across every NAICS_NAMES code.
 *   - terms are lowercased + deduped; the original term is kept first.
 */
/**
 * Owner 2026-10-30 (Mission Control map: zero-result searches). Two query
 * shapes used to fall through as one literal phrase and match nothing:
 *  - several NAICS codes in one box ("423840 423850 423710") → each code is an
 *    implied NAICS (the verbatim text stays as terms[0], so the keyword
 *    predicate still applies and the codes match by naics_code);
 *  - two trades joined by "/", ",", "&", "+", " and ", " or " ("it / software")
 *    when the whole phrase expands to nothing → each part is expanded and the
 *    results merged. A phrase the registry knows is never split.
 */
/**
 * Owner 2026-11-07 ("Do the NAICS code search fix"): a 6-digit NAICS search used
 * to match ONLY rows whose stored naics_code equals it, and most state and local
 * sources store no code (a 238150 glazing search in the 60-day log found 0-3
 * bids). This expansion keeps the exact code and adds that trade's own curated
 * phrases: synonyms of registry entries that name the code (narrow entries only,
 * at most two codes, so the broad construction entry never joins) plus the
 * code's naics-infer keywords. Short single words ("roof", "copy") and generic
 * words are dropped. A code with no curated phrases returns null: it stays an
 * exact-code search rather than guessing words from the NAICS title. PURE.
 */
/**
 * Specific phrases for codes people searched by number in the 60-day Radar log
 * (owner 2026-11-07) that have no registry entry or classifier keywords.
 * Multi-word on purpose: a code search must not widen into every bid.
 */
const NAICS_CODE_PHRASES: Record<string, string[]> = {
  "334516": ["analytical instrument", "laboratory instrument", "mass spectrometer", "gas chromatograph", "liquid chromatograph", "spectrophotometer"],
  "423840": ["industrial supplies", "industrial supply", "mro supplies"],
  "541714": ["research and development", "biotechnology research"],
  "541715": ["research and development", "r&d services", "engineering research"],
  // Owner 2026-11-17: a Virginia visitor searched 518210, 238990 and 811310 and each showed 3
  // matches. Most state and local bids carry no code, so a code search needs the words those
  // bids use in their titles. Each phrase names work the code covers; none is a bare common word.
  "518210": ["cloud hosting", "cloud services", "cloud computing", "web hosting", "website hosting", "colocation", "application hosting", "managed hosting", "data storage", "offsite backup", "disaster recovery as a service"],
  "238990": ["fencing", "fence installation", "fence repair", "fence replacement", "asphalt paving", "paving", "parking lot paving", "parking lot repair", "parking lot striping", "sealcoat", "sealcoating", "pavement marking", "pavement markings", "striping", "guardrail", "playground installation", "artificial turf", "scaffolding", "sandblasting", "sign installation", "bleacher"],
  "811310": ["generator maintenance", "generator repair", "forklift repair", "forklift maintenance", "pump repair", "compressor repair", "hydraulic repair", "heavy equipment repair", "crane repair", "crane inspection", "machinery maintenance"],
};

/** Single words too broad to stand in for a code (they appear across unrelated bids). */
const NAICS_PHRASE_DENY = new Set(["research"]);

export function naicsCodeExpansion(code: string): TradeExpansion | null {
  const c = String(code ?? "").trim();
  if (!NAICS_RE.test(c)) return null;
  const terms: string[] = [];
  const add = (t: string) => {
    const x = String(t ?? "").toLowerCase().trim();
    if (!x || terms.includes(x) || GENERIC_TRADE_TERMS.has(x) || NAICS_PHRASE_DENY.has(x)) return;
    if (!x.includes(" ") && x.length < 6) return;
    terms.push(x);
  };
  for (const entry of Object.values(TRADE_ALIASES)) {
    if (entry.naics.length <= 2 && entry.naics.includes(c)) for (const s of entry.synonyms) add(s);
  }
  for (const k of NAICS_INFER_MAP[c]?.keywords ?? []) add(k);
  for (const k of NAICS_CODE_PHRASES[c] ?? []) add(k);
  if (!terms.length) return null;
  return { original: c, isNaics: false, terms: terms.slice(0, 40), naicsCodes: [c] };
}

export function expandTrade(original: string): TradeExpansion {
  const whole = expandTradeSingle(original);
  const lower = whole.original.toLowerCase();
  const codes = lower.split(/[\s,;/|]+/).filter(Boolean);
  if (codes.length > 1 && codes.every((c) => NAICS_RE.test(c))) {
    return { original: whole.original, isNaics: false, terms: [lower], naicsCodes: [...new Set(codes)] };
  }
  if (whole.isNaics) return whole;
  const parts = lower.split(/\s*(?:\/|,|&|\+|\band\b|\bor\b)\s*/).map((p) => p.trim()).filter((p) => p.length >= 2);
  if (parts.length < 2) return whole;
  // A joined phrase that is itself a known trade name ("snow and ice removal")
  // keeps its own expansion.
  const known =
    Object.values(TRADE_ALIASES).some((e) => e.synonyms.some((s) => s.toLowerCase() === lower)) || !!TRADE_KEYWORD_MAP[lower];
  if (known) return whole;
  const terms = [...whole.terms];
  const naicsCodes = [...whole.naicsCodes];
  for (const part of parts) {
    const e = expandTradeSingle(part);
    if (e.isNaics) {
      if (!naicsCodes.includes(part)) naicsCodes.push(part);
      continue;
    }
    // A part that expands to nothing keeps its own words only when they are
    // specific: a bare "it" would match "item", "unit", "facility"...
    const bare = e.terms.length <= 1 && e.naicsCodes.length === 0;
    for (const t of e.terms) {
      if (t === part && bare && (part.length < 4 || GENERIC_TRADE_TERMS.has(part))) continue;
      if (!terms.includes(t)) terms.push(t);
    }
    for (const c of e.naicsCodes) if (!naicsCodes.includes(c)) naicsCodes.push(c);
  }
  return {
    original: whole.original,
    isNaics: false,
    terms: terms.slice(0, MAX_EXPANDED_TERMS + MAX_SPANISH_TERMS),
    naicsCodes,
  };
}

function expandTradeSingle(original: string): TradeExpansion {
  const raw = String(original ?? "").trim();
  const lower = raw.toLowerCase();
  if (!raw) return { original: raw, isNaics: false, terms: [], naicsCodes: [] };
  if (NAICS_RE.test(lower)) {
    return { original: raw, isNaics: true, terms: [], naicsCodes: [] };
  }

  const terms: string[] = [lower];
  const naicsCodes: string[] = [];

  // 1) Registry lookup.
  //
  //    DIRECT HITS WIN (owner 09-15 arrangement-intent ruling). When the query
  //    is an EXACT synonym of any entry, ONLY the exact-hit entries fire — the
  //    first-word prefix stem is skipped entirely. This keeps a precise phrase
  //    from ALSO pulling in a broader trade through the stem: "freight broker"
  //    resolves to Logistics (488510) and NOT trucking (its stem would match
  //    trucking's synonym "freight"), and "freight delivery" resolves to the
  //    freight-delivery sub-term exactly — no 488510 from the logistics stem.
  const registryEntries = Object.values(TRADE_ALIASES);
  const spanish: string[] = [];
  const addSpanish = (entry: TradeAliasEntry) => {
    const key = Object.keys(TRADE_ALIASES).find((k) => TRADE_ALIASES[k] === entry);
    for (const t of (key && SPANISH_TRADE_TERMS[key]) || []) if (!spanish.includes(t)) spanish.push(t);
  };
  const exactHits = registryEntries.filter((entry) =>
    entry.synonyms.some((s) => s.toLowerCase() === lower),
  );
  const useStem = exactHits.length === 0;
  for (const entry of registryEntries) {
    const synonyms = entry.synonyms.map((s) => s.toLowerCase());
    const hitDirect = synonyms.includes(lower);
    if (hitDirect) {
      for (const s of synonyms) if (!terms.includes(s)) terms.push(s);
      for (const code of entry.naics) if (!naicsCodes.includes(code)) naicsCodes.push(code);
      addSpanish(entry);
      continue;
    }
    // No exact phrase anywhere → the first-word stem may fire, EXCEPT for
    // exactOnly entries (the Logistics trade): 488510 is arrangement-intent
    // ONLY, so a bare "freight" or a generic "freight <noun>" query can never
    // inherit its "freight forwarding"/"freight broker" synonyms via the stem.
    if (!useStem || entry.exactOnly) continue;
    const firstWord = lower.split(/\s+/)[0] || "";
    // OWNER 09-21 (R3, audit §2.2): a GENERIC first word must never act as a
    // stem. Bare "cleaning" used to resolve into the janitorial entry (its
    // synonym "cleaning services" starts with "cleaning"), which is exactly how
    // a janitorial scan could imply NAICS 561720 for non-janitorial cleaning
    // work (munitions rods, sewers, supplies). The owner's standing precision
    // constraint already declares these words insufficient ALONE as a match
    // term (GENERIC_TRADE_TERMS); this applies the same rule to the stem. The
    // verbatim query form is untouched, and every specific first word
    // ("janitorial", "landscaping", "freight", "security", …) still stems.
    if (GENERIC_TRADE_TERMS.has(firstWord)) continue;
    const hitStem =
      firstWord.length >= 3 && synonyms.some((s) => s === firstWord || s.startsWith(firstWord));
    if (!hitStem) continue;
    for (const s of synonyms) if (!terms.includes(s)) terms.push(s);
    for (const code of entry.naics) if (!naicsCodes.includes(code)) naicsCodes.push(code);
    addSpanish(entry);
  }

  // Owner 2026-11-03: the cap rose 64 → 128 for CURATED registry phrases only.
  // The infer-map keywords below stay within the old 64 so no other trade's
  // matching widens ("hosting" would make "Hosting the Annual Festival" IT).
  const curatedCount = terms.length;

  // 2) Infer-map fallback: when the query equals one of the curated keywords
  //    for a code (e.g. "truckload" → 484121), adopt that code's keyword set +
  //    code. Keeps the generic registry working for every representable code
  //    without hardcoding any code in the engines.
  const kwHits = TRADE_KEYWORD_MAP[lower];
  if (kwHits && kwHits.length > 0) {
    for (const rec of kwHits) {
      if (!naicsCodes.includes(rec.code)) naicsCodes.push(rec.code);
      const entry = NAICS_INFER_MAP[rec.code];
      if (entry) {
        for (const kw of entry.keywords) {
          const k = kw.toLowerCase();
          if (k.length >= 2 && !terms.includes(k)) terms.push(k);
        }
      }
    }
  }

  // Defensive cap so a pathological registry entry can never blow up a query.
  // OWNER PRECISION CONSTRAINT (09-07): generic terms are filtered out of the
  // match set HERE (single source of truth) — a generic word can never appear
  // as a match term, so every downstream matcher (tradeTextIncludes,
  // tradeProvenanceFor, tradeKeywordPred) inherits the rule for free. The
  // verbatim original (terms[0]) is NEVER filtered: a literal user query keeps
  // today's precision/behavior; only ADDED synonyms are subject to the block.
  // Implied NAICS codes are untouched (the evidence path stays open).
  const [verbatim, ...added] = terms;
  const keep = (t: string) => !GENERIC_TRADE_TERMS.has(t);
  const curated = [verbatim, ...added.slice(0, Math.max(0, curatedCount - 1)).filter(keep)].slice(0, MAX_EXPANDED_TERMS);
  const inferred = added.slice(Math.max(0, curatedCount - 1)).filter(keep).slice(0, Math.max(0, INFER_TERMS_CAP - curated.length));
  return {
    original: raw,
    isNaics: false,
    terms: [
      ...curated,
      ...inferred,
      ...spanish.filter((t) => t !== verbatim).slice(0, MAX_SPANISH_TERMS),
    ],
    naicsCodes,
  };
}

/**
 * PURCHASED-SERVICE-ONLY VETO (owner PRIORITY 09-21, R4) — applied to the
 * TEXT-MATCH branch of the two shared matchers only.
 *
 * The janitorial trade now carries the natural buyer phrasings
 * ("cleaning services", "janitorial services", "custodial services"). As plain
 * substrings, "cleaning services" also appears inside SPECIALTY cleaning work
 * that must never satisfy a janitorial scan — "Kitchen Hood Cleaning Services"
 * is 561790 work (a precision pin the registry already asserted before this
 * change). So a text hit counts only when the text is not specialty-cleaning-ONLY
 * (a row that says janitorial/custodial/housekeeping keeps its identity, because
 * a hood-cleaning line item inside a custodial contract does not make the
 * contract specialty work).
 *
 * Scope: ONLY expansions that imply 561720. Every other trade, and the
 * implied-NAICS branch (a row whose stored naics_code IS in the expansion), is
 * untouched — the veto can never remove a NAICS-corroborated match.
 */
function purchasedServiceVeto(text: string, expansion: TradeExpansion): boolean {
  // HVAC (owner 2026-10-17): purchases and design work are not HVAC jobs.
  if (expansion.naicsCodes.includes("238220") && isHvacNonWork(text)) return true;
  if (!expansion.naicsCodes.includes("561720")) return false;
  return isSpecialtyCleaningOnly(text);
}
/**
 * STRONG/DEFAULT TITLE VETO (QA re-verification N1 + F8, PR #414 fix round 2).
 *
 * WHY. The owner's FIX 1 rule is "only TITLE/NAICS-corroborated rows are DEFAULT
 * matches" (radar.tsx: `ranked = scored.filter(m => m.strong)`). Two things broke
 * that on the surface path once R3 made "cleaning services" (and F8 made
 * "sanitation") curated janitorial terms:
 *
 *   1. The owner's FIX-1 pin "Remediation and Specialty Cleaning Services" — a
 *      biohazard/mold remediation contract (562910-class work, NOT custodial
 *      work) — is a strong default janitorial match again, because the term
 *      "cleaning services" is a substring of its title. `isSpecialtyCleaningOnly`
 *      already returns true for it; the veto simply was not consulted here.
 *      `src/lib/radar-search.regression.test.ts:694` pins exactly this and was
 *      RED (that file is now wired into CI — see .github/workflows/build-check.yml).
 *   2. A janitorial TERM inside a PRODUCT listing ("Sanitation Supplies",
 *      "Sanitation Kit") satisfied the same pure-`includes` test, so a supply buy
 *      could surface as a strong default janitorial match (QA F8 residual).
 *
 * WHAT IT IS. The same two negative guards the ingest path applies
 * (`isJanitorialWork` / `tradePassExclusion`), applied to the ONE field the
 * strong decision is allowed to read:
 *   (a) SPECIALTY-CLEANING-ONLY text — laundry, sewer/tank/duct/hood cleaning,
 *       remediation/"specialty cleaning", … (a row that also spells out
 *       janitorial/custodial/housekeeping work keeps its identity — see
 *       `isSpecialtyCleaningOnly`);
 *   (b) a PRODUCT/SUPPLY/EQUIPMENT buy whose title names no janitorial SERVICE
 *       phrase (mirrors `isJanitorialWork` exactly, so the Radar default and the
 *       ingest stamp can never disagree about the same title).
 *
 * SCOPE (deliberately narrow).
 *   - Only expansions that imply 561720. Every other trade is untouched.
 *   - Only the TITLE-TERM branch of `isStrongTradeMatch`. A vetoed title falls
 *     through to the IMPLIED-NAICS branch unchanged, so a row whose STORED
 *     naics_code IS 561720 (source-coded janitorial) keeps its strong match — the
 *     veto can never remove a NAICS-corroborated match, exactly like
 *     `purchasedServiceVeto` below.
 *   - Only the TITLE is read (the function's contract: title/NAICS
 *     corroboration). Descriptions routinely mention "septic", "hood cleaning"
 *     or "supplies" as incidental scope inside a genuine custodial contract; the
 *     broad title+description specialty test stays where it belongs, in the
 *     ingest gate.
 *   - `expandTrade("janitorial").terms` is NOT changed: the term must stay in the
 *     search expansion, because `tradeKeywordPred` uses those terms as SQL LIKE
 *     patterns — dropping "cleaning services" from the term set would silently
 *     stop RETRIEVING legitimate "… Cleaning Services" notices from the corpus
 *     (a recall regression), instead of merely downgrading them out of the
 *     default set. The veto is applied at the strong-vs-weak DECISION, not at
 *     retrieval.
 */
function strongTitleVeto(titleText: string, expansion: TradeExpansion): boolean {
  if (expansion.naicsCodes.includes("238220") && isHvacNonWork(titleText)) return true;
  if (!expansion.naicsCodes.includes("561720")) return false;
  if (isSpecialtyCleaningOnly(titleText)) return true;
  // Owner 2026-12-08: a bank's custody contract, or a title whose only cleaning word is the buyer's name.
  if (isFinancialCustody(titleText)) return true;
  if (isJanitorialService(titleText.toLowerCase()) && !isJanitorialService(withoutSanitationBuyer(titleText))) return true;
  return isProductBuy(titleText) && !hasExplicitJanitorialServicePhrase(titleText);
}

/** Pure text matcher: does the expanded keyword set hit the bid text?
 *  Substring semantics across the RAW expanded terms (mirrors today's 22pt
 *  path — `title.includes(trade)` — and the sender's `text.includes(trade)`).
 *  A hit is reported together with WHICH term/concept matched (provenance). */
/**
 * Short trade terms match only where a word starts (owner 2026-10-06). Plain
 * substring matching let "duct" hit "product"/"conduct", "ltl" hit "title",
 * "guards" hit "safeguards" and "it services" hit "credit/audit services", so
 * the Virginia HVAC page listed French fries. A term whose FIRST word is six
 * letters or fewer must start a word; longer words still match inside words, so
 * "hauling" keeps matching "BACKHAULING" (owner 09-14). The SQL side uses the
 * same rule (Postgres `\m`), so pages, Radar and provenance agree.
 */
/**
 * Longer words that also end other trade words, so they must start a word too:
 * "roofing" is inside "waterproofing", "fireproofing" and "floodproofing"
 * (owner 2026-11-07: a roofing search listed waterproofing bids).
 */
const ALWAYS_WORD_START = new Set(["roofing"]);

export function termNeedsWordStart(term: string): boolean {
  const first = term.split(/\s+/)[0] ?? "";
  return first.length <= 6 || ALWAYS_WORD_START.has(first);
}

export function termMatches(text: string, term: string): boolean {
  if (!term) return false;
  if (!termNeedsWordStart(term)) return text.includes(term);
  let from = 0;
  for (;;) {
    const i = text.indexOf(term, from);
    if (i < 0) return false;
    if (i === 0 || !/[a-z0-9]/.test(text[i - 1])) return true;
    from = i + 1;
  }
}

/** Postgres ARE for a word-start term: `\m` + the term with regex characters escaped. */
export function termWordStartRegex(term: string): string {
  return "\\m" + term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function tradeTextIncludes(text: string, expansion: TradeExpansion): boolean {
  if (!text || expansion.isNaics || expansion.terms.length === 0) return false;
  const t = text.toLowerCase();
  if (!expansion.terms.some((term) => termMatches(t, term))) return false;
  return !purchasedServiceVeto(t, expansion);
}

/**
 * A per-match provenance record — which expansion actually caused each match
 * (owner 09-07 acceptance criteria). Kept honest: matchedConcept names the
 * register synonym that literally appeared ("freight hauling"), NEVER the
 * original term unless the original term itself was the one that matched.
 */
export interface TradeMatchProvenance {
  /** The original verbatim query ("trucking"). */
  original: string;
  /** The specific expansion synonym that actually hit the bid text
   *  ("freight hauling"), or the industry label for NAICS-code-only matches.
   *  NEVER the original term unless the original itself matched. */
  matchedConcept: string;
  /** Human display label for the why-line ("Trucking/Hauling"); falls back to
   *  the NAICS title for infer-sourced hits, and to the original term when the
   *  original itself matched (existing behavior preserved). */
  conceptLabel: string;
  /** The NAICS code implied by the match ("484121"), or null when the match
   *  was a bare keyword with no implied code. */
  matchedNaics: string | null;
}

/** Registry label for a code (industry-level, owner-exact why-line fragment).
 *
 *  A code can legitimately be implied by MORE THAN ONE trade (owner 09-15:
 *  492110 is implied by the trucking entry AND by the Delivery trade). Returning
 *  the first entry blindly would label a DELIVERY scan's implied-NAICS match
 *  "Trucking/Hauling" — an overclaim. So when the expansion is known, the entry
 *  is chosen by SPECIFICITY against the scan actually running: most codes shared
 *  with the expansion wins, and among equally-overlapping entries the SMALLEST
 *  naics set wins (the 1-code Delivery set is more specific than the 6-code
 *  trucking set). Display/provenance only — no matching or scoring path reads
 *  this. */
function registryLabelForCode(code: string, expansion?: TradeExpansion): string | null {
  const candidates = Object.values(TRADE_ALIASES).filter((e) => e.naics.includes(code));
  if (candidates.length === 0) return null;
  if (!expansion) return candidates[0].label;
  const implied = new Set(expansion.naicsCodes);
  let best = candidates[0];
  let bestOverlap = -1;
  for (const entry of candidates) {
    const overlap = entry.naics.filter((c) => implied.has(c)).length;
    if (
      overlap > bestOverlap ||
      (overlap === bestOverlap && entry.naics.length < best.naics.length)
    ) {
      best = entry;
      bestOverlap = overlap;
    }
  }
  return best.label;
}

/**
 * Pick a provenance record for one matched bid: the LONGEST expanded term that
 * actually appears in the bid text (longest = most specific, so "freight
 * hauling" wins over "freight") — falling back to an implied-NAICS match when
 * no term hit but the bid's own NAICS code is in the expansion set.
 *
 * Returns null when neither a term nor an implied NAICS code matched (the
 * caller then knows this bid matched on a different profile field — cert /
 * state / size — and must NOT claim a trade reason).
 */
export function tradeProvenanceFor(
  text: string,
  expansion: TradeExpansion,
  bidNaics: string | null | undefined,
): TradeMatchProvenance | null {
  if (expansion.isNaics || expansion.terms.length === 0) return null;
  const t = (text ?? "").toLowerCase();
  const originalLower = expansion.original.toLowerCase();

  const longestFirst = [...expansion.terms].sort((a, b) => b.length - a.length);
  // Purchased-service-only veto (owner 09-21, R4 — see purchasedServiceVeto): a
  // specialty-cleaning-ONLY text must never CLAIM the janitorial trade through a
  // text hit. A row whose stored naics_code IS 561720 still resolves below via
  // the implied-NAICS branch, so no corroborated match is ever lost.
  const hit = purchasedServiceVeto(t, expansion)
    ? undefined
    : longestFirst.find((term) => term.length >= 2 && termMatches(t, term));

  if (hit) {
    // Registry-sourced synonym → industry label (owner-exact "Trucking/Hauling").
    const registry = Object.values(TRADE_ALIASES).find((e) =>
      e.synonyms.some((s) => s.toLowerCase() === hit),
    );
    if (registry) {
      const code = registry.naics.find((c) => expansion.naicsCodes.includes(c)) ?? registry.naics[0] ?? null;
      return {
        original: expansion.original,
        matchedConcept: hit,
        conceptLabel: hit === originalLower ? expansion.original : registry.label,
        matchedNaics: code,
      };
    }
    // Infer-map synonym → the NAICS code + title it implies.
    const recs = TRADE_KEYWORD_MAP[hit] ?? [];
    if (recs.length > 0) {
      const rec = recs.find((r) => expansion.naicsCodes.includes(r.code)) ?? recs[0];
      return {
        original: expansion.original,
        matchedConcept: hit,
        conceptLabel: hit === originalLower ? expansion.original : rec.label,
        matchedNaics: rec.code,
      };
    }
    return {
      original: expansion.original,
      matchedConcept: hit,
      conceptLabel: hit === originalLower ? expansion.original : hit,
      matchedNaics: null,
    };
  }

  // No term hit — the bid may still be an implied-NAICS match (the SQL ANY()
  // branch pulled it). Honest industry-level label; never claims a text hit.
  const code = bidNaics?.trim() ?? "";
  if (!NAICS_RE.test(code) || !expansion.naicsCodes.includes(code)) return null;
  const label = registryLabelForCode(code, expansion) ?? NAICS_NAMES[code] ?? code;
  return {
    original: expansion.original,
    matchedConcept: label,
    conceptLabel: label,
    matchedNaics: code,
  };
}

/**
 * DEFAULT-MATCH STRENGTH (owner 09-14 match-quality / local-accuracy PR).
 *
 * A keyword hit is a DEFAULT result only when the trade is corroborated by the
 * bid's TITLE or an implied NAICS code:
 *   - a non-NAICS query is STRONG when any expanded term appears in the TITLE and
 *     the title survives the purchased-service guard for the janitorial
 *     expansion (`strongTitleVeto` — QA N1/F8), or the bid's stored naics_code is
 *     in the expansion's implied code set;
 *   - a NAICS-code query (the input itself is a 6-digit code) is STRONG by
 *     construction — the SQL predicate is exact equality, so every returned
 *     row IS the code.
 *
 * A hit that appears ONLY in the description and/or the category field is WEAK
 * evidence: source category tags are frequently junk ("Construction" stamped
 * on a Frozen Beef supply solicitation; "Security" on a food-delivery row), and
 * a stray description word ("Securities", "security clearance") is not a trade.
 * Weak rows are EXCLUDED from the default result set (local + nationwide) and
 * surface — when their resolved geography is the requested state — only under
 * the explicitly labeled "Related opportunities" section (adjacent evidence,
 * never a direct match). See radar.tsx's handler, which applies this split.
 */
// Carrier searches must not treat truck maintenance or freight-policy studies
// as hauling work, even when an imported notice has a trucking NAICS code.
function isNonCarrierFreightWork(titleText: string, expansion: TradeExpansion): boolean {
  if (!expansion.naicsCodes.some((code) => code.startsWith("484"))) return false;
  const carrierService = /\b(?:freight|cargo|goods|materials?|equipment|textbooks?)\s+(?:hauling|delivery|shipping|transport(?:ation)?|services)\b|\b(?:hauling|delivery|transportation|shipping)\s+(?:of|services?\s+for)\b/.test(titleText);
  if (carrierService && !/\b(?:plans?|planning|stud(?:y|ies)|consulting|consultancy)\b/.test(titleText)) return false;
  return /\bfreight(?:liner)?\b/.test(titleText) &&
    (/\b(?:repairs?|maintenance|parts|servicing)\b/.test(titleText) ||
     /\b(?:plans?|planning|stud(?:y|ies)|consulting|consultancy)\b/.test(titleText));
}

/**
 * Titles that carry a trade's word but are not that trade's work (owner
 * 2026-11-01 spot check of the top match per trade): a flower or equipment
 * purchase for landscaping/HVAC/security/trucking, a forklift ("Electric Lift
 * Truck") for trucking, "Kitchen Patrol" for security guards. A title that
 * also names the service (services, maintenance, repair, installation,
 * replacement, removal) keeps its match. Janitorial has its own veto above.
 */
export function serviceTradeMismatch(titleText: string, expansion: TradeExpansion): boolean {
  const codes = expansion.naicsCodes;
  // Carpet or floor CLEANING is janitorial work, not flooring (owner 2026-11-04).
  if (codes.includes("238330") && /\b(clean(ing)?|shampoo(ing)?|extraction|stripping and waxing|strip and wax|scrub(bing)?|burnish(ing)?)\b/.test(titleText) && !/\b(install(ation)?|replace(ment)?|new)\b/.test(titleText)) return true;
  // A "walking floor" is a trailer conveyor ("Keith Walking Floor Repairs and Parts").
  if (codes.includes("238330") && /\bwalking floors?\b/.test(titleText)) return true;
  // Roof tile is roofing, not flooring.
  if (codes.includes("238330") && /\broof(?:ing)? til(?:e|es|ing)\b/.test(titleText) && !/\bfloor/.test(titleText)) return true;
  const serviceTrade = codes.some((c) => c === "561730" || c === "238220" || c === "561612" || c === "238120" || c === "238910" || c === "238210" || c === "238320" || c === "562111" || c.startsWith("484"));
  if (!serviceTrade) return false;
  if (codes.some((c) => c.startsWith("484")) && /\b(?:lift trucks?|forklifts?|pallet jacks?)\b/.test(titleText)) return true;
  if (codes.includes("561612") && /\bkitchen patrol\b/.test(titleText)) return true;
  // A patrol boat or car is a vehicle buy, not guard work (owner 2026-11-28: "Class 4 Inshore Patrol
  // Vessels" showed on the Illinois security guard page).
  if (codes.includes("561612") && /\bpatrol (?:vessels?|boats?|craft|cars?|vehicles?|aircraft|cutters?|ships?)\b/.test(titleText)) return true;
  // Computer security is not guard work ("City RFP - Cyber Security Services for ..."), and a wall
  // guard, guard booth, guardrail or freeway tow patrol is not a guard (owner 2026-11-28).
  if (codes.includes("561612") && /\b(?:cyber\s?security|managed security|network (?:monitoring|security)|firewalls?|(?:information|data|it|computer|cloud|email|endpoint) security|security (?:assessment|audit|software|systems?|cameras?))\b/.test(titleText)) return true;
  if (codes.includes("561612") && /\b(?:(?:wall|corner|door|bed|rub|splash|hose|gutter|leaf|tree|snow|cattle) (?:and |& )?(?:corner )?guards?|guard ?(?:booths?|houses?|shacks?|rails?|fenc\w+)|guardrails?|freeway service patrol|color guard|crossing guard (?:arms?|gates?|signals?|equipment|signs?|vests?|uniforms?))\b/.test(titleText)) return true;
  // Owner 2026-11-30 (his exclusion list): software and alarm installs are not guard work; nor are
  // child or adult protective services (social work), or a station's security hardware.
  if (codes.includes("561612") && /\b(?:software|alarm (?:system )?install\w*|(?:child|adult|family|elder) protective services?|security (?:upgrades?|improvements?|fenc\w+|gates?|lighting|hardware|equipment))\b/.test(titleText)) return true;
  // Cooking for a Marine Security Guard detachment is food service (owner 2026-11-09).
  if (codes.includes("561612") && /\b(?:food services?|cooking|catering|meals?)\b/.test(titleText)) return true;
  // A truck for sale or a chassis upfit is a vehicle buy, not hauling work
  // ("2011 Freightliner Coronado", "Upfit of two (2) 2026 Freightliner Chassis").
  if (codes.some((c) => c.startsWith("484")) && /\b(?:upfit|chassis|(?:19|20)\d{2}\s+(?:freightliner|peterbilt|kenworth|mack|volvo|international|western star))\b/.test(titleText)) return true;
  // Bags, carts, containers, pumps or a truck bought for trash are goods, not collection work
  // ("Trash Bags", "Diesel Powered Trash Pump", owner 2026-11-07).
  if (codes.includes("562111") && /\b(?:bags?|liners?|carts?|cans?|containers?|pumps?|compactors?|trucks?|vehicles?)\b/.test(titleText) && !/\b(?:services?|collection|hauling|removal|disposal|pick-?up|rental|rentals)\b/.test(titleText)) return true;
  // Buying or leasing a truck is a vehicle buy too ("Dump Truck Purchase", owner 2026-11-07).
  if (codes.some((c) => c.startsWith("484")) && /\btrucks?\b/.test(titleText) && /\b(?:purchase|procurement|acquisition|lease|leasing|surplus|auction|for sale)\b/.test(titleText) && !/\b(?:hauling|services?|rental with operator|delivery|transport(?:ation)?)\b/.test(titleText)) return true;
  // Welding machines, guns, wire and gear are an equipment buy, not welding work
  // (owner 2026-11-02: "Welders and Guns for Livingston", "Welding Supplies &
  // Equipment" were the top welding matches).
  if (codes.includes("238120") && /\b(?:purchase|procurement|materials?)\b/.test(titleText) && !/\b(?:services?|repairs?|install(?:ation)?|replacement|fabricat\w*|retrofit)\b/.test(titleText)) return true;
  if (codes.includes("238120") && /\b(?:welders and guns|welding (?:machines?|guns?|wire|rods?|helmets?|gas|equipment|supplies)|welding (?:&|and) metal trade supplies)\b/.test(titleText) && !/\b(?:services?|repairs?)\b/.test(titleText)) return true;
  // An excavator, backhoe or skid steer bought or rented is equipment, not
  // excavation work (owner 2026-11-03).
  if (codes.includes("238910") && /\b(?:excavators?|backhoes?|skid steers?|mini ex|track loaders?|dozers?|bulldozers?)\b/.test(titleText) && !/\b(?:services?|work|grading|excavation|clearing)\b/.test(titleText.replace(/\b(?:excavators?)\b/g, ""))) return true;
  // Culvert pipe, fill or stone bought by the load is a material buy.
  if (codes.includes("238910") && /\b(?:purchase|procurement|materials?|suppl(?:y|ies))\b/.test(titleText) && !/\b(?:services?|install(?:ation)?|replacement|repairs?|construction|cleaning|work)\b/.test(titleText)) return true;
  // "Mechanical Muck Management" is lake dredging, not mechanical (HVAC) work.
  if (codes.includes("238220") && /\bmuck\b/.test(titleText)) return true;
  const namesService = /\b(?:services?|maintenance|repairs?|install(?:ation)?|replacement|replace|removal|mowing|hauling|transport(?:ation)?|guards?)\b/.test(titleText);
  return isProductBuy(titleText) && !namesService;
}

export function isStrongTradeMatch(
  title: string | null | undefined,
  _category: string | null | undefined,
  _description: string | null | undefined,
  naicsCode: string | null | undefined,
  expansion: TradeExpansion,
): boolean {
  if (expansion.isNaics) return true; // exact NAICS equality — strong by construction
  const titleText = String(title ?? "").toLowerCase();
  if (isNonCarrierFreightWork(titleText, expansion)) return false;
  // "Binding Landscape Emulators" is research, not grounds work (owner
  // 2026-10-31). No NAICS rescue: a stored 561730 on such a row was inferred
  // from that same figurative word.
  if (expansion.naicsCodes.includes("561730") && isFigurativeLandscapeOnly(titleText)) return false;
  // A bank's custody contract is not cleaning work (owner 2026-12-08). No NAICS rescue either: a
  // stored 561720 on "Securities Safekeeping & Custodial Services" was inferred from that same word.
  if (expansion.naicsCodes.includes("561720") && isFinancialCustody(titleText)) return false;
  // A SAM product listing (numeric Federal Supply Class prefix, "16--ACTUATOR,
  // MECHANICAL") is a parts order, never trade work (owner 2026-11-01: an El
  // Paso HVAC search showed an aircraft actuator as its top "Strong Match").
  // Service notices use letter codes ("J041--", "Z1DA--"), so they are untouched.
  // The goods search is the exception: a product listing is exactly what it asks for.
  if (isGoodsExpansion(expansion) && PRODUCT_LISTING_RE.test(titleText)) return true;
  if (/^\s*\d{2,4}\s*--/.test(titleText)) return false;
  // Same for a stock-number parts order ("NSN 5640013713262; INSULATION BLOCK,
  // THERMAL" read as insulation work, owner 2026-11-07).
  if (/^\s*nsn[\s:#]*\d{4}-?\d{2}-?\d{3}-?\d{4}/.test(titleText)) return false;
  if (serviceTradeMismatch(titleText, expansion)) return false;
  // Construction (owner 2026-11-03, "we need more construction bids in TX"):
  // goods buys and inspection/design services are not construction jobs, and a
  // title the map's own classifier calls construction ("ADA Improvements",
  // "HMAC Overlay", "New Fire Station") is a match without spending a phrase slot.
  const construction = isConstructionExpansion(expansion);
  if (construction && isConstructionNonWork(titleText)) return false;
  if (construction && isConstructionTitle(titleText)) return true;
  const terms = expansion.terms.filter((t) => t && t.length >= 2);
  // QA re-verification N1/F8 (PR #414): a TITLE-TERM hit on the janitorial
  // expansion must survive the purchased-service guards before it counts as a
  // DEFAULT match — see `strongTitleVeto`. A vetoed title still falls through to
  // the implied-NAICS check below, so a NAICS-corroborated row is never removed.
  if (
    terms.some((t) => termMatches(titleText, t)) &&
    !strongTitleVeto(titleText, expansion)
  ) {
    return true;
  }
  const code = String(naicsCode ?? "").trim();
  return !!code && expansion.naicsCodes.includes(code);
}

/**
 * SQL fragment builder for the expanded non-NAICS keyword branch. Callers pass
 * their own `sql` factory (the `~/db` value — `sql()` yields the neon tagged
 * template). Every term is a bound ${…} parameter (registry-sourced constants,
 * but bound anyway — injection-safe by construction); the implied NAICS codes
 * ride as a bound ANY(${codes}) parameter (mirrors open-bids.ts naicsPred).
 * Fragments compose via neon's documented composability (clause fragments
 * interpolated into a container template — verified live against prod).
 *
 * Mirrors open-bids.ts keywordPred's dollar-quote rule: plain ${…}
 * interpolation inside the tagged template, NEVER a literal `$${…}` (the extra
 * `$` makes Postgres parse it as a dollar quote).
 *
 * Returns an EMPTY `sql()`` fragment when there is nothing to match (blank
 * trade / isNaics — callers interpolate it unconditionally).
 */
export function tradeKeywordPred(sql: any, expansion: TradeExpansion): any {
  // Callers pass the ~/db FACTORY (`sql = () => neon(url)`), per the
  // documented contract. Tagging the factory directly (`` sql`...` ``) just
  // RETURNS an unexecuted neon query object instead of a composable fragment —
  // the interpolated function then serializes into invalid SQL and every
  // keyword-trade Radar scan died with "syntax error at or near $1"
  // (owner 09-13 zero-results root cause, fixed here). Resolve a live neon
  // handle first; accept an already-resolved instance (has .unsafe) as-is.
  const s = typeof (sql as any)?.unsafe === "function" ? sql : sql();
  if (expansion.isNaics || expansion.terms.length === 0) return s``;
  const clauses: any[] = [];
  for (const term of expansion.terms.slice(0, MAX_EXPANDED_TERMS + MAX_SPANISH_TERMS)) {
    if (!term || term.length < 2) continue;
    clauses.push(
      termNeedsWordStart(term)
        ? s`(
        ${s`COALESCE(title,'') ~* ${termWordStartRegex(term)}`} OR
        ${s`COALESCE(description,'') ~* ${termWordStartRegex(term)}`} OR
        ${s`COALESCE(category,'') ~* ${termWordStartRegex(term)}`}
      )`
        : s`(
        ${s`LOWER(COALESCE(title,'')) LIKE ${"%" + term + "%"}`} OR
        ${s`LOWER(COALESCE(description,'')) LIKE ${"%" + term + "%"}`} OR
        ${s`LOWER(COALESCE(category,'')) LIKE ${"%" + term + "%"}`}
      )`,
    );
  }
  if (expansion.naicsCodes.length > 0) {
    clauses.push(s`naics_code = ANY(${expansion.naicsCodes})`);
  }
  // Rows our classifier stamped Construction (the map's count) are candidates;
  // isStrongTradeMatch decides which are shown.
  if (isConstructionExpansion(expansion)) clauses.push(s`category = 'Construction'`);
  // Federal product listings rarely say "purchase" or "supplies"; their supply-class prefix marks them.
  if (isGoodsExpansion(expansion)) clauses.push(s`COALESCE(title,'') ~ ${PRODUCT_LISTING_SQL_RE}`);
  if (clauses.length === 0) return s``;
  let acc = clauses[0] as any;
  for (let i = 1; i < clauses.length; i++) {
    acc = s`(${acc} OR ${clauses[i]})`;
  }
  return s`AND (${acc})`;
}

/**
 * Precision self-check (owner 09-07 constraint). No test runner exists in this
 * repo, so this throw-guarded verifier is the regression protection: run with
 * `bun src/lib/trade-registry.ts` (import.meta.main guard — never runs on
 * import). Asserts: (a) trucking expansion carries no bare generic match term;
 * (b) "trucking" does NOT match generic "Transportation services" text;
 * (c) a specific term ("freight hauling") still matches; (d) the NAICS path
 * (484121) still works.
 */
export function verifyTradePrecision(): void {
  const assert = (cond: boolean, msg: string) => {
    if (!cond) throw new Error(`[trade-registry precision] FAIL: ${msg}`);
  };
  const exp = expandTrade("trucking");
  assert(!exp.terms.includes("transport"), 'terms must not include "transport"');
  assert(!exp.terms.includes("delivery"), 'terms must not include "delivery"');
  assert(
    !exp.terms.some((t) => GENERIC_TRADE_TERMS.has(t) && t !== exp.terms[0]),
    "no added term may be a GENERIC_TRADE_TERMS entry",
  );
  assert(
    tradeTextIncludes("Transportation services", exp) === false,
    '"trucking" must NOT match "Transportation services"',
  );
  assert(
    tradeProvenanceFor("Transportation services", exp, null) === null,
    'no provenance for a generic-only hit (why-line must never overclaim)',
  );
  assert(
    tradeTextIncludes("Freight hauling needed for base supply run", exp) === true,
    'specific term "freight hauling" must still match',
  );
  assert(exp.naicsCodes.includes("484121"), "trucking must imply NAICS 484121");
  assert(
    tradeProvenanceFor("Office supplies", exp, "484121")?.matchedNaics === "484121",
    "implied-NAICS branch must still produce provenance",
  );
  // Owner 09-13: trucking breadth — full NAICS family + "equipment transport".
  for (const code of ["484110", "484121", "484122", "484230", "492110"]) {
    assert(exp.naicsCodes.includes(code), `trucking must imply NAICS ${code}`);
  }
  assert(
    tradeTextIncludes("Equipment transport for the logistics yard", exp) === true,
    '"equipment transport" must match after the registry expansion',
  );

  // Owner 09-14 (hauling amendment): "hauling" is a SEARCHABLE Trucking trade
  // term — it resolves to the SAME trucking expansion (label "Trucking/Hauling")
  // and implies the full trucking NAICS set INCLUDING the newly added
  // 484220 Specialized Freight (except Used Goods) Trucking, Local, alongside
  // the kept codes 484110/484121/484122/484230 (+ 492110).
  const haul = expandTrade("hauling");
  assert(haul.terms[0] === "hauling", '"hauling" original term is preserved');
  assert(haul.terms.includes("trucking"), '"hauling" must expand to the trucking term');
  assert(haul.naicsCodes.includes("484220"), '"hauling" must imply NAICS 484220');
  for (const code of ["484110", "484121", "484122", "484230", "492110"]) {
    assert(haul.naicsCodes.includes(code), `"hauling" must imply NAICS ${code}`);
  }
  assert(
    tradeTextIncludes("2027 Sludge Hauling Contracts", haul) === true,
    '"hauling" must match a real sludge-hauling solicitation',
  );
  assert(
    tradeTextIncludes("F--SOLID WASTE DISPOSAL AND BACKHAULING - TUBA CITY D", haul) === true,
    '"hauling" must match the owner waste→trucking backhauling title',
  );
  // When the ORIGINAL term itself is what matched, provenance preserves the
  // verbatim term (existing documented behavior) — so the industry label
  // check uses a non-original synonym hit ("freight hauling" → Trucking/Hauling).
  const haulProv = tradeProvenanceFor("Freight hauling needed for base supply run", haul, null);
  assert(haulProv?.conceptLabel === "Trucking/Hauling", '"hauling" provenance label must be "Trucking/Hauling"');
  assert(
    haulProv?.matchedNaics != null &&
      ["484110", "484121", "484122", "484220", "484230", "492110"].includes(haulProv.matchedNaics),
    '"hauling" provenance must imply a trucking NAICS code (got ' + String(haulProv?.matchedNaics) + ')',
  );
  // A literal "hauling" text hit keeps the VERBATIM label (original preserved
  // — never an overclaim to a different concept).
  assert(
    tradeProvenanceFor("2027 Sludge Hauling Contracts", haul, null)?.conceptLabel === "hauling",
    'a literal "hauling" text hit keeps the verbatim label',
  );

  // Owner 09-13: janitorial vertical — curated terms only, NO bare "cleaning".
  const jan = expandTrade("janitorial");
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
    assert(jan.terms.includes(t), `janitorial expansion must include "${t}"`);
  }
  assert(!jan.terms.includes("cleaning"), 'janitorial terms must NOT include bare "cleaning"');
  assert(jan.naicsCodes.includes("561720"), "janitorial must imply NAICS 561720");
  assert(
    tradeTextIncludes("Janitorial and Custodial Services for Municipal Complex", jan) === true,
    "a real janitorial solicitation must match",
  );
  assert(
    tradeTextIncludes("10--ROD,CLEANING,SMALL ARM", jan) === false,
    '"cleaning" alone must never match unrelated munitions-cleaning work',
  );
  assert(
    tradeTextIncludes("Kitchen Hood Cleaning Services", jan) === false,
    "kitchen-hood cleaning (561790) must not match janitorial without another signal",
  );
  assert(
    tradeProvenanceFor("Office supplies", jan, "561720")?.matchedNaics === "561720",
    "janitorial implied-NAICS branch must produce provenance",
  );

  // ── OWNER 09-14/09-15: DELIVERY / FREIGHT-DELIVERY / LOGISTICS / WAREHOUSING
  // (1) "delivery" → the Delivery trade: DEFAULT code 492110 ONLY. The
  //     freight-trucking 484xxx codes are the explicit "freight delivery"
  //     sub-term's job, never a bare "delivery" query's.
  const del = expandTrade("delivery");
  assert(del.terms[0] === "delivery", '"delivery" original term is preserved');
  assert(del.naicsCodes.includes("492110"), '"delivery" must imply NAICS 492110');
  assert(
    del.naicsCodes.length === 1,
    '"delivery" must imply EXACTLY one code (492110) — got ' + JSON.stringify(del.naicsCodes),
  );
  for (const code of ["484110", "484121", "484122", "484220", "484230"]) {
    assert(
      !del.naicsCodes.includes(code),
      `default "delivery" must NOT imply freight-trucking ${code}`,
    );
  }
  assert(
    tradeProvenanceFor("Overnight courier service", del, null)?.conceptLabel === "Delivery/Couriers",
    '"delivery" text hit must resolve to the Delivery/Couriers trade',
  );
  assert(
    tradeProvenanceFor("Office supplies", del, "492110")?.conceptLabel === "Delivery/Couriers",
    'a delivery scan\'s implied-NAICS 492110 match must say "Delivery/Couriers" (NOT Trucking/Hauling)',
  );
  assert(
    tradeProvenanceFor("Office supplies", exp, "492110")?.conceptLabel === "Trucking/Hauling",
    "the SAME 492110 code on a trucking scan must still say Trucking/Hauling",
  );
  // (2) "freight delivery" — the conditional sub-term: 492110 + the 484xxx
  //     freight-trucking codes.
  const fd = expandTrade("freight delivery");
  assert(fd.terms[0] === "freight delivery", '"freight delivery" original term is preserved');
  for (const code of ["492110", "484110", "484121", "484122", "484220", "484230"]) {
    assert(fd.naicsCodes.includes(code), `"freight delivery" must imply NAICS ${code}`);
  }
  // (3) "logistics" → the Logistics trade: 488510 ONLY, never warehousing.
  const log = expandTrade("logistics");
  assert(log.terms[0] === "logistics", '"logistics" original term is preserved');
  assert(log.naicsCodes.includes("488510"), '"logistics" must imply NAICS 488510');
  assert(
    !log.naicsCodes.includes("493110"),
    '"logistics" is NOT warehousing — it must never imply 493110',
  );
  assert(
    !log.naicsCodes.some((c) => c.startsWith("484")),
    '"logistics" must not imply the freight-trucking 484xxx codes',
  );
  assert(
    tradeProvenanceFor("Freight transportation arrangement services", log, null)?.conceptLabel ===
      "Logistics",
    '"logistics" text hit must resolve to the Logistics trade',
  );
  assert(
    tradeProvenanceFor("Office supplies", log, "488510")?.conceptLabel === "Logistics",
    'a logistics scan\'s implied-NAICS 488510 match must say "Logistics"',
  );
  // (4) "warehousing" → the Warehousing trade: 493110 ONLY, never logistics.
  const wh = expandTrade("warehousing");
  assert(wh.terms[0] === "warehousing", '"warehousing" original term is preserved');
  assert(wh.naicsCodes.includes("493110"), '"warehousing" must imply NAICS 493110');
  assert(
    wh.naicsCodes.length === 1,
    '"warehousing" must imply EXACTLY one code (493110) — got ' + JSON.stringify(wh.naicsCodes),
  );
  assert(
    !wh.naicsCodes.includes("488510"),
    '"warehousing" must NEVER default to logistics — 488510 must not be implied',
  );
  assert(
    tradeProvenanceFor("Warehouse storage services", wh, null)?.conceptLabel === "Warehousing/Storage",
    '"warehousing" text hit must resolve to the Warehousing/Storage trade',
  );
  assert(
    tradeProvenanceFor("Office supplies", wh, "493110")?.conceptLabel === "Warehousing/Storage",
    'a warehousing scan\'s implied-NAICS 493110 match must say "Warehousing/Storage"',
  );
  // STRICT SEPARATION, both directions (owner add-on 09-15).
  assert(
    !log.naicsCodes.includes("493110") && !wh.naicsCodes.includes("488510"),
    "logistics and warehousing must never imply each other's code",
  );
  // ── OWNER 09-15 ARRANGEMENT-INTENT RULING: 488510 binds ONLY for the exact
  // arrangement phrases. Bare "freight" and generic "freight <noun>" queries
  // are CARRIER intent → Trucking/Delivery, never Logistics.
  const freight = expandTrade("freight");
  assert(
    freight.terms[0] === "freight",
    '"freight" original term is preserved',
  );
  assert(
    !freight.naicsCodes.includes("488510"),
    'bare "freight" is a CARRIER business — it must NOT imply 488510 (arrangement-intent only)',
  );
  for (const code of ["484110", "484121", "484122", "484220", "484230", "492110"]) {
    assert(freight.naicsCodes.includes(code), `"freight" must imply trucking code ${code}`);
  }
  assert(
    tradeProvenanceFor("Freight hauling needed for base supply run", freight, null)?.conceptLabel ===
      "Trucking/Hauling",
    '"freight" text hit must resolve to the Trucking/Hauling trade',
  );
  // "freight delivery" → the freight-delivery sub-term EXACTLY with NO 488510 — the old
  // stem-on-"freight" no longer inherits Logistics. Seven codes since the owner added the
  // postal code 491110 for USPS mail routes on 2026-10-16; this check still said six, so it
  // threw here and nothing below it ran for a month (found 2026-11-16).
  const fdExact = expandTrade("freight delivery");
  const fdWant = ["492110", "484110", "484121", "484122", "484220", "484230", "491110"];
  assert(
    fdExact.naicsCodes.length === fdWant.length && fdWant.every((c) => fdExact.naicsCodes.includes(c)) && !fdExact.naicsCodes.includes("488510"),
    '"freight delivery" must be EXACTLY the six freight codes plus postal 491110, with NO 488510 — got ' +
      JSON.stringify(fdExact.naicsCodes),
  );
  // Other carrier-intent freight phrases stay trucking-only, no 488510.
  for (const q of ["freight shipping", "freight hauling", "freight transportation"]) {
    const carrier = expandTrade(q);
    assert(
      !carrier.naicsCodes.includes("488510"),
      `"${q}" is carrier intent — must NOT imply 488510`,
    );
    assert(
      carrier.naicsCodes.includes("484121"),
      `"${q}" must imply the freight-trucking codes`,
    );
  }
  // The EXACT arrangement phrases resolve to Logistics and ONLY 488510.
  for (const q of [
    "freight broker",
    "freight brokerage",
    "freight forwarder",
    "freight forwarding",
    "3pl",
    "3PL",
    "third party logistics",
    "third-party logistics",
    "freight transportation arrangement",
  ]) {
    const arr = expandTrade(q);
    assert(
      arr.naicsCodes.length === 1 && arr.naicsCodes[0] === "488510",
      `"${q}" must resolve to Logistics ONLY (488510) — got ` + JSON.stringify(arr.naicsCodes),
    );
    assert(
      !arr.naicsCodes.includes("493110") && !arr.terms.includes("warehousing"),
      `"${q}" must never imply warehousing`,
    );
  }
  assert(
    tradeProvenanceFor(
      "Third party logistics coordination for the region",
      expandTrade("freight broker"),
      null,
    )?.conceptLabel === "Logistics",
    '"freight broker" expansion must label a synonym hit as the Logistics trade',
  );
  // Trucking kept everything it had (incl. owner-ratified 492110) and gained no
  // logistics/warehousing code.
  assert(exp.naicsCodes.includes("492110"), "trucking must KEEP owner-ratified 492110");
  for (const code of ["484110", "484121", "484122", "484220", "484230"]) {
    assert(exp.naicsCodes.includes(code), `trucking must keep freight-trucking ${code}`);
  }
  assert(
    !exp.naicsCodes.includes("488510") && !exp.naicsCodes.includes("493110"),
    "trucking must not have gained 488510 (logistics) or 493110 (warehousing)",
  );
  // Courier presentation: a delivery search IS courier work (never badged
  // "Related logistics — courier delivery"); trucking/freight/warehousing keep
  // the existing related-subtype behavior.
  assert(tradeExpresslyCourier("delivery") === true, 'a "delivery" search presents 492110 rows as its own work');
  assert(tradeExpresslyCourier("courier services") === true, "an express courier search stays courier work");
  assert(tradeExpresslyCourier("trucking") === false, '"trucking" presentation is unchanged');
  assert(tradeExpresslyCourier("hauling") === false, '"hauling" presentation is unchanged');
  assert(tradeExpresslyCourier("freight delivery") === false, 'a freight-delivery search keeps the related courier subtype');
  assert(tradeExpresslyCourier("warehousing") === false, '"warehousing" is never courier work');
}

// @ts-ignore — bun-only entry guard; never runs on import.
if ((import.meta as any).main) {
  verifyTradePrecision();
  // eslint-disable-next-line no-console
  console.log("[trade-registry precision] PASS: generic-only never matches; specific + NAICS paths intact.");
}

/**
 * NAICS 492110-family detection (owner v6.2 courier subtype): 492110 Couriers
 * and Express Delivery Services etc. The trucking registry IMPLIES 492110 as an
 * adjacent logistics code, but courier delivery is NOT work a "trucking"
 * business does by default — matches in this family render a "Related
 * logistics — courier delivery" subtype label instead of plain trucking.
 */
export function isCourierFamilyNaics(code: string | null | undefined): boolean {
  return /^49211/.test(String(code ?? "").trim());
}

/** True when the visitor's OWN trade wording expressly includes courier work
 *  ("courier", "couriers", "courier services") — 492110-family matches then
 *  present as real courier matches, NOT a related-logistics subtype.
 *
 *  Owner 09-15 (Delivery trade): the same must hold for a search whose IMPLIED
 *  NAICS set is entirely 492110 — the new "delivery" trade (and its courier
 *  synonyms). 492110 is not adjacent work for a delivery search, it IS the
 *  requested work, so its rows must not be badged "Related logistics — courier
 *  delivery" (radar.tsx's courierSubtype). Trucks/freight are unaffected: any
 *  484xxx code in the implied set makes `every` false, preserving the existing
 *  trucking presentation (including "freight delivery", where a 492110 row
 *  legitimately stays a related-logistics subtype next to the freight codes). */
export function tradeExpresslyCourier(trade: string | null | undefined): boolean {
  const t = String(trade ?? "");
  if (/\bcourier\b/i.test(t)) return true;
  const expansion = expandTrade(t);
  return (
    expansion.naicsCodes.length > 0 && expansion.naicsCodes.every((c) => isCourierFamilyNaics(c))
  );
}
