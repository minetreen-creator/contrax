/**
 * Purchased-service classification for the janitorial + trucking trades
 * (owner PRIORITY 09-21, PR R4).
 *
 * WHY THIS MODULE EXISTS
 * ----------------------
 * Two defects were quantified in `shared/janitorial-trucking-audit-2026-09-21.md`:
 *
 *   1. `mapCategory()` (duplicated in sam-gov.ts / state-keyword.ts / cities.ts)
 *      stamped `Janitorial` on ANY row whose title+description contained the
 *      bare substring "cleaning". 45% of the open rows we labelled janitorial
 *      were NOT janitorial service work: laundry/dry-cleaning, sewer/tank/duct/
 *      hood cleaning, munitions-rod cleaning, laser-cleaning systems and
 *      cleaning-SUPPLY buys. There was no trucking branch at all, so freight/
 *      moving rows fell into the `Construction` fallback.
 *   2. Nothing in the pipeline could recognise a truck/freight PRODUCT buy, so a
 *      bare "truck"/"trucking" query could reach "DUMP TRUCK", tire and vehicle
 *      listings.
 *
 * The owner's rule for this PR is PURCHASED-SERVICE-ONLY: a row is janitorial /
 * trucking work only when the purchased service IS that work. Shipping /
 * packaging / FOB / delivery-only / incidental-cleanup and product-buy contracts
 * must NOT be classified into these trades (and a dump-truck listing never is).
 *
 * HOW IT IS STRUCTURAL, NOT A LIST OF PATCHES
 * -------------------------------------------
 *   - A trade signal is a SERVICE PHRASE ("commercial cleaning", "cleaning
 *     services", "drayage", "hauling"), never the bare generic word
 *     ("cleaning", "truck", "delivery") on its own.
 *   - Two NEGATIVE guards veto the signal: product/equipment/supply buys, and
 *     (for cleaning) specialty non-custodial cleaning work.
 *   - Signal text is `title` for the transportation branch (high precision —
 *     descriptions mention "construction", "delivery" and "supplies" incidentally)
 *     and title+description for janitorial (the service phrases are specific
 *     enough to survive a description hit).
 *   - NOTHING here deletes or rewrites stored rows. It changes the stamp applied
 *     to rows ingested from now on; the audit's "do not downrank existing data"
 *     rule is honoured (no backfill in this PR).
 *   - Every pattern is deliberately narrow. When in doubt we return "not this
 *     trade" — an honest "Other" beats a false janitorial/trucking label.
 */

/**
 * Janitorial SERVICE signals: custodial cleaning work as a service. Deliberately
 * EXCLUDES the bare word "cleaning" (the false-positive amplifier: "ROD,CLEANING,
 * SMALL ARM" is munitions work, "cleaning supplies" is a product buy).
 */
export const JANITORIAL_SERVICE_PATTERNS: RegExp[] = [
  /\bjanitor/,
  /\bcustodial\b/,
  /\bhousekeep/,
  /\bcommercial cleaning\b/,
  /\bbuilding cleaning\b/,
  /\boffice cleaning\b/,
  /\bfloor cleaning\b/,
  /\bfloor care\b/,
  /\bcleaning services?\b/,
  /\bjanitorial services?\b/,
  /\bcustodial services?\b/,
  /\brestroom sanitation\b/,
  // OWNER 09-21 trade-term fold-in (the Ohio fix list): bare "sanitation" IS a
  // janitorial term — sanitation work is custodial work (the owner's janitorial
  // category list: restrooms/facility sanitation alongside refuse removal,
  // street cleaning, recycling, septic/sewer and snow removal). It is added as a
  // SERVICE SIGNAL only, NOT to JANITORIAL_EXPLICIT_PHRASES, so the product veto
  // in isJanitorialWork still wins: "SANITATION SUPPLIES"/"Sanitation Kit" stay
  // product buys, a genuinely specialty job ("septic tank sanitation") is still
  // vetoed by isSpecialtyCleaningOnly.
  /\bsanitation\b/,
  // Owner 2026-11-05 (Elite Labor, NC commercial cleaning: "floor care, carpet
  // cleaning, window cleaning, high dusting, post-construction cleaning"). The
  // Radar janitorial search already finds these phrases (trade-registry); the
  // category did not, so "Window Washing", "Floor Stripping and Waxing",
  // "Day Porter Services" and "Post-Construction Cleaning" were filed Other or
  // Construction. Service phrases only — "UV disinfection system" stays out.
  /\bcarpet (?:cleaning|shampoo|extraction)/,
  /\bwindow (?:cleaning|washing)\b/,
  /\bday porters?\b/,
  /\bporter services?\b/,
  /\bhigh dusting\b/,
  /\bfloor (?:strip|wax|burnish|maintenance)/,
  /\brestroom cleaning\b/,
  /\bfacilit(?:y|ies) cleaning\b/,
  /\bstore cleaning\b/,
  /\bpost[- ]construction clean/,
  /\b(?:construction final|final construction) clean/,
  /\bfinal clean(?:ing)? services?\b/,
  /\b(?:pressure|power) washing\b/,
  /\bdisinfection (?:and sanitizing )?services?\b/,
  /\bsanitizing services?\b/,
];

/**
 * Cleaning work that is NOT routine custodial/janitorial service procurement —
 * a different purchased service (laundry, or cleaning of equipment, structures
 * and infrastructure) that must never be labelled janitorial. Taken from the
 * audit's quantified false positives (§2.4).
 */
export const SPECIALTY_CLEANING_PATTERNS: RegExp[] = [
  /\blaundry\b/,
  /\bdry[ -]clean/,
  // Owner 2026-10-03: "REPOST - Uniform Cleaning Services" (NVCC, eVA) scored
  // as a strong JANITORIAL match. Cleaning uniforms or linens is laundry work
  // (the Laundry/Linen trade), not custodial service.
  /\buniform (?:cleaning|laundering|laundry|rental)/,
  /\blinen (?:cleaning|laundering|service|supply)/,
  // S6 CLASSIFIER ORDER (owner-approved 2026-09-23, D6): the blanket
  // /\btank/, /\bsewer/, /\bpipe/ and /\bstreet sweep/ vetoes were REMOVED. They
  // match ordinary custodial prose and infrastructure that the owner's own
  // janitorial term list counts as janitorial work (sewer/septic, street
  // cleaning) — "sewer cleaning services", "pipe cleaning", "street sweeping"
  // are custodial contracts, and a custodial contract was being vetoed out of
  // its own trade. The genuinely NON-custodial specialities below (laundry,
  // duct/hood/exhaust, septic tank, wet well, interceptor, hydro/jetting,
  // CCTV/video inspection, hull/u-wild, laser/gun-range, catch basin,
  // degreasing, parts washer, chimney/gutter, CBRNE mobility gear, rod
  // cleaning, remediation/"specialty cleaning") are unchanged: the module's
  // intended scope — cleaning of equipment/structures/infrastructure — is
  // preserved, it is only the over-broad vocabulary that is narrowed.
  /\bduct/,
  /\bhood\b/,
  /\bseptic\b/,
  /\bwet ?well/,
  /\binterceptor\b/,
  /\bline clean/,
  /\bhydro/,
  /\bjetting\b/,
  /\bcctv\b/,
  /\bvideo inspection\b/,
  /\bexhaust fan/,
  /\bhull\b/,
  /\buwild\b/,
  /\bair ?screen/,
  /\blaser clean/,
  /\bgun range/,
  /\bcatch basin/,
  /\bdegreas/,
  /\bparts washer/,
  /\bchimney\b/,
  /\bgutter/,
  /\bcbrne\b/,
  /\bmobility gear/,
  /\brod\b[^a-z0-9]{0,3}cleaning\b/,
  // Remediation / "specialty cleaning" work (QA fix-round: PR #414's R3 change
  // made "cleaning services" a curated janitorial term, which turned the owner's
  // FIX-1 pin "Remediation and Specialty Cleaning Services" into a STRONG default
  // janitorial match — a biohazard/mold/remediation contract is 562910-class
  // work, not custodial work). A row that also spells out custodial/janitorial/
  // housekeeping work still keeps its janitorial identity via isSpecialtyCleaningOnly.
  /\bspecialty clean/,
  /\bremediat/,
];

