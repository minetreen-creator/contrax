import { filedCategory } from "~/lib/category-restamp";
import { fetchCaSanDiegoCountyBids } from "./sources/ca-san-diego-county";
/**
 * Contrax Sync Runner
 *
 * Orchestrates bid data ingestion from all procurement sources.
 * Runs each source's fetchBids(), upserts via ON CONFLICT DO UPDATE,
 * and logs results to the sync_logs table.
 *
 * Usage:
 *   bun run src/jobs/runner.ts           (manual run)
 *   bun run sync-bids                     (via package.json script)
 *
 * Scheduling (production):
 *   GitHub Actions workflow .github/workflows/sync-bids.yml runs
 *   `bun run sync-bids` every 4 hours on weekdays and once a day on Saturday
 *   and Sunday (the homepage "Newest solicitations" window is a rolling 24h,
 *   so weekends still get a run) and can be
 *   triggered manually via workflow_dispatch. The Vercel cron entry for
 *   /api/sync-bids was removed — Vercel Hobby's 10s serverless cap cannot
 *   fit a multi-minute sync across 73 sources (15 SAM.gov passes — 4 fixed +
 *   11 trade-filter; 51 state-keyword queries; 7 open-data tail). Counts are
 *   DERIVED from the arrays below (SAM_GOV_SOURCES / SAM_TRADE_FILTERS /
 *   STATE_KEYWORD_SOURCES / TAIL_SOURCES) — do not hardcode a total here; the
 *   run's own "Sources:" line lists every name. /api/sync-bids remains as an
 *   admin diagnostic that returns 202 and points at the workflow.
 *
 * Performance notes:
 *   - The 51 state-keyword sources are independent SAM.gov queries (one per
 *     state filter) and run concurrently in batches of 5.
 *   - Inserts are batched into multi-row INSERTs (250 rows each) instead of
 *     one query per bid — the biggest DB win.
 *   - The 500ms inter-source sleep was dropped to a 100ms politeness delay
 *     between the serial SAM.gov passes.
 */

import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { US_STATES } from "../lib/states";
import { deriveInsertLocationColumns } from "../lib/location-state";
import { toIsoDueDate } from "../lib/date";
import {
  CREATE_BID_AMENDMENTS_TABLE,
  detectAmendments,
  dropBulkDescriptionChanges,
  type DetectedAmendment,
  type StoredBidFields,
} from "../lib/bid-amendments";
import { fetchBids as fetchSamGov } from "./sources/sam-gov";
import { fetchOpenSamSolicitations, samOpenSweepDue } from "./sources/sam-gov-open";
import {
  createSamTradeSource,
  SAM_TRADE_FILTERS,
} from "./sources/sam-gov-trades";
import { fetchBids as fetchCities } from "./sources/cities";
import { collectorHealthRows } from "../lib/collector-freshness";
import { createStateKeywordSource, STATE_NAMES } from "./sources/state-keyword";
import { fetchPennBidOpen } from "./sources/pennbid";
import { fetchOhDaytonBids } from "./sources/oh-dayton";
import { fetchVaColonialHeightsBids } from "./sources/va-colonial-heights";
import { fetchMdBaltimoreBids } from "./sources/md-baltimore";
import { fetchOhWorthingtonBids } from "./sources/oh-worthington";
import { fetchSbaSubnetBids } from "./sources/sba-subnet";
import { fetchKyDotBidders, fetchScDotPlanHolders, fetchVaLoudounPlanHolders, fetchWiDotBidders } from "./sources/dot-bidder-lists";
import { fetchTxSanAntonioBids } from "./sources/tx-san-antonio";
import { fetchFlDestinBeaconBids, fetchTxHoustonBeaconBids } from "./sources/tx-houston-beacon";
import { fetchTnChattanoogaBids, fetchTnNashvilleBids } from "./sources/oracle-abstracts";
import { TN_BEACON_SOURCES } from "./sources/tn-beacon";
import { fetchTnKnoxCountyBids } from "./sources/tn-knox-county";
import { fetchTnTbrBids } from "./sources/tn-tbr";
import { fetchTnEpbBids, fetchTnKingsportBids } from "./sources/tn-epb-kingsport";
import { fetchTnUtCapitalBids } from "./sources/tn-ut-capital";
import { CA_DIRECT_BATCH2, CA_DIRECT_SOURCES } from "./sources/ca-direct";
import { PAVA_BEACON_SOURCES } from "./sources/pava-beacon";
import { TX_BEACON_SOURCES } from "./sources/tx-beacon";
import { REVIZE_SOURCES } from "./sources/revize-bids";
import { CRESTVIEW_SOURCES } from "./sources/fl-crestview";
import { CLEVELAND_SOURCES } from "./sources/oh-cleveland";
import { FL_DIRECT_SOURCES } from "./sources/fl-direct";
import { AR_IONWAVE_SOURCES, FL_IONWAVE_SOURCES, IA_IONWAVE_SOURCES, SC_IONWAVE_SOURCES, TX_IONWAVE_SOURCES } from "./sources/ar-ionwave";
import { VENDORLINK_SOURCES } from "./sources/fl-vendorlink";
import { PLANETBIDS_SOURCES } from "./sources/planetbids";
import { fetchOhFranklinCountyBids } from "./sources/oh-franklin-county";
import { fetchNjHarrisonBids } from "./sources/nj-harrison";
import { fetchVaLoudounBids } from "./sources/va-loudoun";
import { fetchVaSuffolkBids } from "./sources/va-suffolk";
import { fetchVaLynchburgBids } from "./sources/va-lynchburg";
import { fetchVaHenricoBids } from "./sources/va-henrico";
import { fetchVaCharlottesvilleBids } from "./sources/va-charlottesville";
import { fetchVirginiaBeachBids } from "./sources/va-virginia-beach-oracle";
import { fetchLouisvilleBonfireBids } from "./sources/ky-louisville-bonfire";
import { fetchVaFairfaxBonfireBids } from "./sources/va-fairfax-bonfire";
import { fetchVaAlexandriaBonfireBids } from "./sources/va-alexandria-bonfire";
import { fetchVaBotetourtBonfireBids } from "./sources/va-botetourt-bonfire";
import { fetchFlBrowardBonfireBids } from "./sources/fl-broward-bonfire";
import { fetchNjPanynjBonfireBids } from "./sources/nj-panynj-bonfire";
import { COUNTY_BONFIRE_SOURCES } from "./sources/county-bonfire-boards";
import { COUNTY_CIVICENGAGE_SOURCES } from "./sources/county-civicengage-boards";
import { fetchVaVtJaggaerBids, fetchVaGmuBonfireBids, fetchVaNsuBonfireBids } from "./sources/va-university-portals";
import { fetchVaEvirginia } from "./sources/va-ev";
import { fetchVaEvaBids } from "./sources/va-eva";
import { fetchTxEsbdBids } from "./sources/tx-esbd";
import { fetchFlMfmpBids } from "./sources/fl-mfmp";
import { fetchCaEprocureBids } from "./sources/ca-eprocure";
import { fetchPaEmarketplaceBids } from "./sources/pa-emarketplace";
import { fetchCoVssBids } from "./sources/co-vss";
import { fetchMeVssBids } from "./sources/me-vss";
import { fetchOhOdotBids } from "./sources/oh-odot";
import { fetchVaVdotCabbBids } from "./sources/va-vdot-cabb";
import { fetchLaDotdLettingBids } from "./sources/la-dotd-lettings";
import { fetchNjTransitBids } from "./sources/nj-transit";
import { fetchNyNyscrBids } from "./sources/ny-nyscr";
import { fetchMiSigmaBids } from "./sources/mi-sigma";
import { PERISCOPE_TAIL_SOURCES } from "./sources/periscope-states";
import { fetchPrAsgBids } from "./sources/pr-asg";
import { fetchFlMiamiDadeBids } from "./sources/fl-miami-dade";
import { isBidnetRefusal, isBidnetSource, planBidnetSources } from "./bidnet-cadence";
import { startBidnetPageBudget } from "./sources/bidnet-direct";
import { fetchGaGprBids } from "./sources/ga-gpr";
import { fetchWvOasisBids } from "./sources/wv-oasis";
import { fetchKyVssBids } from "./sources/ky-vss";
import { fetchMobileBids } from "./sources/al-mobile";
import { fetchBostonBids } from "./sources/ma-boston";
import { fetchBirminghamBids } from "./sources/al-birmingham";
import { fetchAlAldotBids } from "./sources/al-aldot";
import { fetchAkDotpfBids } from "./sources/ak-dotpf";
import { fetchNcEvpBids } from "./sources/nc-evp";
import { fetchNcGastoniaBids } from "./sources/nc-gastonia";
import { fetchNcGastonCountyBids } from "./sources/nc-gaston-county";
import { fetchNcWayneCountyBids } from "./sources/nc-wayne-county";
import { fetchIlSpringfieldBids } from "./sources/il-springfield";
import { fetchIlHigherEdBids } from "./sources/il-higher-ed";
import { fetchTxDallasBonfireBids } from "./sources/tx-dallas-bonfire";
import { fetchDcPassBids } from "./sources/dc-pass";
import { fetchMdMontgomeryBids } from "./sources/md-montgomery";
import { fetchDeMmpBids } from "./sources/de-mmp";
import { fetchScScboBids } from "./sources/sc-scbo";
import { fetchIaDasBids } from "./sources/ia-das";
import { fetchLaLapacBids } from "./sources/la-lapac";
import { fetchInIdoaBids } from "./sources/in-idoa";
import { fetchMtEmacsBids } from "./sources/mt-emacs";
import { fetchVtVbrBids } from "./sources/vt-vbr";
import { fetchMoMoversBids } from "./sources/mo-movers";
import { fetchCtWebprocureBids } from "./sources/ct-webprocure";
import { fetchAzAppBids } from "./sources/az-app";
import { fetchWaWebsBids } from "./sources/wa-webs";
import { fetchUtBonfireBids } from "./sources/ut-bonfire";
import { fetchMsDfaBids } from "./sources/ms-dfa";
import { fetchMnDotBids } from "./sources/mn-mndot";
import { fetchMnConnexBids } from "./sources/mn-connex";
import { fetchMnQuestcdnBids } from "./sources/mn-questcdn";
import { fetchMiBidnetBids } from "./sources/mi-bidnet";
import { fetchFlPbSchoolsBidnetBids } from "./sources/fl-palm-beach-schools-bidnet";
import { fetchWestPalmBeachBids } from "./sources/fl-west-palm-beach";
import { fetchOkOmesBids } from "./sources/ok-omes";
import { fetchKsSokBids } from "./sources/ks-sok";
import { fetchNmEpronmBids } from "./sources/nm-epronm";
import { fetchIdIproBids } from "./sources/id-ipro";
import { fetchIdItdBids } from "./sources/id-itd";
import { fetchSdDotBids } from "./sources/sd-dot";
import { fetchSdBidnetBids } from "./sources/sd-bidnet";
import { fetchNhBidnetBids } from "./sources/nh-bidnet";
import { fetchVaBidnetBids } from "./sources/va-bidnet";
import { fetchCaBidnetBids } from "./sources/ca-bidnet";
import { fetchNyBidnetBids } from "./sources/ny-bidnet";
import { fetchFlBidnetBids } from "./sources/fl-bidnet";
import { fetchNcBidnetBids } from "./sources/nc-bidnet";
import { fetchTxBidnetBids } from "./sources/tx-bidnet";
import { fetchOhBidnetBids } from "./sources/oh-bidnet";
import { fetchPaBidnetBids } from "./sources/pa-bidnet";
import { fetchAlBidnetBids } from "./sources/al-bidnet";
import { fetchAkBidnetBids } from "./sources/ak-bidnet";
import { fetchAzBidnetBids } from "./sources/az-bidnet";
import { fetchAzMaricopaBidnetBids } from "./sources/az-maricopa-bidnet";
import { fetchAzMesaEngineeringBids } from "./sources/az-mesa-engineering";
import { fetchArBidnetBids } from "./sources/ar-bidnet";
import { fetchCoBidnetBids } from "./sources/co-bidnet";
import { fetchCtBidnetBids } from "./sources/ct-bidnet";
import { fetchDeBidnetBids } from "./sources/de-bidnet";
import { fetchGaBidnetBids } from "./sources/ga-bidnet";
import { fetchHiBidnetBids } from "./sources/hi-bidnet";
import { fetchIdBidnetBids } from "./sources/id-bidnet";
import { fetchIlBidnetBids } from "./sources/il-bidnet";
import { fetchInBidnetBids } from "./sources/in-bidnet";
import { fetchIaBidnetBids } from "./sources/ia-bidnet";
import { fetchKsBidnetBids } from "./sources/ks-bidnet";
import { fetchKyBidnetBids } from "./sources/ky-bidnet";
import { fetchLaBidnetBids } from "./sources/la-bidnet";
import { fetchMeBidnetBids } from "./sources/me-bidnet";
import { fetchMdBidnetBids } from "./sources/md-bidnet";
import { fetchMaBidnetBids } from "./sources/ma-bidnet";
import { fetchMnBidnetBids } from "./sources/mn-bidnet";
import { fetchMsBidnetBids } from "./sources/ms-bidnet";
import { fetchMoBidnetBids } from "./sources/mo-bidnet";
import { fetchMtBidnetBids } from "./sources/mt-bidnet";
import { fetchNeBidnetBids } from "./sources/ne-bidnet";
import { fetchNvBidnetBids } from "./sources/nv-bidnet";
import { fetchNjBidnetBids } from "./sources/nj-bidnet";
import { fetchNmBidnetBids } from "./sources/nm-bidnet";
import { fetchNdBidnetBids } from "./sources/nd-bidnet";
import { fetchOkBidnetBids } from "./sources/ok-bidnet";
import { fetchOrBidnetBids } from "./sources/or-bidnet";
import { fetchRiBidnetBids } from "./sources/ri-bidnet";
import { fetchScBidnetBids } from "./sources/sc-bidnet";
import { fetchTnBidnetBids } from "./sources/tn-bidnet";
import { fetchUtBidnetBids } from "./sources/ut-bidnet";
import { fetchVtBidnetBids } from "./sources/vt-bidnet";
import { fetchWaBidnetBids } from "./sources/wa-bidnet";
import { fetchWvBidnetBids } from "./sources/wv-bidnet";
import { fetchWiBidnetBids } from "./sources/wi-bidnet";
import { fetchOmahaBids } from "./sources/ne-omaha-ionwave";
import { fetchNeDasBids } from "./sources/ne-das";
import { fetchWiVendornetBids } from "./sources/wi-vendornet";
import { fetchRiOspBids } from "./sources/ri-osp";
import { fetchHiHandsBids } from "./sources/hi-hands";
import { fetchRiExternalBids } from "./sources/ri-external";
import { fetchTxTxdotBonfireBids } from "./sources/tx-txdot-bonfire";
import { fetchTxUttylerBonfireBids } from "./sources/tx-uttyler-bonfire";
import { fetchWiMilwaukeeBonfireBids } from "./sources/wi-milwaukee-bonfire";
import { fetchIlCookCountyBonfireBids, fetchIlCookCountyHealthBonfireBids, fetchIlCpsBonfireBids } from "./sources/il-chicago-bonfire";
import { fetchCaSacramentoLibraryBonfireBids } from "./sources/ca-sacramento-library-bonfire";
import { fetchWiMilwaukeeCountyBonfireBids } from "./sources/wi-milwaukee-county-bonfire";
import { fetchWiMpsBonfireBids } from "./sources/wi-mps-bonfire";
import { fetchTxUhJaggaerBids } from "./sources/tx-uh-jaggaer";
import { fetchTxTamuJaggaerBids } from "./sources/tx-tamu-jaggaer";
import { fetchTxTexasTechJaggaerBids } from "./sources/tx-texastech-jaggaer";
import { fetchTxUtsaJaggaerBids } from "./sources/tx-utsa-jaggaer";
import type { RawBid } from "./sources/sam-gov";
import { CITY_SOURCES } from "../lib/city-procurement";
import { isAwardTypeSource, resolveSourceClass } from "../lib/source-class";
import { type NewBidSummary } from "../lib/email";
import { createNotificationsBatch } from "../lib/notifications";
import { generateBidAlerts } from "../lib/bid-alerts";
import { inferNaics } from "../lib/naics-infer";
import {
  applyRunNoticeGuard,
  createNoticeIdentityGuard,
  DUPLICATE_NOTICE_REASON,
  type NoticeIdentityGuard,
} from "./notice-identity";
import {
  classifyPassOutcome,
  formatPassOutcomeLine,
  PASS_OUTCOMES,
  tallyOutcomes,
  type PassOutcome,
} from "./pass-outcome";