/**
 * Product / equipment / supply buys. Applied to the TITLE ONLY (a description
 * routinely mentions supplies, delivery and equipment in boilerplate), so a
 * service solicitation is never suppressed by its own description.
 */
export const PRODUCT_BUY_PATTERNS: RegExp[] = [
  /\bsuppl(y|ies)\b/,
  /\bpurchase of\b/,
  /\bprocurement of\b/,
  /\bbid for the purchase\b/,
  /\bblanket purchase\b/,
  /\bkit\b/,
  /\bchemicals?\b/,
  /\bdispensers?\b/,
  /\bsoap\b/,
  /\bpaper towels?\b/,
  // Owner 2026-10-17: "Janitorial Paper Products" / "IFB Janitorial Cleaning
  // Products" are supply orders that slipped into the janitorial set.
  /\bpaper products?\b/,
  /\bcleaning products?\b/,
  /\bjanitorial products?\b/,
  /\bsanitizers?\b/,
  /\bappliances?\b/,
  /\bscrubbers?\b/,
  /\bvacuum/,
  /\btires?\b/,
  /\bvehicles?\b/,
  /\btrailers?\b/,
  /\bparts\b/,
  // Fuel / lubricant is a SUPPLY, not transportation SERVICE work (QA F4b: the
  // live `naics=484110` result "91--Service, Diesel Fuel and Delivery" is a fuel
  // buy with delivery, not a trucking solicitation). The explicit-service-phrase
  // escape keeps a real service contract that merely mentions fuel
  // ("Fuel delivery services for the depot").
  /\bfuel\b/,
  // Materials-handling EQUIPMENT (audit §2.2: "39--CART, GENERAL HAULING" is a
  // cart product whose "hauling" word previously matched the trucking branch).
  /\bcarts?\b/,
  // Owner 2026-12-08: "Samsung Television for Sanitation" is an electronics buy
  // for a sanitation department, not cleaning work; "sanitation" names the buyer.
  /\btelevisions?\b/,
  /\btvs?\b/,
  /\bcomputers?\b/,
  /\blaptops?\b/,
  /\bprinters?\b/,
];

/**
 * Vehicle-product / dump-truck guard. A dump-truck listing (or the purchase of a
 * truck, its parts or its tires) is a VEHICLE/equipment buy, never trucking
 * service work — the owner's explicit "exclude dump-truck listings" rule.
 */
export const DUMP_TRUCK_PATTERNS: RegExp[] = [
  /\bdump truck/,
  /\bdump[- ]body/,
  /\bself[- ]loading/,
  /\btruck\b.*\b(for sale|purchase|buy)\b/,
  /\bpurchase\b.*\btruck\b/,
];

/**
 * Trucking / freight / moving / courier SERVICE signals. Deliberately EXCLUDES
 * bare "truck", "transport", "delivery", "moving" and "carrier" alone (each is
 * generic to procurement — the registry's GENERIC_TRADE_TERMS set encodes the
 * same rule for matching).
 */
export const TRANSPORTATION_SERVICE_PATTERNS: RegExp[] = [
  /\btrucking\b/,
  /\btruckload\b/,
  /\bltl\b/,
  /\bless than truckload\b/,
  /\bfreight\b/,
  /\bhauling\b/,
  /\bhauler\b/,
  /\bdrayage\b/,
  /\bmotor carrier\b/,
  /\bflatbed\b/,
  /\bdry van\b/,
  /\bcourier services?\b/,
  /\bdelivery services?\b/,
  /\bexpress delivery\b/,
  /\bmoving services?\b/,
  /\bhousehold goods\b/,
  /\bhhg\b/,
  /\brelocation\b/,
  /\bbackhaul\b/,
  // S6 CLASSIFIER ORDER (owner-approved 2026-09-23, D5): "transport(ation)"
  // and "towing" are trucking/hauling SERVICE signals, not generic words, and
  // their absence lost real work ("Transportation of Vehicles, Parts and
  // Supplies", "Vehicle Towing & Transport"). Bare "truck"/"delivery"/"moving"
  // stay excluded exactly as before.
  /\btransport/,
  /\btowing\b/,
];

function anyMatch(patterns: RegExp[], text: string): boolean {
  if (!text) return false;
  const t = String(text).toLowerCase();
  return patterns.some((re) => re.test(t));
}

/**
 * The EXPLICIT multi-word janitorial service phrasings — used to decide whether
 * a title that NAMES a product is really a product buy ("JANITORIAL SUPPLIES -
 * GROUP N" is; "Janitorial and Custodial Services" is not). A lone "janitorial"
 * in a title is not enough on its own here, because that is exactly the word a
 * supplies catalogue uses.
 */
const JANITORIAL_EXPLICIT_PHRASES: RegExp[] = [
  /\bjanitorial services?\b/,
  /\bcustodial services?\b/,
  /\bcleaning services?\b/,
  /\bcommercial cleaning\b/,
  /\bbuilding cleaning\b/,
  /\boffice cleaning\b/,
  /\bfloor cleaning\b/,
  /\bfloor care\b/,
  /\brestroom sanitation\b/,
];

/** Does the text spell out a janitorial SERVICE phrase (not just the trade word)? */
export function hasExplicitJanitorialServicePhrase(text: string): boolean {
  return anyMatch(JANITORIAL_EXPLICIT_PHRASES, text);
}

/**
 * The EXPLICIT transportation SERVICE phrasings — the transportation counterpart
 * of JANITORIAL_EXPLICIT_PHRASES (QA F3). These decide whether a title that also
 * names a PRODUCT is really a SERVICE contract: "Freight hauling services for the
 * base supply run" is a hauling contract (its "supply" word is the run, not the
 * purchase), while "FREIGHT TIRES" / "HAULING EQUIPMENT PARTS" are product buys.
 *
 * Deliberately EXCLUDES the bare single verbs/nouns ("freight", "hauling", "ltl",
 * "flatbed", "dry van", "relocation") — each of those is exactly the word a
 * product title re-uses ("HAULING EQUIPMENT PARTS", "FREIGHT TIRES"), so bare
 * presence must never defeat the product veto.
 */
const TRANSPORTATION_EXPLICIT_PHRASES: RegExp[] = [
  /\btrucking\b/,
  /\btruckload\b/,
  /\bless than truckload\b/,
  /\bfreight\s+(?:services?|hauling|forwarding|transportation|brokerage)\b/,
  /\bhauling\s+services?\b/,
  /\bdrayage\b/,
  /\bmotor carrier\b/,
  /\bcourier services?\b/,
  /\bdelivery services?\b/,
  /\bexpress delivery\b/,
  /\bmoving services?\b/,
  /\bhousehold goods\b/,
  /\bhhg\b/,
  /\brelocation services?\b/,
  // S6 (D5): the escape that lets a title naming a PRODUCT still be a transport
  // SERVICE contract. "Transportation of Vehicles, Parts and Supplies" and
  // "Vehicle Towing & Transport" are service contracts whose titles also carry
  // product nouns ("vehicles", "parts", "supplies"); without these two phrasings
  // the product veto suppressed genuine hauling/towing work.
  //
  // DELIBERATELY still WITHOUT a bare /\bhauling\b/: that is exactly the word a
  // product title re-uses ("39--CART, GENERAL HAULING", "HAULING EQUIPMENT
  // PARTS"), and the QA F4b/F3 pins require those to stay vetoed. "towing" and
  // "transport(ation)" are NOT re-used as product nouns.
  /\btransport/,
  /\btowing\b/,
  // Trucking #2a (owner 2026-10-16, measured): an explicit "hauling and
  // disposal" contract IS hauling service work even when the title names the
  // commodity it hauls — "Hauling and Disposal Services of Scrap Tires"
  // (bids.id=330861, VA, open) was vetoed by the product word "tires". The
  // phrase stays narrow on purpose: it demands "and|&" + "disposal" between the
  // service words, so it cannot rescue the pinned product titles
  // ("39--CART, GENERAL HAULING", "HAULING EQUIPMENT PARTS" — no "disposal"),
  // and a bare "disposal" or "tires disposal" is untouched (no "hauling and").
  // Measured blast radius over the whole open corpus: 4 title hits, exactly 1
  // verdict flip (330861), 0 rows lose Transportation.
  /\bhaul(?:ing)?\s+(?:and|&)\s+disposal\b/,
];

/** Does the text spell out a transportation SERVICE phrase (not just the trade word)? */
export function hasExplicitTransportationServicePhrase(text: string): boolean {
  return anyMatch(TRANSPORTATION_EXPLICIT_PHRASES, text);
}

/** Custodial cleaning work AS A SERVICE (never a bare "cleaning" mention). */
export function isJanitorialService(text: string): boolean {
  return anyMatch(JANITORIAL_SERVICE_PATTERNS, text);
}

/** Cleaning of equipment/structures/infrastructure or laundry — NOT custodial work. */
export function isSpecialtyCleaning(text: string): boolean {
  return anyMatch(SPECIALTY_CLEANING_PATTERNS, text);
}

/** A product/supply/equipment buy (title only — see PRODUCT_BUY_PATTERNS). */
export function isProductBuy(title: string): boolean {
  return anyMatch(PRODUCT_BUY_PATTERNS, title);
}

/**
 * Specialty (non-custodial) cleaning that must not be *mistaken* for janitorial
 * work — the audit's quantified false positives ("Cleaning of Food Service
 * Exhaust Fans and Ducts", "Laundry and Dry-Cleaning CBRNE Mobility Gear").
 *
 * Refinement (deliberate): a row that explicitly says it IS custodial/janitorial/
 * housekeeping work keeps its janitorial identity even when a component of the
 * scope is specialty cleaning ("Janitorial services including kitchen hood
 * cleaning" is a janitorial contract). Only the specialty-ONLY case is vetoed.
 */
export function isSpecialtyCleaningOnly(text: string): boolean {
  if (!isSpecialtyCleaning(text)) return false;
  return !/\bjanitor|\bcustodial\b|\bhousekeep/.test(text);
}

/** Freight / trucking / moving / courier SERVICE work. */
export function isTransportationService(text: string): boolean {
  return anyMatch(TRANSPORTATION_SERVICE_PATTERNS, text);
}

/** A dump-truck / vehicle-product listing (owner: always excluded). */
export function isDumpTruckLike(text: string): boolean {
  return anyMatch(DUMP_TRUCK_PATTERNS, text);
}

/**
 * The janitorial decision, single-point and reusable: the row must BE custodial
 * service work and must not be a cleaning-supply/equipment buy or a specialty
 * (non-custodial) cleaning job. `title` drives the product veto; `full` carries
 * the service/specialty signal.
 */
/**
 * Owner 2026-12-08 (seen on the Colorado janitorial page): two titles that use a cleaning word for
 * something else. "Securities Safekeeping & Custodial Services" is a bank holding investments, and
 * "Clifton Sanitation District - 2026 Sewer Rehabilitation Project" is sewer construction for a
 * buyer whose name has "sanitation" in it.
 */
const FINANCIAL_CUSTODY = /\b(securit(y|ies)|safekeeping|investments?|escrow|trust (services|accounts?)|bank(ing)?|depositor(y|ies)|brokerage|portfolio)\b/;
export function isFinancialCustody(title: string): boolean {
  const t = (title || "").toLowerCase();
  return /\bcustod(y|ial|ian)\b/.test(t) && FINANCIAL_CUSTODY.test(t) && !/\bjanitor|\bhousekeep|\bcleaning\b/.test(t);
}
/** The text with a buyer's own name taken out ("… Sanitation District", "Dept. of Sanitation"), so only the work is read. */
export function withoutSanitationBuyer(text: string): string {
  return (text || "").toLowerCase().replace(/\bsanitation (district|department|dept\.?|division|authority|commission|bureau|board)\b|\b(department|dept\.?|division|bureau) of sanitation\b/g, " ");
}

export function isJanitorialWork(title: string, full: string): boolean {
  if (isFinancialCustody(title)) return false;
  full = withoutSanitationBuyer(full);
  // Product veto — but a title that spells out a janitorial SERVICE phrase is a
  // service contract even when it also buys consumables ("Janitorial and
  // Custodial Services, supplies included" stays janitorial).
  if (isProductBuy(title) && !hasExplicitJanitorialServicePhrase(title)) return false;
  if (!isJanitorialService(full)) return false;
  return !isSpecialtyCleaningOnly(full);
}

/**
 * The trucking/transportation decision, single-point and reusable. The service
 * signal is read from the TITLE (descriptions mention hauling/relocation
 * incidentally), and BOTH negative guards apply — the dump-truck/vehicle guard
 * AND the product/supply/equipment veto (QA F3: this branch previously skipped
 * the product veto entirely, so a title such as "FREIGHT TIRES" or "HAULING
 * EQUIPMENT PARTS" — a transport service word inside a PRODUCT listing — was
 * stamped Transportation, contradicting this function's own contract).
 *
 * The product veto is skipped when the title itself names the transport SERVICE
 * ("Freight hauling services for the base supply run" is a hauling contract, not
 * a supply buy) — see hasExplicitTransportationServicePhrase.
 */
export function isTransportationWork(title: string, _full: string): boolean {
  const titleLc = (title || "").toLowerCase();
  if (isDumpTruckLike(titleLc)) return false;
  if (isProductBuy(titleLc) && !hasExplicitTransportationServicePhrase(titleLc)) return false;
  // Drop the phrases that use a trucking word for something else, so the rest
  // of the title still decides ("Freight hauling and ambulance transport" stays
  // Transportation). See NOT_TRUCKING_PHRASES.
  // Parenthetical asides ("SPECIALIZED (Vans and Wheelchair vans)
  // TRANSPORTATION", "(TCDI Project Category 5 – Transportation and
  // Infrastructure Planning)") are dropped first, innermost first.
  let text = titleLc.replace(/\([^()]*\)/g, " ").replace(/\([^()]*\)/g, " ");
  for (const re of NOT_TRUCKING_PHRASES) text = text.replace(re, " ");
  if (!RELOCATION_MOVE_CONTEXT.test(titleLc)) text = text.replace(/\brelocation\b/g, " ");
  return isTransportationService(text);
}

/**
 * Title phrases where "transport(ation)" is not trucking/hauling/moving work
 * (live az_app + ca_bidnet rows, 2026-10-22):
 *  - people, not goods: ambulance, patient, medical/NEMT, healthcare, student,
 *    pupil, school, youth, special-needs, paratransit, passenger, senior/older
 *    adult, wheelchair, door-to-door, bus and shuttle transportation;
 *  - "Vertical Transportation" (elevators and escalators, ny_bidnet);
 *  - a district's transportation DEPARTMENT named in a list of departments
 *    ("Maintenance, Transportation, and Security General Services", Texas
 *    school co-ops) or buying its parts, supplies, fluids or uniforms;
 *  - charter / motor-coach / interfacility / specialized transportation,
 *    "transportation for … patients", network ("WAN") transport and meal /
 *    catering delivery (tx/pa_bidnet, 2026-10-22);
 *  - planning, engineering and infrastructure: "Transportation Planning",
 *    "Regional Transportation Impact Fee Study", "Active Transportation Design",
 *    "Intelligent Transportation System", "Department of Transportation", a
 *    transportation center, yard, fleet or vehicle.
 */
const NOT_TRUCKING_PHRASES: RegExp[] = [
  /\b(?:ambulance|patient|medical|non-emergency medical|nemt|healthcare|health care|student|pupil|school|youth|special needs|passenger|paratransit|senior|older adults?|wheelchair[- ]accessible|door[- ]to[- ]door|bus|shuttle|charter bus|motor coach|interfacility|specialized|microtransit)\s+transport(?:ation|s)?(?:\s+services?)?\b/g,
  /\b(?:active|intelligent|regional|public|multimodal|sustainable|vertical)\s+transportation\b/g,
  /\b(?:department|dept\.?|division|bureau|office|agency|authority|commission)\s+of\s+transportation\b/g,
  /\btransportation[\s-]+(?:planning|plans?|study|studies|impact|safety|engineering|design|improvements?|projects?|programs?|programming|policy|demand|systems?|center|centre|yard|facility|facilities|fleet|vehicles?|infrastructure|and infrastructure|corridor|master|research|department|dept|parts|supplies|supply|fluids|uniforms?|aftermarket|automotive)\b/g,
  /\b(?:maintenance|operations|facilities|security|it)\s*(?:,|&|\/|\band\b)\s*(?:(?:and|&)\s+)?transportation\b/g,
  /\btransportation\s+for\s+[^,;]*\b(?:patients?|students?|seniors?|veterans?|clients?|residents?)\b/g,
  /\b(?:wan|network|data|fiber|ethernet)\s+transport(?:ation)?\b/g,
  /\b(?:meal|food|catering|restaurant)\s+(?:ordering\s+)?(?:and\s+)?delivery\b/g,
];