/**
 * Run-record contract (owner 09-13): a source MAY return a FetchResult instead
 * of a bare row array to carry per-reason skip accounting. Sources that do not
 * opt in default to fetched = rows.length, skipped = {}, failed = [].
 *
 * Count definitions (fetched = accepted + skipped + failed):
 *   fetched  = raw source items examined (rows + every deliberate skip)
 *   accepted = passed the source's pre-insert guards AND upserted
 *              (new insert + existing-row refresh; insert errors are excluded)
 *   skipped  = dropped by a deliberate pre-insert guard, WITH a reason
 *   failed   = rows that threw at INSERT time
 */
export interface SkippedRow {
  /** Source identifier of the skipped row (e.g. PennBid ProjectID, VA noticeId). */
  id: string;
  /** Machine reason key — e.g. 'missing_id' | 'missing_title' | 'missing_agency' | 'closed' | 'not_va_pop'. */
  reason: string;
}

export interface FetchResult {
  rows: RawBid[];
  /** reason -> skip count (mirrors fetched = accepted + skipped + failed). */
  skipped: Record<string, number>;
  /** One diagnostic per skipped row, for the runner to print (id + reason). */
  skippedRows: SkippedRow[];
}

export type FetchFn = () => Promise<RawBid[] | FetchResult>;

/**
 * Quality gate (owner 09-13): MISSING_AGENCY_MAX_PCT % of fetched rows may be
 * skipped for 'missing_agency' before the run is marked fail. A source-format
 * change that strips agency fields must trip this gate instead of silently
 * shrinking coverage. ONLY the 'missing_agency' reason is gated — 'not_va_pop'
 * and friends are informational.
 */
export const MISSING_AGENCY_MAX_PCT = 25;

export interface SyncSource {
  name: string;
  fetchFn: FetchFn;
}

/**
 * Concrete neon() query type. `ReturnType<typeof neon>` resolves to
 * `NeonQueryFunction<boolean, boolean>` (constraint instantiation), which is
 * not assignable from the `neon(DATABASE_URL)` call value
 * (`NeonQueryFunction<false, false>`), so pin the default type params.
 */
type Sql = NeonQueryFunction<false, false>;

/**
 * Heavy SAM.gov passes — run strictly serially to stay gentle on SAM.gov's
 * rate limits. "cities" is the SAM.gov keyword pass for municipal bids.
 *
 * S2 CLAIM ORDER — AUTHORITATIVE-METADATA-FIRST (owner-approved 2026-09-23,
 * Q1 = YES, D8). The 11 structured trade passes now come FIRST: each is a
 * `naics=`/`psc=` query, so a notice it returns arrives with the trade's own
 * code as AUTHORITATIVE provenance plus the detail-endpoint fields
 * (set-aside / notice type / solicitation number) that the metadata-poor
 * passes do not have. Because the run-level notice-identity guard is
 * first-claimer-wins (fix ⑤, semantics deliberately UNCHANGED), the label that
 * owns a notice — and therefore the psc/naics/notice_type stored on it — is now
 * the metadata-RICHER pass instead of whichever broad query happened to run
 * first. This relabels nothing (the guard's semantics and every stored row are
 * untouched); it changes which FUTURE label claims a notice, which is visible in
 * the per-pass `new` / `duplicate_notice` counts of the run log.
 */
const SAM_GOV_SOURCES: SyncSource[] = [
  // OWNER PRIORITY 09-21 (R1 — janitorial + trucking ingestion): one
  // structured-filter pass per code, each its OWN source so run logs /
  // staleness / quality gates are per-category and independently observable.
  // Janitorial: naics=561720 + psc=S201. Trucking/courier: the seven 484xxx /
  // 492110 NAICS codes + psc=V112 + psc=R602. Serial like the other SAM.gov
  // passes (SAM.gov politeness); the API filters are the ones measured to work
  // (`naics=` / `psc=`) — see the module header for the corrected PSC mapping.
  // S2: FIRST in this list — the metadata-authoritative passes claim first.
  ...SAM_TRADE_FILTERS.map((filter) => ({
    name: filter.name,
    fetchFn: createSamTradeSource(filter),
  })),
  {
    name: "sam_gov",
    // The regional pass is additive. Keep national records first so a bid
    // returned by both queries is represented once (and remains national).
    fetchFn: async () => {
      const national = await fetchSamGov();
      const regional = await fetchSamGov({ states: [...US_STATES] });
      const seen = new Set(national.map((bid) => bid.external_id));
      const merged = national.concat(regional.filter((bid) => !seen.has(bid.external_id)));
      // Once a day (owner 2026-11-13, "we need thousands"): every open solicitation, which the two
      // passes above miss about 1,900 of. A refused or failed sweep never costs the passes above.
      if (!samOpenSweepDue(Date.now())) return merged;
      try {
        for (const bid of merged) seen.add(bid.external_id);
        const open = await fetchOpenSamSolicitations();
        return merged.concat(open.filter((bid) => !seen.has(bid.external_id)));
      } catch (e) {
        console.error(`  SAM.gov open sweep skipped: ${(e as Error).message}`);
        return merged;
      }
    },
  },
  { name: "cities", fetchFn: fetchCities },
  // PR-B owner 09-13: repaired coverage sources — PennBid (PA freight) and
  // va_evirginia (VA place-of-performance verified). Both are serial like sam_gov
  // so their run-log/tier is stable and independently observable.
  { name: "pennbid", fetchFn: fetchPennBidOpen },
  { name: "va_evirginia", fetchFn: fetchVaEvirginia },
];

/**
 * One keyword source per state (50 states + DC), generated from the shared
 * factory. Each hits SAM.gov with a different state filter, so the sources
 * are independent and safe to run concurrently in small batches. One state
 * failing never blocks the others (syncSource catches per-source errors).
 * Replaces the individual nc/sc/tx/fl/md-dc/va-ev sources; VA is now covered
 * by the va entry.
 */
const STATE_KEYWORD_SOURCES: SyncSource[] = US_STATES.map((code) => ({
  name: code.toLowerCase(),
  fetchFn: createStateKeywordSource(STATE_NAMES[code], code),
}));

/**
 * Everything else: the city open-data procurement portals (NYC, Chicago, LA,
 * SF, Austin) plus the City of Dayton's own CivicEngage board. These hit
 * different APIs, so they interleave one-at-a-time between state-keyword
 * batches — each is isolated so one failing never blocks the others.
 *
 * PR-1 RESTRUCTURE (owner-approved source-provenance policy, plan rev 315,
 * ruling c): `nys_socrata` was RETIRED from this registry. Both of its
 * data.ny.gov dataset ids answer 404 and it fetched 0 rows for 43 consecutive
 * runs, so the label is gone entirely — it is never run and never displayed as
 * merely empty. Per the policy, a replacement NY source is NOT registered until
 * one is independently verified with real records + freshness tests. The retired
 * label keeps its class in `src/lib/source-class.ts` (RETIRED_SOURCES) for the
 * legacy rows and for any future health surface.
 */
/**
 * Sources the sync does not read. A name added here is skipped without removing its
 * reader, class or page.
 *
 * IonWave boards (owner decisions 2026-11-12): every *.ionwave.net board answers
 * "User-agent: * / Disallow: /" in robots.txt (checked as ContraxBot that day). The eight boards
 * already read (Arkansas central, Fayetteville, Columbia SC, Plano, Irving, Georgetown, Douglas
 * County/Omaha, Lee County FL) were paused for that reason and restored the same day on the
 * owner's word ("keep them"); Dubuque's board was then added on the owner's word ("add Dubuque"); the Florida city boards (Cape Coral, Lauderhill, Coconut Creek) on
 * the owner's word ("go and add ionwave for Florida", 2026-11-14).
 * They are public bid boards read a few pages at a time, one board after another
 * (src/jobs/sources/ionwave-throttle.ts). No new IonWave board is added without the owner's word.
 *
 * Bonfire boards (owner decision 2026-12-14): every *.bonfirehub.com tenant answers the same
 * "User-agent: * / Disallow: /" in robots.txt (read that day on a board we have and one we do not).
 * Nobody had checked it before; the boards had been read since October at the pace Bonfire's own
 * rate limit sets (src/jobs/sources/bonfire-public.ts) and never refused. Asked whether to keep
 * reading the boards already in the sync, the owner said "do it". They stay, as with IonWave.
 * No new Bonfire board is added without the owner's word, and a 403 from Bonfire is still a stop.
 *
 * Jaggaer boards (owner decision 2026-12-16): the seven boards on bids.sciquest.com (New Mexico and
 * Montana's state portals, Virginia Tech, Texas A&M, Texas Tech, Houston and UTSA) were stopped on
 * 2026-11-14 when the platform answered HTTP 403 two syncs in a row. One retry on 2026-12-16 opened
 * New Mexico's board normally. The platform's robots.txt says "User-agent: * / Disallow: /", as
 * IonWave's and Bonfire's do; asked whether to read them again on the same basis, the owner said
 * yes. They are back in the sync. No new Jaggaer board is added without the owner's word, and a 403
 * from Jaggaer is still a stop (src/jobs/refused-pause.ts).
 */
export const ROBOTS_PAUSED_SOURCES: ReadonlySet<string> = new Set<string>([
  // Knox County, TN (2026-11-13): knoxcounty.org answered HTTP 403 two syncs in a row, so it is a block
  // we respect (owner rule: "403 = stop"). The reader stays; remove this line if the county allows it again.
  "tn_knox_county",
  // Minnesota Admin's QuestCDN list (2026-11-13): qcpi.questcdn.com's robots.txt now says
  // "User-agent: * / Disallow: /", so the daily read stops (owner rule: respect robots.txt).
  // The reader stays; remove this line if the owner decides to keep it, as with IonWave.
  "mn_questcdn",
  // Town of Huntersville, NC (2026-11-19): www.huntersville.org answered HTTP 403 two syncs in a row, so
  // it is a block we respect (owner rule: "403 = stop"). The reader stays; remove this line if the town
  // allows it again.
  "nc_huntersville",
  // Miami-Dade County, FL (2026-11-27): www.miamidade.gov answered HTTP 403 two syncs in a row, so it is
  // a block we respect (owner rule: "403 = stop"). The reader stays; remove this line if the county
  // allows it again.
  "fl_miami_dade",
  // City of Gastonia, NC (2026-11-29, owner: "1" = pause): gastonianc.gov now answers the sync with a
  // bot check ("One moment, please... your request is being verified") two syncs in a row. A bot check
  // is a block we respect and never work around. The page also changed (bids are grouped under RFP /
  // ITB / RFQ headings), so the reader needs rewriting before this line is removed.
  "nc_gastonia",
  // City of Fremont, NE (2026-12-07): www.fremontne.gov answered HTTP 403 on four syncs in a row, so it
  // is a block we respect (owner rule: "403 = stop"). The reader stays; remove this line if the city
  // allows it again.
  "ne_fremont",
  // City of Republic, MO (2026-12-07): the city left CivicPlus for a Revize site. www.republicmo.gov/bids.aspx
  // now redirects to republicmo.com, which has no bid list of its own: "Bid Opportunities" links straight
  // to the city's DemandStar page, a JavaScript app. Nothing is left on the city's site to read, so the
  // daily read stops. No DemandStar reader is built without the owner's word; remove this line if one is.
  "mo_republic",
  // Virginia eVA, the state's bid site (2026-12-17): the site answered our reader with a browser check
  // (HTTP 202) from the evening of 2026-12-16. The owner had a note sent asking for an approved way to
  // read the public listings, and eVA Customer Care answered in writing (issue 840063) that eVA does
  // not provide or support automated retrieval, feeds, or storage and redistribution of its notices by
  // third-party tools, and that the approved way is to use eVA's own public site. That is a refusal we
  // respect: the daily read stops. Do not remove this line unless eVA says otherwise in writing.
  "va_eva",
]);

/** The registry without the paused sources: what a sync actually reads. PURE. */
export const activeSources = <T extends { name: string }>(sources: readonly T[]): T[] => sources.filter((s) => !ROBOTS_PAUSED_SOURCES.has(s.name));