/** "Relocation" is a moving job only next to what gets moved (office,
 *  furniture, household goods, records, storage); otherwise it is a utility,
 *  pipeline, road or rail relocation, i.e. construction. */
const RELOCATION_MOVE_CONTEXT = /\b(?:furniture|office|household|employee|personnel|records?|files|storage|moving|move|movers?)\b/;

/**
 * The shared ingest `category` stamp (was duplicated, with a bare-"cleaning"
 * janitorial branch and no trucking branch, in sam-gov.ts / state-keyword.ts /
 * cities.ts).
 *
 * S5 CLASSIFIER ORDER (owner-approved 2026-09-23, D3/D4). Two things changed,
 * and they are the WHOLE of this function's change:
 *
 *   1. ORDER — a service-specific trade is now decided BEFORE the
 *      construction/type fallbacks for janitorial too, not only for
 *      landscaping/transportation. Before this, a custodial contract whose
 *      boilerplate mentioned "construction" (or whose notice type was a
 *      Solicitation) was stamped `Construction` and never reached
 *      `isJanitorialWork`. Landscaping → Transportation → Janitorial now all
 *      precede the construction/it/security/hvac/plumbing text branches.
 *   2. NOTICE TYPE — an `Award` / `Justification` / `Special` notice is NEVER
 *      stamped `Construction` any more (D4). The legacy
 *      `award|special → Construction` mapping is gone; those types fall through
 *      to the honest `Other`. `solicitation`/`combined` keep their existing
 *      `Construction` stamp (unchanged behavior). Callers now feed the row's
 *      REAL notice type (cities.ts / state-keyword.ts no longer pass "").
 *
 * A product/dump-truck listing still can never enter a service trade, and the
 * purchased-service gate is the SAME function the trade passes skip on (D7):
 * see `tradePassExclusion` and the invariant pinned in
 * `src/lib/classifier-order.test.ts` — a row this function stamps
 * `Transportation`/`Janitorial` can never be one the corresponding trade pass
 * would refuse, so the same notice is classified identically whichever pass
 * (or door) picked it up.
 */
/** "Guard" that is not a guard service: the Coast Guard, the National Guard, guardrails and guard parts. */
const NOT_A_GUARD = /\b(coast guard|national guard|air guard|army guard|color guard|honor guard|guard ?rails?|hail guards?|(mouth|shin|splash|mud|tree|blade|chain|finger|snow|gutter|corner|wall|edge|rub|kick|cattle|window) guards?)\b/g;
/** An outright guard-service phrase; safe to read from a description. */
export const SECURITY_GUARD_PHRASE = /\b(security guard services?|security guards?|unarmed (security|guards?)|armed (security )?guards?|guard services)\b/;
/** Security work named in the TITLE: the word "security", or "guard" as its own word. PURE. */
export function isSecurityTitle(title: string): boolean {
  const t = (title || "").toLowerCase().replace(NOT_A_GUARD, " ");
  return t.includes("security") || /\bguards?\b/.test(t);
}

/** IT-security wording (owner 2026-11-06): cyber, information/network/data security, SOC/MSSP, pen testing, firewalls. */
export const IT_SECURITY_WORDS =
  /\b(cyber[- ]?security|cyber|information security|infosec|network security|it security|data security|cloud security|endpoint (security|protection|detection)|security operations cent(er|re)|managed security services?|mssp|managed detection|penetration test(s|ing)?|pen test(s|ing)?|vulnerability (assessments?|scan(s|ning)?|management)|firewalls?|siem|intrusion (detection|prevention)|ransomware|identity and access management|zero trust)\b/;
/** IT wording: "IT services/support/…", "information technology", software, cloud, help desk. */
export function isItWork(full: string): boolean {
  return (
    /\bit (services?|support|consulting|staffing|solutions|infrastructure|hardware|equipment|managed services|help ?desk)\b/.test(full) ||
    /\binformation technology\b/.test(full) ||
    /\b(software|cloud (services|hosting|computing)|cybersecurity|help ?desk|network (services|support|infrastructure))\b/.test(full) ||
    // Owner 2026-11-06 ("cybersecurity ... that's IT"): IT-security work is IT,
    // not a guard service. "Cyber Security Penetration Testing", "Network Security
    // Firewall Upgrade" and "Information Security Consulting" were filed Security.
    IT_SECURITY_WORDS.test(full)
  );
}

/** Building-trade work words that mean Construction (whole words; owner 2026-10-07). */
const CONSTRUCTION_WORDS =
  /\b(remodel(ing)?|re-?paving|paving|sealcoat(ing)?|potholes?|re-?roof(ing)?|roofing|fencing (removal|installation|repair)|fence (removal|installation|repair)|masonry|tuckpointing|concrete (repair|replacement|work)|window restoration)\b/;
/**
 * Owner 2026-10-08: the Georgia Procurement Registry labeled 81% of its open bids
 * "Other" — mostly road, water/sewer, roofing and building-addition jobs. These
 * are matched against the TITLE only, so a service notice whose description
 * mentions sidewalks or an addition (snow removal, "in addition") is unaffected.
 */
const CONSTRUCTION_TITLE_WORDS =
  /\b(resurfac(e|ing)|asphalt(ic)?|milling|striping|sidewalks?|streetscapes?|culverts?|roundabouts?|lmig|roadway|intersection improvements?|(road|street|drainage|stormwater|flood|sewer|water system|pedestrian|parking lot|driveway) improvements?|road (work|project|patching|widening|maintenance)|patching and repair|pavement (repair|preservation|upgrades?)|dirt to pave|water (main|lines?|distribution)|sewer (rehabilitation|lines?|main)|lift station|force main|pump station|roof replacement|bridge (replacement|rehabilitation)|site development|pad preparation|design[- ]build|cmar|general contractors?|addition)\b/;
/**
 * Owner 2026-10-27 (new county Bonfire boards): repair and build jobs that were
 * still "Other" — road widening, hydrant and sewer-system work, bulkheads,
 * seawalls, weirs, erosion and structural repairs, pavilions, platforms,
 * building replacements, bid packages and painting of structures; then (Arizona
 * boards) manholes, chip seal, crack fill and seal, pavement replacement and
 * marking, restroom upgrades, well equipping and glass repair. Title only.
 */