export const TAIL_SOURCES: SyncSource[] = [
  // Ohio Phase 3 (owner-locked order step ②, plan rev 285): the City of Dayton's
  // own CivicEngage bid board — the first non-federal OHIO-local bid source in the
  // corpus. A tail source gets its OWN collector_run_log row while adding ZERO
  // SAM.gov load (tail sources interleave one per state-keyword batch), so its
  // freshness / ran_zero / quality_gate stay independently observable.
  { name: "oh_dayton", fetchFn: fetchOhDaytonBids },
  // eVA, Virginia's OWN procurement portal: every Virginia state agency,
  // university, locality and authority (e.g. Norfolk Airport Authority, the
  // Virginia Port Authority) posts here. The only state/local VA feed —
  // `va_evirginia` above is a federal SAM.gov pass.
  { name: "va_eva", fetchFn: () => fetchVaEvaBids() },
  // Texas ESBD (Electronic State Business Daily): open solicitations from
  // Texas state agencies, universities, ISDs, counties and cities.
  { name: "tx_esbd", fetchFn: () => fetchTxEsbdBids() },
  // Florida MyFloridaMarketPlace Vendor Bid System: open state-agency bids.
  { name: "fl_mfmp", fetchFn: () => fetchFlMfmpBids() },
  // California Cal eProcure: posted state-department bid events.
  { name: "ca_eprocure", fetchFn: () => fetchCaEprocureBids() },
  // Pennsylvania eMarketplace: current Commonwealth agency solicitations.
  { name: "pa_dgs_emarketplace", fetchFn: () => fetchPaEmarketplaceBids() },
  // Colorado Vendor Self Service: open state-agency solicitations.
  { name: "co_vss", fetchFn: () => fetchCoVssBids() },
  // Maine Vendor Self Service (owner 2026-11-13, "add Maine"): open state-agency RFPs/RFQs, read as ContraxBot.
  { name: "me_vss", fetchFn: () => fetchMeVssBids() },
  // Ohio DOT construction lettings (planholders summary; OhioBuys is CAPTCHA-gated).
  { name: "oh_odot", fetchFn: () => fetchOhOdotBids() },
  // VDOT highway construction advertisements (CABB), owner 2026-11-04.
  { name: "va_vdot_cabb", fetchFn: () => fetchVaVdotCabbBids() },
  // LA DOTD highway construction lettings, owner 2026-11-04.
  { name: "la_dotd_lettings", fetchFn: () => fetchLaDotdLettingBids() },
  // NJ TRANSIT procurement calendar, owner 2026-11-04.
  { name: "nj_transit", fetchFn: () => fetchNjTransitBids() },
  // New York State Contract Reporter: open state and local ads.
  { name: "ny_nyscr", fetchFn: () => fetchNyNyscrBids() },
  // Michigan SIGMA Vendor Self Service: open state and local solicitations.
  { name: "mi_sigma", fetchFn: () => fetchMiSigmaBids() },
  // Periscope S2G state marketplaces: MA COMMBUYS, NJ NJSTART, IL BidBuy,
  // OregonBuys, NevadaEPro, ARBuy (src/jobs/sources/periscope-states.ts).
  ...PERISCOPE_TAIL_SOURCES,
  // Puerto Rico's central procurement portal, ASG (src/jobs/sources/pr-asg.ts).
  { name: "pr_asg", fetchFn: () => fetchPrAsgBids() },
  { name: "ma_boston", fetchFn: fetchBostonBids },
  { name: "al_mobile", fetchFn: fetchMobileBids },
  // Georgia Procurement Registry: open state and local bidding events.
  { name: "ga_gpr", fetchFn: () => fetchGaGprBids() },
  // West Virginia wvOASIS Vendor Self Service: open state solicitations.
  { name: "wv_oasis", fetchFn: () => fetchWvOasisBids() },
  // Kentucky eProcurement Vendor Self Service: open Commonwealth solicitations.
  { name: "ky_vss", fetchFn: () => fetchKyVssBids() },
  { name: "ky_louisville_bonfire", fetchFn: fetchLouisvilleBonfireBids },
  // Alabama DOT road and bridge lettings (Alabama Buys is behind a reCAPTCHA).
  { name: "al_birmingham_purchasing", fetchFn: fetchBirminghamBids },
  { name: "al_aldot", fetchFn: () => fetchAlAldotBids() },
  // Alaska DOT&PF construction bid calendar (Online Public Notices is behind bot protection).
  { name: "ak_dotpf", fetchFn: () => fetchAkDotpfBids() },
  // North Carolina eVP: open state, university, school and local government bids.
  { name: "nc_evp", fetchFn: () => fetchNcEvpBids() },
  // Gastonia, NC: the City's own Bids & RFPs page (deadlines read from each PDF)
  // and Gaston County's CivicEngage board — neither posts on NC eVP.
  { name: "nc_gastonia", fetchFn: () => fetchNcGastoniaBids() },
  { name: "nc_gaston_county", fetchFn: () => fetchNcGastonCountyBids() },
  { name: "nc_wayne_county", fetchFn: () => fetchNcWayneCountyBids() },
  // District of Columbia: OCP's open PASS solicitations from DC Open Data.
  { name: "dc_pass", fetchFn: () => fetchDcPassBids() },
  // Montgomery County, MD open data (Maryland's eMMA is behind a CAPTCHA browser check).
  { name: "md_montgomery", fetchFn: () => fetchMdMontgomeryBids() },
  // Delaware Bid Solicitation Directory: open state and school solicitations.
  { name: "de_mmp", fetchFn: () => fetchDeMmpBids() },
  // South Carolina Business Opportunities: state and local public bids.
  { name: "sc_scbo", fetchFn: () => fetchScScboBids() },
  // Iowa Bid Opportunities: open state agency solicitations.
  { name: "ia_das", fetchFn: () => fetchIaDasBids() },
  // Louisiana LaPAC: state, university and local public bids.
  { name: "la_lapac", fetchFn: () => fetchLaLapacBids() },
  // Indiana IDOA Current Business Opportunities: open state agency bid events.
  { name: "in_idoa", fetchFn: () => fetchInIdoaBids() },
  // Montana eMACS (JAGGAER public site): open state agency and university events.
  { name: "mt_emacs", fetchFn: () => fetchMtEmacsBids() },
  // Vermont Business Registry and Bid System: open state and municipal bids.
  { name: "vt_vbr", fetchFn: () => fetchVtVbrBids() },
  // Tennessee Central Procurement Office: open RFPs, RFQs, RFIs and solicitation notices.
  // tn_cpo RETIRED 2026-11-03: tn.gov answers 403 to the sync (browser-style and
  // honest bot names alike), so it is a block we respect. Its reader stays in
  // src/jobs/sources/tn-cpo.ts if the state ever allows it again.
  // Nebraska State Purchasing Bureau: current bid opportunities.
  { name: "ne_omaha_ionwave", fetchFn: fetchOmahaBids },
  { name: "ne_das", fetchFn: () => fetchNeDasBids() },
  // Missouri MissouriBUYS (MOVERS) bid board: open state agency solicitations.
  { name: "mo_movers", fetchFn: () => fetchMoMoversBids() },
  // Connecticut CTsource Bid Board (WebProcure): state agency, town and city solicitations.
  { name: "ct_webprocure", fetchFn: () => fetchCtWebprocureBids() },
  // Arizona Procurement Portal (APP): open state agency, city and tribal solicitations.
  { name: "az_app", fetchFn: () => fetchAzAppBids() },
  // Washington WEBS bid calendar: state agency, university, city and district bids.
  { name: "wa_webs", fetchFn: () => fetchWaWebsBids() },
  // Utah U3P (Bonfire) open opportunities: state, city, county, school and district bids.
  { name: "ut_bonfire", fetchFn: () => fetchUtBonfireBids() },
  { name: "ms_dfa", fetchFn: () => fetchMsDfaBids() },
  { name: "mn_mndot", fetchFn: () => fetchMnDotBids() },
  { name: "mn_connex", fetchFn: () => fetchMnConnexBids() },
  { name: "mn_questcdn", fetchFn: () => fetchMnQuestcdnBids() },
  { name: "ok_omes", fetchFn: () => fetchOkOmesBids() },
  { name: "ks_sok", fetchFn: () => fetchKsSokBids() },
  { name: "nm_epronm", fetchFn: () => fetchNmEpronmBids() },
  { name: "id_ipro", fetchFn: () => fetchIdIproBids() },
  { name: "id_itd", fetchFn: () => fetchIdItdBids() },
  // Wisconsin DOA VendorNet Bids (owner decision 2026-10-06). The FIRST
  // browser-rendered source in this registry: vendornet.wi.gov/Bids is a Blazor
  // Server + Telerik grid whose rows only exist over a WebSocket, so
  // `fetchWiVendornetBids` runs a headless driver
  // (.github/scripts/vendornet-bids-fetch.mjs, puppeteer-core installed
  // EPHEMERALLY by sync-bids.yml against the runner's own Chrome) and parses its
  // payload with a pure module. It is a tail source — interleaved one at a time
  // between state-keyword batches — so its (measured, ~20 s) browser pass adds
  // ZERO SAM.gov load and its own collector_run_log row keeps freshness, ran_zero
  // and quality_gate independently observable. Owner-locked shapes: joins the
  // shared `bids` table as class `state` / badge "State (WI)", NO migration and NO
  // new cron (the existing sync-bids schedule picks it up).
  { name: "wi_vendornet", fetchFn: () => fetchWiVendornetBids() },
  // Texas Bonfire tenants (owner green-light 2026-10-06, batch 3a) — the same
  // Bonfire reader as `ut_bonfire` (src/jobs/sources/bonfire-public.ts), now
  // parameterised by host/source/idPrefix/state so one reader serves every
  // tenant. TxDOT's OWN procurement portal and the UT Tyler portal (which also
  // carries UT Health Science Center at Tyler rows) are separate tenants with
  // separate `bids.source` labels and tenant-scoped external_id prefixes, so a
  // Bonfire ProjectID can never collide across tenants.
  //
  // Owner-locked shapes (same as wi_vendornet): they join the shared `bids`
  // table as class `state` / badge "State (TX)", ride this EXISTING
  // sync-bids cadence as tail sources (one at a time between state-keyword
  // batches, their own collector_run_log rows, ZERO added SAM.gov load), and
  // add NO migration and NO new cron. TxDOT DPS/Appian, TxDOT lettings and iCX
  // are explicitly OUT of scope and untouched.
  { name: "tx_txdot_bonfire", fetchFn: fetchTxTxdotBonfireBids },
  { name: "tx_uttyler_bonfire", fetchFn: fetchTxUttylerBonfireBids },
  // City of Dallas: its own Bonfire portal (owner 2026-10-12).
  { name: "tx_dallas_bonfire", fetchFn: () => fetchTxDallasBonfireBids() },
  // Texas university JAGGAER tenants (owner green-light 2026-10-06, batch 3b) — the
  // same JAGGAER reader as `mt_emacs` (src/jobs/sources/jaggaer-public.ts), one
  // config per tenant. The University of Houston, Texas A&M University, Texas Tech
  // and UT San Antonio each publish their open events on bids.sciquest.com under
  // their own `CustomerOrg`, so the host is unchanged and only the org differs.
  //
  // Owner-locked shapes (same as `wi_vendornet` / the Bonfire tenants): they join
  // the shared `bids` table as class `state` / badge "State (TX)", ride this
  // EXISTING sync-bids cadence as tail sources (one at a time between state-keyword
  // batches, their own collector_run_log rows, ZERO added SAM.gov load), and add NO
  // migration and NO new cron. JAGGAER event ids live in ONE numeric space shared by
  // every tenant, so each entry carries its own `source` label AND its own
  // external_id prefix — an id can never collide across tenants.
  { name: "tx_uh_jaggaer", fetchFn: fetchTxUhJaggaerBids },
  { name: "tx_tamu_jaggaer", fetchFn: fetchTxTamuJaggaerBids },
  { name: "tx_texastech_jaggaer", fetchFn: fetchTxTexasTechJaggaerBids },
  { name: "tx_utsa_jaggaer", fetchFn: fetchTxUtsaJaggaerBids },
  // Rhode Island (owner 2026-10-06): Ocean State Procures (every state agency
  // and RIDOT, Proactis WebProcure customer 46) and the Division of Purchases'
  // external board (quasi-public agencies, cities and towns, URI/RIC/CCRI).
  { name: "ri_osp", fetchFn: () => fetchRiOspBids() },
  { name: "ri_external", fetchFn: () => fetchRiExternalBids() },
  // Hawaii (owner 2026-12-16): the State Procurement Office's public notices list (HANDS), which
  // gathers every platform the state's agencies and counties post on.
  { name: "hi_hands", fetchFn: () => fetchHiHandsBids() },
  // Milwaukee (owner 2026-10-07): the City of Milwaukee's own Bonfire portal.
  { name: "wi_milwaukee_bonfire", fetchFn: fetchWiMilwaukeeBonfireBids },
  { name: "wi_milwaukee_county_bonfire", fetchFn: fetchWiMilwaukeeCountyBonfireBids },
  { name: "wi_mps_bonfire", fetchFn: fetchWiMpsBonfireBids },
  // Chicago area (owner 2026-10-09): Cook County, Chicago Public Schools and Cook
  // County Health each post on their own Bonfire portal (il-chicago-bonfire.ts).
  { name: "il_cook_county_bonfire", fetchFn: fetchIlCookCountyBonfireBids },
  { name: "il_cps_bonfire", fetchFn: fetchIlCpsBonfireBids },
  { name: "il_cook_county_health_bonfire", fetchFn: fetchIlCookCountyHealthBonfireBids },
  // City of Chicago DPS weekly Bid Opportunity List PDF (eProcurement itself needs a login).
  // il_chicago_dps RETIRED 2026-11-03: chicago.gov (Akamai) answers 403 to the
  // sync with any name; a block we respect. Chicago bids still come in through
  // the Cook County, CPS and Cook County Health Bonfire boards.
  // Sacramento (owner 2026-10-09): the Public Library Authority's Bonfire portal
  // (the City/SacRT PlanetBids and County OpenGov portals are bot-protected).
  { name: "ca_san_diego_county", fetchFn: fetchCaSanDiegoCountyBids },
  { name: "ca_sacramento_library_bonfire", fetchFn: fetchCaSacramentoLibraryBonfireBids },
  // Virginia locality CivicEngage boards (owner green-light 2026-10-08, dispatch
  // A): Loudoun County, the City of Suffolk, the City of Lynchburg and the City of
  // Charlottesville each publish their OWN open-bid board on CivicEngage /
  // CivicPlus (`bids.aspx`), read by ONE config-driven shared reader
  // (src/jobs/sources/civicengage-bids.ts) with a small config per board. `va_eva`
  // (above) is the STATE surface every Virginia locality MAY post through; these
  // are the localities' own boards and a notice may legitimately appear on both,
  // so there is deliberately NO dedupe against eVA.
  //
  // Owner-locked shapes (same as `wi_vendornet` / the Bonfire tenants): they join
  // the shared `bids` table as class `local` with a city/county badge, ride this
  // EXISTING sync-bids cadence as tail sources (one at a time between state-keyword
  // batches, their own collector_run_log rows, ZERO added SAM.gov load), and add NO
  // migration and NO new cron. Each board's `external_id` carries its own prefix
  // (`loudoun-` / `suffolk-` / `lynchburg-` / `charlottesville-`) because CivicEngage
  // bidIDs are only unique PER SITE — an id can never collide across boards.
  { name: "va_colonial_heights", fetchFn: fetchVaColonialHeightsBids },
  // City of Baltimore's own public bid page (owner 2026-12-13). One GET per sync.
  { name: "md_baltimore", fetchFn: fetchMdBaltimoreBids },
  { name: "oh_worthington", fetchFn: fetchOhWorthingtonBids },
  // Subcontracting work posted by prime contractors on the SBA list (owner 2026-12-07).
  { name: "sba_subnet", fetchFn: () => fetchSbaSubnetBids() },
  // State highway bidder lists for the Subs Wanted board (owner 2026-12-08).
  { name: "wi_dot_bidders", fetchFn: () => fetchWiDotBidders() },
  { name: "ky_dot_bidders", fetchFn: () => fetchKyDotBidders() },
  { name: "sc_dot_plan_holders", fetchFn: () => fetchScDotPlanHolders() },
  { name: "va_loudoun_plan_holders", fetchFn: () => fetchVaLoudounPlanHolders() },
  // City of San Antonio's own bid list (owner 2026-11-03).
  { name: "tx_san_antonio", fetchFn: () => fetchTxSanAntonioBids() },
  // City of Houston's open solicitations on Beacon (owner 2026-11-03).
  { name: "tx_houston_beacon", fetchFn: () => fetchTxHoustonBeaconBids() },
  // City of Destin moved its bids from CivicEngage to Beacon (owner 2026-11-06).
  { name: "fl_destin_beacon", fetchFn: () => fetchFlDestinBeaconBids() },
  // Metro Nashville and City of Chattanooga on public Oracle abstracts pages (owner 2026-11-06).
  { name: "tn_nashville", fetchFn: () => fetchTnNashvilleBids() },
  { name: "tn_chattanooga", fetchFn: () => fetchTnChattanoogaBids() },
  // Tennessee construction coverage (owner 2026-11-06: "I want ALL construction bids in TN").
  { name: "tn_knox_county", fetchFn: () => fetchTnKnoxCountyBids() },
  { name: "tn_tbr", fetchFn: () => fetchTnTbrBids() },
  // Owner 2026-11-30: the City of Springfield, Illinois, its own public bid list.
  { name: "il_springfield", fetchFn: () => fetchIlSpringfieldBids() },
  // Owner 2026-11-30: every Illinois public university, from the state higher education bulletin.
  { name: "il_higher_ed", fetchFn: () => fetchIlHigherEdBids() },
  ...TN_BEACON_SOURCES,
  { name: "tn_epb", fetchFn: () => fetchTnEpbBids() },
  { name: "tn_kingsport", fetchFn: () => fetchTnKingsportBids() },
  // UT capital projects: deadlines read from each Invitation to Bid PDF (owner 2026-11-06: "3").
  { name: "tn_ut_capital", fetchFn: () => fetchTnUtCapitalBids() },
  // California read directly instead of through BidNet (owner 2026-11-07: "Yes start California").
  ...CA_DIRECT_SOURCES,
  ...CA_DIRECT_BATCH2,
  // Pennsylvania and Virginia buyers on Beacon (owner 2026-11-07).
  ...PAVA_BEACON_SOURCES,
  ...TX_BEACON_SOURCES,
  // Revize "Bid Postings" boards (owner 2026-11-07).
  ...REVIZE_SOURCES,
  ...CRESTVIEW_SOURCES,
  ...CLEVELAND_SOURCES,
  // Florida read directly: FDOT lettings, Polk, Lee, Tampa construction (owner 2026-11-07: "Yes do the Florida batch").
  ...FL_DIRECT_SOURCES,
  // Arkansas IonWave boards (owner 2026-11-07).
  ...AR_IONWAVE_SOURCES,
  ...SC_IONWAVE_SOURCES,
  // Owner 2026-11-09: Texas cities' own IonWave boards (Plano, Irving, Georgetown).
  ...TX_IONWAVE_SOURCES,
  // Owner 2026-11-12 ("add Dubuque"): the City of Dubuque now posts on IonWave.
  ...IA_IONWAVE_SOURCES,
  // Owner 2026-11-14 ("go and add ionwave for Florida"): Cape Coral, Lauderhill, Coconut Creek.
  ...FL_IONWAVE_SOURCES,
  // VendorLink: Florida school districts and Central Florida cities on one public board (owner 2026-11-16).
  ...VENDORLINK_SOURCES,
  ...PLANETBIDS_SOURCES,
  { name: "oh_franklin_county", fetchFn: () => fetchOhFranklinCountyBids() },
  { name: "nj_harrison", fetchFn: () => fetchNjHarrisonBids() },
  { name: "va_loudoun", fetchFn: fetchVaLoudounBids },
  { name: "va_suffolk", fetchFn: fetchVaSuffolkBids },
  { name: "va_lynchburg", fetchFn: fetchVaLynchburgBids },
  // Henrico County's own Bids and Proposals page (owner 2026-12-10: fill the Richmond-area gap).
  { name: "va_henrico", fetchFn: () => fetchVaHenricoBids() },
  { name: "va_charlottesville", fetchFn: fetchVaCharlottesvilleBids },
  // Virginia locality BONFIRE portals (owner green-light 2026-10-08, dispatch B):
  // Fairfax County's own Bonfire tenant and the City of Alexandria's. Same
  // config-driven reader as the Texas / Utah / Milwaukee Bonfire tenants
  // (src/jobs/sources/bonfire-public.ts) with one small config each — no new
  // parser, no new dependency, no migration, and the SAME tail-source shape as the
  // CivicEngage boards above: their own `collector_run_log` rows, no added SAM.gov
  // load, no dedupe against `va_eva` (a locality may legitimately post to both the
  // state portal and its own). Each tenant's `external_id` carries its own prefix
  // (`fairfaxbonfire-` / `alexandriabonfire-`) because Bonfire ProjectIDs come from
  // ONE numeric space shared by every tenant on the platform.
  { name: "va_virginia_beach_oracle", fetchFn: fetchVirginiaBeachBids },
  { name: "va_fairfax_bonfire", fetchFn: fetchVaFairfaxBonfireBids },
  { name: "va_alexandria_bonfire", fetchFn: fetchVaAlexandriaBonfireBids },
  { name: "va_botetourt_bonfire", fetchFn: fetchVaBotetourtBonfireBids },
  { name: "fl_broward_bonfire", fetchFn: fetchFlBrowardBonfireBids },
  { name: "nj_panynj_bonfire", fetchFn: fetchNjPanynjBonfireBids },
  // Miami-Dade County construction solicitations (owner 2026-10-29; fl-miami-dade.ts).
  { name: "fl_miami_dade", fetchFn: () => fetchFlMiamiDadeBids() },
  // Ten more county/city Bonfire boards (owner 2026-10-27; county-bonfire-boards.ts).
  ...COUNTY_BONFIRE_SOURCES,
  // Eighteen county/city CivicEngage boards (owner 2026-10-27; county-civicengage-boards.ts).
  ...COUNTY_CIVICENGAGE_SOURCES,
  { name: "va_vt_jaggaer", fetchFn: fetchVaVtJaggaerBids },
  { name: "va_gmu_bonfire", fetchFn: fetchVaGmuBonfireBids },
  { name: "va_nsu_bonfire", fetchFn: fetchVaNsuBonfireBids },
  // South Dakota (owner 2026-10-12, "not grants, state bids"): the state's central
  // procurement portal is a ServiceNow SPA whose listings are Knowledge Base
  // articles (no dated solicitation records — see
  // shared/sd-bids-discovery-2026-10-11/EVIDENCE.md), so SD's only plain,
  // server-rendered, dated bid surface is SDDOT's own Bid Letting application.
  { name: "sd_dot", fetchFn: () => fetchSdDotBids() },
  // South Dakota's GENERAL-procurement surface (src/jobs/sources/sd-bidnet.ts),
  // the complement to `sd_dot` above. BidNet Direct is a THIRD-PARTY aggregator
  // (bidnetdirect.com, not a .gov host, agencies self-post) — NOT the state's
  // official portal; only its public, login-free open-bids list is read (two GETs
  // on 2026-10-12: the list plus the one page it advertises). Same tail-source
  // shape as every source above: no migration, no new cron, its own
  // collector_run_log rows, no added SAM.gov load. It is a SEPARATE source from
  // `sd_dot` with its own `sdbidnet-` prefix — SDDOT lettings republished here are
  // a second publisher's listing of the same work and are stored as their own row
  // (exactly as `va_eva` coexists with the locality boards).
  { name: "sd_bidnet", fetchFn: () => fetchSdBidnetBids() },
  // NEW HAMPSHIRE (owner-directed 2026-10-12, "state bids" — the SD pattern).
  // NH's own procurement surfaces are UNREADABLE from Contrax's ingestion network:
  // every nh.gov host (`www.nh.gov`, `/dot`, `/das`, `/das/purchasing`,
  // `apps.nh.gov/das/bids`, the legacy `das.nh.gov`) answers HTTP 403 to a plain
  // GET with either a browser or a bot User-Agent (verified 2026-10-12 — see
  // shared/nh-bids-discovery-2026-10-12/EVIDENCE.md). BidNet Direct's *New
  // Hampshire Purchasing Group* IS readable, so it ships as `nh_bidnet` and the
  // official portal is NOT faked. Same config-driven reader as `sd_bidnet`
  // (src/jobs/sources/bidnet-direct.ts) with one config object — no new parser.
  // THIRD-PARTY aggregator (bidnetdirect.com, not a .gov host, agencies self-post);
  // only its public, login-free open-bids list is read (four GETs on 2026-10-12:
  // the list plus the three pages it advertises). Tail-source shape unchanged: no
  // migration, no new cron, its own `collector_run_log` rows, no SAM.gov load.
  // Its own `nhbidnet-` prefix keeps it a separate source from `sd_bidnet`.
  { name: "nh_bidnet", fetchFn: () => fetchNhBidnetBids() },
  // VIRGINIA & DC (owner-directed 2026-10-20, BidNet API access denied — the
  // product reads BidNet's PUBLIC, login-free list instead, so no API was ever
  // needed). BidNet Direct runs a *Virginia & DC Purchasing Group* — the
  // complementary general-procurement surface next to Virginia's own portal
  // (`va_eva`, the Commonwealth's eVA) and to the federal SAM pass restricted to
  // Virginia (`va_evirginia`). THIRD-PARTY aggregator (bidnetdirect.com, not a
  // .gov host, agencies self-post); it is NOT the state's portal and no row or
  // badge claims it is — only its public, login-free open-bids list is read (48
  // GETs on 2026-10-21: the list plus the 47 pages it advertises; this group is
  // far larger than SD/NH, so its page cap is raised in src/jobs/sources/
  // va-bidnet.ts). Tail-source shape unchanged: no migration, no new cron, its
  // own `collector_run_log` rows, no SAM.gov load. Its own `vabidnet-` prefix
  // keeps it a SEPARATE source from `va_eva` (`eva-`) and `va_evirginia` (`va-`):
  // the same work republished by different publishers stays two listings, exactly
  // as `va_eva` coexists with the Virginia locality boards.
  { name: "va_bidnet", fetchFn: () => fetchVaBidnetBids() },
  // CALIFORNIA (owner-directed 2026-10-21, the SD/NH/VA pattern extended). BidNet
  // Direct runs a *California Purchasing Group* — the complementary
  // general-procurement surface next to Cal eProcure (`ca_eprocure`, the State of
  // California's own portal): a surface on which California state, county, city
  // and special-district agencies self-post, carrying solicitations eProcure does
  // not list. THIRD-PARTY aggregator (bidnetdirect.com, not a .gov host, agencies
  // self-post); it is NOT the state's portal and no row or badge claims it is —
  // only its public, login-free open-bids list is read (99 GETs on 2026-10-21:
  // the list plus the 98 pages it advertises; this is the LARGEST group the
  // engine reads, so src/jobs/sources/ca-bidnet.ts raises both the page cap and
  // the per-pass abort, and a pass that overruns still FAILS CLOSED). Tail-source
  // shape unchanged: no migration, no new cron, its own `collector_run_log` rows,
  // no SAM.gov load. Its own `cabidnet-` prefix keeps it a SEPARATE source from
  // `ca_eprocure`: the same work republished by different publishers stays two
  // listings, exactly as `va_eva` coexists with `va_bidnet`.
  { name: "ca_bidnet", fetchFn: () => fetchCaBidnetBids() },
  // NEW YORK (owner-directed 2026-10-22, the SD/NH/VA/CA pattern extended):
  // BidNet Direct's *Empire State Purchasing Group*, next to (never instead of)
  // NYSCR (`ny_nyscr`, the state's own board). THIRD-PARTY aggregator, public
  // login-free open-bids list only (436 open over 18 pages on 2026-10-22, inside
  // the engine's default page cap and pass timeout). Its own `nybidnet-` prefix
  // keeps it a SEPARATE source from `ny_nyscr`.
  { name: "ny_bidnet", fetchFn: () => fetchNyBidnetBids() },
  // FLORIDA (owner-directed 2026-10-22): BidNet Direct's *Florida Purchasing
  // Group*, next to (never instead of) MFMP (`fl_mfmp`, the state's own board).
  // Same treatment as `ny_bidnet` (74 open over 3 pages on 2026-10-22); its own
  // `flbidnet-` prefix keeps it a SEPARATE source from `fl_mfmp`.
  { name: "fl_bidnet", fetchFn: () => fetchFlBidnetBids() },
  // Michigan's BidNet group, MITN (owner 2026-11-13, "we need thousands").
  { name: "mi_bidnet", fetchFn: () => fetchMiBidnetBids() },
  // Owner 2026-11-14: the School District of Palm Beach County's own BidNet group.
  { name: "fl_palm_beach_schools_bidnet", fetchFn: () => fetchFlPbSchoolsBidnetBids() },
  // Owner 2026-11-14: the City of West Palm Beach's own solicitation list.
  { name: "fl_west_palm_beach", fetchFn: () => fetchWestPalmBeachBids() },
  // NORTH CAROLINA (owner-directed 2026-10-22): BidNet Direct's *North Carolina
  // Purchasing Group*, next to (never instead of) eVP (`nc_evp`) and the NC
  // locality boards. Same treatment as `ny_bidnet` (14 open on one page on
  // 2026-10-22); its own `ncbidnet-` prefix keeps it a SEPARATE source.
  { name: "nc_bidnet", fetchFn: () => fetchNcBidnetBids() },
  // TEXAS, OHIO, PENNSYLVANIA (owner-directed 2026-10-22, "do all 3"): the three
  // largest BidNet groups after California, each next to (never instead of) the
  // state's own board. Like `ca_bidnet`, each is past the engine's default page
  // cap, so its config sets its own cap (150) and per-pass abort (240 s); a pass
  // that overruns still FAILS CLOSED. Own `txbidnet-`/`ohbidnet-`/`pabidnet-`
  // prefixes keep them SEPARATE sources from the state boards.
  { name: "tx_bidnet", fetchFn: () => fetchTxBidnetBids() }, // 1,915 open over 77 pages; beside `tx_esbd`
  { name: "oh_bidnet", fetchFn: () => fetchOhBidnetBids() }, // 1,452 open over 59 pages; beside `oh_odot`
  { name: "pa_bidnet", fetchFn: () => fetchPaBidnetBids() }, // 1,263 open over 51 pages; beside `pa_dgs_emarketplace`
  // 38 MORE STATES (owner 2026-10-22, "we need more states if we are going to do
  // this deal"): every remaining BidNet Direct purchasing group (Michigan and
  // Wyoming have none; Colorado's group also lists Wyoming rows, each kept as its
  // own region). Same engine, same treatment as `ny_bidnet`; each next to (never
  // instead of) any state or local board Contrax already reads, under its own
  // `<st>bidnet-` prefix. Open counts on 2026-10-22 in the trailing comments.
  { name: "al_bidnet", fetchFn: () => fetchAlBidnetBids() }, // 15
  { name: "ak_bidnet", fetchFn: () => fetchAkBidnetBids() }, // 92
  { name: "az_bidnet", fetchFn: () => fetchAzBidnetBids() }, // 251
  // Maricopa County's own BidNet page and Mesa Engineering's construction bids (owner 2026-10-29).
  { name: "az_maricopa_bidnet", fetchFn: () => fetchAzMaricopaBidnetBids() },
  { name: "az_mesa_engineering", fetchFn: () => fetchAzMesaEngineeringBids() },
  { name: "ar_bidnet", fetchFn: () => fetchArBidnetBids() }, // 180
  { name: "co_bidnet", fetchFn: () => fetchCoBidnetBids() }, // 397
  { name: "ct_bidnet", fetchFn: () => fetchCtBidnetBids() }, // 212
  { name: "de_bidnet", fetchFn: () => fetchDeBidnetBids() }, // 73
  { name: "ga_bidnet", fetchFn: () => fetchGaBidnetBids() }, // 509
  { name: "hi_bidnet", fetchFn: () => fetchHiBidnetBids() }, // 246
  { name: "id_bidnet", fetchFn: () => fetchIdBidnetBids() }, // 88
  { name: "il_bidnet", fetchFn: () => fetchIlBidnetBids() }, // 909
  { name: "in_bidnet", fetchFn: () => fetchInBidnetBids() }, // 212
  { name: "ia_bidnet", fetchFn: () => fetchIaBidnetBids() }, // 236
  { name: "ks_bidnet", fetchFn: () => fetchKsBidnetBids() }, // 160
  { name: "ky_bidnet", fetchFn: () => fetchKyBidnetBids() }, // 172
  { name: "la_bidnet", fetchFn: () => fetchLaBidnetBids() }, // 303
  { name: "me_bidnet", fetchFn: () => fetchMeBidnetBids() }, // 93
  { name: "md_bidnet", fetchFn: () => fetchMdBidnetBids() }, // 451
  { name: "ma_bidnet", fetchFn: () => fetchMaBidnetBids() }, // 910
  { name: "mn_bidnet", fetchFn: () => fetchMnBidnetBids() }, // 355
  { name: "ms_bidnet", fetchFn: () => fetchMsBidnetBids() }, // 183
  { name: "mo_bidnet", fetchFn: () => fetchMoBidnetBids() }, // 428
  { name: "mt_bidnet", fetchFn: () => fetchMtBidnetBids() }, // 97
  { name: "ne_bidnet", fetchFn: () => fetchNeBidnetBids() }, // 106
  { name: "nv_bidnet", fetchFn: () => fetchNvBidnetBids() }, // 127
  { name: "nj_bidnet", fetchFn: () => fetchNjBidnetBids() }, // 70
  { name: "nm_bidnet", fetchFn: () => fetchNmBidnetBids() }, // 17
  { name: "nd_bidnet", fetchFn: () => fetchNdBidnetBids() }, // 61
  { name: "ok_bidnet", fetchFn: () => fetchOkBidnetBids() }, // 22
  { name: "or_bidnet", fetchFn: () => fetchOrBidnetBids() }, // 318
  { name: "ri_bidnet", fetchFn: () => fetchRiBidnetBids() }, // 48
  { name: "sc_bidnet", fetchFn: () => fetchScBidnetBids() }, // 577
  { name: "tn_bidnet", fetchFn: () => fetchTnBidnetBids() }, // 212
  { name: "ut_bidnet", fetchFn: () => fetchUtBidnetBids() }, // 294
  { name: "vt_bidnet", fetchFn: () => fetchVtBidnetBids() }, // 61
  { name: "wa_bidnet", fetchFn: () => fetchWaBidnetBids() }, // 594
  { name: "wv_bidnet", fetchFn: () => fetchWvBidnetBids() }, // 104
  { name: "wi_bidnet", fetchFn: () => fetchWiBidnetBids() }, // 250
  ...CITY_SOURCES.map((s) => ({ name: s.name, fetchFn: s.fetch })),
];

/** State-keyword sources per concurrent batch (SAM.gov-friendly). */
const PARALLEL_BATCH_SIZE = 5;
/** Politeness delay between serial SAM.gov passes (was 500ms). */
const INTER_SOURCE_DELAY_MS = 100;
/** Pause before the one retry of a tail source that failed outright. */
const RETRY_DELAY_MS = 3000;
/** Rows per multi-row INSERT (17 cols × 250 rows = 4,250 params — well under Neon's limit). */
const INSERT_BATCH_SIZE = 250;

const BID_COLUMNS = [
  "title",
  "agency",
  "description",
  "location",
  "category",
  "set_aside",
  "due_date",
  "estimated_value",
  "source_url",
  "source",
  "external_id",
  "naics_code",
  "naics_code_source",
  // PR-B.2: insert-time location columns (source_jurisdiction /
  // raw_location / normalized_state / location_conflict) — derived from the
  // row's own text via src/lib/location-state.ts (never guessed), so future
  // syncs write populated rows that match what the radar computes at query time.
  "source_jurisdiction",
  "raw_location",
  "normalized_state",
  "location_conflict",
  // OWNER PRIORITY 09-21 (R2 — PRESERVE rule): the Product Service Code, the
  // notice TYPE and SAM's own solicitation number. All three are stored
  // additively (migration 047); a source that cannot supply one leaves it NULL
  // (never guessed). APPENDED after the existing columns so every positional
  // cast/index above stays valid.
  "psc",
  "notice_type",
  "solicitation_number",
] as const;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * IN-BATCH NATURAL-KEY DEDUPE (owner-authorized 2026-09-21, PR #414 follow-up).
 *
 * THE HOLE this closes: the batch INSERT below carries exactly two guards —
 *   (a) `WHERE NOT EXISTS (… lower(btrim(b.title)) = lower(btrim(v.title)) AND
 *       lower(btrim(b.agency)) = lower(btrim(v.agency)))`, which reads the table
 *       as it was BEFORE the statement, so N byte-identical rows inside ONE
 *       VALUES list all pass it; and
 *   (b) `ON CONFLICT (source, external_id)`, where external_id is `sam-${_id}`
 *       and SAM's `_id` VARIES for the same notice across results — so it never
 *       fires for a same-batch duplicate.
 * Measured in production on the first post-merge sync (run 35665413705): 76 rows
 * landed in the 11 new trade passes but only 69 were distinct — 5 duplicate
 * groups / 7 excess rows. The hole is generic: it affects EVERY source that
 * batch-inserts, not just the SAM trade passes.
 *
 * THE KEY (owner-specified, byte-identical across all 5 measured groups):
 *   lower(btrim(title)) + "\u0001" + lower(btrim(agency)) + "\u0001" +
 *   (notice_type ?? "") + "\u0001" + (due_date ? ISO string : "") + "\u0001" +
 *   (psc ?? "")
 * notice_type / due_date / psc are REQUIRED dimensions, not decoration: on
 * (title, agency) alone the key is too coarse — the live case 36C26126Q0795 has
 * an "Award Notice" AND an "Amendment 0001 …" Combined Synopsis/Solicitation for
 * the same solicitation/title/agency, and collapsing those would destroy a real,
 * separately-actionable notice. `source` is deliberately NOT part of the key:
 * a batch is already single-source, so the key mirrors the cross-source SQL
 * guard's semantics (see the VALUES-list guard comment below).
 *
 * ORDER: the batch is sorted by external_id before deduping, so which row of a
 * duplicate group is retained is deterministic (the LOWEST external_id — which
 * for `sam-<_id>` is the lowest SAM id) and independent of fetch order.
 */
function btrimLower(value: string | null | undefined): string {
  // Mirrors Postgres lower(btrim(x)): SAM's payloads pad with spaces, and this
  // key is compared against what the SQL guard computes on the same fields.
  return String(value ?? "")
    .replace(/^\s+|\s+$/g, "")
    .toLowerCase();
}

/** The in-batch natural key for one fetched row (see the block comment above). */
export function batchInsertNaturalKey(bid: RawBid): string {
  return [
    btrimLower(bid.title),
    btrimLower(bid.agency),
    bid.notice_type ?? "",
    toIsoDueDate(bid.due_date) ?? "",
    bid.psc ?? "",
  ].join("\u0001");
}

/**
 * Drop same-batch natural-key duplicates BEFORE they are turned into the INSERT
 * VALUES list. Pure and DB-free (unit-testable): given a batch of fetched rows
 * it returns a NEW array holding one canonical row per natural key — the row
 * with the LOWEST external_id, chosen deterministically by sorting first — and
 * never mutates the input. Applied per batch (per chunk, inside one source), so
 * two different sources/batches are deduped independently.
 */
export function dedupeBatchByNaturalKey(rows: readonly RawBid[]): RawBid[] {
  const byExternalId = [...rows].sort((a, b) =>
    a.external_id < b.external_id ? -1 : a.external_id > b.external_id ? 1 : 0,
  );
  const seen = new Set<string>();
  const out: RawBid[] = [];
  for (const bid of byExternalId) {
    const key = batchInsertNaturalKey(bid);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(bid);
  }
  return out;
}

/**
 * True when a failed statement was rejected by the natural-key UNIQUE INDEX
 * (migration 048) — i.e. TWO SOURCES (or two chunks) raced to insert the SAME
 * notice and this one lost. That is a DEDUPE, not an error: the batch's
 * WHERE NOT EXISTS / the per-row guard cannot see a concurrent sibling's
 * uncommitted row, so the index is the only atomic closer.
 *
 * Matched on the message, not just on code, because the Neon HTTP driver's error
 * shape is not guaranteed to carry `code`; the index name is what identifies it.
 * On a database WITHOUT the index (the current production schema until 048 is
 * applied, and any environment bootstrapped from an older schema) this helper
 * simply never fires — which is what makes shipping the code safe either way.
 */
export function isNaturalKeyViolation(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err ?? "");
  return (
    /duplicate key value violates unique constraint/i.test(message) &&
    message.includes("idx_bids_natural_key_unique")
  );
}