// 2026-11-06 (owner: "I want ALL construction bids in TN"): turn lanes, signal installs, new
// schools, well installs, fire pump and shed jobs from the new Tennessee boards were "Other".
const MORE_CONSTRUCTION_TITLE_WORDS =
  /\b(widening|hydrants?|sewer system|bulkheads?|seawalls?|boardwalks?|docks? (repair|replacement)|weirs?|erosion (repair|control)|structural (repair|improvement)s?|pavilions?|viewing platforms?|fence line|building replacement|bid pack(age)?s?|(bridge|drawbridge|tower|tank|exterior|interior) painting|dredg(e|ing)|drainage|(capital|facility|park|ferry|corridor|site) improvements?|manholes?|chip seal|crack (fill|seal)|pavement (replacement|reconstruction|rehabilitation|marking)|restroom (upgrades?|renovation|remodel|replacement)|wells?[\s\d#–-]{1,12}(equipping|drilling|rehabilitation)|glass (repair|replacement)|glazing|turn lanes?|traffic signals? (installation|at|improvements?)|new (k-\d+ |elementary |middle |high )?school(?!s? (bus|furniture|suppl|uniform|lunch|nutrition))|well installation|fire pump replacement|shed relocation|(transmission|water|sewer|force|gas) mains? (rehabilitation|replacement|improvements?|relining|lining))\b/;
/**
 * Owner 2026-10-27: lawn, mowing, tree and brush work is landscaping (it was
 * "Other" because only "landscap" / "grounds main" matched). Title only, so a
 * description that mentions mowing does not move a different job.
 */
const LANDSCAPING_TITLE_WORDS =
  /\b(lawn ?care|lawn (maintenance|services?)|mowing|tree (trimming|pruning|removal|services?|care|maintenance)|weed control services?|vegetation (management|control|removal|maintenance)|brush (removal|clearing|cutting)|debrushing|right[- ]of[- ]way maintenance|tree (replacement|planting))\b/;
/**
 * Owner 2026-12-06 (classification recovery): building-trade jobs that sat in "Other". Title only,
 * whole phrases, taken from open titles read that day ("4001 N. Liberty Street Roof Replacement",
 * "LVP Flooring Replacement at WPC", "12 Channel Street Window Replacement", "On-Call Concrete
 * Patching", "Pavement Markings"). A supply buy or a design contract still stays out
 * (isConstructionNonWork).
 * Owner 2026-12-08: road and water jobs whose titles name the work and not the word "construction"
 * ("Black Horse Tavern Road Watermain Replacement", "2027 Pavement Rejuvenation Project", "East
 * Railroad Avenue & Sherman Street Traffic Signal", "Wards Road Bank Stabilization") would have been
 * re-filed to Other; they stay Construction.
 */
const RECOVERED_CONSTRUCTION_TITLE_WORDS =
  /\b(roof (replacements?|repairs?|recover|recondition(ing)?|restoration|coating|resecure)|flooring (replacement|upgrades?|installation)|floor replacement|carpet replacement|(windows?|doors?|windows? (and|&) doors?) replacement|painting (services|project|contract)|(interior|exterior) painting|concrete (patching|maintenance|slab|finishes|flatwork)|pavement markings?|(road|street|bridge) reconstruction|sewer mains?|garage repairs?|water ?mains?|pavement (rejuvenation|rehabilitation|preservation|repairs?|replacement|improvements?)|traffic signals? (installations?|upgrades?|improvements?|replacements?|modifications?|construction|maintenance|and bus lanes)|traffic signals?\s*$|(road|street|highway) (extension|widening|improvements?)|pedestr(ia|ai)n improvements?|bank stabilization|replace [^.]{0,40}\bwindows)\b/;
/** Owner 2026-12-06: air-conditioning and refrigeration service named in the title, not on a bus or vehicle. */
const HVAC_SERVICE_TITLE_WORDS =
  /\b(air condition(er|ers|ing) (unit )?(replacements?|repairs?|services?|maintenance|inspections?)|refrigeration (maintenance|repairs?|services?)|crac units?|hvac)\b/;
const ON_A_VEHICLE = /\b(bus(es)?|vehicles?|fleet|trucks?|cars?)\b/;
/** Owner 2026-12-06: the trade named as the worker ("On-Call Industrial Electricians", "Plumbers For ..."). */
const PLUMB_ELEC_TITLE_WORDS = /\b(plumbers?|electricians?)\b/;
/**
 * Owner 2026-12-06 ("all"): four recurring service trades get their own category, security systems
 * are split from guard work, and snow removal files with landscaping. Title only, whole phrases;
 * a supply or equipment buy stays out.
 */
const PEST_TITLE_WORDS = /\b(pest (control|management)|exterminat(ion|ing|or) services?|termite (control|treatment)|mosquito (control|abatement|spraying)|rodent control)\b/;
/** Service only: a modernization or replacement is a construction job ("Woodbridge Station East Elevator Modernization"). */
const ELEVATOR_TITLE_WORDS = /\b(elevators?|escalators?) (maintenance|repairs?|services?|inspections?)\b|\belevators? (and|&) escalators? (maintenance|services?)\b/;
const WASTE_TITLE_WORDS =
  /\b(solid waste|refuse|trash|garbage|rubbish) (collection|removal|hauling|disposal|services?|pick-?up)\b|\bwaste (collection|hauling|removal|disposal)\b|\bdumpster (services?|rentals?)\b|\broll-?off (services?|containers?)\b|\brecycling (collection|services?)\b|\bportable (toilets?|restrooms?)\b/;
const FACILITIES_TITLE_WORDS = /\b(facilit(y|ies)|building|property) maintenance\b|\bfacilit(y|ies) (operations|support) services?\b|\bhandyman services?\b|\bgeneral maintenance services?\b/;
const SECURITY_SYSTEMS_TITLE_WORDS =
  /\b(security (cameras?|systems?|equipment|technology|alarms?|hardware|gates?|upgrades?)|cctv|video surveillance|surveillance (cameras?|systems?|equipment)|access control|(burglar|intrusion|intruder) alarms?|alarm monitoring|metal detectors?|intrusion detection|card (key|reader)s?)\b/;
const GUARD_WORK_TITLE = /\b(guards?|patrol|officers?|staffing)\b/;
const SNOW_TITLE_WORDS = /\bsnow (and|&) ice (removal|control|management)\b|\bsnow (removal|plowing|plow services)\b/;
const SERVICE_SUPPLY_BUY = /\b(supplies|chemicals|products|equipment|parts|blades?|materials?|trucks?|vehicles?)\b/;
/** Solar / photovoltaic installation work → Plumbing & Electrical (owner 2026-10-07). */
const ELECTRICAL_WORDS = /\b(photovoltaic|solar (panel|array|pv|installation)|pv (removal|installation|system))\b/;
/** Owner 2026-10-08 (Georgia): lighting, generator and fire-alarm jobs, title only. */
const ELECTRICAL_TITLE_WORDS = /\b(led lighting|lighting (replacement|upgrades?|installation|project)|generators?|fire alarm|motor control centers?|reclosers?)\b/;
/** Owner 2026-10-08 (Georgia): boiler/chiller/ventilation equipment work, title only. */
const HVAC_TITLE_WORDS = /\b(boilers?|chillers?|energy recovery (units?|ventilators?)|condensers?|central a\/?c|air handlers?|vav boxes|mechanical (package|upgrades?|replacement|improvements?))\b/;

/**
 * Owner 2026-11-03 ("we need more construction bids in TX", "max inputs"): job
 * titles that are construction work but carry none of the words above —
 * "ADA Improvements", "New Fire Station", "Concrete Repairs", "HMAC Overlay",
 * "Street Rehabilitation", "Parking Garage Repairs", "Restroom Facility".
 * Title only.
 */
const EXTRA_CONSTRUCTION_TITLE_WORDS =
  /\b(ada (improvements?|upgrades?|compliance|accessibility|ramps?)|accessibility improvements?|(fire|police|ems|pump|lift|booster) stations?|(new|replacement) (building|facility|station|school|library|park|shelter|restroom)s?|restroom (facility|building)s?|concrete (repairs?|replacements?|improvements?|flatwork|sidewalks?|curbs?|pavement|paving|work)|curb (and|&) gutter|curbs?|hmac|hot mix|bituminous|overlays?|seal ?coat(ing)?|micro ?surfacing|full depth reclamation|reconstruction|(street|road|roadway|alley|pavement|bridge|sewer|culvert|dam|spillway|tank|well|building|facility|parking) (repairs?|replacement|rehab(ilitation)?|reconstruction|upgrades?)|parking (garage|lot|structure)s?|(storm|sanitary) sewer|wastewater (treatment|plant|line|collection)|water (treatment|plant|well|tower|storage tank|line replacement)|elevated storage tank|ground storage tank|(water|wastewater|sewer) (system )?improvements?|utility (improvements?|relocations?|extensions?)|(water|sewer) extensions?|detention pond|retaining walls?|bridges?|low water crossings?|box culverts?|trails? (project|construction|improvements?|extension)|hike and bike|splash pad|playground (installation|replacement|improvements?)|athletic (fields?|complex)|sports (complex|fields?)|tennis courts?|pickleball courts?|basketball courts?|bleachers|fieldhouse|natatorium|buildout|build-out|tenant finish(-| )?out|finish(-| )?out|expansion project|building expansion|facility expansion|remodel(s|ing)?|renovations?|demolitions?|(asbestos|lead|mold) abatement|re-?roofs?|roof(ing)? (project|replacement|repairs?|restoration|recoat(ing)?)|waterproofing|foundation repairs?|masonry|stucco|brick (repairs?|work)|paint(ing)? (of|project)|fencing|fence|gates? (installation|replacement)|grading|excavation|site ?work|earthwork|drainage|flood control|channel improvements?|erosion|riprap|boat ramp|bulkhead|dock|pier|marina|levee|jail (improvements?|renovation)|courthouse (improvements?|renovation|restoration)|hangar|taxiway|runway|apron|airport improvements?|rail (improvements?|crossing)|sidewalks?|paving|asphalt|chip seal|crack seal|striping)\b/;

/** True when a TITLE names construction work. Used by the Construction trade
 *  search as a match path that is not bounded by the 64-phrase term cap. */
/** A road segment named in the title ("Vance Jackson (Loop 410 to Adrian
 *  Drive)", "George Road … (Hunters Bow to NW Military Highway)"), a city bond
 *  program tag ("(2022 Bond)"), or "area streets" (owner 2026-11-03, San Antonio). */
const ROAD_SEGMENT_TITLE =
  /\([^()]*\bto\b[^()]*\b(rd|road|st|street|ave|avenue|dr|drive|blvd|boulevard|hwy|highway|pkwy|parkway|ln|lane|loop|trail|fm \d+|ih[- ]?\d+|i-\d+|us \d+|sh \d+)\b[^()]*\)|\(\d{4} bond\)|\b\d{4} bond program\b|\barea streets\b|\bdetention (basin|pond)s?\b|\bditch (re-?establishment|improvements?|regrading)\b|\bintersection\b[^.]{0,60}\bimprovements?\b|\bcrossing improvements?\b/;

/** Owner 2026-11-04 ("I can branch out" → California): BidNet California titles
 *  that are construction but named none of the words above. Phrases only. */
const CA_CONSTRUCTION_TITLE =
  /\b(street|avenue|ave|road|rd|boulevard|blvd|drive|dr|lane|way|parkway)\.? (rehabilitation|resurfacing|reconstruction|widening)\b|\bbleachers?\b|\bfield improvements?\b|\belevator (tower|modernization|replacement)\b|\bnew (operations|maintenance|administration) building\b|\bmaintenance hole\b/;

/** Owner 2026-11-04 ("I'm concerned about the other category 336"): South
 *  Carolina titles that are construction but were filed "Other" — plural roof
 *  replacements, MR&R (maintenance, repair and renovation) packages, concrete
 *  installation, courthouse expansion, waterlines, pond and road improvements,
 *  treatment-plant (WWTP) liners, asbestos removal, weigh-station scales. */
const SC_CONSTRUCTION_TITLE =
  /\broof replacements\b|\bmr ?& ?r\b|\bconcrete installation\b|\b(courthouse|building|facility|library|school|terminal|hospital|jail|detention center) expansion\b|\bwater ?lines?\b|\bpond (improvements?|repairs?|rehabilitation|restoration)\b|\bimprovements? (to|of)\b[^.]{0,50}\b(roads?|streets?)\b|\bwwtp\b|\bgeomembrane\b|\b(asbestos|lead paint) (removal|abatement)\b|\bremoval of asbestos\b|\bweigh station\b|\bpavement improvements?\b|\bint\.? improvements?\b|\bintersection impr\b|\b(i|us|sc|sr|s)[- ]?\d+\b[^.]{0,40}\bimprovements?\b|\broad departure\b|\btraffic calming\b|\bfrontage? roads\b|\broads and utilities\b|\bright[- ]of[- ]way improvements?\b|\bdriveway (extension|construction|replacement)\b|\brehabilitation of \d+\b|\breplace\b[^.]{0,30}\broofs\b|\broof maintenance\b|\b(foundation|headquarters|hq) improvements?\b|\bexpansion\b[^.]{0,5}\bbuilding\b|\bgeneral contracting\b|\b(residential|licensed|building) contractors\b|\blandfill (partial )?closure\b|\bdiking\b|\bpole sheds?\b|\bstorage buildings?\b|\bbathroom (modifications?|remodel|renovation)\b|\bconcrete pads?\b|\bchimney (work|repairs?)\b|\bcarpet replacement\b|\bgym floors?\b|\blobby (updates|renovation|improvements?)\b/;

/** Owner 2026-11-08 ("lets look at construction in VA"): Virginia titles (eVA,
 *  BidNet Virginia) that are building work but use a verb or a phrase none of
 *  the lists above carry: "Construct Solid Waste and Recycling Center",
 *  "Renovate Ewell Hall", "Rehab Senior Home", "Water Collection System
 *  Rehabilitation", "Recoating and Repairs to Water Tank", "Sound Barrier Wall
 *  Repairs", "Old Town Pool Replacement", "Repair and Repoint". HVAC, electrical
 *  and plumbing jobs keep their own trades, as above. */
const VA_CONSTRUCTION_TITLE =
  /\b(construct|reconstruct|renovate|rehabilitate)\b|\brehab (of |the )?(senior|home|house|housing|homes|building|units?|apartments?|facility|school)\b|\b(collection|distribution|water|sewer|sanitary|drainage) system rehabilitation\b|\brehabilitation project\b|\b(re-?coating|repainting)\b[^.]{0,40}\btanks?\b|\bsound (barrier|wall)s?\b|\bwall (repairs?|replacement|reinforcement)\b|\b(swimming )?pool (replacement|renovation|construction)\b|\b(re)?point(ing)? (and|&) repair|\brepair (and|&) re-?point|\b(re|tuck)point(ing)?\b|\bhome (repair|rehabilitation)s?\b|\bhousing rehabilitation\b/;

/** Owner 2026-11-08 ("lets look at construction in PA"): Pennsylvania titles
 *  (BidNet Pennsylvania, PennBid, eMarketplace) that are building work but use
 *  phrases none of the lists above carry. Pennsylvania's Separations Act splits
 *  public building jobs into prime contracts, so "… Dining Hall - General" is the
 *  general construction prime (the "- HVAC" and "- Electrical" primes keep their
 *  own trades). Also: "Exterior Repairs", "Final Clarifier Repairs", "Library
 *  Improvements", "Storm Improvements", "Elevator Addition", "Sinkhole Repairs",
 *  "Trail Development", "Recreational Building", "Catch Basin and Inlet
 *  Replacement", "Accessible Front Entrance", "Fire-Rated Double Doors".
 *  Philadelphia (PHLContracts): "Relay of Water Mains in …", and "PW Bid
 *  3958ECMS" (a job let through PennDOT's Engineering and Construction
 *  Management System, ECMS, is a construction contract). */
const PA_CONSTRUCTION_TITLE =
  /\s[-–]\s*["“]?general( construction| contract(or)?| trades?)?["”]?\s*$|\bexterior (repairs?|improvements?|renovations?|restoration)\b|\bclarifiers?\b[^.]{0,20}\b(repairs?|rehabilitation|replacement|improvements?)\b|\b(library|park|building|facility|manor|hall|school|center|station|office|bathroom|restroom|campus|plant) (interior )?improvements?\b|\binterior improvements? project\b|\bstorm(water)? (replacement|improvements?)\b|\b(elevator|building|classroom|garage) addition\b|\bsinkholes? (repairs?|remediation)\b|\btrail development\b|\brecreation(al)? building\b|\bcatch basins? (and inlets? )?(replacement|repairs?|rehabilitation|reconstruction|installation)\b|\breplace[^.]{0,20}\bcatch basins?\b|\binlets? replacement\b|\baccessible (front |main )?entrances?\b|\bfire[- ]rated\b[^.]{0,20}\bdoors?\b|\bsecurity wall\b|\brepair\b[^.]{0,30}\bwater tanks?\b|\bcemetery expansion\b|\bbrick [a-z]+ repairs?\b|\brelay of water mains?\b|\bwater mains? (relay|replacement|installation)\b|(?:\b|\d)ecms\b|\bgreen stormwater infrastructure\b|\bwith gsi\b/;

/** Owner 2026-11-08 ("Lets look at construction in GA"): Georgia titles (GPR,
 *  BidNet Georgia) that are building work but use phrases none of the lists
 *  above carry. GDOT's district maintenance lets use short codes
 *  ("T32-D1-PavePres-SR15-Clarke", "T32-D3-Drain. Rehab-SR401"); others:
 *  "Albany Pipe Rehabilitation", "Well No 21 Rehabilitation", "Tribble Mill Dam
 *  No. 2 Rehabilitation", "Grandstand Improvements", "Swimming Pool Repairs",
 *  "Parking Improvements", "Greenway Improvements", "Elevated Water Tank",
 *  "Roof Recover", "Guardrail Installation", "CDBG Sewerage", "Building
 *  Abatement", "Housing Restoration", "Maintenance Office Expansion". */
const GA_CONSTRUCTION_TITLE =
  /\bpave ?pres\b|\bpavement preservation\b|\bdrain(age)?\.? rehab(ilitation)?\b|\bpipe rehabilitation\b|\bwell (no\.? ?|#)?\d+ rehab(ilitation)?\b|\bdam\b[^;]{0,40}\brehabilitation\b|\bwall remediation\b|\b(office|building|facility|warehouse|shop|terminal) expansion\b|\bgrandstands?\b|\b(swimming )?pool repairs?\b|\bparking improvements?\b|\bgreenway\b[^.]{0,40}\bimprovements?\b|\belevated water tank\b|\broof recover\b|\bguardrail (installation|replacement|repairs?)\b|\bcdbg (sewer|sewerage|water|street|drainage|paving|housing)\b|\bbuilding abatement\b|\bhousing restoration\b|\bstorefront (assemblies|systems?|replacement)\b/;

export function isConstructionTitle(title: string): boolean {
  const t = (title || "").toLowerCase();
  if (!t) return false;
  if (ROAD_SEGMENT_TITLE.test(t) || CA_CONSTRUCTION_TITLE.test(t) || SC_CONSTRUCTION_TITLE.test(t) || VA_CONSTRUCTION_TITLE.test(t) || PA_CONSTRUCTION_TITLE.test(t) || GA_CONSTRUCTION_TITLE.test(t)) return true;
  if (t.includes("construction") || t.includes("renovation") || t.includes("demolition")) return true;
  if (CONSTRUCTION_WORDS.test(t) || CONSTRUCTION_TITLE_WORDS.test(t) || EXTRA_CONSTRUCTION_TITLE_WORDS.test(t)) return true;
  return MORE_CONSTRUCTION_TITLE_WORDS.test(t) && !ELECTRICAL_WORDS.test(t) && !ELECTRICAL_TITLE_WORDS.test(t) && !HVAC_TITLE_WORDS.test(t);
}

/** A construction-word title that is really a goods buy or a service contract:
 *  "Portable Asphalt Recycling Machine", "Asphalt Materials", "Concrete Supplies",
 *  "Construction Inspection Services", "Construction Management Software". */
export function isConstructionNonWork(title: string): boolean {
  const t = (title || "").toLowerCase();
  // A contract "bridge" ("Multifunction Devices 6 Month Bridge") is a short extension of an existing contract, not a bridge job (owner 2026-11-08, PA).
  // A design or planning contract named after the work ("Freight ITS Planning and Pedestrian Bridge Design", GA 2026-11-08), or a project-manager hire, is not the construction job.
  if (/\bdesign\s*$|\bplanning and\b[^.]{0,40}\bdesign\b|\bproject manager for\b/.test(t) && !/\bdesign[- ]build\b/.test(t)) return true;
  if (/\b\d+[- ]months? bridge\b|\bbridge (contract|agreement|extension|period|purchase order)\b/.test(t)) return true;
  if (/\b(machines?|equipment|trucks?|trailers?|vehicles?|loaders?|rollers?|pavers? (machine|equipment)|parts|software|licen[cs]es?|subscriptions?|uniforms?|tools?|rental of|furnishing|grates)\b/.test(t) && !/\b(installation|install|repairs? (to|of) (the )?(building|facility|roof|street|bridge)|(elevator|building|classroom|garage) addition)\b/.test(t)) return true;
  if (/\b(materials?|suppl(y|ies)|aggregates?|cold mix|emulsions?|rock|gravel|sand|limestone|base material|ready[- ]mix|rebar|lumber|pipe and fittings)\b/.test(t) && !/\b(and|&) (installation|install|labor|construction)\b|\b(construction|project|improvements?|repairs?|replacement|rehabilitation|overlay|bridges?|culverts?|demolition|abatement|removal|elevated (water |storage )?tank)\b/.test(t.replace(/\b(road|building|construction) materials?\b/g, ""))) return true;
  if (/\b(inspection|testing|survey(ing)?|engineering|design services|architect(ural)?|consultant|consulting|management services|program management|construction management|cm services|cmi|cm&i|cm ?& ?i|materials testing|observation|staking|assessments?|study|studies|master plan|feasibility|appraisals?|sweeping|janitorial|custodial|mowing|chemicals?|laborator(y|ies)|lab services|operators?|analysis|instruments|furniture|public art|alerting|(bridge|overhead|gantry) cranes?|specialists?|administration services|program administration|professional services|winter maintenance|snow (removal|plowing))\b/.test(t) && !/\b(design[- ]build|cmar|cm at[- ]risk|construction manage(r|ment) at[- ]risk|general contractor)\b/.test(t)) return true;
  return false;
}

export function mapCategory(_typeValue: string, title: string, description: string): string {
  const titleLc = (title || "").toLowerCase();
  const full = (titleLc + " " + (description || "").toLowerCase()).trim();

  if (full.includes("landscap") || full.includes("grounds main") || LANDSCAPING_TITLE_WORDS.test(titleLc)) return "Landscaping";
  // Owner 2026-12-06 ("all"): the service named in the title decides before any broader rule.
  if (SNOW_TITLE_WORDS.test(titleLc) && !SERVICE_SUPPLY_BUY.test(titleLc)) return "Landscaping";
  if (PEST_TITLE_WORDS.test(titleLc) && !SERVICE_SUPPLY_BUY.test(titleLc)) return "Pest Control";
  if (ELEVATOR_TITLE_WORDS.test(titleLc)) return "Elevator";
  if (WASTE_TITLE_WORDS.test(titleLc) && !/\b(trucks?|vehicles?|bags|liners|receptacles?|cans|containers? purchase)\b/.test(titleLc)) return "Waste & Recycling";
  if (isTransportationWork(titleLc, full)) return "Transportation";
  // Owner 09-21: janitorial = custodial service work only (no bare "cleaning").
  // S5: moved AHEAD of the construction/type fallbacks (D3).
  if (isJanitorialWork(titleLc, full)) return "Janitorial";
  // "Construction Management Services" is a consulting contract, not a construction job (owner 2026-11-04).
  if ((full.includes("construction") || full.includes("renovation") || full.includes("demolition")) && !isConstructionNonWork(titleLc)) return "Construction";
  // Owner 2026-10-07: Wisconsin's VendorNet labeled remodels, paving, fencing and
  // roofing jobs "Other". Whole-word building-trade terms only.
  if (CONSTRUCTION_WORDS.test(full) || CONSTRUCTION_TITLE_WORDS.test(titleLc)) return "Construction";
  // The 2026-10-27 words are broad ("pavilion", "building replacement"), so an
  // electrical or HVAC job named after its building keeps its own trade.
  if (
    MORE_CONSTRUCTION_TITLE_WORDS.test(titleLc) &&
    !ELECTRICAL_WORDS.test(titleLc) &&
    !ELECTRICAL_TITLE_WORDS.test(titleLc) &&
    !HVAC_TITLE_WORDS.test(titleLc)
  ) return "Construction";
  if (RECOVERED_CONSTRUCTION_TITLE_WORDS.test(titleLc) && !isConstructionNonWork(titleLc) && !HVAC_TITLE_WORDS.test(titleLc)) return "Construction";
  // Owner 2026-10-06: the old `includes("it ")` test matched "submit", "credit",
  // "permit" and "unit", so VDOT snow-removal notices ("how to submit via …
  // Services") were labeled IT Services. Require real IT wording.
  if (isItWork(full)) return "IT Services";
  // "Hail Guard" (an HVAC coil part, ca_bidnet 2026-10-22) is not a guard service,
  // and "guard" must be its own word: "Vanguard Academy - Employee Benefits
  // Insurance" (ut_bonfire 2026-11-06) was filed under Security.
  // Owner 2026-12-06 ("yes to all"): the word "security" somewhere in a description no longer files a
  // notice as Security. 662 open federal notices (circuit cards, screws, lodging) sat there because
  // their boilerplate mentions security or the Coast Guard. The title decides; a description counts
  // only when it names a guard service outright.
  // Cameras, alarms and access control are a different business from guard work (owner 2026-12-06, "all").
  if (SECURITY_SYSTEMS_TITLE_WORDS.test(titleLc) && !GUARD_WORK_TITLE.test(titleLc.replace(NOT_A_GUARD, " "))) return "Security Systems";
  if (isSecurityTitle(titleLc) || SECURITY_GUARD_PHRASE.test(full)) return "Security";
  if (full.includes("hvac") || full.includes("heating") || full.includes("cooling") || HVAC_TITLE_WORDS.test(titleLc)) return "HVAC";
  if (HVAC_SERVICE_TITLE_WORDS.test(titleLc) && !ON_A_VEHICLE.test(titleLc)) return "HVAC";
  if (PLUMB_ELEC_TITLE_WORDS.test(titleLc)) return "Plumbing & Electrical";
  if (full.includes("electrical") || full.includes("plumbing") || ELECTRICAL_WORDS.test(full) || ELECTRICAL_TITLE_WORDS.test(titleLc)) return "Plumbing & Electrical";

  // Federal construction (Y…) and real-property repair (Z…) codes in the title
  // ("Y1DA--Replace Pneumatic Tube System", "Z2AA--Roof Repairs").
  if (/^\s*[yz][0-9a-z]{2,3}\s*--/.test(titleLc) && !isConstructionNonWork(titleLc)) return "Construction";
  // Owner 2026-11-04: the Construction trade search's own title rules, so a
  // listing with no category of its own (BidNet) is filed the way Radar finds it.
  if (isConstructionTitle(titleLc) && !isConstructionNonWork(titleLc)) return "Construction";
  if (FACILITIES_TITLE_WORDS.test(titleLc) && !SERVICE_SUPPLY_BUY.test(titleLc)) return "Facilities Maintenance";
  // Owner 2026-11-04 ("dl all 3"): a notice TYPE of "Solicitation" or "Combined
  // Synopsis/Solicitation" says nothing about the work, so it no longer files
  // canned fruit, aircraft parts or laptops as Construction. Only the title and
  // description decide; `award` / `justification` / `special` stay "Other" too.
  return "Other";
}

/** Reason keys recorded when a trade pass refuses a notice. */
export type TradeGateReason = "product_buy" | "dump_truck" | "specialty_cleaning_only";

/**
 * D7 — THE GATE IS PER-NOTICE, NOT PER-CALL (owner-approved 2026-09-23).
 *
 * Before this, the purchased-service gate existed only inside the 11 structured
 * trade passes (`tradePassExclusion` called from sam-gov-trades.ts), while every
 * other SAM.gov-family source (the national/regional pass, `cities`, the 51
 * doors) applied only LABEL-level gating. The SAME federal notice was therefore
 * refused as a product buy when it arrived through `naics=484110` and stored
 * unchanged when it arrived through `sam_gov` — one notice, two outcomes,
 * decided by which query happened to return it.
 *
 * This function is the single decision for one NOTICE (title + description), for
 * BOTH trades at once, independent of the pass that fetched it. Everything that
 * gates a notice routes through it:
 *   - the 11 trade passes (`tradePassExclusion` below is a thin wrapper, so the
 *     pass skip reason and the classifier can never disagree);
 *   - `mapCategory`'s trade branches (`isJanitorialWork` / `isTransportationWork`
 *     consult the same negative guards), so a notice is stamped the same trade
 *     whichever source stored it.
 *
 * Deliberately an EXCLUSION gate, not a positive requirement: a genuine trucking
 * notice may carry no service phrase at all ("Office Move", 484210) and must
 * never be lost, whereas the negative guards (a product/supply/equipment buy, a
 * dump-truck listing, specialty-only cleaning) are exactly the owner's
 * exclusions. `title` drives the product veto; `description` carries the
 * specialty-cleaning signal, matching isJanitorialWork / isTransportationWork.
 */
export interface TradeGateDecision {
  janitorial: TradeGateReason | null;
  trucking: TradeGateReason | null;
  /** The trade labels on NEGATIVE evidence — identical for every caller. */
  refused: Array<"janitorial" | "trucking">;
}

export function tradeGateForNotice(title: string, description: string): TradeGateDecision {
  const titleLc = (title || "").toLowerCase();
  const full = `${titleLc} ${(description || "").toLowerCase()}`.trim();
  const dumpTruck = isDumpTruckLike(titleLc);
  const productBuy = isProductBuy(titleLc);
  const janitorial: TradeGateReason | null = dumpTruck
    ? "dump_truck"
    : productBuy && !hasExplicitJanitorialServicePhrase(titleLc)
      ? "product_buy"
      : isSpecialtyCleaningOnly(full)
        ? "specialty_cleaning_only"
        : null;
  const trucking: TradeGateReason | null = dumpTruck
    ? "dump_truck"
    : productBuy && !hasExplicitTransportationServicePhrase(titleLc)
      ? "product_buy"
      : null;
  const refused: Array<"janitorial" | "trucking"> = [];
  if (janitorial) refused.push("janitorial");
  if (trucking) refused.push("trucking");
  return { janitorial, trucking, refused };
}

/**
 * TRADE-PASS ELIGIBILITY (owner PRIORITY 09-21, R3/R4 — QA F4b; unified by D7).
 *
 * A structured-filter pass (`naics=484110`, `psc=S201`, …) asks SAM for every
 * notice SAM has coded with that code — and SAM's codes include PRODUCT
 * contracts. Live `naics=484110` returns "Depot Consumable Parts Processing &
 * Disposal (DEMIL)" and "Removal of 32 FT Bathroom Trailer": not trucking work.
 * This gate runs per notice BEFORE mapping, so such a row can never enter the
 * pass's output and can never be stamped with the trade's code.
 *
 * D7: this is now only a projection of `tradeGateForNotice` — one decision for
 * one notice, identical no matter which pass (or door) fetched it.
 *
 * Returns the skip reason, or null when the notice may enter the trade's set.
 */
export function tradePassExclusion(
  trade: "janitorial" | "trucking",
  title: string,
  description: string,
): TradeGateReason | null {
  return tradeGateForNotice(title, description)[trade];
}

/**
 * HVAC precision (owner 2026-10-17, HVAC audit). An "HVAC" search matched
 * "HVAC Filters", "Air Conditioning Units Purchase", "Mechanical Engineering
 * Design Services" and "Mechanical Seals and Parts" — purchases and A/E design
 * work, not contractor jobs. Two narrow rules, TITLE only:
 *
 *   1. Never HVAC work: mechanical ENGINEERING (design services) and mechanical
 *      seals/parts (component buys). Bare "mechanical" stays a search term —
 *      "Mechanical Services Contract" / "Mechanical Upgrades" are real HVAC jobs.
 *   2. A product title is a purchase UNLESS it also names service work. Most
 *      HVAC jobs carry the equipment ("Rooftop Unit Replacement", "Chiller
 *      Replacement"), so any install/replace/repair/maintenance/service word
 *      keeps the title as a job.
 *
 * Plumbing deliberately stays in the HVAC search (owner decision: NAICS 238220
 * covers both and many public bids bundle them).
 */
const HVAC_NEVER_WORK_PATTERNS: RegExp[] = [
  /\bmechanical engineering\b/,
  /\bmechanical seals?\b/,
  /\bmechanical parts\b/,
];

const HVAC_PRODUCT_PATTERNS: RegExp[] = [
  /\bfilters?\b/,
  /\bunits? purchase\b/,
  /\bpurchase\b/,
  /\bequipment only\b/,
];

const HVAC_SERVICE_PATTERNS: RegExp[] = [
  /\binstall/,
  /\breplac/,
  /\brepair/,
  /\bmaint/,
  /\bservices?\b/,
  /\bretrofit/,
  /\bupgrade/,
  /\brenovat/,
  /\bconstruction\b/,
];

/** Is this TITLE a purchase or design job rather than HVAC contractor work? */
export function isHvacNonWork(title: string): boolean {
  const t = (title || "").toLowerCase();
  if (anyMatch(HVAC_NEVER_WORK_PATTERNS, t)) return true;
  const product = isProductBuy(t) || anyMatch(HVAC_PRODUCT_PATTERNS, t);
  return product && !anyMatch(HVAC_SERVICE_PATTERNS, t);
}