/** One `bids.source` label with its corpus row count (D14 alarm input). */
export interface CorpusLabelCount {
  /** The stored `bids.source` label; NULL if a row somehow carries no source. */
  source: string | null;
  rows: number;
}

/**
 * D14 corpus-label alarm — the missing alarm behind the fail-open default.
 *
 * Pre-PR-1 the classification default was fail-OPEN: a label nobody had listed
 * was ASSUMED state/local (`cert-matching.ts` deny-list convention), so a new
 * collector's rows silently entered the Small-Business pool and coverage counts.
 * The approved source-provenance policy reverses that (conflict C7): an
 * UNCLASSIFIED label now resolves to INTERNAL (`resolveSourceClass`) and is
 * never a jurisdiction or a coverage row. The reversal has no alarm anywhere —
 * so a future label could quietly become INTERNAL and vanish from the SB pool
 * and coverage with nobody notified.
 *
 * This pure helper answers exactly that question over a corpus label census
 * (`SELECT source, count(*) FROM bids GROUP BY 1`): every label that resolves to
 * INTERNAL, with the number of rows it affects. INTERNAL is the honest verdict
 * for the legacy/demo labels (`md_dc`, `contrax-demo`, `seed`, `fixture_test`,
 * `nyc_socrata`) AND for anything unclassified — both are reported, because both
 * mean "these rows can never enter a jurisdiction class".
 *
 * LOG-ONLY / READ-ONLY: the caller prints the result; it never fails the run and
 * writes nothing. Deterministic and side-effect-free, so it can be unit-tested
 * without a database (see src/jobs/runner-label-alarm.test.ts).
 */
export function internalCorpusLabels(
  counts: readonly CorpusLabelCount[],
): { label: string; rows: number }[] {
  return (counts ?? [])
    .filter((c) => resolveSourceClass(c.source) === "internal")
    .map((c) => ({
      label: c.source === null || c.source === undefined ? "(null)" : String(c.source),
      rows: Number(c.rows) || 0,
    }))
    .sort((a, b) => b.rows - a.rows || a.label.localeCompare(b.label));
}

/**
 * The one-line D14 alarm message. Returns the success form when nothing is
 * INTERNAL; pure, so a test can pin both shapes without touching the runner's
 * console.
 */
export function formatInternalCorpusAlarm(
  counts: readonly CorpusLabelCount[],
): string {
  const internal = internalCorpusLabels(counts);
  if (internal.length === 0) {
    return (
      `   ✅ D14 corpus-label alarm: all ${(counts ?? []).length} corpus source label(s) ` +
      `resolve to a non-INTERNAL class`
    );
  }
  const affected = internal.reduce((s, l) => s + l.rows, 0);
  return (
    `   ⛔ D14 corpus-label alarm: ${internal.length} source label(s) resolve to INTERNAL ` +
    `(${affected} row(s) that can never enter a jurisdiction/Small-Business class): ` +
    internal.map((l) => `${l.label}=${l.rows}`).join(", ")
  );
}

export interface SyncSourceResult {
  fetched: number;
  /** Genuinely NEW rows inserted (subset of accepted). */
  new: number;
  /** Rows that passed guards and were upserted without error (new + existing refresh). */
  accepted: number;
  /** Rows that threw at INSERT time (subset of fetched, excluded from accepted). */
  failed: number;
  errors: string[];
  newBids: NewBidSummary[];
  /** reason -> skip count (informational; only 'missing_agency' is gated). */
  skipped: Record<string, number>;
  /** 'fail' when missing-agency skips exceed MISSING_AGENCY_MAX_PCT of fetched. */
  qualityGate: "pass" | "fail";
  /**
   * The pass's OUTCOME for this run — the same value `classifyPassOutcome`
   * derives from the persisted `collector_run_log` row (fix ④, PR B2). It is
   * carried in-memory so the run summary can tally outcomes without re-reading
   * the database; the record itself is what the after-run readout classifies.
   */
  outcome: PassOutcome;
}

export interface SyncResult {
  totalFetched: number;
  totalNew: number;
  totalErrors: number;
  duration: string;
  results: Record<string, SyncSourceResult>;
  newBids: NewBidSummary[];
}

/**
 * Inserts a chunk of bids with a single multi-row INSERT.
 *
 * `(xmax = 0)` in RETURNING distinguishes genuinely new rows (xmax is 0 for a
 * freshly inserted tuple) from pre-existing rows that only got a mutable-field
 * refresh via ON CONFLICT DO UPDATE (xmax = the updating txn). Only genuinely
 * new rows are counted as "new" and returned for alerts/digests — so repeat
 * syncs no longer re-trigger notifications for already-seen bids.
 *
 * Uses sql.query() (not the tagged template) because the Neon driver rejects
 * array-of-objects fragment calls; placeholders are built manually.
 *
 * The chunk is FIRST collapsed by its natural key (dedupeBatchByNaturalKey) —
 * see that helper's block comment: the SQL guard below cannot see rows of its
 * own VALUES list, so a same-batch duplicate would otherwise insert every time.
 */
async function insertBidsBatch(
  sql: Sql,
  source: SyncSource,
  chunk: RawBid[],
): Promise<{ newCount: number; newBids: NewBidSummary[] }> {
  // In-batch natural-key dedupe (additive; the SQL guards below are unchanged).
  // Cross-BATCH duplicates of one source are already handled by the table-level
  // WHERE NOT EXISTS (each chunk is its own statement, so chunk N sees chunk
  // N-1's rows); only same-statement duplicates need this.
  const batch = dedupeBatchByNaturalKey(chunk);
  const droppedInBatch = chunk.length - batch.length;
  if (droppedInBatch > 0) {
    console.log(
      `  ${source.name}: in-batch dedupe dropped ${droppedInBatch} natural-key duplicate row(s) (${chunk.length} -> ${batch.length})`,
    );
  }
  const params: unknown[] = [];
  const valueRows: string[] = [];
  for (const bid of batch) {
    // NAICS heuristic: fill ONLY when the source provided no authoritative
    // code. Render the provenance label alongside whichever code is stored
    // (authoritative from the source, or inferred from title/description).
    const code = bid.naics_code ?? inferNaics(bid.title, bid.description);
    const codeSource = bid.naics_code ? "authoritative" : code ? "inferred" : null;
    // PR-B.2: derive the 4 additive location columns from the row's own text
    // (same conservative logic the radar read path uses — never guessed). The
    // stored `source` value is used for the source-name input so pennbid /
    // va_evirginia resolve to their curated PA / VA home jurisdictions.
    const loc = deriveInsertLocationColumns({
      location: bid.location,
      agency: bid.agency,
      title: bid.title,
      description: bid.description,
      sourceName: bid.source_label ?? source.name,
    });
    const row = [
      bid.title,
      bid.agency,
      bid.description,
      bid.location,
      filedCategory(bid.category, bid.title, bid.description),
      bid.set_aside ?? null,
      toIsoDueDate(bid.due_date),
      bid.estimated_value,
      bid.source_url,
      bid.source_label ?? source.name,
      bid.external_id,
      code,
      codeSource,
      loc.source_jurisdiction,
      loc.raw_location,
      loc.normalized_state,
      // Text-encoded boolean + explicit ::boolean cast (same driver-safety
      // pattern as the due_date ::timestamptz cast below): the untyped VALUES
      // list otherwise yields text and Postgres refuses implicit text→boolean
      // in INSERT…SELECT.
      loc.location_conflict === null ? null : loc.location_conflict ? "true" : "false",
      // OWNER 09-21 (R2): PSC / notice type / solicitation number, straight from
      // the source's own data (NULL when the source has none).
      bid.psc ?? null,
      bid.notice_type ?? null,
      bid.solicitation_number ?? null,
    ];
    // Index 6 is due_date (TIMESTAMPTZ) and index 16 is location_conflict
    // (BOOLEAN). The untyped VALUES list otherwise yields a text column, and
    // PostgreSQL refuses an implicit text→timestamptz / text→boolean cast in
    // INSERT…SELECT (it would only coerce untyped literals). Casting them here
    // mirrors the single-bid path's explicit casts so EXCLUDED and the conflict
    // guard compare timestamptz-to-timestamptz / boolean-to-boolean reliably.
    const placeholders = row
      .map((_, j) =>
        "$" +
          (params.length + j + 1) +
          (j === 6 ? "::timestamptz" : j === 16 ? "::boolean" : ""),
      )
      .join(", ");
    valueRows.push(`(${placeholders})`);
    params.push(...row);
  }

  // Amendment history (bid-amendments.ts): read the stored versions of this
  // chunk's already-known rows BEFORE the upsert rewrites them. Best-effort: a
  // failed read only means no amendments are recorded for this chunk.
  const prior = await readStoredVersions(sql, batch, source);

  const result = (await sql.query(
    `INSERT INTO bids (${BID_COLUMNS.join(", ")})
     SELECT * FROM (VALUES ${valueRows.join(", ")})
       AS v(title, agency, description, location, category, set_aside,
            due_date, estimated_value, source_url, source, external_id,
            naics_code, naics_code_source, source_jurisdiction, raw_location,
            normalized_state, location_conflict, psc, notice_type,
            solicitation_number)
     -- Cross-source dedup guard: skip a row whose natural key (title, agency)
     -- already exists in bids. Multiple sync sources return the SAME national
     -- solicitation (e.g. state-keyword sources va and va_evirginia), so
     -- without this the table grows duplicate rows every sync. Existing rows
     -- are untouched (provenance); only NEW duplicates are prevented.
     -- NOTE (PR #414 follow-up): this guard reads the table as it was BEFORE
     -- this statement, so it cannot see duplicate rows inside this statement's
     -- own VALUES list — that same-batch case is now closed IN MEMORY by
     -- dedupeBatchByNaturalKey, which runs before the VALUES list is built.
     -- This SQL guard is unchanged and still owns the cross-source case.
     -- SELF-EXCLUSION (owner fix 2026-10-10, eVA due-date staleness): the guard
     -- must NOT match the candidate row against ITSELF. INSERT … SELECT … WHERE
     -- … ON CONFLICT applies this WHERE to the candidate rows BEFORE the insert
     -- is attempted, so a re-fetch of an already-stored row matched its own
     -- (title, agency), was filtered out, and the ON CONFLICT (source,
     -- external_id) DO UPDATE refresh was never reached. An amendment that
     -- keeps the notice's title (eVA moves closedate in place and bumps
     -- version) therefore never refreshed anything: 743/745 stored va_eva
     -- rows had updated_at == created_at after 32 runs and 21 live-open notices
     -- stayed hidden from Radar on a past stored due_date (evidence:
     -- shared/eva-staleness-2026-10-10/findings.md). The row's OWN identity is
     -- (source, external_id) — excluding exactly that pair keeps the guard's one
     -- real job (refusing a DIFFERENT source's copy of the same notice) intact,
     -- while letting the conflict clause refresh the row it owns.
     WHERE NOT EXISTS (
       SELECT 1 FROM bids b
       WHERE lower(btrim(b.title)) = lower(btrim(v.title))
         AND lower(btrim(b.agency)) = lower(btrim(v.agency))
         AND NOT (b.source = v.source AND b.external_id = v.external_id)
     )
     ON CONFLICT (source, external_id) DO UPDATE SET
       title = EXCLUDED.title,
       location = EXCLUDED.location,
       category = EXCLUDED.category,
       due_date = EXCLUDED.due_date,
       -- SOURCE-FRESHNESS (owner fix 2026-10-10): the detail link embeds the
       -- source's own round/version (eVA: rfp_id_round), which moves when a
       -- notice is amended. It was absent from every SET list, so a fired update
       -- still left the round from the FIRST insert in the stored link
       -- (135/563 live-open va_eva rows at probe time). Same source document as
       -- every other column here — no new data is introduced.
       source_url = EXCLUDED.source_url,
       -- SOURCE-FRESHNESS, description (owner fix 2026-10-10): the runner's two
       -- upserts are the ONLY writer of bids.description (verified: no trigger on
       -- bids, every other UPDATE bids in the repo writes ai_summary*/naics_*/
       -- the location columns, the two forecast importers write the separate
       -- procurement_forecasts table, and seed/demo only INSERT). A notice that
       -- amends its text in place therefore kept the first-read description
       -- forever. Never-erase guard (the same house rule already applied to
       -- psc/notice_type/solicitation_number): EXCLUDED.description is a required
       -- field but is '' when a source's detail parse yields nothing, and an
       -- empty overwrite would be a visible regression on the Radar cards.
       description = COALESCE(NULLIF(EXCLUDED.description, ''), bids.description),
       estimated_value = EXCLUDED.estimated_value,
       -- A code WE inferred is re-inferred from the current text on every sync
       -- (owner 2026-11-08: a corrected rule must clear old wrong tags, e.g.
       -- 611310 on road projects). Authoritative codes are never touched, and
       -- a code with no provenance label keeps the old COALESCE behavior.
       naics_code = CASE
         WHEN EXCLUDED.naics_code_source = 'authoritative' THEN EXCLUDED.naics_code
         WHEN bids.naics_code_source = 'inferred' THEN EXCLUDED.naics_code
         ELSE COALESCE(EXCLUDED.naics_code, bids.naics_code)
       END,
       -- Track whichever code is actually retained: when the incoming code
       -- wins (incl. an inferred fill of a NULL), label it; when an existing
       -- code is kept, preserve its existing provenance label. This can never
       -- overwrite an authoritative provenance with 'inferred' because an
       -- authoritative source always supplies a non-NULL EXCLUDED code.
       naics_code_source = CASE
         WHEN EXCLUDED.naics_code_source = 'authoritative' THEN EXCLUDED.naics_code_source
         WHEN bids.naics_code_source = 'inferred' THEN EXCLUDED.naics_code_source
         WHEN EXCLUDED.naics_code IS NOT NULL THEN EXCLUDED.naics_code_source
         ELSE bids.naics_code_source
       END,
       -- PR-B.2: keep the additive location columns aligned with the row's
       -- current mutable fields (they follow location/agency/title changes).
       source_jurisdiction = EXCLUDED.source_jurisdiction,
       raw_location = EXCLUDED.raw_location,
       normalized_state = EXCLUDED.normalized_state,
       location_conflict = EXCLUDED.location_conflict,
       -- OWNER 09-21 (R2): COALESCE so a source that cannot supply the PSC /
       -- notice type / solicitation number never ERASES a value another pass
       -- already stored for this row.
       psc = COALESCE(EXCLUDED.psc, bids.psc),
       notice_type = COALESCE(EXCLUDED.notice_type, bids.notice_type),
       solicitation_number = COALESCE(EXCLUDED.solicitation_number, bids.solicitation_number),
       -- Source-freshness: advance ONLY when the compute-saver guard below
       -- concludes a real change (the WHERE clause gates the whole UPDATE, so
       -- no-op re-syncs leave updated_at untouched). Feeds the AI Executive
       -- Brief's generated_from_updated_at source-freshness comparison.
       updated_at = NOW()
     -- Compute saver: skip the rewrite when nothing the UPDATE would write
     -- actually changes. PostgreSQL rewrites the tuple (WAL + index churn)
     -- for EVERY DO UPDATE conflict even when every assigned value equals the
     -- current row, and the bulk of each 4h sync is re-upserting the same
     -- ~2,300 already-seen bids byte-identically. Guarding on the EFFECTIVE
     -- new values (the same expressions the SET writes) keeps real changes
     -- fresh while eliminating the no-op rewrites. Skipped conflicts return
     -- no row from RETURNING, so they are never miscounted as new inserts.
     -- (EXCLUDED.due_date arrives as text from the untyped VALUES list, so cast
     --  it to timestamptz to make the IS DISTINCT FROM comparison type-match.)
     WHERE (bids.title, bids.location, bids.category, bids.due_date,
            bids.estimated_value, COALESCE(EXCLUDED.naics_code, bids.naics_code),
            CASE WHEN EXCLUDED.naics_code IS NOT NULL THEN EXCLUDED.naics_code_source
                 ELSE bids.naics_code_source END,
            -- PR-B.2: plain equality on the additive columns (NOT COALESCE'd):
            -- a row whose stored columns are still NULL but whose incoming
            -- values are populated counts as a REAL change, so the first
            -- re-sync of a pre-PR-B.2 row populates its location columns;
            -- once populated (values equal), the no-op skip resumes.
            bids.source_jurisdiction, bids.raw_location, bids.normalized_state,
            bids.location_conflict,
            -- R2: plain equality (NOT COALESCE'd) on the three new provenance
            -- columns, exactly like the PR-B.2 location columns above — the
            -- first re-sync of a pre-047 row populates them (a real change),
            -- and once populated the no-op skip resumes.
            bids.psc, bids.notice_type, bids.solicitation_number)
           IS DISTINCT FROM
           (EXCLUDED.title, EXCLUDED.location, EXCLUDED.category, EXCLUDED.due_date::timestamptz,
            EXCLUDED.estimated_value, COALESCE(EXCLUDED.naics_code, bids.naics_code),
            CASE WHEN EXCLUDED.naics_code IS NOT NULL THEN EXCLUDED.naics_code_source
                 ELSE bids.naics_code_source END,
            EXCLUDED.source_jurisdiction, EXCLUDED.raw_location,
            EXCLUDED.normalized_state, EXCLUDED.location_conflict,
            COALESCE(EXCLUDED.psc, bids.psc),
            COALESCE(EXCLUDED.notice_type, bids.notice_type),
            COALESCE(EXCLUDED.solicitation_number, bids.solicitation_number))
     RETURNING id, external_id, (xmax = 0) AS inserted`,
    params,
  )) as any[];

  const bidByExternalId = new Map(batch.map((bid) => [bid.external_id, bid]));
  const newBids: NewBidSummary[] = [];
  let newCount = 0;
  for (const row of result) {
    if (!row.inserted) continue;
    newCount++;
    const bid = bidByExternalId.get(row.external_id);
    if (!bid) continue;
    newBids.push({
      bid_id: Number(row.id),
      title: bid.title,
      agency: bid.agency,
      source_url: bid.source_url,
      location: bid.location,
      due_date: bid.due_date ?? null,
      set_aside: bid.set_aside ?? null,
      source: bid.source_label ?? source.name,
    });
  }
  await recordAmendments(sql, source, result, bidByExternalId, prior);
  return { newCount, newBids };
}

/** Stored title/description/due date/value of the chunk's existing rows, by `source|external_id`. */
async function readStoredVersions(
  sql: Sql,
  batch: RawBid[],
  source: SyncSource,
): Promise<Map<string, StoredBidFields>> {
  const prior = new Map<string, StoredBidFields>();
  try {
    const sources = [...new Set(batch.map((b) => b.source_label ?? source.name))];
    const rows = (await sql.query(
      `SELECT source, external_id, title, description, due_date, estimated_value
         FROM bids WHERE external_id = ANY($1::text[]) AND source = ANY($2::text[])`,
      [batch.map((b) => b.external_id), sources],
    )) as any[];
    for (const r of rows) prior.set(`${r.source}|${r.external_id}`, r);
  } catch {
    // No amendment history for this chunk; the upsert itself is unaffected.
  }
  return prior;
}

let amendmentsTableReady: Promise<unknown> | null = null;

/**
 * Write one bid_amendments row per real change on rows the upsert actually
 * rewrote (`inserted = false` in RETURNING; no-op refreshes return no row).
 * Never throws: amendment history must not fail a sync.
 */
async function recordAmendments(
  sql: Sql,
  source: SyncSource,
  result: any[],
  bidByExternalId: Map<string, RawBid>,
  prior: Map<string, StoredBidFields>,
): Promise<void> {
  if (prior.size === 0) return;
  try {
    const perRow: (DetectedAmendment & { bid_id: string })[][] = [];
    for (const row of result) {
      if (row.inserted) continue;
      const bid = bidByExternalId.get(row.external_id);
      const stored = bid && prior.get(`${bid.source_label ?? source.name}|${bid.external_id}`);
      if (!bid || !stored) continue;
      const found = detectAmendments(stored, {
        title: bid.title,
        description: bid.description,
        due_date: toIsoDueDate(bid.due_date),
        estimated_value: bid.estimated_value,
      });
      if (found.length) perRow.push(found.map((a) => ({ ...a, bid_id: String(row.id) })));
    }
    const { kept, dropped } = dropBulkDescriptionChanges(perRow, prior.size);
    if (dropped) {
      console.log(`  ${source.name}: ${dropped} description change(s) look like a source reformat, not recorded as amendments`);
    }
    const rows = kept.flat();
    if (!rows.length) return;
    amendmentsTableReady ??= sql.query(CREATE_BID_AMENDMENTS_TABLE, []);
    await amendmentsTableReady;
    const params: unknown[] = [];
    const values = rows.map((a) => {
      params.push(a.bid_id, a.change_type, a.old_value, a.new_value);
      const n = params.length;
      return `($${n - 3}, $${n - 2}, $${n - 1}, $${n})`;
    });
    await sql.query(
      `INSERT INTO bid_amendments (bid_id, change_type, old_value, new_value) VALUES ${values.join(", ")}`,
      params,
    );
    console.log(`  ${source.name}: recorded ${rows.length} amendment(s) on ${kept.filter((r) => r.length).length} bid(s)`);
  } catch (e) {
    amendmentsTableReady = null;
    console.warn(`  ${source.name}: amendment history not recorded: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** One-at-a-time fallback insert (batch failures only) with per-bid error isolation. */
async function insertBid(
  sql: Sql,
  source: SyncSource,
  bid: RawBid,
): Promise<NewBidSummary | null> {
  // Same NAICS heuristic as the batch path: fill ONLY when the source gave no
  // authoritative code, and label provenance alongside whatever code is stored.
  const code = bid.naics_code ?? inferNaics(bid.title, bid.description);
  const codeSource = bid.naics_code ? "authoritative" : code ? "inferred" : null;
  // PR-B.2: derive the 4 additive location columns (same conservative logic as
  // the batch path — never guessed).
  const loc = deriveInsertLocationColumns({
    location: bid.location,
    agency: bid.agency,
    title: bid.title,
    description: bid.description,
    sourceName: bid.source_label ?? source.name,
  });
  const result = (await sql`
    INSERT INTO bids (title, agency, description, location, category, set_aside, due_date, estimated_value, source_url, source, external_id, naics_code, naics_code_source, source_jurisdiction, raw_location, normalized_state, location_conflict, psc, notice_type, solicitation_number)
    SELECT
      ${bid.title},
      ${bid.agency},
      ${bid.description},
      ${bid.location},
      ${filedCategory(bid.category, bid.title, bid.description)},
      ${bid.set_aside ?? null},
      ${toIsoDueDate(bid.due_date)}::timestamptz,
      ${bid.estimated_value},
      ${bid.source_url},
      ${bid.source_label ?? source.name},
      ${bid.external_id},
      ${code},
      ${codeSource},
      ${loc.source_jurisdiction},
      ${loc.raw_location},
      ${loc.normalized_state},
      ${loc.location_conflict === null ? null : loc.location_conflict ? "true" : "false"}::boolean,
      ${bid.psc ?? null},
      ${bid.notice_type ?? null},
      ${bid.solicitation_number ?? null}
    -- Cross-source dedup guard (same natural-key check as the batch path).
    -- SELF-EXCLUSION (owner fix 2026-10-10, eVA due-date staleness): the guard
    -- must not match the candidate against ITSELF — a re-fetch of a stored row
    -- matched its own (title, agency), so it was filtered out before
    -- ON CONFLICT (source, external_id) DO UPDATE could refresh it (the same
    -- defect as the batch path; see the long note there). The row's own identity
    -- is (source, external_id): excluding exactly that pair preserves both
    -- cross-source dedupe and the refresh.
    WHERE NOT EXISTS (
      SELECT 1 FROM bids b
      WHERE lower(btrim(b.title)) = lower(btrim(${bid.title}))
        AND lower(btrim(b.agency)) = lower(btrim(${bid.agency}))
        AND NOT (b.source = ${bid.source_label ?? source.name}
                 AND b.external_id = ${bid.external_id})
    )
    ON CONFLICT (source, external_id) DO UPDATE SET
      title = EXCLUDED.title,
      location = EXCLUDED.location,
      category = EXCLUDED.category,
      due_date = EXCLUDED.due_date,
      -- SOURCE-FRESHNESS (owner fix 2026-10-10, same as the batch path): the
      -- detail link embeds the source's own round/version (eVA rfp_id_round).
      -- Absent from every SET list before this, so a fired update kept the
      -- round from the first insert.
      source_url = EXCLUDED.source_url,
      -- description: same source-freshness refresh as the batch path (this
      -- upsert is one of the only two writers of bids.description), with the
      -- same never-erase guard against an empty detail parse.
      description = COALESCE(NULLIF(EXCLUDED.description, ''), bids.description),
      estimated_value = EXCLUDED.estimated_value,
      -- Same refresh of inferred codes as the batch path (owner 2026-11-08).
      naics_code = CASE
        WHEN EXCLUDED.naics_code_source = 'authoritative' THEN EXCLUDED.naics_code
        WHEN bids.naics_code_source = 'inferred' THEN EXCLUDED.naics_code
        ELSE COALESCE(EXCLUDED.naics_code, bids.naics_code)
      END,
      naics_code_source = CASE
        WHEN EXCLUDED.naics_code_source = 'authoritative' THEN EXCLUDED.naics_code_source
        WHEN bids.naics_code_source = 'inferred' THEN EXCLUDED.naics_code_source
        WHEN EXCLUDED.naics_code IS NOT NULL THEN EXCLUDED.naics_code_source
        ELSE bids.naics_code_source
      END,
      -- PR-B.2: keep the additive location columns aligned with the row's
      -- current mutable fields.
      source_jurisdiction = EXCLUDED.source_jurisdiction,
      raw_location = EXCLUDED.raw_location,
      normalized_state = EXCLUDED.normalized_state,
      location_conflict = EXCLUDED.location_conflict,
      -- R2: same COALESCE protection as the batch path (never erase a value
      -- another pass stored).
      psc = COALESCE(EXCLUDED.psc, bids.psc),
      notice_type = COALESCE(EXCLUDED.notice_type, bids.notice_type),
      solicitation_number = COALESCE(EXCLUDED.solicitation_number, bids.solicitation_number),
      updated_at = NOW()
    -- Same compute saver as the batch path: skip no-op rewrites of unchanged
    -- bids (plain equality on the additive columns — a NULL-stored row whose
    -- incoming values are populated counts as a real change). Dry: a skipped
    -- conflict returns no row (result.length === 0), so it is not treated as
    -- new.
    WHERE (bids.title, bids.location, bids.category, bids.due_date,
           bids.estimated_value, COALESCE(EXCLUDED.naics_code, bids.naics_code),
           CASE WHEN EXCLUDED.naics_code IS NOT NULL THEN EXCLUDED.naics_code_source
                ELSE bids.naics_code_source END,
           bids.source_jurisdiction, bids.raw_location, bids.normalized_state,
           bids.location_conflict, bids.psc, bids.notice_type,
           bids.solicitation_number)
          IS DISTINCT FROM
          (EXCLUDED.title, EXCLUDED.location, EXCLUDED.category, EXCLUDED.due_date,
           EXCLUDED.estimated_value, COALESCE(EXCLUDED.naics_code, bids.naics_code),
           CASE WHEN EXCLUDED.naics_code IS NOT NULL THEN EXCLUDED.naics_code_source
                ELSE bids.naics_code_source END,
           EXCLUDED.source_jurisdiction, EXCLUDED.raw_location,
           EXCLUDED.normalized_state, EXCLUDED.location_conflict,
           COALESCE(EXCLUDED.psc, bids.psc),
           COALESCE(EXCLUDED.notice_type, bids.notice_type),
           COALESCE(EXCLUDED.solicitation_number, bids.solicitation_number))
    RETURNING id, (xmax = 0) AS inserted
  `) as any[];
  if (result.length === 0 || !result[0].inserted) return null;
  return {
    bid_id: Number(result[0].id),
    title: bid.title,
    agency: bid.agency,
    source_url: bid.source_url,
    location: bid.location,
    due_date: bid.due_date ?? null,
    set_aside: bid.set_aside ?? null,
    source: bid.source_label ?? source.name,
  };
}

/** Normalize a source's fetch return into the run-record shape. Bare row arrays
 *  are treated as FetchResults with no skips (sources that don't opt in). */
function toFetchResult(raw: RawBid[] | FetchResult): FetchResult {
  if (Array.isArray(raw)) return { rows: raw, skipped: {}, skippedRows: [] };
  return raw;
}

export async function syncSource(
  sql: Sql,
  source: SyncSource,
  noticeGuard?: NoticeIdentityGuard,
): Promise<SyncSourceResult> {
  const errors: string[] = [];
  const newBids: NewBidSummary[] = [];
  let newCount = 0;
  let failedCount = 0;
  let fetchedCount = 0;
  let acceptedCount = 0;
  let skippedCount = 0;
  let bids: RawBid[] = [];
  const skipReasons: Record<string, number> = {};
  let qualityGate: "pass" | "fail" = "pass";

  try {
    console.log(`\n📡 Fetching from ${source.name}...`);
    const fr = toFetchResult(await source.fetchFn());

    // RUN-LEVEL NOTICE-IDENTITY GUARD (nationwide correctness FIX ⑤, PR B1).
    //
    // ONE guard instance is shared by every SAM.gov-family source of the run
    // (sam_gov / sam_gov_regional, cities, the 51 state-keyword doors and the 11
    // trade passes): the first row that carries a canonical notice identity
    // (`notice_key` = `parentNoticeId || _id`) claims it; every later row with the
    // same identity is skipped HERE, before any INSERT, with the visible skip
    // reason `duplicate_notice`. Phase 1 (the authoritative trade passes, then
    // the national/regional + city passes) runs before the Phase-2 doors, so an
    // authoritative row always wins its notice.
    //
    // Why in memory rather than in SQL: the table-level `WHERE NOT EXISTS
    // (title, agency)` guard reads the table as it was BEFORE the statement (so
    // it cannot see the four sibling doors inserting concurrently in one Phase-2
    // wave), `ON CONFLICT (source, external_id)` is structurally blind across
    // labels, and the migration-048 UNIQUE index only closes a same-wave race by
    // rejecting the whole statement and forcing a row-by-row replay. This guard
    // is DB-free, deterministic, and independent of all three.
    //
    // ACCOUNTING: applyRunNoticeGuard (src/jobs/notice-identity.ts) folds a
    // suppressed row into this source's skip_reasons as `duplicate_notice` and
    // into its skipped count, so the owner's run-record invariant
    // fetched = accepted + skipped + failed still holds and the run log shows
    // exactly how many rows were removed (never silently dropped).
    const guarded = applyRunNoticeGuard(fr, noticeGuard);
    bids = guarded.rows;
    skippedCount = guarded.skippedCount;
    fetchedCount = guarded.fetchedCount;
    Object.assign(skipReasons, guarded.skipped);
    console.log(
      `  Fetched ${bids.length} bid(s) from ${source.name} (${fetchedCount} fetched incl. ${skippedCount} skipped)`,
    );
    for (const s of guarded.skippedRows) {
      console.log(`  ${source.name} skip id=${s.id} reason=${s.reason}`);
    }

    for (let i = 0; i < bids.length; i += INSERT_BATCH_SIZE) {
      const chunk = bids.slice(i, i + INSERT_BATCH_SIZE);
      try {
        const { newCount: n, newBids: nb } = await insertBidsBatch(sql, source, chunk);
        newCount += n;
        newBids.push(...nb);
      } catch (e) {
        // A batch failed (e.g. one malformed row) — fall back to one-at-a-time
        // inserts so the bad row is isolated and logged without losing the
        // rest of the chunk. Single-statement atomicity means a failed batch
        // inserted nothing, so no rows are double-counted.
        //
        // Migration 048: a batch can also be rejected by the natural-key UNIQUE
        // index when a CONCURRENT source committed the same notice first. That
        // is a dedupe, not a failure — say so, and let the row-by-row retry
        // below resolve it (by then the winner is committed, so the guard
        // returns "existing/dup" for the overlapping rows).
        if (isNaturalKeyViolation(e)) {
          console.log(
            `  ${source.name}: batch rejected by idx_bids_natural_key_unique — resolving row-by-row`,
          );
        }
        for (const bid of chunk) {
          try {
            const summary = await insertBid(sql, source, bid);
            if (summary) {
              newCount++;
              newBids.push(summary);
            }
          } catch (e2) {
            if (isNaturalKeyViolation(e2)) {
              // A concurrent source already stored this notice: DEDUPED, not
              // failed. Accounting is unchanged — the row is neither new nor
              // failed, so it is reported in "existing/dup" and the invariant
              // fetched = accepted + skipped + failed still holds.
              console.log(`  ${source.name}: deduped by natural key (${bid.external_id})`);
              continue;
            }
            failedCount++;
            const msg = `Insert error for ${bid.external_id}: ${(e2 as Error).message}`;
            errors.push(msg);
            console.error(`  ${msg}`);
          }
        }
      }
    }

    // accepted = passed guards AND upserted; rows that threw at insert are
    // 'failed', not accepted. Invariant: fetched = accepted + skipped + failed.
    acceptedCount = bids.length - failedCount;

    // Quality gate: only 'missing_agency' is gated (a format change that strips
    // agency fields must trip the gate instead of silently shrinking coverage).
    const missingAgency = skipReasons["missing_agency"] ?? 0;
    qualityGate =
      fetchedCount > 0 && (missingAgency / fetchedCount) * 100 > MISSING_AGENCY_MAX_PCT
        ? "fail"
        : "pass";
    if (qualityGate === "fail") {
      console.error(
        `  ⛔ ${source.name}: QUALITY GATE FAIL — ${missingAgency}/${fetchedCount} fetched rows skipped 'missing_agency' (>${MISSING_AGENCY_MAX_PCT}%) — source format may have changed`,
      );
    }
    const invariantHolds =
      fetchedCount === acceptedCount + skippedCount + failedCount;
    if (!invariantHolds) {
      console.error(
        `  ⚠️ ${source.name}: run-record invariant broken (fetched ${fetchedCount} != accepted ${acceptedCount} + skipped ${skippedCount} + failed ${failedCount})`,
      );
    }

    console.log(
      `  ${source.name}: ${newCount} new, ${acceptedCount - newCount} existing/dup, ${skippedCount} skipped, ${failedCount} failed`,
    );
  } catch (e) {
    // DEAD-COLLECTOR CLASSIFICATION (owner 09-23, item ③): this catch IS the run
    // record's error channel for a fetch that could not read its source. A
    // connector that reached nothing throws `SourceUnreachableError`
    // (src/jobs/fetch-failure.ts) — or any error — and lands here, so the run row
    // is written with `rows_fetched = 0, errors = 1, ran_zero = true`. Migration
    // 049 / `src/lib/collector-freshness.ts` read exactly that as DEAD, whereas a
    // source that ANSWERS with zero rows keeps `errors = 0` and stays EMPTY. The
    // throw is caught PER SOURCE: one dead collector never aborts the run.
    const msg = `Source error for ${source.name}: ${(e as Error).message}`;
    errors.push(msg);
    console.error(`  ${msg}`);
  }

  // Log to sync_logs + collector_run_log (PR-B: honest run provenance — ran_zero
  // distinguishes "ran and returned zero" from "never ran"; staleness tiers read
  // from this). A fetched>>new signature (the PA 11->0 collapse pattern) is
  // written to collector_collapse_log so it is alarmed, never silent.
  // Owner 09-13: the run record carries fetched/accepted/skipped/failed counts,
  // the skip_reasons map, and the quality gate verdict.
  try {
    await sql`
      INSERT INTO sync_logs (source, fetched, new, errors, created_at)
      VALUES (${source.name}, ${fetchedCount}, ${newCount}, ${errors.join("; ") || null}, NOW())
    `;
    await sql`
      INSERT INTO collector_run_log
        (source, ran_at, rows_fetched, rows_new, ran_zero, errors,
         fetched_count, accepted_count, skipped_count, failed_count,
         skip_reasons, quality_gate)
      VALUES (${source.name}, NOW(), ${fetchedCount}, ${newCount}, ${fetchedCount === 0}, ${errors.length},
              ${fetchedCount}, ${acceptedCount}, ${skippedCount}, ${failedCount},
              ${JSON.stringify(skipReasons)}::jsonb, ${qualityGate})
    `;
    if (fetchedCount > 0 && newCount === 0) {
      await sql`
        INSERT INTO collector_collapse_log (source, occurred_at, rows_fetched, rows_new, note)
        VALUES (${source.name}, NOW(), ${fetchedCount}, ${newCount},
          ${`sources fetched but no new rows persisted (visible-result collapse signature); inspect collector_collapse_alert`})
      `;
    }
  } catch (e) {
    console.error(`  Failed to log sync for ${source.name}:`, (e as Error).message);
  }

  // PER-PASS OUTCOME ACCOUNTING (nationwide correctness FIX ④, PR B2): name what
  // the numbers above MEAN, from exactly the fields just written to
  // `collector_run_log` (no new column, no migration). This is the readout that
  // stops the three zero-yield trucking passes from all looking like "ran fine,
  // found nothing": 484110 is `all_skipped` (the purchased-service gate refused
  // real notices), 484121 is `zero_empty` (SAM reports zero matches — honest),
  // 484122 is `suppressed_duplicate` (the notice is stored under `sam_gov`), and
  // an unreadable payload is `data_error` (never an honest zero). The
  // `duplicate_notice` count is reported for EVERY pass, so a trade pass that
  // lost its notices to the run-level guard is visible rather than misread.
  const outcomeReading = classifyPassOutcome({
    source: source.name,
    rows_fetched: fetchedCount,
    accepted_count: acceptedCount,
    skipped_count: skippedCount,
    failed_count: failedCount,
    rows_new: newCount,
    errors: errors.length,
    ran_zero: fetchedCount === 0,
    skip_reasons: skipReasons,
  });
  console.log(`  ${formatPassOutcomeLine(outcomeReading)}`);

  return {
    fetched: fetchedCount,
    new: newCount,
    accepted: acceptedCount,
    failed: failedCount,
    errors,
    newBids,
    skipped: skipReasons,
    qualityGate,
    outcome: outcomeReading.outcome,
  };
}

export async function runSync(): Promise<SyncResult> {
  const DATABASE_URL = process.env.DATABASE_URL;
  if (!DATABASE_URL) {
    throw new Error("DATABASE_URL is not set");
  }
  const sql = neon(DATABASE_URL);

  const allSources = activeSources([...SAM_GOV_SOURCES, ...STATE_KEYWORD_SOURCES, ...TAIL_SOURCES]);
  console.log(`   Paused: ${[...ROBOTS_PAUSED_SOURCES].join(", ")}`);
  console.log("🚀 Contrax Sync Runner");
  console.log(`   Started: ${new Date().toISOString()}`);
  console.log(`   Sources: ${allSources.map((s) => s.name).join(", ")}`);

  // Idempotent migration — once up front instead of once per source.
  await sql`ALTER TABLE bids ADD COLUMN IF NOT EXISTS naics_code TEXT`;
  // Provenance label for naics_code: 'authoritative' (source-supplied, e.g.
  // SAM.gov) vs 'inferred' (heuristic tag from title/description). Used by the
  // honest-enforcement path so any surfaced NAICS can be labeled as inferred.
  await sql`ALTER TABLE bids ADD COLUMN IF NOT EXISTS naics_code_source TEXT`;
  // Source-freshness for the AI Executive Brief (idempotent self-heal mirrors
  // db/migrations/015_ai_summary.sql). Synced by updated_at = NOW() in the
  // upsert paths above whenever a real change is detected.
  await sql`ALTER TABLE bids ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW()`;

  // Functional (non-unique) index backing the cross-source dedup guard in
  // insertBidsBatch / insertBid, whose WHERE NOT EXISTS filters on
  // lower(btrim(title)), lower(btrim(agency)). Non-unique on purpose: we do
  // NOT mass-delete the ~11k existing duplicate rows (provenance preserved),
  // but this index stops NEW inserts from duplicating an existing
  // solicitation and keeps the existence check fast.
  await sql`CREATE INDEX IF NOT EXISTS idx_bids_natural_key ON bids (lower(btrim(title)), lower(btrim(agency)))`;

  const startTime = Date.now();
  const results: Record<string, SyncSourceResult> = {};

  // BidNet cadence (bidnet-cadence.ts): each <st>_bidnet group at most once a
  // day, at most a dozen per sync; every other tail source runs every sync.
  const bidnetNames = TAIL_SOURCES.map((s) => s.name).filter(isBidnetSource);
  const bidnetThisRun = await planBidnetSources(sql, bidnetNames);
  // One page budget for all of BidNet this sync (owner alert 2026-11-17: HTTP 202 after ~105 pages).
  startBidnetPageBudget();
  // Owner 2026-12-14: a 403 stops a source for seven days, then one retry; a refused retry holds it
  // (~/jobs/refused-pause). Read once here. If the read fails we ask nobody new: the sync runs as before.
  let refusals = new Map<string, import("./refused-pause").Refusal>();
  let refusedSkip = new Set<string>();
  try {
    const { readRefusals, refusedNow } = await import("./refused-pause");
    refusals = await readRefusals(sql);
    refusedSkip = refusedNow(refusals, Date.now());
  } catch (e) {
    console.error("[refused-pause] history read failed (non-fatal):", (e as Error).message);
  }
  if (refusedSkip.size) console.log(`   Refused (403), not asked this sync: ${[...refusedSkip].join(", ")}`);
  const tailSources = activeSources(TAIL_SOURCES).filter((s) => !refusedSkip.has(s.name)).filter((s) => !isBidnetSource(s.name) || bidnetThisRun.has(s.name));
  console.log(
    `   BidNet this sync: ${bidnetThisRun.size} of ${bidnetNames.length} groups${bidnetThisRun.size ? ` (${[...bidnetThisRun].join(", ")})` : ""}`,
  );

  // NATIONWIDE CORRECTNESS FIX ⑤ (owner-locked scope, PR B1): ONE notice-identity
  // guard for the WHOLE run, shared by every SAM.gov-family source (the 11 trade
  // passes + Phase 1's national/regional and city passes, then Phase 2's 51
  // doors). SAM's notices are returned by many different queries, so without it
  // the same federal notice is stored once per matching source label — the
  // 4,059-group / 14,690-row legacy duplication measured in the before-matrix.
  // S2 CLAIM ORDER (owner-approved 2026-09-23): the 11 structured trade passes
  // are FIRST inside Phase 1 (see SAM_GOV_SOURCES), so the metadata-authoritative
  // pass claims a notice before the broader sam_gov/cities passes, and Phase 1
  // still finishes before Phase 2's doors.
  const noticeGuard = createNoticeIdentityGuard();

  // Phase 1 — heavy SAM.gov passes, serial (11 trade passes → national/regional
  // → city keyword → the two repaired source portals).
  for (const source of SAM_GOV_SOURCES) {
    results[source.name] = await syncSource(sql, source, noticeGuard);
    await sleep(INTER_SOURCE_DELAY_MS);
  }

  // Phase 2 — state-keyword sources in concurrent batches of 5 (each an
  // independent SAM.gov query with a different state filter). Tail sources
  // (NYS + city open-data portals, different APIs) interleave one at a time
  // between state batches so they progress without ever running two at once.
  let tailIndex = 0;
  // Owner 2026-10-23: after the first BidNet refusal (403/429) this sync, the
  // remaining BidNet groups are skipped (not run, so not logged: they stay the
  // most overdue for the next sync's daily turn).
  let bidnetRefused = false;
  const nextTailSource = (): SyncSource | null => {
    while (tailIndex < tailSources.length) {
      const s = tailSources[tailIndex++];
      if (bidnetRefused && isBidnetSource(s.name)) {
        console.log(`   ${s.name}: skipped this sync (BidNet refused an earlier group)`);
        continue;
      }
      return s;
    }
    return null;
  };
  const noteTailResult = (s: SyncSource, r: SyncSourceResult) => {
    if (isBidnetSource(s.name) && !bidnetRefused && isBidnetRefusal(r.errors)) {
      bidnetRefused = true;
      console.log(`   ⚠ BidNet refused ${s.name}; the rest of BidNet waits for its next daily turn.`);
    }
  };
  for (let i = 0; i < STATE_KEYWORD_SOURCES.length; i += PARALLEL_BATCH_SIZE) {
    const batch = STATE_KEYWORD_SOURCES.slice(i, i + PARALLEL_BATCH_SIZE);
    const jobs = batch.map((source) => syncSource(sql, source, noticeGuard));
    const tailSource = nextTailSource();
    if (tailSource) {
      jobs.push(syncSource(sql, tailSource, noticeGuard));
    }
    const batchResults = await Promise.all(jobs);
    batch.forEach((source, idx) => {
      results[source.name] = batchResults[idx];
    });
    if (tailSource) {
      // The tail source's job was appended after the batch jobs, so its
      // result sits at index batch.length — record it so its new bids count
      // toward totals, alerts and digests.
      results[tailSource.name] = batchResults[batch.length];
      noteTailResult(tailSource, batchResults[batch.length]);
    }
  }
  // Safety net for any tail sources left after the final state batch.
  for (let source = nextTailSource(); source; source = nextTailSource()) {
    results[source.name] = await syncSource(sql, source, noticeGuard);
    noteTailResult(source, results[source.name]);
    await sleep(INTER_SOURCE_DELAY_MS);
  }
  // One retry for a tail source that failed outright (owner 2026-11-03, source
  // dropoff: OregonBuys failed one sync and read 139 bids an hour later). BidNet
  // is never retried (its refusals are rate limits). The retry's run record is
  // the one health reads.
  for (const source of tailSources) {
    const r = results[source.name];
    if (!r || r.fetched > 0 || r.errors.length === 0 || isBidnetSource(source.name)) continue;
    await sleep(RETRY_DELAY_MS);
    console.log(`   ↻ ${source.name}: retrying once after "${r.errors[0].slice(0, 120)}"`);
    results[source.name] = await syncSource(sql, source, noticeGuard);
  }

  const totalFetched = Object.values(results).reduce((s, r) => s + r.fetched, 0);
  const totalNew = Object.values(results).reduce((s, r) => s + r.new, 0);
  const totalErrors = Object.values(results).reduce((s, r) => s + r.errors.length, 0);
  const allNewBids: NewBidSummary[] = Object.values(results).flatMap((r) => r.newBids);
  const duration = ((Date.now() - startTime) / 1000).toFixed(1);

  console.log(`\n✅ Sync complete in ${duration}s`);
  console.log(`   Total fetched: ${totalFetched}`);
  console.log(`   New bids: ${totalNew}`);
  console.log(`   Errors: ${totalErrors}`);
  // FIX ⑤ observability: how many rows the run-level notice-identity guard
  // removed (each one is also counted in its source's skip_reasons as
  // `duplicate_notice`, so the run record explains the number).
  const totalDuplicateNotices = Object.values(results).reduce(
    (s, r) => s + (r.skipped[DUPLICATE_NOTICE_REASON] ?? 0),
    0,
  );
  console.log(
    `   Duplicate federal notices suppressed (run-level identity guard): ${totalDuplicateNotices} across ${noticeGuard.acceptedCount} accepted notice identities`,
  );

  if (totalErrors > 0) {
    console.log("\n⚠️  Errors encountered:");
    for (const [source, r] of Object.entries(results)) {
      for (const err of r.errors) {
        console.log(`   [${source}] ${err}`);
      }
    }
  }

  // Surface quality-gate failures at the run level (owner 09-13).
  for (const [source, r] of Object.entries(results)) {
    if (r.qualityGate === "fail") {
      console.error(`   ⛔ [${source}] QUALITY GATE FAIL — latest collector_run_log row carries quality_gate='fail'`);
    }
  }
  // RUN-RECORD ACCOUNTING — the invariant QA reads as proof (nationwide PR-B
  // brief §4 item 3): every persisted `collector_run_log` row must satisfy
  // `fetched = accepted + skipped + failed`, so a reader can never be shown a run
  // that claims rows it cannot account for. It is checked per source inside
  // `syncSource` (and the counts written to the run row are those same numbers);
  // asserted here ONCE at the run level, because the health tiers below are
  // derived from exactly these counts. A source whose fetch threw contributes
  // 0/0/0/0 and one error, so the invariant still holds for it.
  const totalAccepted = Object.values(results).reduce((s, r) => s + r.accepted, 0);
  const totalSkipped = Object.values(results).reduce(
    (s, r) => s + Object.values(r.skipped).reduce((a, n) => a + n, 0),
    0,
  );
  const totalFailed = Object.values(results).reduce((s, r) => s + r.failed, 0);
  console.log(
    `   Accounting: fetched ${totalFetched} = accepted ${totalAccepted} + skipped ${totalSkipped} + failed ${totalFailed}`,
  );
  if (totalFetched !== totalAccepted + totalSkipped + totalFailed) {
    console.error(
      `   ⛔ run-record invariant broken (fetched ${totalFetched} != accepted ${totalAccepted} + skipped ${totalSkipped} + failed ${totalFailed})`,
    );
  }

  // PER-PASS OUTCOME TALLY (nationwide correctness FIX ④, PR B2) — the run-level
  // readout of what every pass actually did, derived from the SAME records that
  // were just written to `collector_run_log` (classifyPassOutcome; no extra
  // persistence, no migration). Two things are deliberately always spelled out:
  // the 11 trade passes (the owner-priority janitorial/trucking lane, whose three
  // zero-yield codes are the reason this exists) and every `data_error` pass
  // (an unreadable source must never scroll past as a clean zero).
  const outcomeReadings = Object.entries(results).map(([name, r]) =>
    classifyPassOutcome({
      source: name,
      rows_fetched: r.fetched,
      accepted_count: r.accepted,
      skipped_count: Object.values(r.skipped).reduce((a, n) => a + n, 0),
      failed_count: r.failed,
      rows_new: r.new,
      errors: r.errors.length,
      ran_zero: r.fetched === 0,
      skip_reasons: r.skipped,
    }),
  );
  const outcomeTally = tallyOutcomes(outcomeReadings);
  console.log(
    `\n📊 Pass outcomes: ${PASS_OUTCOMES.map((o) => `${o} ${outcomeTally[o]}`).join(", ")}`,
  );
  const tradePassNames = new Set(SAM_TRADE_FILTERS.map((f) => f.name));
  for (const reading of outcomeReadings) {
    if (tradePassNames.has(reading.source) || reading.outcome === "data_error") {
      console.log(`   ${formatPassOutcomeLine(reading)}`);
    }
  }

  // COLLECTOR HEALTH (FIX ②, owner-locked nationwide correctness fix 2026-09-23):
  // the run log must not present a dead collector as a fresh one. `nys_socrata`
  // spent 43 consecutive runs reported FRESH while both of its datasets answered
  // 404 and it fetched nothing. Same tier rule as the `collector_staleness` view
  // (migration 049) — one definition, ~/lib/collector-freshness — reported here per
  // SOURCE for the run that just finished, from the run record itself: a source
  // that threw (errors > 0, zero rows) is DEAD, an honest zero is EMPTY, and
  // neither is ever called fresh.
  const healthNow = new Date();
  const health = collectorHealthRows(
    Object.entries(results).map(([source, r]) => ({
      source,
      last_run_at: healthNow,
      rows_fetched: r.fetched,
      ran_zero: r.fetched === 0,
      errors: r.errors.length,
    })),
    healthNow,
  );
  const dead = health.filter((h) => h.tier === "DEAD");
  const failed = health.filter((h) => h.tier === "FAILED");
  const empty = health.filter((h) => h.tier === "EMPTY");
  console.log(
    `\n🩺 Collector health: ${health.length - dead.length - failed.length - empty.length} fresh, ` +
      `${empty.length} empty (ran clean, zero rows), ${failed.length} failed (partial), ${dead.length} dead`,
  );
  for (const h of [...dead, ...failed]) {
    console.error(`   ⛔ [${h.source}] ${h.tier} — ${h.reason}`);
  }
  for (const h of empty) {
    console.log(`   ⚪ [${h.source}] EMPTY — ${h.reason}`);
  }
  // Owner 2026-11-03: warn the owner the first time a source fails two syncs in
  // a row (~/jobs/source-alerts). Never fails the sync.
  {
    const { alertNewlyDeadSources } = await import("./source-alerts");
    const warned = await alertNewlyDeadSources(sql, dead.map((h) => h.source));
    if (warned.length) console.error(`   📧 Owner warned about: ${warned.map((d) => d.source).join(", ")}`);
  }

  // Owner 2026-12-14: tell the owner which sources a 403 paused in this sync, and which refused their retry.
  try {
    const { refusedThisRun, refusalState, refusalNotice, retryDay } = await import("./refused-pause");
    const now = Date.now();
    const items = Object.entries(results)
      .filter(([source, r]) => !isBidnetSource(source) && refusedThisRun(r.errors))
      .map(([source]) => {
        const before = refusals.get(source);
        const r = { first403: before?.first403 ?? now, last403: now };
        return { source, state: refusalState(r, now), retryOn: retryDay(r) };
      });
    const notice = refusalNotice(items);
    if (notice) {
      console.error(`🚧 ${notice.subject}`);
      const { OWNER_EMAIL, BID_SOURCE_ALERTS_ON } = await import("./source-alerts");
      if (BID_SOURCE_ALERTS_ON && process.env.RESEND_API_KEY) {
        const { Resend } = await import("resend");
        await new Resend(process.env.RESEND_API_KEY).emails.send({ from: "Contrax <hello@contrax.company>", to: OWNER_EMAIL, subject: notice.subject, text: notice.text });
      }
    }
  } catch (e) {
    console.error("[refused-pause] owner note failed (non-fatal):", (e as Error).message);
  }

  // ── D14 CORPUS-LABEL ALARM (post-PR-1 always-on; METRIC, LOG-ONLY) ─────────
  // PR-1 reversed the old fail-OPEN classification default (source-class.ts
  // conflict C7): an UNCLASSIFIED label now resolves to INTERNAL and can never
  // enter a jurisdiction / Small-Business class. The reversal shipped without an
  // alarm, so a future collector label could quietly become INTERNAL — the rows
  // would vanish from the SB pool and coverage counts with nobody notified. This
  // makes that visible on EVERY run: count the corpus rows grouped by
  // `bids.source`, resolve each label's class, and report every label that
  // resolves to INTERNAL with the row count it affects.
  //
  // HARD PROPERTIES: it is a READ ONLY census (one SELECT), it NEVER fails the
  // run, and it writes nothing — the run's ingest accounting and the per-run
  // `fetched = accepted + skipped + failed` invariant above are untouched. The
  // legacy/demo labels it is expected to name today (`md_dc`, `contrax-demo`,
  // `seed`) are honest INTERNAL rows, not a regression; a label the owner did
  // not expect is the signal.
  try {
    const corpusLabels = (await sql`
      SELECT source, count(*)::int AS rows
      FROM bids
      GROUP BY source
      ORDER BY 2 DESC
    `) as CorpusLabelCount[];
    const alarm = formatInternalCorpusAlarm(corpusLabels);
    if (internalCorpusLabels(corpusLabels).length > 0) console.error(alarm);
    else console.log(alarm);
  } catch (err) {
    // A metrics readout must never break a sync; report and continue.
    console.error(
      "   D14 corpus-label alarm could not be computed:",
      (err as Error).message,
    );
  }

  // ── AWARD-TYPE SEPARATION (PR-1 restructure, owner ruling d / policy R6+C6) ─
  // Chicago/SF/Austin Open Data ingest AWARDED CONTRACTS (their mapper sets
  // due_date = null), not open opportunities. The rows STAY in the corpus as
  // award/incumbent intelligence, but they are EXCLUDED from every OPPORTUNITY
  // surface: bid alerts, in-app notifications and this digest here, plus /map
  // and the dashboard feeds (AWARD_EXCLUSION_SQL in src/lib/source-class.ts).
  // The run's INGEST accounting (sync_logs / collector_run_log / totalNew) is
  // deliberately untouched — the rows are still fetched, stored and counted.
  const opportunityNewBids = allNewBids.filter((b) => !isAwardTypeSource(b.source));
  if (opportunityNewBids.length !== allNewBids.length) {
    console.log(
      `   Award-type rows held out of the alert/notify/digest surfaces: ${allNewBids.length - opportunityNewBids.length} of ${allNewBids.length} new`,
    );
  }

  // Generate durable in-app bid alerts for every matching profile.
  if (opportunityNewBids.length > 0) {
    try { console.log(`🔔 Created ${await generateBidAlerts(opportunityNewBids.map((b) => b.bid_id as number))} durable bid alert(s)`); }
    catch (err) { console.error("🔔 Failed to generate bid alerts:", (err as Error).message); }
  }

  // Notify matching profiles without allowing notification failures to break sync.
  if (opportunityNewBids.length > 0) {
    try {
      const profiles = await sql`SELECT user_id, industry, locations, service_categories, certifications FROM business_profiles WHERE user_id IS NOT NULL` as any[];
      const pending: Parameters<typeof createNotificationsBatch>[0][number][] = [];
      for (const bid of opportunityNewBids) {
        const text = `${bid.title} ${bid.agency} ${bid.location || ""}`.toLowerCase();
        for (const profile of profiles) {
          const locations = Array.isArray(profile.locations) ? profile.locations : [];
          const services = Array.isArray(profile.service_categories) ? profile.service_categories : [];
          const industry = String(profile.industry || "").toLowerCase();
          const certifications = typeof profile.certifications === "string"
            ? (() => {
                try { return JSON.parse(profile.certifications); } catch { return []; }
              })()
            : profile.certifications;
          const profileCertifications = Array.isArray(certifications)
            ? certifications.filter((cert: unknown): cert is string => typeof cert === "string" && cert.trim().length > 0)
            : [];
          const setAside = String(bid.set_aside || "").toLowerCase();
          const matches = setAside && profileCertifications.length > 0
            ? profileCertifications.some((cert) => setAside.includes(cert.toLowerCase()) || cert.toLowerCase().includes(setAside))
            : !industry || text.includes(industry) || services.some((s: unknown) => text.includes(String(s).toLowerCase())) || locations.some((l: unknown) => text.includes(String(l).toLowerCase()));
          if (matches) {
            pending.push({ userId: Number(profile.user_id), type: "new_bid_match", title: "New bid matches your profile", message: `"${bid.title}" from ${bid.agency} matches your business profile.`, bidId: bid.bid_id });
          }
        }
      }
      // One batched insert, not three queries per match (owner 2026-11-07: a 375-new-bid run timed out here).
      const notified = await createNotificationsBatch(pending);
      console.log(`🔔 Created ${notified} bid match notification(s) (${pending.length} matches)`);
    } catch (err) {
      console.error("🔔 Failed to create bid match notifications:", (err as Error).message);
    }
  }

  // ── Bid digest email ─────────────────────────────────────────────────────
  // Not sent from here any more: emailing after every 4-hourly sync was too
  // often (owner 2026-10-01). The digest goes out once each morning from
  // src/jobs/send-bid-digest.ts (.github/workflows/daily-emails.yml) and covers
  // every bid added since the previous digest.

  return {
    totalFetched,
    totalNew,
    totalErrors,
    duration,
    results,
    newBids: allNewBids,
  };
}

async function main() {
  try {
    await runSync();
    console.log("\n🏁 Runner finished successfully");
    process.exit(0);
  } catch (err) {
    console.error("\n💥 Runner crashed:", err);
    process.exit(1);
  }
}

// Only run the CLI entrypoint when this file is executed directly
// (e.g. `bun run src/jobs/runner.ts`). When imported — the legacy inline
// /api/sync-bids Vercel-cron handlers were removed (sync-bids cleanup), and
// nothing imports runner.ts today — import.meta.main is undefined in the
// server bundle, so main() must not run (it would trigger a full sync and
// call process.exit(), killing the importing process). Kept as a defensive
// guard.
if ((import.meta as ImportMeta & { main?: boolean }).main) {
  main();
}
