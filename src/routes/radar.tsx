import { noteNoticeOpen } from "~/lib/notice-open";
import { publicAgency, publicTitle, withoutBuyer } from "~/lib/public-bid";
import { BID_PREP_PRICE } from "~/lib/bid-prep";
import { isLearnRadarVisit } from "~/lib/learn-radar";
import { dueDayText } from "~/lib/deadline-label";
import { OpenToAllBids } from "~/components/OpenToAllBids";
import { passFacts, radarPassPitch, type PassFacts } from "~/lib/radar-pass-pitch";
import { createFileRoute } from "@tanstack/react-router";
import { sendVisitorsToList } from "~/lib/gov-retired";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createServerFn } from "@tanstack/react-start";
import { setAsideCardLabel, setAsideEvidence } from "~/lib/cert-matching";
import { isCountdownSuppressed } from "~/lib/deadline-label";
import { LOW_CONTENT_SQL } from "~/lib/low-content";
import { US_PLACES } from "~/lib/states";
import { BasicUpgradeBar } from "~/components/BasicUpgradeBar";
import { NAICS_NAMES } from "~/lib/naics-names";
import { trackEvent } from "~/lib/track";
import { AppInstallBanner } from "~/components/AppInstallBanner";
import { CheckoutTrust } from "~/components/CheckoutTrust";
import { trackingIds } from "~/lib/visitor";
import { markEmailGiven } from "~/lib/return-visitor";
import { getTrackingUser } from "~/lib/identity";
import { getCurrentUser, type AuthUser } from "~/lib/auth";
import { SaveToPipeline } from "~/components/SaveToPipeline";
import {
  BEST_MATCH_BADGE,
  FIRST_RUN_EYEBROW,
  FIRST_RUN_FREE_NOTE,
  FIRST_RUN_INPUTS,
  FIRST_RUN_SENTENCE,
  FUNNEL_UX_EVENTS,
  SAVE_OPPORTUNITY_LABEL,
  SAVE_TRACKING_PROMPT,
  buildRadarFirstRunHref,
  isFirstRunSearch,
} from "~/lib/funnel-ux";
import { SHOW_FREE_INCUMBENT, FREE_ANONYMOUS_RADAR_RESULTS, FREE_RADAR_PREVIEW_SCANS, RADAR_MATCH_CAP, FACEBOOK_ARRIVAL_SQL, anonymousPreviewLimit } from "~/lib/radar-config";
import type { FPDSIntel } from "~/lib/fpds";
import {
  loadRadarIntel,
  type MatchIntelResult,
  type MatchIntelState,
  type MatchIntelStatus,
} from "~/lib/radar-intel";
import {
  getRadarAnswers,
  getRadarSeen,
  getRadarGuidanceDone,
  freshRadarSeen,
  saveRadarSeen,
  saveRadarAnswers,
  saveRadarGuidanceDone,
  type RadarCertId,
} from "~/lib/radar-session";
import { matchPriorLoss, type PriorLossBadge, type PriorLossRow } from "~/lib/award-autopsy";
import { expandTrade, tradeProvenanceFor, isStrongTradeMatch, RELATED_TRADE_TERMS, isCourierFamilyNaics, tradeExpresslyCourier, type TradeExpansion, type TradeMatchProvenance } from "~/lib/trade-registry";
import { TRADE_SUGGESTIONS } from "~/lib/trade-suggestions";
import { STATE_NAMES } from "~/lib/contract-map";
import { dismissReturnPrompt, readReturnDismissedAt, recordRadarVisitDay, returnSignupHref, shouldShowReturnPrompt } from "~/lib/radar-return";
import { STARTER_FIRST_MONTH_PRICE } from "~/lib/starter-offer";
import { REPEAT_OFFER_FROM, REPEAT_SEARCH_KEY, recordRepeatSearch, repeatSearchOffer } from "~/lib/repeat-search";
import { wantsRadarMore } from "~/lib/radar-more";
import { broaderRadarTrade } from "~/lib/radar-fallback";
import {
  normalizeStateInput,
  resolveBidState,
  locationConflict,
  matchGeographyBucket,
  displayPlaceOfPerformance,
  STATE_CODE_TO_NAME,
} from "~/lib/location-state";
import {
  runRelatedScanQuery,
  logScanFailure,
} from "~/lib/radar-scan-query";
import {
  raceRadarScan,
  RADAR_SCAN_TIMEOUT_MS,
  RADAR_SCAN_TIMEOUT_ERROR,
  type RadarScanRace,
} from "~/lib/radar-scan-runner";
import { fetchStrictRadarRows, radarRowPasses } from "~/lib/radar-candidates";
import { BIDS_FIRST_TABS, getBidsFirst, type BidsFirstData, type BidsFirstTab } from "~/lib/bids-first";
import { zeroStateOptions, zeroPrivateOffer } from "~/lib/zero-results";
import { radarShareUrl } from "~/lib/radar-share";
import { closingSoonLast, roomToBidFirst } from "~/lib/radar-closing-soon";
import { ADDRESS_TIP, isKnownTrade, looksLikeAddress, notATradeLine } from "~/lib/trade-input";
import { splitTradeAndPlace } from "~/lib/trade-place";
import { redirectToCheckout } from "~/lib/checkout";
import { cleanBidTitle, displayTitle } from "~/lib/bid-title";
import { stateFromGeoHeaders, withTimeout } from "~/lib/radar-geo";
import { SiteHeader } from "~/components/SiteHeader";
import { HeadStartLock } from "~/components/HeadStartLock";
import { WinnerPriceLine } from "~/components/WinnerPriceLine";
import { headStartUntil } from "~/lib/head-start";
import { CoopCallout } from "~/components/CoopCallout";
import { agencyCardLabel, agencyDisplay } from "~/lib/bid-job-summary";

/**
 * /radar — "Contract Radar" interactive lead-generation experience.
 *
 * A visitor answers four onboarding questions (trade/NAICS, state, set-aside
 * certification, preferred contract size), "Contract Radar scans the market",
 * and then results are revealed ONE AT A TIME with a REAL match percentage.
 *
 * HONESTY (owner-directed): every number traces to the LIVE `bids` table and to
 * real app logic. Match percentages are computed by a deterministic scorer
 * (docstring below) over real bid fields + the visitor's inputs — nothing is
 * fabricated. Estimated values come from the bid's `estimated_value` column.
 * Incumbent data (previous winner + award price) comes from FPDS/USAspending via
 * `~/lib/fpds.getFPDSIntel`, and is gated behind the single SHOW_FREE_INCUMBENT
 * flag (default: teaser — see ~/lib/radar-config.ts). Deadline countdowns use the
 * real `due_date` — no manufactured urgency beyond the actual deadline.
 *
 * GATE: anonymous visitors complete the FULL scan and land on a RESULTS screen
 * where the first FREE_ANONYMOUS_RADAR_RESULTS (3) REAL matches are revealed
 * immediately. Only when REAL matches exceed that cap does an honest
 * locked-results card appear ("X more matching opportunities" — always the real
 * count, never a manufactured wall; a visitor with ≤3 matches sees them ALL with
 * no locked card and no "X more" line). Authenticated users of ANY tier keep
 * normal entitlement — they are never gated. The unlock CTA routes to the
 * EXISTING /signup for now (PR1; PR2 adds the server/session restore).
 * Consistent with the existing Professional paywalls: Basic is free forever
 * (1 saved bid); AI match scoring is on Professional, and proposal
 * drafting is on Bid Scout.
 */

export const RADAR_CERTS = ["sdvosb", "8a", "wosb", "hubzone", "sb"] as const;
export type RadarCert = (typeof RADAR_CERTS)[number];

/** One-tap trades above the trade field (owner 2026-10-05), same searches as the homepage. */
const QUICK_TRADES: { label: string; q: string }[] = [
  { label: "Janitorial", q: "janitorial" },
  { label: "Landscaping", q: "landscaping" },
  { label: "Construction", q: "construction" },
  { label: "HVAC", q: "HVAC" },
  { label: "Trucking", q: "trucking" },
  { label: "Welding", q: "welding" },
  { label: "Security guards", q: "security guard" },
  { label: "IT services", q: "IT services" },
];

const CERT_LABEL: Record<string, string> = {
  sdvosb: "SDVOSB",
  "8a": "8(a)",
  wosb: "WOSB",
  hubzone: "HUBZone",
  sb: "Small Business",
};

/**
 * Step-1 headline + intro. SDVOSB-first by default (the homepage's audience),
 * while the form still offers every certification. When the visitor arrives
 * from a deep link (the homepage search sends ?cert=&trade=&state=), the copy
 * picks up where the homepage left off and names what was pre-filled.
 * Pure (inputs are the already-validated URL params) so it is unit-tested.
 */
export function radarOpening({
  trade,
  stateCode,
  cert,
  fromAd = false,
  fromLearn = false,
}: {
  trade: string;
  stateCode: string;
  cert: string | null;
  /** Paid-ad visit (isPaidAdVisit): a broader headline than the SDVOSB one. */
  fromAd?: boolean;
  fromLearn?: boolean;
}): { headline: string; intro: string } {
  // No cert in the link → the scan runs with the broad Small Business default,
  // so the headline names no certification.
  const certLabel = cert ? `${CERT_LABEL[cert] ?? "set-aside"} ` : "";
  const stateName = stateCode ? STATE_NAMES[stateCode] ?? stateCode : "";
  // URL-supplied text: React escapes it; cap the length so a crafted link
  // cannot blow up the headline.
  const tradeText = trade.trim().slice(0, 60);
  if (tradeText || stateName) {
    const forTrade = tradeText ? ` for ${tradeText} work` : "";
    const inState = stateName ? ` in ${stateName}` : "";
    return {
      headline: `Your ${certLabel}matches${forTrade}${inState}`,
      intro: fromLearn ? "Your course selections are ready. Review the current matches, then save an opportunity with a free account. AI briefs and drafting are available with the relevant paid plans." :
        "We've filled in what you picked on the homepage. See your matches now. Your top match is free, with the previous winner and price when the records have them. Certification and contract size are optional; set them under Refine.",
    };
  }
  // Ad visitors (owner 2026-10-06): most aren't SDVOSBs, so lead with every
  // business; the veteran and other set-asides follow in the intro.
  if (fromAd) {
    return {
      headline: "Find government contracts your business can win.",
      intro:
        "Live federal, state and local bids matched to your trade, with a real match score and the previous winner and award price. Veteran-owned (SDVOSB), 8(a), WOSB and HUBZone set-asides included.",
    };
  }
  // Everyone else (owner 2026-10-19): most visitors aren't SDVOSBs either, so
  // the default leads with every business, like the ad headline.
  return {
    headline: "Find government contracts your business can win. Your top match is free.",
    intro:
      "Tell us your trade and state and we'll show your best open bids, with the previous winner and price when the records have them. Veteran-owned (SDVOSB), 8(a), WOSB and HUBZone set-asides included.",
  };
}

export const SIZE_OPTS = [
  { id: "under250k", label: "< $250K", hint: "under $250,000" },
  { id: "under1m", label: "< $1M", hint: "under $1 million" },
  { id: "under10m", label: "< $10M", hint: "under $10 million" },
  { id: "any", label: "Any size", hint: "no preference" },
] as const;

export type SizeId = (typeof SIZE_OPTS)[number]["id"];

/**
 * The defaults Radar scans with when the visitor has only given a trade and a
 * state (owner 2026-10-02: ask two questions, refine later). "sb" is the
 * broadest certification filter (SBA set-asides + unrestricted + state/local
 * postings without federal set-aside metadata); "any" puts no size limit on.
 */
export const DEFAULT_RADAR_CERT: RadarCert = "sb";
export const DEFAULT_RADAR_SIZE: SizeId = "any";

/**
 * R2: Contract Radar → signup CTA builder — carries the visitor's radar
 * criteria into /signup AND latches the post-signup return path.
 *
 * POST-SIGNUP LANDING (owner rework 2026-09-26, PR-A, item 1): the `next` return
 * path is now `/radar?first_run=1&trade=&cert=&state=&size=` — the SAME Radar
 * landing with the visitor's criteria pre-filled — so completing signup sends
 * the new account straight back to Radar and into their first real search. This
 * RETIRES the old `/dashboard?brief=1` "Run my first Executive Brief" return
 * path (intended: the brief gating changes are a later PR).
 *
 * The criteria ride as URL search params in the SAME `?source=radar&trade=&
 * cert=&state=&size=` shape /signup already parses (it runs a REAL server scan
 * for matches when no local radar session exists — never fabricated). The
 * `next` path is a same-site relative URL, so the existing safeNext() guard on
 * /signup's redirect accepts it (no open redirect).
 *
 * PR1 of the Radar Conversion Sprint (owner 2026-09-07) reuses this SAME href
 * for the anonymous locked-results card's "Unlock My N Matches →" CTA — a clean
 * hook point; PR2 adds server/session restore of the anonymous scan.
 */
export function radarSignupHref(answers: { trade: string; state: string; cert: RadarCertId | null; sizePref: SizeId | null }, opts?: { unlock?: boolean; cta?: boolean; free?: boolean }): string {
  // PR2 (owner 2026-09-07): the anonymous locked-results card passes
  // source=radar_results_unlock so /signup can attribute the unlock handoff
  // (signed cookie restore + signup_viewed_from_radar). Owner 09-09: the
  // ≤3-match results CTA passes source=radar_results_cta, which /signup
  // handles IDENTICALLY to radar_results_unlock (same restore + attribution).
  // Every other caller keeps source=radar — no behavior change there.
  const source = opts?.unlock ? "radar_results_unlock" : opts?.cta ? "radar_results_cta" : "radar";
  const p = new URLSearchParams({
    plan: "basic",
    source,
    next: buildRadarFirstRunHref({
      trade: (answers.trade || "").trim(),
      state: normalizeStateInput(answers.state),
      cert: answers.cert ?? "",
      size: answers.sizePref ?? "",
    }),
  });
  const trade = (answers.trade || "").trim();
  if (trade) p.set("trade", trade.slice(0, 120));
  const st = normalizeStateInput(answers.state);
  if (st) p.set("state", st);
  if (answers.cert) p.set("cert", answers.cert);
  if (answers.sizePref) p.set("size", answers.sizePref);
  // Owner 2026-10-19 (choice A): every anonymous Radar CTA goes to signup —
  // the account starts the 7-day trial and lands back on the matches. The
  // Oct 6 hand-off to /upgrade made signed-out visitors pick a paid plan
  // before they had an account (17 of 36 pricing views, 0 checkouts).
  return `/signup?${p.toString()}`;
}

/**
 * Deterministic match scorer — the single source of truth for the radar match %.
 * Computed over REAL bid fields + the visitor's inputs. Signals (total ≤ 100):
 *   NAICS/trade alignment  0–30   exact 6-digit NAICS === bid.naics_code → 30;
 *                                trade keyword in title/category → 22; else 8.
 *   Set-aside eligibility  0–20   the returned rows already satisfy the cert
 *                                filter, so a cert with a set-aside predicate is
 *                                credited 20; small-business/no-tag rows credit
 *                                20 only when the bid actually carries a
 *                                set_aside value.
 *   Geography              0–20   exact state match → 20; nationwide/unselected
 *                                → 12.
 *   Size fit               0–15   parsed estimated value fits preference → 15;
 *                                value unknown (not disclosed) → 15 (neutral);
 *                                clearly over the cap → 5.
 *   Closing-soon           0–15   due ≤30d → 15; ≤90d → 11; else 7.
 * Absent/incomplete signals are credited conservatively (a low unknown always
 * lowers the total); nothing is invented. Clamped to [0,100].
 *
 * TRADE EXPANSION (owner 2026-09-07): `isNaics` is derived ONLY from the
 * ORIGINAL trade input. The exact-NAICS 30pt branch stays on the ORIGINAL
 * input (never compares an expanded code). The 22pt keyword branch matches the
 * EXPANDED term set (trade-registry), so "trucking" scores 22 on a "freight
 * hauling" solicitation — honest because the expansion is curated procurement
 * language, and per-match provenance (match.trade_provenance) records WHICH
 * concept actually hit for the why-line (never claims the literal word
 * appeared).
 */
function computeMatch(
  bid: RadarBidRow,
  input: {
    trade: string;
    isNaics: boolean;
    expansion: TradeExpansion;
    state: string;
    cert: RadarCert;
    sizePref: SizeId;
  },
): { score: number; scoreLabel: "Strong Match" | "Good Match" | "Potential Match" } {
  const title = (bid.title || "").toLowerCase();
  const category = (bid.category || "").toLowerCase();

  // NAICS / trade alignment
  let naics = 8;
  if (input.isNaics && bid.naics_code && bid.naics_code.trim() === input.trade) naics = 30;
  // A NAICS search's phrase hits (naicsCodeExpansion) score as a keyword match; plain NAICS expansions carry no terms.
  else if (input.expansion.terms.some((t) => t.length >= 2 && (title.includes(t) || category.includes(t)))) naics = 22;

  // Set-aside eligibility
  const hasSetAside = !!bid.set_aside && String(bid.set_aside).trim().length > 0;
  let elig = 0;
  if (input.cert === "sb") elig = hasSetAside ? 20 : 0;
  else if (input.cert in { "8a": 1, sdvosb: 1, wosb: 1, hubzone: 1 }) elig = 20;

  // Geography (owner 09-13 breadth): resolve the bid's state from the
  // performance location, then the buyer/agency field when the location has no
  // state mention, then treat as nationwide/unknown. Contradictory-location
  // rows (a different state's place signal in the title/description) are
  // excluded earlier at scan time; the scorer never geocredits a conflict.
  let geo = 12;
  if (input.state) {
    // A NATIONAL-SCOPE location never earns the state-local geography credit
    // (owner 09-14): "United States"-located rows are eligible nationwide, not
    // local to the buyer's state. Routed through matchGeographyBucket — the ONE
    // geography decision — so the score can never disagree with the bucket the
    // card lands in; that also carries the narrow owner-ratified
    // agency-jurisdiction rule (Ohio Phase 3: the OH-ARNG rows bucket LOCAL for
    // Ohio even though their location is the "United States" placeholder).
    geo = matchGeographyBucket(input.state, bid.location, bid.agency) === "local" ? 20 : 12;
  }

  // Size fit
  let size = 15;
  const ev = parseValue(bid.estimated_value);
  if (ev != null && input.sizePref !== "any") {
    const cap = input.sizePref === "under250k" ? 250000 : input.sizePref === "under1m" ? 1_000_000 : 10_000_000;
    size = ev <= cap ? 15 : 5;
  }

  // Closing-soon
  let fresh = 7;
  const days = daysRemaining(bid.due_date);
  if (days != null) fresh = days <= 30 ? 15 : days <= 90 ? 11 : 7;

  const score = Math.max(0, Math.min(100, naics + elig + geo + size + fresh));
  const scoreLabel = score >= 80 ? "Strong Match" : score >= 65 ? "Good Match" : "Potential Match";
  return { score, scoreLabel };
}


/** Parse "$185,000", "185000", "1.2M", "800K" … → number or null. */
function parseValue(v: string | null | undefined): number | null {
  if (!v) return null;
  const s = String(v).trim().toUpperCase();
  if (!s) return null;
  let mult = 1;
  if (s.endsWith("M")) { mult = 1_000_000; }
  else if (s.endsWith("K")) { mult = 1_000; }
  const digits = s.replace(/[^0-9.]/g, "");
  if (!digits) return null;
  const n = parseFloat(digits);
  if (Number.isNaN(n)) return null;
  return Math.round(n * mult);
}

function daysRemaining(due: string | null): number | null {
  if (!due) return null;
  const d = new Date(due);
  if (Number.isNaN(d.getTime())) return null;
  return Math.max(0, Math.ceil((d.getTime() - Date.now()) / 86_400_000));
}

/**
 * `days_remaining` for the PAYLOAD, or null when the row's source is
 * zone-unverified. The card hides its "N days left" chip on null, so the
 * suppression is the same one the rest of the app applies — and `due_date`
 * still ships, so the card shows the raw published date.
 *
 * Deliberately NOT wired into `computeMatch`: the closing-soon SCORE (15/11/7
 * points at radar.tsx's `fresh`) keeps using the real value. Suppress the
 * label, never the score.
 */
function suppressedDays(bid: { due_date: string | null; source: string | null }): number | null {
  return isCountdownSuppressed(bid.source) ? null : daysRemaining(bid.due_date);
}

const money = (n: number): string =>
  n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}K` : `$${n}`;

// ── Server: run the actual scan over the live `bids` table ──────────────────
type RadarBidRow = {
  id: number; title: string; agency: string | null; description: string | null;
  location: string | null; category: string | null; due_date: string | null;
  estimated_value: string | null; naics_code: string | null;
  source_url: string | null; set_aside: string | null;
  /**
   * RAW provenance label (`bids.source`, already selected by
   * `~/lib/radar-scan-query`). Read ONLY by the countdown policy — never by
   * `computeMatch`, whose closing-soon SCORE is deliberately untouched: the
   * rule suppresses the misleading label, not the ranking.
   */
  source: string | null;
};

export type RadarMatch = {
  id: number; title: string; agency: string | null; category: string | null;
  location: string | null; set_aside: string | null;
  /** PR-C.0: honest card label — real set-aside text, or the exact
   *  "Set-aside not specified — verify solicitation" string for NULL. */
  set_aside_label: string | null;
  naics_code: string | null;
  source_url: string | null;
  /**
   * Raw `bids.source` provenance, carried through the payload so a CONSUMER of
   * the scan can apply the same raw-date policy the card applies
   * (`/api/saved-radar-matches` -> SavedRadarMatches' "Due ..." line, owner
   * ruling 2026-10-08). Read ONLY by that render gate: `computeMatch` never
   * sees it, so the closing-soon SCORE is untouched.
   */
  source: string | null;
  estimated_value: string | null;
  estimated_value_num: number | null;
  due_date: string | null; days_remaining: number | null;
  score: number; score_label: "Strong Match" | "Good Match" | "Potential Match";
  reasons: string[]; qualifications: string[]; requirements: string[];
  next_action: string;
  /** Per-match provenance (owner 2026-09-07): WHICH expanded concept + NAICS
   *  actually caused the trade match — never claims the literal word matched
   *  when a curated synonym did. Null on NAICS-input matches (the code itself
   *  is the provenance) and when no trade signal fired. */
  trade_provenance: TradeMatchProvenance | null;
  incumbent: FPDSIntel | null;
  /** Contrax Learning ⚡ memory (PAID-ONLY, Professional+ — never Basic/Starter). */
  learned: PriorLossBadge | null;
  /** Paid head start (src/lib/head-start.ts): set when this viewer is not paid
   *  and the bid is in its head start (HEAD_START_HOURS), in which case source_url is null. */
  head_start_until?: string | null;
};

/**
 * The visitor's approximate US state from Vercel's IP geolocation headers, or
 * "" (owner 2026-10-03). Used only to default a Radar link that has no state.
 */
export const getVisitorStateHint = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const { getRequest } = await import("@tanstack/react-start/server");
    const h = getRequest().headers;
    return stateFromGeoHeaders(h.get("x-vercel-ip-country"), h.get("x-vercel-ip-country-region"));
  } catch {
    return "";
  }
});

/**
 * On a search that found nothing: the trades that do have open bids in the visitor's state, each
 * with its real count (the same counts as the Bids-first panel). One tap runs that search. Shows
 * nothing while loading, when the state has none, or for the trade just searched.
 */
function ZeroOpenInState({ state, searched, onPick }: { state: string; searched: string; onPick: (trade: string) => void }) {
  const [data, setData] = useState<BidsFirstData | null>(null);
  useEffect(() => {
    let stop = false;
    getBidsFirst({ data: { state } }).then((d) => { if (!stop) setData(d); }).catch(() => {});
    return () => { stop = true; };
  }, [state]);
  const open = zeroStateOptions(data, searched);
  if (!open.length) return null;
  return (
    <div className="mt-6 rounded-2xl border border-slate-700 bg-slate-900/60 p-4 text-left">
      <p className="text-sm font-bold text-white">Open in {STATE_NAMES[state] ?? state} right now</p>
      <div className="mt-3 grid gap-2">
        {open.map((o) => (
          <button
            key={o.trade}
            type="button"
            onClick={() => onPick(o.trade)}
            className="flex items-center justify-between rounded-xl border border-slate-600 bg-slate-800 px-4 py-3 text-sm font-semibold text-white transition-all hover:border-amber-400 hover:bg-slate-700"
          >
            <span>{o.label}</span>
            <span className="text-amber-400">{o.count} open →</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// Bids first (owner 2026-11-07): the panel's data lives in ~/lib/bids-first,
// shared with the Contrax app's "Bids near me" and the pricing page's email sample.
/** True when the visit came from a paid ad click (Google Ads ids or a paid utm_medium). PURE. */
/** "23" or "100+" (the scan caps how many rows it reads). PURE. */
export function passOfferCount(total: number): string {
  return total >= 100 ? "100+" : String(total);
}

export function isPaidAdVisit(search: Record<string, unknown> | null | undefined): boolean {
  if (!search) return false;
  if (["gclid", "gbraid", "wbraid"].some((k) => String(search[k] ?? "").trim())) return true;
  return ["cpc", "ppc", "paid", "paidsearch", "paid_search"].includes(String(search.utm_medium ?? "").trim().toLowerCase());
}

export const runRadarScan = createServerFn({ method: "POST" })
  .validator((d: unknown) => {
    const v = (d as any) ?? {};
    const cert = String(v.cert ?? "sb");
    const sizePref = String(v.sizePref ?? "any");
    // Owner 2026-11-21: "Jacksonville concrete" found nothing. A place typed with the trade
    // comes off here too, so every form that calls this search gets the same answer.
    const typed = splitTradeAndPlace(String(v.trade ?? ""), String(v.state ?? ""));
    return {
      trade: typed.trade,
      state: typed.state,
      cert: (RADAR_CERTS as readonly string[]).includes(cert) ? cert : "sb",
      sizePref: (SIZE_OPTS as readonly { id: string }[]).some((s) => s.id === sizePref) ? sizePref : "any",
      unlock: v.unlock === true,
    };
  })
  .handler(async ({ data }) => {
    const { trade, state, cert, sizePref } = data;
    const certId = cert as RadarCert;
    // PR2 (owner 2026-09-07): read the request's visitor cookie so an anonymous
    // gated scan can mint a SIGNED first-party handoff cookie after the scan.
    // getRequest() runs inside this createServerFn handler — the build-safe
    // server scope per the tanstack-start-server-imports skill.
    let scanVisitorId = "";
    try {
      const { getRequest } = await import("@tanstack/react-start/server");
      // Same validated read the anonymous free-score gate uses (shared helper —
      // no second cookie parser). A missing/empty/malformed value is simply ""
      // → that dimension is dropped (fail-open), never a denial.
      const { visitorIdFromCookieHeader } = await import("~/lib/free-score-limit.server");
      scanVisitorId = visitorIdFromCookieHeader(getRequest().headers.get("cookie"));
    } catch {
      scanVisitorId = ""; // fail-open: no visitor id, no handoff cookie
    }

    // One preview per network, persisted across reloads/cookie resets and instances.
    // Existing subscribed customers and explicitly granted internal access bypass it.
    const { getRequest } = await import("@tanstack/react-start/server");
    const { sql: accessSql } = await import("~/db");
    const { getCurrentUser: accessUser } = await import("~/lib/auth");
    const scanner = await accessUser();
    let subscribed = !!scanner?.is_admin;
    if (scanner && !subscribed) {
      const db = accessSql();
      const rows = await db`
        SELECT plan_tier, subscription_status, access_expires_at, full_access
        FROM users WHERE id = ${scanner.id}
      `;
      const account = rows[0];
      const grantValid = account?.access_expires_at &&
        new Date(account.access_expires_at).getTime() > Date.now();
      subscribed = !!(
        (account?.plan_tier === "demo") ||
        (grantValid && account?.full_access) ||
        (!account?.access_expires_at &&
          ["starter", "professional", "agency"].includes(account?.plan_tier) &&
          ["active", "trialing"].includes(account?.subscription_status))
      );
      if (!subscribed) {
        const { neonBidScoutStore } = await import("~/lib/plan-gates.server");
        subscribed = await neonBidScoutStore.hasActiveSubscription(scanner.id);
      }
      // Owner 2026-10-12: an account inside its 7-day trial searches without the
      // Basic limit (loading the status also starts a never-trialed account's
      // first trial).
      if (!subscribed) {
        const { loadUserTrialStatus } = await import("~/lib/trial");
        subscribed = (await loadUserTrialStatus(scanner.id)).active;
      }
    }
    // Authenticate before selecting a budget: Basic is counted by account,
    // anonymous by browser + network; paid entitlement bypasses both.
    const { getClientIp } = await import("~/lib/request-ip");
    const { radarSearchBudget, evaluateRadarSearchGate, neonRadarSearchStore, claimRadarSearchBudget } =
      await import("~/lib/radar-free-search-limit.server");
    const budget = radarSearchBudget(getClientIp(getRequest()) ?? null, scanVisitorId || null, scanner?.id ?? null);
    const blockedResult = () => ({
      paidRequired: true,
      signupRequired: !scanner,
      matches: [],
      certLabel: CERT_LABEL[certId],
      sections: { local: [], nationwide: [], related: [] },
      intelTicket: null,
      freeSearchLimit: budget.limit,
    });
    // Email unlock (owner 2026-10-23): an anonymous visitor who left an email on
    // the results screen re-runs THAT scan (its signed handoff cookie names the
    // same visitor and criteria) and sees every match. It is the same search,
    // so it neither needs nor uses another free search.
    let emailUnlocked = false;
    if (!subscribed && !scanner && data.unlock && scanVisitorId) {
      try {
        const { getCookie } = await import("@tanstack/react-start/server");
        const h = await import("~/lib/radar-handoff.server");
        emailUnlocked =
          h.verifyRadarUnlock(getCookie(h.RADAR_UNLOCK_COOKIE), scanVisitorId) &&
          h.handoffMatchesScan(h.verifyRadarHandoff(getCookie(h.RADAR_HANDOFF_COOKIE)), { visitorId: scanVisitorId, trade, state, cert: certId, sizePref });
      } catch {
        emailUnlocked = false;
      }
    }
    if (!subscribed && !emailUnlocked) {
      const gate = await evaluateRadarSearchGate(budget.keys, neonRadarSearchStore, budget.limit);
      if (!gate.allowed) return blockedResult();
    }
    // Owner 2026-11-18: a visitor who came in from Facebook in the last day sees
    // 10 bids before the locked card (see radar-config). Fail-open to the usual 3.
    let previewLimit = FREE_ANONYMOUS_RADAR_RESULTS;
    if (!subscribed && scanVisitorId) {
      try {
        const { sql: fbSql } = await import("~/db");
        const q = fbSql();
        const fb = (await q`SELECT 1 FROM page_views WHERE visitor_id = ${scanVisitorId} AND created_at > NOW() - INTERVAL '1 day' AND ${q.unsafe(FACEBOOK_ARRIVAL_SQL)} LIMIT 1`) as unknown[];
        previewLimit = anonymousPreviewLimit(fb.length > 0);
      } catch {
        previewLimit = FREE_ANONYMOUS_RADAR_RESULTS;
      }
    }

    const isNaics = /^\d{6}$/.test(trade);
    // Trade-query normalization (owner 2026-09-06/07): expand AFTER the isNaics
    // gate — isNaics is derived ONLY from the ORIGINAL trade; expansion drives
    // ONLY the non-NAICS keyword branch. The original is preserved verbatim
    // everywhere it displays/stores.
    const expansion = expandTrade(trade);
    // Contrax Learning ⚡ memory (PAID-ONLY, Professional+): the logged-in user's
    // own autopsied losses, loaded ONCE per scan. Anonymous visitors and Basic
    // users get NO memory — Basic never sees it (the accumulating reason not
    // to cancel). Failure → null → no banner, radar unaffected.
    let priorLossIndex: PriorLossRow[] | null = null;
    try {
      const { getCurrentUser } = await import("~/lib/auth");
      const { effectiveAutopsyTier, LEARNING_TIERS, getPriorLossIndex } = await import("~/lib/award-autopsy");
      const user = await getCurrentUser();
      if (user) {
        const tier = await effectiveAutopsyTier(user.id, user);
        if (LEARNING_TIERS.has(tier)) priorLossIndex = await getPriorLossIndex(user.email);
      }
    } catch (e) {
      console.error("[radar] learning memory load failed (no banner):", e);
      priorLossIndex = null;
    }
    // Coerce the validated-but-stringly-typed size preference back to the SizeId
    // union. The validator already guaranteed it is one of the known ids.
    const sizeId = sizePref as SizeId;
    const { sql } = await import("~/db");
    let rows: any[] = [];
    let relatedRows: any[] = [];
    // The expansion the strict query used (a NAICS code's curated phrases, owner 2026-11-07).
    let matchExpansion: TradeExpansion = expansion;
    try {
      // Strict query + state pass + R5 dedupe: shared with the share-card page
      // (~/lib/radar-candidates) so a shared count equals these results.
      // Throws RadarScanError on failure (owner v6 — never a misleading 0).
      const strict = await fetchStrictRadarRows(sql, { trade, state, certId });
      rows = strict.rows;
      matchExpansion = strict.expansion;
      // RELATED opportunities (owner v6.1): adjacent-work terms, pulled only
      // when a state is requested. Same open/low-content guards, but NO cert
      // and NO strict trade filter — deliberately: the DoD related rows
      // (134726 Norfolk remediation, 134575/134583 Alexandria epoxy) are
      // set_aside NULL and must still surface HERE, in the explicitly labeled
      // "Related opportunities" section, never as default matches. The section
      // label discloses the absent cert filter. State resolution + contradiction
      // exclusion happen in JS below (identical logic to the strict path).
      if (state) {
        relatedRows = await runRelatedScanQuery(
          sql,
          RELATED_TRADE_TERMS[trade.toLowerCase()] ?? [],
          LOW_CONTENT_SQL,
        );
      }
    } catch (e) {
      // Owner v6: NEVER swallow a query failure into a successful empty
      // result. Log with context (incl. the query name) and rethrow so the
      // client receives a NON-TRIVIAL error response and renders the existing
      // error state + retry (never "0 matches").
      logScanFailure(e, { trade, state, cert: certId, sizePref: sizeId });
      throw e;
    }

    const scored = rows
      // Cert decision first, then contradictory-location exclusion and state
      // relevance (D16 order, owner 09-13/09-23) — ~/lib/radar-candidates.
      .filter((r) => radarRowPasses(r, certId, state))
      .map((r) => {
        const bid: RadarBidRow = {
          id: Number(r.id), title: String(r.title ?? ""), agency: r.agency ? String(r.agency) : null,
          description: r.description ? String(r.description) : null, location: r.location ? String(r.location) : null,
          category: r.category ? String(r.category) : null, due_date: r.due_date ? String(r.due_date) : null,
          estimated_value: r.estimated_value ? String(r.estimated_value) : null, naics_code: r.naics_code ? String(r.naics_code) : null,
          source_url: r.source_url ? String(r.source_url) : null, set_aside: r.set_aside ? String(r.set_aside) : null,
          source: r.source ? String(r.source) : null,
        };
        const { score, scoreLabel } = computeMatch(bid, {
          trade, isNaics, expansion: matchExpansion, state, cert: certId, sizePref: sizeId,
        });
        const bidText = `${bid.title || ""} ${bid.category || ""} ${bid.description || ""}`;
        const tradeProvenance = tradeProvenanceFor(bidText, matchExpansion, bid.naics_code);
        return { bid, score, scoreLabel, tradeProvenance, strong: isStrongTradeMatch(bid.title, bid.category, bid.description, bid.naics_code, matchExpansion) };
      })
      .sort((a, b) => b.score - a.score);
    // FIX 1 (owner 09-14): only TITLE/NAICS-corroborated rows are DEFAULT
    // matches. Description/category-only keyword hits (junk category stamps
    // like "Construction" on a food bid, stray "security" wording) are WEAK —
    // excluded from the default result set and handled under Related
    // opportunities below (state-local rows only). NAICS-input queries are
    // exact-code matches and are strong by construction.
    // Owner 2026-11-02: bids closing within 2 days go after the ones there is
    // still time to win (~/lib/radar-closing-soon).
    const strongAll = scored.filter((m) => m.strong);
    // The real count before the list cap (owner 2026-11-08: a Florida
    // construction search read "25 found" while 100+ were open; the cap limits
    // the cards returned, never the number reported).
    const strongTotal = strongAll.length;
    const strongLocalTotal = state
      ? strongAll.filter((m) => matchGeographyBucket(state, m.bid.location, m.bid.agency) === "local").length
      : strongTotal;
    const ranked = closingSoonLast(scored.filter((m) => m.strong), (m) => m.bid.due_date).slice(0, RADAR_MATCH_CAP);
    const weakRowCandidates = scored.filter((m) => !m.strong);

    // OWNER 09-16 (Radar scan-latency fix, order #1): this handler performs NO
    // FPDS/USAspending work. Incumbent intel is loaded LAZILY, per displayed
    // opportunity, by getRadarMatchIntel below — the scan now returns on the
    // base path (~0.2 s measured) instead of 7.6–15.8 s (up to 5 sequential,
    // rate-limited upstream lookups used to run right here).
    const matches: RadarMatch[] = [];
    for (let i = 0; i < ranked.length; i++) {
      const { bid, score, scoreLabel, tradeProvenance } = ranked[i];
      const match: RadarMatch = {
        id: bid.id, title: bid.title, agency: bid.agency, category: bid.category,
        location: bid.location, set_aside: bid.set_aside,
        set_aside_label: setAsideCardLabel(bid.set_aside),
        naics_code: bid.naics_code,
        source_url: bid.source_url, estimated_value: bid.estimated_value,
        source: bid.source,
        estimated_value_num: parseValue(bid.estimated_value),
        due_date: bid.due_date, days_remaining: suppressedDays(bid),
        score, score_label: scoreLabel,
        trade_provenance: tradeProvenance,
        reasons: buildReasons(bid, { trade, isNaics, expansion: matchExpansion, state, cert: certId, sizePref: sizeId, score, scoreLabel, tradeProvenance }),
        qualifications: buildQualifications(bid, { trade, isNaics, state, cert: certId }),
        requirements: buildRequirements(bid),
        next_action: buildNextAction(bid),
        incumbent: null,
        learned: matchPriorLoss(priorLossIndex, bid.agency, bid.naics_code),
      };
      // No enrichment here (owner 09-16): the card's incumbent field stays
      // null in the scan payload and is filled in lazily on the results screen.
      matches.push(match);
    }

    // ORDERING (owner 09-16): the incumbent-rich "FREE-FIRST-3 BIAS" (P1) re-order
    // existed only because the scan held incumbent data for every candidate. With
    // enrichment moved out of the synchronous path that data does not exist at
    // scan time, so the free preview falls back to the deterministic SCORE order
    // (the pre-#231 order). Matching, scoring, bucketing and the free-preview CAP
    // are unchanged; only the now-impossible intel-based re-ordering is gone.
    //
    // GATING (owner rule, UNCHANGED): incumbent intel is Professional+ EXCEPT the
    // free ≤3 radar matches — the scan used to strip it for every match past the
    // free 3 so the paywalled award price could never reach the client. The scan
    // now ships no intel at all, so that boundary moves to the lazy endpoint,
    // which must be able to PROVE entitlement: mint a signed ticket naming exactly
    // the ids that were entitled before (the first FREE_ANONYMOUS_RADAR_RESULTS
    // matches). Fail-open for the scan, fail-CLOSED for the data: no ticket ⇒ the
    // cards render "unavailable", never data.
    let intelTicket: string | null = null;
    try {
      if (SHOW_FREE_INCUMBENT && matches.length > 0) {
        const { signRadarIntelTicket } = await import("~/lib/radar-handoff.server");
        intelTicket = signRadarIntelTicket(
          matches.slice(0, FREE_ANONYMOUS_RADAR_RESULTS).map((m) => m.id),
        );
      }
    } catch (err) {
      // Constant string only — never the secret, never the payload.
      if (err instanceof Error && err.message.includes("RADAR_HANDOFF_SECRET is required")) {
        console.error("[radar] incumbent intel unavailable: missing server configuration (RADAR_HANDOFF_SECRET)");
      }
      intelTicket = null;
    }

    // PR2 signed handoff (owner 2026-09-07): when REAL matches exceed the free
    // cap AND the scanner is anonymous AND a visitor id is present, mint the
    // HMAC-signed first-party handoff cookie (criteria + locked match ids,
    // NO PII/email) so /signup can restore this exact scan after account
    // creation. Authenticated users never get it (normal entitlement, no
    // gating); <=3-match scans never mint it (nothing locked, nothing to
    // restore). Matching/ranking/eligibility are untouched — this only signs
    // the ALREADY-COMPUTED result. Fail-open: never break the scan.
    try {
      if (scanVisitorId && matches.length > previewLimit) {
        const { getCurrentUser: scanUser } = await import("~/lib/auth");
        if (!(await scanUser())) {
          const { signRadarHandoff, RADAR_HANDOFF_COOKIE, RADAR_HANDOFF_MAX_AGE_S } = await import("~/lib/radar-handoff.server");
          const lockedIds = matches.slice(previewLimit).map((m) => m.id);
          const { setCookie } = await import("@tanstack/react-start/server");
          // Fail-closed: getRadarHandoffSecret THROWS when RADAR_HANDOFF_SECRET
          // is not configured — never mint an unsigned/forgable cookie. The
          // outer try/catch keeps this from breaking the scan.
          setCookie(RADAR_HANDOFF_COOKIE, signRadarHandoff({
            v: scanVisitorId,
            t: trade.slice(0, 120),
            c: certId,
            s: state.slice(0, 2),
            z: (sizePref as string).slice(0, 24),
            m: lockedIds,
            k: Date.now(),
          }), { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: RADAR_HANDOFF_MAX_AGE_S });
        }
      }
    } catch (err) {
      // Fail-open (the mint must never break the scan) — but LOUD on the config
      // failure so a missing Vercel env var can't silently disable the handoff
      // (owner 09-07). Constant string only: never the secret value, never the
      // payload/cookie, never the visitor id, never err.stack.
      if (err instanceof Error && err.message.includes("RADAR_HANDOFF_SECRET is required")) {
        console.error("[radar-handoff] mint unavailable: missing server configuration (RADAR_HANDOFF_SECRET)");
      }
    }
    // THREE-WAY BUCKETING (owner v6.1): partition the ranked STRICT matches
    // into LOCAL (resolved geography == the requested state) vs NATIONWIDE
    // (no resolvable geography — national set-aside rows kept for every state
    // by design, per-card "Open nationwide" label; a different state's rows are
    // already excluded by geoRelevant above). RELATED is a separate bucket
    // built from the adjacent-work query; its rows NEVER join `matches` — an
    // adjacent item is never a default janitorial/trucking match.
    const local: RadarMatch[] = [];
    const nationwide: RadarMatch[] = [];
    for (const m of matches) {
      // OWNER 09-14 (FIX 2): a NATIONAL-SCOPE contract ("United States", "RC",
      // "Multiple locations"…) is NEVER a local match — even when the buyer/
      // agency field names a state. matchGeographyBucket is the single source
      // of truth (also exercised by the regression tests).
      if (matchGeographyBucket(state, m.location, m.agency) === "local") local.push(m);
      else nationwide.push(m);
    }
    // Related rows are state-local adjacent work with related provenance (no
    // strict trade term — the low score honestly reflects that), no incumbent
    // intel (paid feature; the section is informational and explicitly labeled).
    const related: RadarMatch[] = [];
    for (const r of relatedRows) {
      const bid: RadarBidRow = {
        id: Number(r.id), title: String(r.title ?? ""), agency: r.agency ? String(r.agency) : null,
        description: r.description ? String(r.description) : null, location: r.location ? String(r.location) : null,
        category: r.category ? String(r.category) : null, due_date: r.due_date ? String(r.due_date) : null,
        estimated_value: r.estimated_value ? String(r.estimated_value) : null, naics_code: r.naics_code ? String(r.naics_code) : null,
        source_url: r.source_url ? String(r.source_url) : null, set_aside: r.set_aside ? String(r.set_aside) : null,
        source: r.source ? String(r.source) : null,
      };
      const resolved = resolveBidState(bid.location, bid.agency);
      if (resolved !== state) continue; // related rows surface only for the requested state
      if (locationConflict(bid.title, bid.description, resolved)) continue;
      if (matches.some((m) => m.id === bid.id)) continue; // never duplicate a strict match
      const { score, scoreLabel } = computeMatch(bid, {
        trade, isNaics, expansion, state, cert: certId, sizePref: sizeId,
      });
      related.push({
        id: bid.id, title: bid.title, agency: bid.agency, category: bid.category,
        location: bid.location, set_aside: bid.set_aside,
        set_aside_label: setAsideCardLabel(bid.set_aside),
        naics_code: bid.naics_code,
        source_url: bid.source_url, estimated_value: bid.estimated_value,
        source: bid.source,
        estimated_value_num: parseValue(bid.estimated_value),
        due_date: bid.due_date, days_remaining: suppressedDays(bid),
        score, score_label: scoreLabel,
        trade_provenance: null,
        reasons: [
          `Related opportunity — adjacent work, not a direct "${trade}" match`,
          `Located in ${state}${bid.set_aside ? ` — ${String(bid.set_aside)} set-aside` : " — no set-aside designation (listed for awareness)"}`,
        ],
        qualifications: [], requirements: buildRequirements(bid), next_action: buildNextAction(bid),
        incumbent: null, learned: null,
      });
    }
    // FIX 1 (owner 09-14): description/category-only keyword hits (WEAK —
    // no title term, no implied NAICS) join the explicitly labeled Related
    // section when they are state-local; identical guards to relatedRows
    // (state resolution, contradiction exclusion, no duplicate of a strict
    // match or of an adjacent-work row). Nationwide weak rows are dropped
    // entirely — they are not local and not adjacent-local work, so they must
    // not dilute any default bucket.
    for (const w of weakRowCandidates) {
      const bid = w.bid;
      const resolved = resolveBidState(bid.location, bid.agency);
      if (resolved !== state) continue;
      if (locationConflict(bid.title, bid.description, resolved)) continue;
      if (matches.some((m) => m.id === bid.id)) continue;
      if (related.some((m) => m.id === bid.id)) continue;
      related.push({
        id: bid.id, title: bid.title, agency: bid.agency, category: bid.category,
        location: bid.location, set_aside: bid.set_aside,
        set_aside_label: setAsideCardLabel(bid.set_aside),
        naics_code: bid.naics_code,
        source_url: bid.source_url, estimated_value: bid.estimated_value,
        source: bid.source,
        estimated_value_num: parseValue(bid.estimated_value),
        due_date: bid.due_date, days_remaining: suppressedDays(bid),
        score: w.score, score_label: w.scoreLabel,
        trade_provenance: null,
        reasons: [
          `Related opportunity — "${trade}" appears only in the description/category, not the title/NAICS (listed as adjacent evidence, never a default match)`,
          `Located in ${state}${bid.set_aside ? ` — ${String(bid.set_aside)} set-aside` : " — no set-aside designation (listed for awareness)"}`,
        ],
        qualifications: [], requirements: buildRequirements(bid), next_action: buildNextAction(bid),
        incumbent: null, learned: null,
      });
    }
    related.sort((a, b) =>
      a.due_date && b.due_date
        ? new Date(a.due_date).getTime() - new Date(b.due_date).getTime()
        : a.due_date ? -1 : b.due_date ? 1 : 0,
    );
    related.splice(0, related.length, ...closingSoonLast(related, (m) => m.due_date));
    // Paid head start (src/lib/head-start.ts): for a viewer without paid
    // access, every returned card whose bid is in its head start loses its
    // source link here, on the server. `local`/`nationwide` hold the same
    // objects as `matches`, so one pass covers every section. A lookup failure
    // leaves the cards as they are (the scan must never fail on this).
    try {
      const { hasPaidBidAccess } = await import("~/lib/head-start.server");
      const { getCurrentUser } = await import("~/lib/auth");
      if (!(await hasPaidBidAccess(await getCurrentUser()))) {
        const cards = [...matches, ...related];
        const ids = [...new Set(cards.map((m) => m.id))];
        if (ids.length > 0) {
          const created = (await sql()`SELECT id, created_at FROM bids WHERE id = ANY(${ids})`) as Array<{ id: number; created_at: string | null }>;
          const createdById = new Map(created.map((r) => [Number(r.id), r.created_at]));
          for (const card of cards) {
            const until = headStartUntil(createdById.get(card.id));
            if (until) card.head_start_until = until;
            // Owner 2026-10-29 ("no more living off the free tier"): the
            // official notice link is for members (paid plans and active
            // trials); free accounts and visitors open the bid's Contrax page.
            card.source_url = null;
            // Owner 2026-11-18 ("we need to make it for all visitors, no more freebies"): without
            // paid access the buyer is described, not named, and the agency's own numbers are out
            // of the title (src/lib/public-bid.ts). Sorting and state buckets were settled above.
            const cardState = resolveBidState(card.location, card.agency);
            // Owner 2026-12-16 ("make my site the best"): the card masked the buyer in its heading and
            // then printed it twice lower down ("Issued by ...", "Agency: ..."). The same pass now
            // takes the buyer's name out of every line of the card (src/lib/public-bid.ts).
            const cleaned = withoutBuyer({ agency: card.agency, qualifications: card.qualifications, reasons: card.reasons, requirements: card.requirements, next_action: card.next_action });
            card.qualifications = cleaned.qualifications;
            card.reasons = cleaned.reasons;
            card.requirements = cleaned.requirements;
            card.next_action = cleaned.next_action;
            card.title = publicTitle(card.title, card.agency, null, card.location);
            card.agency = publicAgency(card.agency, cardState ? (STATE_CODE_TO_NAME[cardState] ?? null) : null);
          }
        }
      }
    } catch (e) {
      console.error("[radar] head-start lookup failed (cards unchanged):", e);
    }
    // The free preview shows the searcher's own state first (owner 2026-11-01:
    // a Texas HVAC search previewed a Puerto Rico job while 24 Texas bids sat
    // below it). Each bucket keeps its ranking.
    // Owner 2026-11-02 (design critique): within each bucket, a bid with a
    // week or more left leads, so the one free bid is one they could still win.
    const byRoom = (rows: RadarMatch[]) => roomToBidFirst(rows, (m) => m.due_date);
    const previewPool = state && local.length ? [...byRoom(local), ...byRoom(nationwide)] : byRoom(matches);
    const visibleMatches = subscribed || emailUnlocked ? matches : previewPool.slice(0, previewLimit);
    const visibleIds = new Set(visibleMatches.map((match) => match.id));
    // Claim only after results are assembled. Conditional writes close the
    // concurrent pre-check race before any matches are returned.
    // Owner 2026-10-11 (Richmond, VA freight visitor: 0 results, never came
    // back): a search that shows no bids does not use the free search, so the
    // zero screen's "every state" retry still runs instead of hitting the wall.
    const freeSearchKept = !subscribed && visibleMatches.length === 0;
    if (!subscribed && !emailUnlocked && !freeSearchKept && !(await claimRadarSearchBudget(budget.keys, budget.limit))) {
      return blockedResult();
    }
    // Owner 2026-10-19: save what was searched so empty trade + state
    // combinations show up (~/lib/radar-search-log.server). Never fails the scan.
    // An email unlock re-runs a search already logged; don't count it twice.
    const { recordRadarSearch } = await import("~/lib/radar-search-log.server");
    if (!emailUnlocked) await recordRadarSearch({
      visitorId: scanVisitorId || null,
      userId: scanner?.id ?? null,
      trade, state, cert: certId, sizePref,
      matched: strongTotal, shown: visibleMatches.length, related: related.length,
    });
    return {
      paidRequired: false,
      freeSearchKept,
      // Owner 2026-11-01: signed-in free accounts see their own count with the $5 offer.
      paidMember: subscribed,
      // In-state matches before any cap, for the $5 offer's count.
      localMatched: strongLocalTotal,
      // The $5 offer names the searcher's own results (owner 2026-11-09): counted on the full
      // list before the free preview is cut; counts only, no locked bid is revealed.
      passFacts: passFacts(matches),
      matches: visibleMatches,
      // Owner 2026-10-15: admin's "Matches found" showed the free 3, not the real count.
      // Owner 2026-11-08: and not the 25-card cap either.
      totalMatched: strongTotal,
      emailUnlocked,
      previewLimit,
      certLabel: CERT_LABEL[certId],
      sections: {
        local: local.filter((match) => visibleIds.has(match.id)),
        nationwide: nationwide.filter((match) => visibleIds.has(match.id)),
        related: related.filter((match) => visibleIds.has(match.id)),
      },
      intelTicket,
    };
  });

/**
 * RADAR INCUMBENT INTEL — LAZY, PER DISPLAYED OPPORTUNITY (owner 09-16 order #1).
 *
 * The owner's order: "Return Radar matches BEFORE FPDS enrichment: remove
 * getFPDSIntel from the synchronous scan path. Load incumbent intelligence
 * separately, for each displayed opportunity." This is that endpoint — the
 * results screen calls it once per card, after the matches have rendered.
 *
 * Contract / guarantees:
 *   - Entitlement is verified SERVER-SIDE against the scan's signed ticket
 *     (~/lib/radar-handoff.server): only the match ids the scan minted (the free
 *     ≤3) can be looked up, so the paywalled previous-winner/award-price data for
 *     gated (4th+) matches can never be fetched by a crafted call. Fail-closed.
 *   - The lookup inputs come from the bid's OWN row (naics/agency/title) plus its
 *     STABLE identifiers (source + external_id) for the cache key — the client
 *     supplies only the bid id, never fields that steer the lookup.
 *   - NEVER HANGS: the lookup is bounded by its own AbortSignal budget in
 *     ~/lib/fpds, and this handler additionally races a wall-clock guard so the
 *     request answers even if a dependency in front of the lookup stalls.
 *   - Three-way status so the card can be honest: ok / none / unavailable.
 */
export const getRadarMatchIntel = createServerFn({ method: "POST" })
  .validator((d: unknown) => {
    const v = (d as any) ?? {};
    const bidId = Math.trunc(Number(v.bidId));
    return {
      bidId: Number.isFinite(bidId) && bidId > 0 ? bidId : 0,
      ticket: String(v.ticket ?? "").slice(0, 4096),
    };
  })
  .handler(async ({ data }): Promise<MatchIntelResult> => {
    const unavailable: MatchIntelResult = { status: "unavailable", intel: null };
    if (!SHOW_FREE_INCUMBENT || !data.bidId) return unavailable;
    const { lookupFPDSIntel, FPDS_RADAR_LOOKUP_TIMEOUT_MS } = await import("~/lib/fpds");
    const work = async (): Promise<MatchIntelResult> => {
      const { verifyRadarIntelTicket, intelTicketAllows } = await import("~/lib/radar-handoff.server");
      if (!intelTicketAllows(verifyRadarIntelTicket(data.ticket), data.bidId)) return unavailable;
      const { sql } = await import("~/db");
      let row: any = null;
      try {
        const rows: any[] = await sql()`
          SELECT id, title, agency, naics_code, source, external_id
          FROM bids WHERE id = ${data.bidId} LIMIT 1`;
        row = rows[0] ?? null;
      } catch (err) {
        console.error("[radar-intel] bid read failed:", err);
      }
      if (!row) return unavailable;
      // Owner 2026-12-14: a previous winner and price are shown only where the earlier contract is a
      // certain match. The award records searched here are federal, so a state, county, city or
      // school bid can never be a certain match: a Virginia state ductwork job was showing a 2018
      // federal award as "last time this was bid" (found 2026-12-16). Those bids get the honest
      // "not available for this notice" line and no lookup is made.
      const { isFederalSource } = await import("~/lib/cert-matching");
      if (!isFederalSource(row.source)) return { status: "none", intel: null };
      const res = await lookupFPDSIntel(row.naics_code ?? "", row.agency ?? "", row.title ?? "", {
        totalTimeoutMs: FPDS_RADAR_LOOKUP_TIMEOUT_MS,
        key: { source: row.source, opportunityId: row.external_id },
      });
      return res.status === "ok" ? { status: "ok", intel: res.intel } : { status: res.status, intel: null };
    };
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const guard = new Promise<MatchIntelResult>((resolve) => {
        timer = setTimeout(() => resolve(unavailable), FPDS_RADAR_LOOKUP_TIMEOUT_MS + 1_500);
      });
      const result = work().catch((err) => {
        console.error("[radar-intel] failed:", err);
        return unavailable;
      });
      return await Promise.race([result, guard]);
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  });

/**
 * ≤3-MATCH RESULTS CTA handoff mint (owner 2026-09-09, the one authorized
 * exception to the frozen Radar Conversion experiment). The scan mints the PR2
 * signed handoff cookie ONLY when real matches EXCEED the free cap — a ≤3-match
 * scan has nothing locked, so no cookie exists. This mints the SAME cookie
 * (same helper signRadarHandoff, same RADAR_HANDOFF_COOKIE name, same payload
 * shape, same setCookie options, same RADAR_HANDOFF_SECRET) ON CLICK so /signup
 * restores the scan identically to source=radar_results_unlock. m=[] because
 * nothing is locked — /signup's restore falls back to the first
 * FREE_ANONYMOUS_RADAR_RESULTS matches of the re-run scan, i.e. every match the
 * visitor saw. No second mechanism. Fail-open: a mint failure never blocks the
 * click — the CTA href carries the criteria in the URL and /signup recovers
 * through its normal source=radar path.
 */
const mintRadarResultsCtaHandoff = createServerFn({ method: "POST" })
  .validator((d: unknown) => {
    const v = (d as any) ?? {};
    return {
      trade: String(v.trade ?? "").trim().slice(0, 120),
      state: normalizeStateInput(String(v.state ?? "").trim()),
      cert: (RADAR_CERTS as readonly string[]).includes(String(v.cert ?? "sb")) ? String(v.cert) : "sb",
      sizePref: (SIZE_OPTS as readonly { id: string }[]).some((s) => s.id === String(v.sizePref ?? "any")) ? String(v.sizePref) : "any",
    };
  })
  .handler(async ({ data }) => {
    const { trade, state, cert, sizePref } = data;
    // Read the request's visitor cookie exactly like the scan-time mint (same
    // build-safe server scope). No visitor id → nothing to attribute → no cookie.
    let scanVisitorId = "";
    try {
      const { getRequest } = await import("@tanstack/react-start/server");
      const cookie = getRequest().headers.get("cookie") ?? "";
      const hit = cookie.split(";").map((c) => c.trim()).find((c) => c.startsWith("contrax_vid="));
      if (hit) scanVisitorId = decodeURIComponent(hit.slice("contrax_vid=".length)).trim().slice(0, 64);
    } catch {
      scanVisitorId = ""; // fail-open: no visitor id, no handoff cookie
    }
    try {
      if (!scanVisitorId) return { minted: false };
      const { getCurrentUser } = await import("~/lib/auth");
      if (await getCurrentUser()) return { minted: false }; // authenticated visitors never get the handoff
      const { signRadarHandoff, RADAR_HANDOFF_COOKIE, RADAR_HANDOFF_MAX_AGE_S } = await import("~/lib/radar-handoff.server");
      const { setCookie } = await import("@tanstack/react-start/server");
      // Fail-closed: getRadarHandoffSecret THROWS when RADAR_HANDOFF_SECRET is
      // not configured — never mint an unsigned/forgable cookie. The outer
      // try/catch keeps this from blocking the CTA navigation.
      setCookie(RADAR_HANDOFF_COOKIE, signRadarHandoff({
        v: scanVisitorId,
        t: trade,
        c: cert,
        s: state,
        z: sizePref,
        m: [], // ≤3-match scan: nothing locked — restore shows all the matches
        k: Date.now(),
      }), { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: RADAR_HANDOFF_MAX_AGE_S });
      return { minted: true };
    } catch (err) {
      // Fail-open: navigation still happens; /signup recovers from URL criteria.
      if (err instanceof Error && err.message.includes("RADAR_HANDOFF_SECRET is required")) {
        console.error("[radar-handoff] mint unavailable: missing server configuration (RADAR_HANDOFF_SECRET)");
      }
      return { minted: false };
    }
  });

/** v6.2 headline "Related: N" — related rows that ALSO satisfy the selected
 *  certification (the section itself lists adjacent work, incl. uncertified DoD
 *  rows, with an explicit awareness disclosure; the headline counts only what
 *  is cert-actionable). Mirrors setAsidePred's literal patterns (open-bids.ts). */
function setAsideUnderCert(cert: string | null, setAside: string | null): boolean {
  const s = String(setAside ?? "").toLowerCase().trim();
  if (cert === "sb" || cert === null) return s.length > 0;
  const pats: Record<string, string[]> = {
    "8a": ["8(a)", "8an"], sdvosb: ["sdvosb"], wosb: ["wosb", "edwosb"],
    hubzone: ["hubzone"], vosb: ["vosb"],
  };
  return (pats[cert] ?? []).some((p) => s.includes(p));
}

function buildReasons(
  bid: RadarBidRow,
  c: { trade: string; isNaics: boolean; expansion: TradeExpansion; state: string; cert: RadarCert; sizePref: SizeId; score: number; scoreLabel: string; tradeProvenance: TradeMatchProvenance | null },
): string[] {
  const reasons: string[] = [];
  // Owner 2026-11-02 (design critique): missing data is not a reason a bid
  // fits. A blank set-aside or value is left out here (the card's meta line
  // still says "Set-aside not specified").
  if (String(bid.set_aside ?? "").trim()) reasons.push(setAsideEvidence(bid.set_aside));
  // Owner 2026-10-08: a source whose close-date time zone is not settled never
  // gets the derived "Closing in N days" bullet (see ~/lib/deadline-label).
  const days = suppressedDays(bid);
  if (days != null) reasons.push(days <= 30 ? `Closing in ${days} day${days === 1 ? "" : "s"}` : `Closing in ${days} days`);
  const ev = parseValue(bid.estimated_value);
  if (ev != null) reasons.push(`Estimated value ${money(ev)}${c.sizePref !== "any" ? " fits your size preference" : ""}`);
  // Only claim a NAICS match when the bid's code IS the searched code; a phrase hit on a
  // NAICS search explains itself through the provenance line below (owner 2026-11-07).
  if (c.isNaics && bid.naics_code && bid.naics_code.trim() === c.trade) reasons.push(`NAICS ${bid.naics_code} matches your code`);
  else if (c.trade) {
    const prov = c.tradeProvenance;
    if (prov) {
      // Honest provenance: if the LITERAL original term matched, say so;
      // otherwise name the expanded concept (never claim the literal word
      // appeared in the solicitation).
      const label = prov.matchedConcept === c.trade.toLowerCase() ? c.trade : prov.matchedConcept;
      reasons.push(
        prov.matchedNaics
          ? `Trade "${label}" — ${prov.conceptLabel} (NAICS ${prov.matchedNaics}) aligns with this opportunity`
          : `Trade "${label}" aligns with this opportunity`,
      );
    }
  }
  if (c.state) {
    // v6.2: "nationalwide" is the card's ELIGIBILITY tag; this reason bullet
    // states eligibility plainly — never a location claim (the card shows the
    // real place of performance separately). Owner 09-14: a national-scope
    // location never borrows the buyer/agency state either. Asked of the single
    // geography decision (matchGeographyBucket) so the bullet cannot contradict
    // the section the card is rendered in — incl. the agency-jurisdiction rule.
    reasons.push(
      matchGeographyBucket(c.state, bid.location, bid.agency) === "local"
        ? `Located in ${STATE_CODE_TO_NAME[c.state] ?? c.state} (verified)`
        : "Nationwide opportunity — verify place-of-performance requirements",
    );
  }
  if (bid.agency) reasons.push(`Agency: ${bid.agency}`);
  return reasons;
}

function buildQualifications(
  bid: RadarBidRow,
  c: { trade: string; isNaics: boolean; state: string; cert: RadarCert },
): string[] {
  const q: string[] = String(bid.set_aside ?? "").trim() ? [setAsideEvidence(bid.set_aside)] : [];
  if (c.isNaics && bid.naics_code) {
    const name = NAICS_NAMES[bid.naics_code];
    q.push(`Aligned with NAICS ${bid.naics_code}${name ? ` — ${name}` : ""}`);
  } else if (!c.isNaics && c.trade) {
    q.push(`Matching your trade: "${c.trade}"`);
  }
  if (bid.category) q.push(`Category: ${bid.category}`);
  if (bid.agency) q.push(`Issued by ${bid.agency}`);
  return q;
}

function buildRequirements(bid: RadarBidRow): string[] {
  const desc = (bid.description || "").trim();
  if (!desc) return [];
  // Heuristic: surface sentences that read like requirements. Real text only.
  const sentences = desc.split(/(?<=[.!?])\s+/);
  const reqs = sentences
    .filter((s) => /\b(require|requires|must|shall|responsible|provide|submit|bond|licensed|license|clearance|certif|insurance|sam\.gov|must have|shall have)\b/i.test(s))
    .slice(0, 3)
    .map((s) => s.replace(/\s+/g, " ").trim());
  return reqs;
}

/** True when a URL points at SAM.gov (sam.gov or a subdomain). */
export function isSamGovUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === "sam.gov" || host.endsWith(".sam.gov");
  } catch {
    return false;
  }
}

export function buildNextAction(bid: Pick<RadarBidRow, "due_date" | "source_url">): string {
  const due = dueDayText(bid.due_date);
  const base = due ? `Review the full solicitation and prepare your response before the ${due} deadline.` : "Review the full solicitation and prepare your response before the deadline.";
  if (!bid.source_url) return `${base} The original notice link is not yet available in our system.`;
  // Name SAM.gov only when the link really goes there (owner 2026-10-03: a
  // Virginia eVA bid said "on SAM.gov"); state and local postings link to
  // their own portals.
  return isSamGovUrl(bid.source_url)
    ? `${base} Open the original notice on SAM.gov to confirm all requirements.`
    : `${base} Open the original notice to confirm all requirements.`;
}

// ── Route ────────────────────────────────────────────────────────────────────
export const Route = createFileRoute("/radar")({
  // Government bids were dropped 2026-12-20: a visitor with no account goes to the private list (see gov-retired.ts).
  beforeLoad: () => sendVisitorsToList(),
  component: () => (
    <>
      <SiteHeader />
      <RadarLanding />
    </>
  ),
  head: () => ({
    meta: [
      { title: "Radar: Live Set-Aside Contract Matches | Contrax" },
      {
        name: "description",
        content:
          "Tell Contrax your trade and state. Radar finds open city, county, school, state and federal bids that match, and shows your best one before you sign up.",
      },
      { name: "robots", content: "index, follow" },
      { property: "og:title", content: "Radar: Live Set-Aside Contract Matches | Contrax" },
      {
        property: "og:description",
        content:
          "Tell us your trade and state. Contract Radar finds open city, county, school, state and federal bids that match, and shows your best one before you sign up.",
      },
      { property: "og:type", content: "website" },
      { property: "og:image", content: "https://www.contrax.company/logo-square.png" },
      { property: "og:image:type", content: "image/png" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Contract Radar — Find contracts you can actually win | Contrax" },
    ],
    // The app manifest lets Android offer its own Install button from this page.
    links: [{ rel: "canonical", href: "https://www.contrax.company/radar" }, { rel: "manifest", href: "/app.webmanifest" }],
  }),
});

type Step = 1 | 2 | 3;
/** Three-way result buckets (owner v6.1): LOCAL / NATIONWIDE / RELATED are
 *  separate, explicitly labeled sections. RELATED items are adjacent work —
 *  NEVER default janitorial/trucking matches. */
export interface RadarSections {
  local: RadarMatch[];
  nationwide: RadarMatch[];
  related: RadarMatch[];
}
type ScanState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "done"; matches: RadarMatch[]; certLabel: string; sections: RadarSections; intelTicket: string | null; freeSearchKept?: boolean; totalMatched?: number; emailUnlocked?: boolean; paidMember?: boolean; localMatched?: number; passFacts?: PassFacts; previewLimit?: number }
  | { status: "paid_required"; limit?: number; signupRequired?: boolean }
  | { status: "error" };
/** Resolved payload of a successful runRadarScan call (handler return shape).
 *  `intelTicket` (owner 09-16): the signed, server-minted list of the match ids
 *  entitled to incumbent intel — the lazy getRadarMatchIntel endpoint requires
 *  it. null = no ticket (missing server config) ⇒ the cards show an honest
 *  "unavailable", never a fabricated "no previous winner". */
type ScanResult = {
  previewLimit?: number;
  paidRequired?: boolean;
  signupRequired?: boolean;
  matches: RadarMatch[];
  certLabel: string;
  sections: RadarSections;
  intelTicket: string | null;
  /** true = a free (unpaid) search that showed no bids, so it was not counted. */
  freeSearchKept?: boolean;
  /** The searcher is a paying (or trial/admin) member: no $5 offer banner. */
  paidMember?: boolean;
  /** Matches in the searched state (every match when no state), before the free cap. */
  localMatched?: number;
  /** Every match found, including those past the free limit (matches holds only the shown ones). */
  totalMatched?: number;
  /** An email unlocked this scan: matches holds all of them. */
  emailUnlocked?: boolean;
  /** Present ONLY on the paidRequired (free searches exhausted) result: the
   *  server-side allowance, so the block screen states the real number. */
  freeSearchLimit?: number;
};

// OWNER 09-15/09-16 (everyday-service trades + canonical NAICS presentation):
// the datalist suggestions come from ONE shared source (~/lib/trade-suggestions)
// instead of the old `slice(0, 120)` window over NAICS_NAMES. That window
// stopped inside the support-services sector, so Facilities Support 561210,
// Security Guards 561612, Janitorial 561720, Landscaping 561730 and Solid Waste
// Collection 562111 (positions 129-148 of 184) never reached the public
// dropdown. The shared list leads with the curated TRADES (search term + curated
// label), then the curated codes (each ONCE under its official NAICS_NAMES
// title — 492110 canonical-once), then the COMPLETE code set. The trade field
// stays free text; presentation-only.

function RadarLanding() {
  // Deep-link initial state (owner-directed): /radar accepts `?trade=&state=&cert=&size=`
  // so CTAs (homepage hero, Example Brief section) can drop a visitor straight
  // onto a personalized scan with their trade / certification preselected. Each
  // param is validated against its known set (cert ids, size ids, two-letter US
  // states); invalid or absent params fall through to saved answers / defaults.
  // RESULTS FIRST (owner 2026-10-02, funnel fix #1): a deep link that carries
  // a trade (the homepage search sends ?trade=&state=) runs the scan straight
  // away, so the visitor who already told us their trade and state sees real
  // matching bids instead of a second form. The criteria stay editable via
  // "Adjust my answers" on the results screen.
  //
  // Directive order per field: URL param (an explicit deep link) > saved radar
  // answers (localStorage) > empty defaults.
  const searchParams = Route.useSearch() as {
    trade?: unknown;
    state?: unknown;
    cert?: unknown;
    size?: unknown;
  };
  const fromLearn = isLearnRadarVisit(searchParams as Record<string,unknown>);
  const uTrade = String(searchParams?.trade ?? "").trim();
  const uState = String(searchParams?.state ?? "").trim().toUpperCase();
  const uCert = String(searchParams?.cert ?? "").trim();
  const uSize = String(searchParams?.size ?? "").trim();
  const urlTrade = uTrade;
  const urlState = normalizeStateInput(uState);
  const urlCert = (RADAR_CERTS as readonly string[]).includes(uCert)
    ? (uCert as RadarCert)
    : null;
  const urlSizePref = (SIZE_OPTS as readonly { id: string }[]).some((s) => s.id === uSize)
    ? (uSize as SizeId)
    : null;
  const hasDeepLink = !!(urlTrade || urlState || urlCert || urlSizePref);
  const opening = radarOpening({
    trade: urlTrade,
    stateCode: urlState,
    cert: urlCert,
    fromAd: isPaidAdVisit(searchParams as Record<string, unknown>),
    fromLearn,
  });
  // TWO QUESTIONS (owner 2026-10-02, funnel fix #2): only trade and state are
  // asked up front. Certification and contract size start at the broadest
  // honest defaults (Small Business, which keeps unrestricted and state/local
  // postings in the pool — see cert-matching.ts; any size) and are refined
  // later from the collapsed "Refine" panel.
  const autoScan = urlTrade !== "";
  const [step, setStep] = useState<Step>(autoScan ? 2 : 1);
  const [trade, setTrade] = useState(urlTrade);
  // The niche trade a search fell back from (src/lib/radar-fallback.ts), for the notice.
  const [fallbackFrom, setFallbackFrom] = useState<string | null>(null);
  const [tradeHint, setTradeHint] = useState(false);
  const [addressHint, setAddressHint] = useState(false);
  const [state, setState] = useState(urlState);
  const [cert, setCert] = useState<RadarCert | null>(urlCert ?? DEFAULT_RADAR_CERT);
  const [sizePref, setSizePref] = useState<SizeId | null>(urlSizePref ?? DEFAULT_RADAR_SIZE);
  const [scan, setScan] = useState<ScanState>({ status: "idle" });
  const [restoredResults, setRestoredResults] = useState(false);
  const [revealed, setRevealed] = useState(0);
  const [flashTimer, setFlashTimer] = useState<number | null>(null);
  // Soft, dismissible "keep these matches" nudge shown after the FIRST match is
  // revealed (non-blocking — never a hard gate; the real gate still only
  // appears after the free cap).
  const [nudgeDismissed, setNudgeDismissed] = useState(false);
  // How many separate visits ran this same trade and state in the last week (this browser only).
  const [repeatCount, setRepeatCount] = useState(0);
  useEffect(() => {
    // Once per search that reaches the threshold, not once per render.
    if (repeatCount >= REPEAT_OFFER_FROM && !getTrackingUser()) trackEvent("radar_repeat_offer_shown", String(repeatCount));
  }, [repeatCount]);
  // RADAR CONVERSION SPRINT PR1 (owner 2026-09-07): anonymous visitors no
  // longer stop at the free cap mid-scan — they complete the FULL scan and see
  // ALL their matches on the results screen (authenticated users keep normal
  // entitlement). VISIBLE = real total capped at FREE_ANONYMOUS_RADAR_RESULTS;
  // the locked card (with the REAL locked count) renders only when real matches
  // exceed the cap.
  const isAnonymous = !getTrackingUser();
  // OWNER REWORK 2026-09-26 (PR-A) — the signed-in viewer, resolved CLIENT-side
  // for the new Radar card actions (Save Opportunity + the tracking prompt).
  // Deliberately SEPARATE from `isAnonymous` above: the anonymous gates (free
  // <=3 reveal, locked card, email capture) keep reading exactly the value they
  // read before this PR. SSR renders null and hydration agrees (no mismatch).
  const [viewer, setViewer] = useState<AuthUser | null>(null);
  // Whether the sign-in check has answered (the returning-visitor prompt never guesses).
  const [viewerChecked, setViewerChecked] = useState(false);
  useEffect(() => {
    let alive = true;
    getCurrentUser()
      .then((u) => { if (alive) { setViewer(u ?? null); setViewerChecked(true); } })
      .catch(() => { if (alive) setViewerChecked(true); /* anonymous — the card keeps its today behaviour */ });
    return () => { alive = false; };
  }, []);

  // FIRST-SEARCH GUIDANCE (owner rework 2026-09-26, PR-A, item 2): shown above
  // the scan form when the visitor landed with ?first_run=1 (post-signup) or is
  // a fresh signed-in visitor with no saved radar answers yet. It disappears
  // after the first successful scan AND after an explicit dismissal — both
  // remembered through the existing radar-session storage.
  const firstRunFlag = isFirstRunSearch(searchParams);
  const [guidanceVisible, setGuidanceVisible] = useState(firstRunFlag);
  const guidanceShownRef = useRef(false);
  const firstSearchTrackedRef = useRef(false);
  useEffect(() => {
    // localStorage is client-only: the URL flag already opened the banner for
    // the first paint; this effect only closes it for a returning browser.
    if (getRadarGuidanceDone()) { setGuidanceVisible(false); return; }
    if (!firstRunFlag && viewer && !getRadarAnswers()) setGuidanceVisible(true);
  }, [firstRunFlag, viewer]);
  useEffect(() => {
    if (!guidanceVisible || guidanceShownRef.current) return;
    guidanceShownRef.current = true;
    trackEvent(FUNNEL_UX_EVENTS.radarFirstRunShown, firstRunFlag ? "first_run" : "signed_in_fresh");
  }, [guidanceVisible, firstRunFlag]);
  const dismissGuidance = () => {
    saveRadarGuidanceDone();
    setGuidanceVisible(false);
  };

  // BEST MATCH (owner rework 2026-09-26, PR-A, item 3): the matches are already
  // score-sorted by the server (see the scan handler), so the top-ranked card is
  // matches[0]. The badge is presentation-only on THAT card — the order is never
  // changed and the score% display is untouched.
  const bestMatchId = scan.status === "done" && scan.matches.length > 0 ? scan.matches[0].id : null;
  const bestMatchFiredRef = useRef(false);
  useEffect(() => {
    if (bestMatchId == null || bestMatchFiredRef.current) return;
    bestMatchFiredRef.current = true;
    trackEvent(FUNNEL_UX_EVENTS.radarBestMatchHighlighted, String(bestMatchId));
  }, [bestMatchId]);

  // Owner 2026-10-15: the server sends anonymous visitors only the free matches,
  // so count from its real total; otherwise every scan read "Found 3" and the
  // locked card never showed. Restored browser results fall back to the list.
  const totalMatches = scan.status === "done" ? Math.max(scan.totalMatched ?? 0, scan.matches.length) : 0;
  // One count everywhere (owner 2026-11-08): in a state search the headline counts the bids IN that
  // state, the same number the state page and share link show; nationwide rows are named apart.
  const localKnown = scan.status === "done" && typeof scan.localMatched === "number";
  const localMatches = localKnown ? Math.min(scan.localMatched ?? 0, totalMatches) : totalMatches;
  const nationwideMatches = Math.max(totalMatches - localMatches, 0);
  const emailUnlocked = scan.status === "done" && scan.emailUnlocked === true;
  // Owner 2026-11-20 ("like he's abusing it"): from the third visit that runs the same search in a
  // week, a visitor without an account sees the count but no free matches. Their email or the pass
  // opens them, the same two ways as before.
  const repeatGate = isAnonymous && repeatCount >= REPEAT_OFFER_FROM;
  const freeCap = repeatGate ? 0 : scan.status === "done" && typeof scan.previewLimit === "number" ? scan.previewLimit : FREE_ANONYMOUS_RADAR_RESULTS;
  const visibleCount = emailUnlocked ? scan.matches.length : Math.min(totalMatches, freeCap);
  /**
   * What an email unlock shows: the rest of the cards, up to the list cap
   * (RADAR_MATCH_CAP). ONLY non-zero when genuine matches exceed the free cap.
   */
  const locked = emailUnlocked ? 0 : Math.max(Math.min(totalMatches, RADAR_MATCH_CAP) - freeCap, 0);
  /** Every real match not on screen (can exceed `locked` when the search found more than the list holds). */
  const waiting = emailUnlocked ? 0 : Math.max(totalMatches - visibleCount, 0);

  // PR1 funnel: fires exactly once when an ANONYMOUS visitor's results screen
  // first renders after a completed scan (guarded so a refresh/re-render cannot
  // double-fire; the server also collapses same-event+visitor+path within 1s).
  const resultsViewedFired = useRef(false);
  const completedScanCertLabel = scan.status === "done" ? scan.certLabel : null;
  useEffect(() => {
    if (!isAnonymous) return;
    if (resultsViewedFired.current) return;
    if (!completedScanCertLabel) return;
    resultsViewedFired.current = true;
    trackEvent("radar_results_viewed", completedScanCertLabel);
  }, [completedScanCertLabel, isAnonymous]);
  // Guards against re-prefilling and against persisting the mount-time prefill.
  // Starts TRUE when a deep link carried params (their initial-state prefill is
  // not a visitor action and must not be written to localStorage), FALSE
  // otherwise so a returning visitor's saved answers can still restore.
  const prefilledRef = useRef(hasDeepLink);
  // True once the visitor actually changes a form value or starts a scan. Used to
  // distinguish a mount-time deep-link prefill (no localStorage write) from real
  // visitor activity (persist as they answer).
  const didInteract = useRef(false);
  // Deep-link prefill note: the URL params are applied as INITIAL STATE above
  // (so SSR and first paint carry the prefill), not via an effect — no
  // localStorage write happens on mount for a deep link. Saved-answer restore
  // (localStorage) only applies when no deep-link params are present, so the
  // directive order URL > saved > default is honored per field.

  useEffect(() => {
    return () => {
      if (flashTimer) window.clearTimeout(flashTimer);
    };
  }, [flashTimer]);

  // OWNER 09-14 HARDENING: the Radar screen can never be left stuck on
  // "scanning…". scanCancelledRef flips true on unmount and every success /
  // failure handler checks it before touching state; scanRaceRef holds the
  // active scan race so unmount can clear the 15s timeout timer too.
  const scanCancelledRef = useRef(false);
  const scanRaceRef = useRef<RadarScanRace<ScanResult> | null>(null);
  useEffect(() => {
    return () => {
      scanCancelledRef.current = true;
      scanRaceRef.current?.clearTimer();
    };
  }, []);

  // Persist the visitor's radar criteria as they answer (no email involved).
  // Saved only once they're complete (cert + size chosen). /signup and /radar
  // both read this to make resuming a ~10s continuation instead of a restart.
  useEffect(() => {
    if (!cert || !sizePref) return;
    // Only a visitor action persists: the mount-time defaults and prefills
    // must never overwrite answers saved by an earlier visit.
    if (!didInteract.current) return;
    saveRadarAnswers({ trade: trade.trim(), state, cert, sizePref });
  }, [trade, state, cert, sizePref]);

  // Prefill the radar form from a previous anonymous session (e.g. returning
  // from /dashboard's "see them again"), so a revisit restores the answers.
  // Only applies when no deep-link params handled the prefill (prefilledRef is
  // already set once the URL-prefill effect runs, with or without params).
  useEffect(() => {
    if (prefilledRef.current || didInteract.current) return;
    const ra = getRadarAnswers();
    if (ra) {
      prefilledRef.current = true;
      setTrade(ra.trade);
      setState(ra.state);
      if ((RADAR_CERTS as readonly string[]).includes(ra.cert)) setCert(ra.cert as RadarCert);
      if ((SIZE_OPTS as readonly { id: string }[]).some((s) => s.id === ra.sizePref)) {
        setSizePref(ra.sizePref as SizeId);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Owner 2026-10-26: 952 visitors landed here in 30 days and 58 searched.
  // The state starts as the visitor's own (as the "Open now in" box already
  // does) instead of "nationwide", so a trade tap is all a search needs.
  // Never overrides a link's state, saved answers, or the visitor's choice.
  useEffect(() => {
    if (urlState || autoScan || prefilledRef.current || didInteract.current) return;
    withTimeout(getVisitorStateHint(), 1500).then((st) => {
      if (st && !didInteract.current && !prefilledRef.current) setState((cur) => cur || st);
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A returning anonymous visitor came back for the value they already found,
  // not for another blank questionnaire. Restore only a timestamped, <=72h
  // browser snapshot whose opportunity deadlines are still open. The snapshot
  // is a convenience copy of real server results; stale/legacy copies fail
  // closed to the normal form.
  const restoreAttemptedRef = useRef(false);
  useEffect(() => {
    if (restoreAttemptedRef.current || hasDeepLink || !isAnonymous) return;
    restoreAttemptedRef.current = true;
    const seen = freshRadarSeen(getRadarSeen());
    if (!seen) return;
    prefilledRef.current = true;
    setTrade(seen.answers.trade);
    setState(seen.answers.state);
    setCert(seen.answers.cert as RadarCert);
    setSizePref(seen.answers.sizePref as SizeId);
    setScan({
      status: "done",
      matches: seen.matches as RadarMatch[],
      certLabel: seen.certLabel,
      sections: seen.sections as RadarSections,
      // Entitlement tickets are short-lived server proofs and are deliberately
      // never persisted in localStorage. Cards fail closed to "unavailable".
      intelTicket: null,
      totalMatched: seen.total,
    });
    setRevealed(seen.seenCount);
    setStep(3);
    setRestoredResults(true);
    trackEvent("radar_answers_restored", seen.certLabel);
  }, [hasDeepLink, isAnonymous]);

  // LAZY incumbent intel (owner 09-16): nothing is fetched during the scan; the
  // results screen pulls it per displayed opportunity once matches are on screen.
  const matchIntel = useRadarIntel(
    scan.status === "done" ? scan.matches : [],
    scan.status === "done" ? scan.intelTicket : null,
  );

  const editing = trade.trim() !== "" && cert !== null && sizePref !== null;

  // Reveal the next match + keep the persisted radar-session "seen" state in
  // sync, and fire the funnel event for the soft nudge the moment the FIRST
  // match is behind the visitor. Bounded: authenticated users can reveal any
  // match; anonymous visitors stop at the REAL free cap (the locked card takes
  // over at that point — it is only ever shown when real matches exceed the cap).
  const handleRevealNext = () => {
    const total = scan.status === "done" ? scan.matches.length : 0;
    const cap = getTrackingUser() ? total : Math.min(total, FREE_ANONYMOUS_RADAR_RESULTS);
    const next = revealed + 1;
    trackEvent("radar_next_match", scan.status === "done" ? scan.certLabel : "");
    if (scan.status === "done") {
      const existing = getRadarSeen();
      const seenCap = getTrackingUser() ? total : Math.min(total, FREE_ANONYMOUS_RADAR_RESULTS);
      if (existing) saveRadarSeen({ ...existing, seenCount: Math.min(Math.min(next, seenCap), existing.matches.length) });
    }
    setRevealed(Math.min(next, Math.max(cap, 0)));
  };

  const runScan = (
    asked: { trade: string; state: string; cert: RadarCert; sizePref: SizeId },
    opts?: { timeoutMs?: number; unlock?: boolean; fallbackFrom?: string },
  ) => {
    // Owner 2026-11-21: a place typed with the trade ("Jacksonville concrete") moves to the
    // state box, so the results, the saved search and the pass offer all name the right state.
    const typed = splitTradeAndPlace(asked.trade, asked.state);
    const input = typed.place ? { ...asked, trade: typed.trade, state: typed.state } : asked;
    if (typed.place) {
      setTrade(typed.trade);
      setState(typed.state);
      trackEvent("radar_place_in_trade", `${typed.place}|${typed.trade}`.slice(0, 80));
    }
    setFallbackFrom(opts?.fallbackFrom ?? null);
    // A visitor-initiated scan is real activity — from here on the save effect
    // may persist the criteria (and runScan itself persists the SEEN matches).
    didInteract.current = true;
    trackEvent("radar_scan_start", input.cert);
    // Funnel (owner rework 2026-09-26, PR-A, item 9): the post-signup FIRST
    // search — once per mount, and only on a first-run landing this session.
    if ((firstRunFlag || guidanceShownRef.current) && !firstSearchTrackedRef.current) {
      firstSearchTrackedRef.current = true;
      trackEvent(FUNNEL_UX_EVENTS.radarFirstSearchStarted, input.cert);
    }
    setScan({ status: "loading" });
    setRevealed(0);

    // OWNER 09-14 HARDENING — the "scanning…" screen can NEVER stay stuck:
    //  1. the runRadarScan invocation is wrapped in a try/catch so a
    //     synchronous throw cannot leave scan.status="loading";
    //  2. a 15s client timeout (RADAR_SCAN_TIMEOUT_MS) races the real scan via
    //     Promise.race (lib raceRadarScan — owner-verbatim structure, unit
    //     tested for all four exit paths);
    //  3. on timeout OR any error: state moves to the existing error/retry
    //     screen and a radar_scan_failed event logs reason "timeout" |
    //     "request_error" — a failed request never shows an honest-zero result;
    //  4. the race timer is cleared on BOTH success and failure (clearTimer in
    //     .then and .catch) and on unmount (scanCancelledRef / scanRaceRef).
    // Latency note (for review): representative real scans can take 10-30s+
    // cold/heavier trades, so the 15s cap will surface the error screen +
    // Try again for slow scans — by design per owner spec (see PR body).
    const handleSuccessfulScan = (res: ScanResult) => {
      // Success path — clear the 15s timer, then guard against unmount.
      scanRaceRef.current?.clearTimer();
      if (scanCancelledRef.current) return;
      if (flashTimer) window.clearTimeout(flashTimer);
      if (res.paidRequired) {
        setScan({ status: "paid_required", limit: res.freeSearchLimit, signupRequired: res.signupRequired });
        setRestoredResults(false);
        setStep(3);
        return;
      }
      trackEvent("radar_scan_complete", input.cert);
      try {
        const rec = recordRepeatSearch(window.localStorage.getItem(REPEAT_SEARCH_KEY), input.trade, input.state, Date.now());
        window.localStorage.setItem(REPEAT_SEARCH_KEY, rec.raw);
        setRepeatCount(rec.count);
      } catch {
        // Private browsing or storage turned off: the visitor simply never sees the repeat line.
      }
      // Radar scan diagnostics (owner 2026-09-28): the scan cohort — signed-in
      // vs anonymous × matches-found vs ZERO matches. Recorded on the same
      // success path as radar_scan_complete so the two can never disagree;
      // the four names are NEW with this release (no historical rows).
      trackEvent(getTrackingUser() ? (res.matches.length ? "radar_scan_signed_in_matches" : "radar_scan_signed_in_zero") : (res.matches.length ? "radar_scan_anonymous_matches" : "radar_scan_anonymous_zero"), input.cert);
      // The soft nudge is visible the moment the FIRST match is revealed
      // (revealed stays 0 on completion), so attribute its impression here.
      if (res.matches.length > 0) trackEvent("radar_nudge_shown", res.certLabel);
      // Persist this anonymous radar session (criteria + the REAL
      // server-computed matches) so a later signup/login can pick it up
      // in-app — no email involved (owner-directed: no email capture).
      //
      // PR1 seenCount: anonymous visitors see the first FREE matches up
      // front (no more reveal-one-at-a-time until match 4); the count is
      // set to how many they are entitled to see now (min(total, free cap))
      // — /dashboard + /signup read this to show their matches.
      const seenCap = getTrackingUser() ? res.matches.length : Math.min(res.matches.length, FREE_ANONYMOUS_RADAR_RESULTS);
      saveRadarSeen({
        savedAt: new Date().toISOString(),
        answers: { trade: input.trade, state: input.state, cert: input.cert, sizePref: input.sizePref },
        certLabel: res.certLabel,
        // The real total (owner 2026-10-25: a Salt Lake City visitor came
        // back to 3 matches, 1 shown; the restore counted only the saved 1 and
        // dropped the "2 more bids, unlock with email" card).
        total: Math.max(res.totalMatched ?? 0, res.matches.length),
        seenCount: seenCap,
        matches: res.matches,
        sections: res.sections,
      });
      // Server-side, non-PII profile snapshot for visitor intelligence. This is
      // deliberately fail-open and never delays or changes the scan result.
      const ids = trackingIds();
      fetch("/api/radar/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        keepalive: true,
        body: JSON.stringify({
          visitor_id: ids.visitor_id,
          visit_id: ids.visit_id,
          trade: input.trade,
          state: input.state,
          cert: input.cert,
          sizePref: input.sizePref,
          matchedCount: res.totalMatched ?? res.matches.length,
          shownCount: res.matches.length,
        }),
      }).catch(() => { /* analytics must never break Radar */ });
      // Owner 2026-10-26: a niche trade with nothing open ("siding") re-runs
      // once on its broader trade ("construction") instead of a dead end. A
      // zero result does not use the free search, so the retry is free too.
      const broader = !opts?.fallbackFrom && res.matches.length === 0 ? broaderRadarTrade(input.trade) : null;
      if (broader) {
        trackEvent("radar_trade_fallback", `${input.trade.slice(0, 60)}>${broader}`);
        setTrade(broader);
        runScan({ ...input, trade: broader }, { ...opts, fallbackFrom: input.trade });
        return;
      }
      setScan({
        status: "done",
        matches: res.matches,
        certLabel: res.certLabel,
        sections: res.sections,
        intelTicket: res.intelTicket ?? null,
        freeSearchKept: res.freeSearchKept === true,
        totalMatched: res.totalMatched,
        emailUnlocked: res.emailUnlocked === true,
        previewLimit: typeof res.previewLimit === "number" ? res.previewLimit : undefined,
        paidMember: res.paidMember,
        localMatched: res.localMatched,
      });
      setRestoredResults(false);
      setStep(3);
      // First-run guidance (owner rework 2026-09-26, PR-A, item 2): a real scan
      // just ran, so the banner is done for this browser — for good.
      saveRadarGuidanceDone();
      setGuidanceVisible(false);
    };

    const handleFailedScan = (error: unknown) => {
      // Failure path — clear the 15s timer, then guard against unmount.
      scanRaceRef.current?.clearTimer();
      if (scanCancelledRef.current) return;
      if (flashTimer) window.clearTimeout(flashTimer);
      // NEVER an honest-zero result: a failed request only ever lands on the
      // error/retry screen, with the cause logged for the funnel.
      setScan({ status: "error" });
      setStep(3);
      trackEvent(
        "radar_scan_failed",
        error instanceof Error && error.message === RADAR_SCAN_TIMEOUT_ERROR
          ? "timeout"
          : "request_error",
      );
    };

    // Small real processing pause so the "scanning" reveal reads as active work,
    // while the actual match computation happens server-side over live data.
    const t = window.setTimeout(() => {
      try {
        const race = raceRadarScan<ScanResult>(
          () =>
            runRadarScan({
              data: {
                trade: input.trade,
                state: input.state,
                cert: input.cert,
                sizePref: input.sizePref,
                unlock: opts?.unlock === true,
              },
            }),
          opts?.timeoutMs ?? RADAR_SCAN_TIMEOUT_MS,
        );
        scanRaceRef.current = race;
        race.promise.then(handleSuccessfulScan).catch(handleFailedScan);
      } catch (error) {
        // Synchronous throw from the invocation itself — same failure path,
        // so status can never remain "loading".
        handleFailedScan(error);
      }
    }, 1100);
    setFlashTimer(t);
    setStep(2);
  };

  const startScan = () => {
    if (!editing) return;
    // Owner 2026-11-03: an address typed into the trade box ("6511East…")
    // got "0 matches" three times; say what the box wants instead of searching.
    if (looksLikeAddress(trade)) {
      trackEvent("radar_address_in_trade", trade.trim().slice(0, 40));
      setAddressHint(true);
      document.getElementById("radar-trade")?.focus();
      return;
    }
    runScan({ trade: trade.trim(), state, cert: cert!, sizePref: sizePref! });
  };

  const confirmScan = () => {
    if (editing) return startScan();
    setTradeHint(true);
    document.getElementById("radar-trade")?.focus();
  };

  // RESULTS FIRST: a deep link with a trade scans once, on mount.
  const autoScanRanRef = useRef(false);
  useEffect(() => {
    if (!autoScan || autoScanRanRef.current) return;
    autoScanRanRef.current = true;
    const go = (st: string) => {
      trackEvent("radar_auto_scan", urlState ? urlState : st ? `geo_${st}` : "nationwide");
      runScan({ trade: urlTrade, state: st, cert: cert ?? DEFAULT_RADAR_CERT, sizePref: sizePref ?? DEFAULT_RADAR_SIZE });
    };
    if (urlState) {
      go(urlState);
      return;
    }
    // No state in the link (owner 2026-10-03): default to the visitor's own
    // approximate state so the first results are local. Never waits more than
    // 1.5 s; no state found means nationwide, exactly as before. The visitor
    // can change it under "Refine (optional)".
    withTimeout(getVisitorStateHint(), 1500).then((st) => {
      if (st) setState(st);
      go(st);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const track = (trade.trim() || "any");
  const stateLabel = state ? ` / ${state}` : "";

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <BasicUpgradeBar />
      <div className="mx-auto flex min-h-screen w-full max-w-xl flex-col px-5 py-4 sm:py-8">

        {step === 1 && (
          <section className="flex flex-1 flex-col py-2 sm:justify-center sm:py-8">
            <p className="text-xs font-semibold uppercase tracking-widest text-amber-400">Contract Radar</p>
            <h1 className="mt-2 text-xl font-bold leading-tight text-white sm:text-3xl">
              {opening.headline}
            </h1>
            {/* Phones (owner 2026-10-05): the long intro pushed the search
                button below the first screen; a short line stands in. */}
            <p className="mt-3 hidden text-sm leading-relaxed text-slate-300 sm:block">{opening.intro}</p>
            <p className="mt-2 text-sm leading-relaxed text-slate-300 sm:hidden">
              Tap your trade to see open bids. Free to search, no signup.
            </p>

            {/* Bids first (owner 2026-11-07): live bids before any questions. */}
            {!hasDeepLink && <BidsFirst signedIn={viewerChecked ? !!viewer : null} />}
            {!hasDeepLink && (
              <p className="mt-5 text-xs font-semibold uppercase tracking-widest text-slate-400">Or search your exact trade</p>
            )}

            {/* FIRST-SEARCH GUIDANCE (owner rework 2026-09-26, PR-A, item 2):
                ONE clear sentence + the two inputs the scan asks for + the note
                that search is free. Sits ABOVE the unchanged scan form; gone
                after the first successful scan or an explicit dismissal. */}
            {guidanceVisible && (
              <div className="mt-6 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-5 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-widest text-amber-400">
                      {FIRST_RUN_EYEBROW}
                    </p>
                    <p className="mt-1.5 text-sm font-semibold leading-relaxed text-white">
                      {FIRST_RUN_SENTENCE}
                    </p>
                    <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs font-medium text-slate-200">
                      {FIRST_RUN_INPUTS.map((input) => (
                        <li key={input} className="flex items-center gap-1.5">
                          <span className="text-amber-400" aria-hidden="true">•</span>
                          {input}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 text-xs text-amber-200/90">{FIRST_RUN_FREE_NOTE}</p>
                  </div>
                  <button
                    type="button"
                    aria-label="Dismiss"
                    onClick={dismissGuidance}
                    className="-mt-0.5 px-1 text-slate-400 transition-colors hover:text-slate-100"
                  >
                    ✕
                  </button>
                </div>
              </div>
            )}

            <div className="mt-5 flex flex-col gap-5 sm:mt-8 sm:gap-6">
              {/* Trade / NAICS */}
              <div>
                <label htmlFor="radar-trade" className="text-sm font-semibold text-slate-200">
                  1. Your trade
                </label>
                {/* One-tap trades (owner 2026-10-05): typing is slow on a phone. */}
                <div className="mt-2 flex flex-wrap gap-1.5 sm:gap-2" role="group" aria-label="Common trades">
                  {QUICK_TRADES.map((t) => (
                    <button
                      key={t.q}
                      type="button"
                      onClick={() => {
                        didInteract.current = true;
                        setTrade(t.q);
                        setTradeHint(false);
                        trackEvent("radar_quick_trade", t.q);
                        // Owner 2026-10-26: one tap searches (state already set,
                        // or nationwide); no second "See my matches" press.
                        runScan({ trade: t.q, state, cert: cert ?? DEFAULT_RADAR_CERT, sizePref: sizePref ?? DEFAULT_RADAR_SIZE });
                      }}
                      aria-pressed={trade.trim().toLowerCase() === t.q.toLowerCase()}
                      className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors sm:px-3 sm:py-1.5 sm:text-sm ${
                        trade.trim().toLowerCase() === t.q.toLowerCase()
                          ? "border-amber-400 bg-amber-500 text-slate-950"
                          : "border-slate-600 bg-slate-900 text-slate-200 hover:border-amber-400"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <input
                  id="radar-trade"
                  list="radar-naics-list"
                  value={trade}
                  onChange={(e) => {
                    didInteract.current = true;
                    setTrade(e.target.value);
                    setTradeHint(false);
                    setAddressHint(false);
                  }}
                  placeholder='Or type: HVAC or NAICS 238220'
                  className="mt-2 w-full rounded-2xl border-2 border-slate-700 bg-slate-900 px-5 py-3 text-base text-white placeholder:text-slate-500 sm:py-4 focus:border-amber-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                />
                <datalist id="radar-naics-list">
                  {TRADE_SUGGESTIONS.map(([value, text]) => (
                    <option key={value} value={value}>{text}</option>
                  ))}
                </datalist>
                {tradeHint && (
                  <p className="mt-2 text-sm font-medium text-amber-300" role="alert">
                    Pick a trade above or type one to see your matches.
                  </p>
                )}
                {addressHint && (
                  <p className="mt-2 text-sm font-medium text-amber-300" role="alert">
                    {ADDRESS_TIP}
                  </p>
                )}
              </div>

              {/* State */}
              <div>
                <label htmlFor="radar-state" className="text-sm font-semibold text-slate-200">
                  2. Your state
                </label>
                <select
                  id="radar-state"
                  value={state}
                  onChange={(e) => {
                    didInteract.current = true;
                    setState(e.target.value);
                  }}
                  className="mt-2 w-full rounded-2xl border-2 border-slate-700 bg-slate-900 px-5 py-3 text-base text-white focus:border-amber-500 sm:py-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                >
                  <option value="">Any state (nationwide)</option>
                  {US_PLACES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>

              {/* Certification + size: optional, collapsed (owner 2026-10-02:
                  two questions up front, refine later). */}
              <details className="max-sm:order-1 rounded-2xl border border-slate-700 bg-slate-900/70 px-5 py-4 text-sm text-slate-300">
                <summary className="cursor-pointer select-none">
                  <span className="font-semibold text-white">Refine (optional):</span>{" "}
                  {cert ? CERT_LABEL[cert] : "Small Business"} ·{" "}
                  {SIZE_OPTS.find((s) => s.id === sizePref)?.label ?? "Any size"}
                </summary>
              <div className="mt-4">
                <p className="text-sm font-semibold text-slate-200">Set-aside certification</p>
                <div role="list" className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {RADAR_CERTS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      role="listitem"
                      onClick={() => {
                        didInteract.current = true;
                        setCert(c);
                        trackEvent("radar_cert_selected", c);
                      }}
                      aria-pressed={cert === c}
                      className={`rounded-xl border-2 px-4 py-3 text-left text-sm font-semibold transition-all active:scale-[0.98] ${
                        cert === c
                          ? "border-amber-500 bg-amber-500/15 text-amber-300"
                          : "border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-500"
                      }`}
                    >
                      {CERT_LABEL[c]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Size */}
              <div className="mt-5">
                <p className="text-sm font-semibold text-slate-200">Contract size</p>
                <div role="list" className="mt-2 grid grid-cols-2 gap-2">
                  {SIZE_OPTS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      role="listitem"
                      onClick={() => {
                        didInteract.current = true;
                        setSizePref(s.id);
                        trackEvent("radar_size_selected", s.id);
                      }}
                      aria-pressed={sizePref === s.id}
                      className={`rounded-xl border-2 px-4 py-3 text-left transition-all active:scale-[0.98] ${
                        sizePref === s.id
                          ? "border-amber-500 bg-amber-500/15"
                          : "border-slate-700 bg-slate-900 hover:border-slate-500"
                      }`}
                    >
                      <span className="block text-sm font-semibold text-white">{s.label}</span>
                      <span className="block text-xs text-slate-400">{s.hint}</span>
                    </button>
                  ))}
                </div>
              </div>
              </details>

              {/* Always looks tappable (owner 2026-10-05: the dimmed button read as
                  broken). With no trade yet it points the visitor to the trade field. */}
              <button
                type="button"
                onClick={confirmScan}
                className="mt-2 w-full rounded-2xl bg-amber-500 px-6 py-4 text-base font-bold text-slate-950 shadow-lg transition-all hover:bg-amber-400 active:scale-[0.98]"
              >
                See my matches →
              </button>
              <p className="text-center text-xs text-slate-500">
                Scans live federal, state and local solicitations.
              </p>
            </div>
          </section>
        )}

        {step === 2 && (
          <section className="flex flex-1 flex-col justify-center py-10" aria-live="polite">
            <div className="rounded-2xl border-2 border-amber-500 bg-amber-500/10 px-6 py-12 text-center">
              <div className="mx-auto mb-4 flex h-12 w-12 animate-pulse items-center justify-center rounded-full border-2 border-amber-400 bg-slate-900 text-2xl">
                <span aria-hidden="true">📡</span>
              </div>
              <p className="text-2xl font-extrabold tracking-tight text-amber-400 sm:text-3xl">
                Finding open bids…
              </p>
              <p className="mt-3 text-sm text-slate-300">
                Looking for {trade.trim() ? `${trade.trim().slice(0, 40)} ` : ""}bids
                {state ? ` in ${STATE_NAMES[state] ?? state}` : " nationwide"}.
              </p>
            </div>
          </section>
        )}

        {step === 3 && scan.status === "paid_required" && (
          <section className="flex flex-1 flex-col justify-center py-10 text-center">
            <p className="text-xs font-semibold uppercase tracking-widest text-amber-400">
              Free Radar allowance used
            </p>
            <h2 className="mt-2 text-2xl font-bold text-white">
              {scan.signupRequired ? "Keep searching with Starter" : "Upgrade to keep searching with Radar"}
            </h2>
            <p className="mt-3 text-slate-300">
              {scan.signupRequired
                ? "You've used your free preview. Starter gives you unlimited Radar searches, every state and trade, and the daily bid email: $12 a month, or $90 a year."
                : "You've used the two Radar searches included with your free Basic account. Choose a paid plan for continued Radar access."}
            </p>
            <a href={scan.signupRequired ? radarSignupHref({ trade, state, cert, sizePref }, { cta: true, free: true }) : "/upgrade"}
              className="mt-6 rounded-2xl bg-amber-500 px-6 py-4 font-bold text-slate-950 hover:bg-amber-400">
              {scan.signupRequired ? "See Starter" : "Choose a paid plan"}
            </a>
            {scan.signupRequired && <a href="/login?redirect=%2Fradar" className="mt-6 text-sm text-slate-300 underline">Already have an account? Sign in</a>}
            <p className="mt-4 text-sm text-slate-400">All three government contracting courses remain free.</p>
          </section>
        )}

        {step === 3 && scan.status === "error" && (
          <section className="flex flex-1 flex-col justify-center py-10" role="alert">
            <p className="text-center text-amber-400">
              We couldn't scan the market right now. Please try again in a moment.
            </p>
            <button
              type="button"
              onClick={startScan}
              className="mx-auto mt-6 w-full rounded-2xl bg-amber-500 px-6 py-4 font-bold text-slate-950 hover:bg-amber-400"
            >
              Try again
            </button>
          </section>
        )}

        {step === 3 && scan.status === "done" && (
          <section className="flex flex-1 flex-col py-6">
            {restoredResults && isAnonymous && (
              <div className="mb-5 rounded-2xl border border-blue-400/40 bg-blue-500/10 p-4 sm:flex sm:items-center sm:justify-between sm:gap-4">
                <div>
                  <p className="font-bold text-white">Welcome back — your matches are still open.</p>
                  <p className="mt-1 text-sm text-blue-100/80">Starter keeps them, and emails you each new one at 6 AM.</p>
                </div>
                <a
                  href={radarSignupHref({ trade, state, cert, sizePref }, { cta: true })}
                  onClick={() => trackEvent("radar_restored_signup_clicked", scan.certLabel)}
                  className="mt-3 inline-flex shrink-0 items-center justify-center rounded-xl bg-blue-500 px-4 py-3 text-sm font-bold text-white hover:bg-blue-400 sm:mt-0"
                >
                  Save these matches with Starter →
                </a>
              </div>
            )}
            <button
              type="button"
              onClick={() => { setStep(1); setScan({ status: "idle" }); setRestoredResults(false); setRevealed(0); setNudgeDismissed(false); }}
              className="self-start text-sm text-slate-400 hover:text-slate-200"
            >
              ← Adjust my answers
            </button>
            <div className="mt-4 flex items-end justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-white sm:text-2xl">Your top matches</h2>
                {fallbackFrom && (
                  <p className="mt-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-100">
                    No open &ldquo;{/^\d{6}$/.test(fallbackFrom) && NAICS_NAMES[fallbackFrom] ? `${NAICS_NAMES[fallbackFrom]} (${fallbackFrom})` : fallbackFrom.slice(0, 40)}&rdquo; bids right now, so here are {tradeLabel(trade)} bids,
                    which often include that work.
                  </p>
                )}
                <p className="mt-1 text-sm text-slate-400">
                  {scan.certLabel}{stateLabel} · {tradeLabel(track)}
                </p>
                {/* The search limit, shown with the results rather than above the
                    form (owner 2026-10-19: 87% of /radar visitors never searched;
                    "1 search" up front made people hold back). Same constants the
                    server gate enforces, so the wall is still never a surprise. */}
                {isAnonymous && (
                  <p className="mt-1 text-xs font-semibold text-amber-300">
                    {locked > 0
                      ? `${state && localKnown ? `${localMatches} open bids in ${STATE_NAMES[state] ?? state}${nationwideMatches ? ` (+${nationwideMatches} nationwide)` : ""}` : `${totalMatches} open bids found`}. ${freeCap === 1 ? "Your best one is" : `Your best ${Math.min(freeCap, totalMatches)} are`} free below.`
                      : `Without an account: ${FREE_RADAR_PREVIEW_SCANS === 1 ? "1 search" : `${FREE_RADAR_PREVIEW_SCANS} searches a day`}, ${FREE_ANONYMOUS_RADAR_RESULTS === 1 ? "your top match" : `up to ${FREE_ANONYMOUS_RADAR_RESULTS} matches`}.`}
                  </p>
                )}
                {!isAnonymous && scan.paidMember === false && (scan.localMatched ?? 0) > 0 && (
                  <a
                    href="/upgrade?plan=starter"
                    onClick={() => trackEvent("radar_pass_offer_click", `${trade}|${state}`)}
                    className="mt-3 block rounded-xl border border-amber-400/50 bg-amber-500/15 px-4 py-3 text-sm text-amber-50 hover:bg-amber-500/25"
                  >
                    📬 <b>{passOfferCount(scan.localMatched ?? 0)} open {tradeLabel(track).replace(/["“”]/g, "")} bids{state ? ` in ${STATE_NAMES[state] ?? state}` : ""} right now.</b>{" "}
                    Get every new one at 6 AM: <b className="text-amber-300">${STARTER_FIRST_MONTH_PRICE} a month →</b>
                  </a>
                )}
              </div>
              {state !== "" && !isAnonymous ? (
                <span className="shrink-0 text-right text-xs font-semibold text-amber-400">
                  {(scan.sections?.local ?? []).length} local ·{" "}
                  {(scan.sections?.nationwide ?? []).length} nationwide · Related:{" "}
                  {(scan.sections?.related ?? []).filter((m) => setAsideUnderCert(cert, m.set_aside)).length}
                </span>
              ) : (
                <span className="text-xs font-semibold text-amber-400">
                  {state && localKnown
                    ? `${localMatches} in ${STATE_NAMES[state] ?? state}${nationwideMatches ? ` · ${nationwideMatches} nationwide` : ""}`
                    : `${totalMatches} found`}
                </span>
              )}
            </div>
{/* THREE-WAY BUCKETS (owner v6.1): LOCAL / NATIONWIDE / RELATED are
                separate, explicitly labeled sections. Nationwide rows are kept
                for every state by design and carry the per-card "Open
                nationwide" label; related items are adjacent work and are NEVER
                default janitorial/trucking matches. */}
            {/* Owner 2026-11-02 (design critique): anonymous visitors saw the free
                card twice (here and in the anonymous block). Their card renders
                once, below; this section stays only to say "nothing local". */}
            {state !== "" && !(isAnonymous && (scan.sections?.local ?? []).length > 0) && (
              <section
                aria-label={`${STATE_CODE_TO_NAME[state] ?? state}-local opportunities`}
                className="mt-6 rounded-2xl border border-slate-700 bg-slate-900/50 px-5 py-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-bold uppercase tracking-wide text-slate-200">
                    📍 {STATE_CODE_TO_NAME[state] ?? state}-local opportunities
                  </h3>
                  <span className="text-xs font-semibold text-slate-400">
                    {(scan.sections?.local ?? []).length} found
                  </span>
                </div>
                {scan.sections && scan.sections.local.length > 0 ? (
                  <div className="mt-4 flex flex-col gap-4">
                    {scan.sections.local.map((m, i) => (
                      <RadarCard
                        key={m.id}
                        match={m}
                        intel={matchIntel[m.id]}
                        certLabel={scan.certLabel}
                        index={i + 1}
                        total={scan.sections.local.length}
                        trade={trade}
                        state={state}
                        cert={cert}
                        sizePref={sizePref}
                        user={viewer}
                        showSaveInvite={fromLearn}
                        bestMatch={m.id === bestMatchId}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="mt-2 text-sm leading-relaxed text-slate-300">
                    Nothing open in {STATE_CODE_TO_NAME[state] ?? state}
                    {trade.trim() ? ` for "${trade.trim()}"` : ""} right now. Here&apos;s what&apos;s
                    open nationwide, with more options near you below.
                  </p>
                )}
              </section>
            )}
            {state !== "" && !isAnonymous && (scan.sections?.nationwide ?? []).length > 0 && (
              <div className="mt-8 flex items-center justify-between gap-3">
                <h3 className="text-sm font-bold uppercase tracking-wide text-slate-200">
                  🌎 Open nationwide
                </h3>
                <span className="text-xs font-semibold text-amber-400">
                  {(scan.sections?.nationwide ?? []).length} found
                </span>
              </div>
            )}
            {(() => {
              const again = isAnonymous && scan.matches.length > 0 ? repeatSearchOffer(repeatCount, trade.trim(), state ? (STATE_NAMES[state] ?? state) : null) : null;
              if (!again) return null;
              return (
                <a
                  href="/upgrade?plan=starter"
                  onClick={(e) => {
                    e.preventDefault();
                    trackEvent("radar_repeat_offer_click", `${trade}|${state}|${repeatCount}`);
                    void redirectToCheckout("starter");
                  }}
                  className="mb-4 block rounded-xl border border-amber-400/60 bg-amber-500/15 px-4 py-4 text-amber-50 hover:bg-amber-500/25"
                >
                  <span className="block text-base font-bold">{again.headline}</span>
                  <span className="mt-1 block text-sm text-amber-100">{again.detail}</span>
                  <span className="mt-3 inline-block rounded-lg bg-amber-400 px-4 py-2.5 text-sm font-bold text-slate-950">{again.button}</span>
                </a>
              );
            })()}
            {/* PR1 (owner 2026-09-07): anonymous visitors see their first
                FREE_ANONYMOUS_RADAR_RESULTS REAL matches up front on the results
                screen (no mid-flow gate). The lined count is always the real
                total; the per-card "of N" index uses the visible cap so a
                4th+ match can never claim "of 3". */}
            {scan.matches.length > 0 && (
              <p className="mt-3 text-xs font-medium text-slate-500">
                {isAnonymous && freeCap === 0
                  ? `${totalMatches} ${totalMatches === 1 ? "match is" : "matches are"} waiting. The free preview ends after three visits for the same search.`
                  : isAnonymous
                  ? Math.min(scan.matches.length, freeCap) === 1
                    ? "Here's your best match"
                    : `Here are your best ${Math.min(scan.matches.length, freeCap)} matches`
                  : state !== ""
                    ? `${(scan.sections?.local ?? []).length} local · ${(scan.sections?.nationwide ?? []).length} nationwide opportunities`
                    : `${scan.matches.length} ${scan.matches.length === 1 ? "match" : "matches"} found for you`}
              </p>
            )}

            <CoopCallout trade={trade} />

            {scan.matches.length === 0 && (
              <div className="mt-8 rounded-2xl border border-dashed border-slate-700 bg-slate-900/60 px-5 py-10 text-center text-sm text-slate-300">
                <p className="text-base font-semibold text-white">No strong matches yet.</p>
                <p className="mx-auto mt-2 max-w-md text-slate-300">
                  {trade.trim() && !isKnownTrade(trade)
                    ? notATradeLine(trade)
                    : state
                      ? `Nothing open for ${trade.trim() || "this search"} in ${STATE_NAMES[state] ?? state} right now. Try every state.`
                      : "Try a different trade or a related one."}
                </p>
                {/* Owner 2026-10-11: a zero result does not use the free search
                    (runRadarScan), so the visitor can still try again. */}
                {scan.freeSearchKept && (
                  <p className="mx-auto mt-2 max-w-md text-xs font-semibold text-amber-400">
                    This search didn't use your free search.
                  </p>
                )}
                {/* Owner 2026-10-05 (Lehi, UT visitor: security guard in Utah, zero
                    matches, left): one tap to the same trade nationwide. */}
                {state && trade.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      trackEvent("radar_zero_nationwide", `${trade.trim()}|${state}`);
                      setState("");
                      runScan({ trade: trade.trim(), state: "", cert: cert ?? DEFAULT_RADAR_CERT, sizePref: sizePref ?? DEFAULT_RADAR_SIZE });
                    }}
                    className="mt-6 w-full rounded-2xl bg-amber-500 px-6 py-3 text-base font-bold text-slate-950 shadow-lg transition-all hover:bg-amber-400 active:scale-[0.98]"
                  >
                    See {trade.trim().slice(0, 40)} contracts nationwide →
                  </button>
                )}
                {/* Owner 2026-11-16 ("what can we do to get more searches?"): nearly half of searches found
                    nothing and the visitor left. Show what IS open in their state, with real counts. */}
                {state && (
                  <ZeroOpenInState
                    state={state}
                    searched={trade.trim()}
                    onPick={(t) => {
                      trackEvent("radar_zero_open_in_state", `${t}|${state}`);
                      setTrade(t);
                      runScan({ trade: t, state, cert: cert ?? DEFAULT_RADAR_CERT, sizePref: sizePref ?? DEFAULT_RADAR_SIZE });
                    }}
                  />
                )}
                {/* Owner 2026-12-18: a building-trade search with no government bid in VA, MD or DC names the private list. */}
                {(() => {
                  const offer = zeroPrivateOffer(state, trade);
                  return offer ? (
                    <a
                      href={offer.href}
                      onClick={() => trackEvent("radar_zero_private_click", `${trade.trim()}|${state}`)}
                      className="mt-6 block rounded-2xl border border-amber-400 bg-amber-50 px-5 py-4 text-left text-slate-900 no-underline hover:bg-amber-100"
                    >
                      <span className="block text-base font-bold">{offer.head}</span>
                      <span className="mt-1 block text-sm text-slate-700">{offer.body}</span>
                      <span className="mt-2 block text-sm font-bold text-blue-700">See the Private Projects List →</span>
                    </a>
                  ) : null;
                })()}
                <button
                  type="button"
                  onClick={() => { setStep(1); setScan({ status: "idle" }); setRestoredResults(false); setRevealed(0); setNudgeDismissed(false); }}
                  className="mt-6 w-full rounded-2xl border border-slate-600 bg-slate-800 px-6 py-3 text-base font-bold text-white transition-all hover:bg-slate-700 active:scale-[0.98]"
                >
                  Adjust Radar
                </button>
              </div>
            )}

            {/* ANONYMOUS results (PR1): the first min(total, free cap) REAL
                matches render up front; the locked-results card renders ONLY
                when real matches exceed the cap (never a manufactured wall). */}
            {/* FEW-MATCHES OFFER (owner 2026-10-02): 1..=3 real matches means
                nothing is locked, so the email alert for NEW matches leads the
                results instead of sitting under them. */}
            {isAnonymous && scan.matches.length > 0 && locked === 0 && (
              <MatchAlertsCard
                certLabel={scan.certLabel}
                trade={trade}
                state={state}
                cert={cert ?? ""}
                sizePref={sizePref ?? ""}
                fewMatches={scan.matches.length}
              />
            )}
            {isAnonymous && scan.matches.length > 0 && (
              <div className="mt-6 flex flex-col gap-5">
                {/* Owner 2026-11-11 (152 saw an email ask in a week, 4 gave one): the field itself is
                    the first thing under the count, not a bar that scrolls to a card under three
                    full bid cards. The full card stays at the bottom. */}
                {locked > 0 && (
                  <EmailUnlockCard
                    compact
                    shown={visibleCount}
                    total={totalMatches}
                    locked={locked}
                    trade={trade}
                    state={state}
                    cert={cert ?? ""}
                    sizePref={sizePref ?? ""}
                    signupHref={radarSignupHref({ trade, state, cert, sizePref }, { unlock: true })}
                    onUnlocked={() => runScan({ trade: trade.trim(), state, cert: cert!, sizePref: sizePref! }, { unlock: true })}
                  />
                )}
                {/* Owner 2026-12-02 ("yes"): the $19 offer sat under three full bid cards and had no taps in
                    30 days; three in four Radar searchers are on a phone. It now comes before the cards. */}
                {(locked > 0 || emailUnlocked) && (() => {
                  const pitch = radarPassPitch({
                    total: totalMatches,
                    waiting,
                    unlocked: emailUnlocked,
                    trade: tradeLabel(track).replace(/["“”]/g, ""),
                    stateName: state ? (STATE_NAMES[state] ?? state) : null,
                    facts: scan.status === "done" ? (scan.passFacts ?? null) : null,
                  });
                  return (
                  <a
                    href="/upgrade?plan=starter"
                    onClick={(e) => {
                      // Pay first, account after (CEO 2026-10-22): straight to Stripe.
                      e.preventDefault();
                      trackEvent("radar_anon_pass_offer_click", `${trade}|${state}|${emailUnlocked ? "unlocked" : "locked"}`);
                      void redirectToCheckout("starter");
                    }}
                    className="block rounded-xl border border-amber-400/60 bg-amber-500/15 px-4 py-4 text-amber-50 hover:bg-amber-500/25"
                  >
                    <span className="block text-base font-bold">{pitch.headline}</span>
                    <span className="mt-1 block text-sm text-amber-100">{pitch.detail}</span>
                    <span className="mt-3 inline-block rounded-lg bg-amber-400 px-4 py-2.5 text-sm font-bold text-slate-950">
                      ${STARTER_FIRST_MONTH_PRICE} a month →
                    </span>
                    <CheckoutTrust tone="dark" className="mt-2" />
                  </a>
                  );
                })()}
                {/* Bid Prep (owner 2026-11-17, "we should push the bid prep offer"): said once, above the results. */}
                {scan.matches.length > 0 ? (
                  <a
                    href="/prep?source=radar"
                    onClick={() => trackEvent("radar_bid_prep_click", "results")}
                    className="block rounded-xl border border-emerald-500/60 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-100 hover:border-emerald-400"
                  >
                    <span className="font-bold">Hate the paperwork? We prepare the bid for you · {BID_PREP_PRICE} one time.</span>{" "}
                    Open a state or local bid below and press "Prepare this bid for me" →
                  </a>
                ) : null}
                {scan.matches.slice(0, visibleCount).map((m, i) => (
                  <RadarCard
                    key={m.id}
                    match={m}
                    intel={matchIntel[m.id]}
                    certLabel={scan.certLabel}
                    index={i + 1}
                    total={totalMatches}
                    trade={trade}
                    state={state}
                    cert={cert}
                    sizePref={sizePref}
                    user={viewer}
                        showSaveInvite={fromLearn}
                    bestMatch={m.id === bestMatchId}
                  />
                ))}
                {/* Owner 2026-11-02 (design critique): the visitor's moment of most
                    interest is right after the free bid, and no price was shown. */}
                {/* Owner 2026-11-09 (about 3% of searchers clicked buy): the offer names their own
                    results and stays after an email unlock, when they have seen the whole list. */}
                {emailUnlocked && <ConfirmEmailNudge />}
                {locked > 0 && <LockedMatchPreview locked={waiting} />}
                {/* Email unlock (owner 2026-10-23): of 28 visitors sent from
                    here to the full signup page in 30 days, 2 signed up. An
                    email alone now shows every match of this search, on this
                    page; the account comes after they have seen the bids. */}
                {locked > 0 && (
                  <EmailUnlockCard
                    locked={locked}
                    trade={trade}
                    state={state}
                    cert={cert ?? ""}
                    sizePref={sizePref ?? ""}
                    signupHref={radarSignupHref({ trade, state, cert, sizePref }, { unlock: true })}
                    onUnlocked={() => runScan({ trade: trade.trim(), state, cert: cert!, sizePref: sizePref! }, { unlock: true })}
                  />
                )}
                {/* Owner 09-09 (the ONE authorized exception to the frozen
                    experiment): anonymous visitors with 1..=3 real matches see
                    ALL of them — no locked card — so give them the signup CTA
                    here instead (never authenticated, never 0 matches, never
                    >3 — those keep the locked card above unchanged). */}
                {locked === 0 && (
                  <RadarResultsCta
                    certLabel={scan.certLabel}
                    totalFound={totalMatches}
                    trade={trade}
                    state={state}
                    cert={cert}
                    sizePref={sizePref}
                  />
                )}
              </div>
            )}

            {/* AUTHENTICATED results (normal entitlement — NEVER gated): reveal
                one at a time, unbounded by the anonymous free cap. */}
            {!isAnonymous && scan.matches.length > 0 && revealed < scan.matches.length && (
              <div className="mt-6">
                <RadarCard
                  match={scan.matches[revealed]}
                  intel={matchIntel[scan.matches[revealed].id]}
                  certLabel={scan.certLabel}
                  index={revealed + 1}
                  total={scan.matches.length}
                  trade={trade}
                  state={state}
                  cert={cert}
                  sizePref={sizePref}
                  user={viewer}
                        showSaveInvite={fromLearn}
                  bestMatch={scan.matches[revealed].id === bestMatchId}
                />
                {revealed < scan.matches.length - 1 ? (
                  <button
                    type="button"
                    onClick={handleRevealNext}
                    className="mt-5 w-full rounded-2xl bg-amber-500 px-6 py-4 text-base font-bold text-slate-950 shadow-lg transition-all hover:bg-amber-400 active:scale-[0.98]"
                  >
                    Reveal my next match →
                  </button>
                ) : null}
              </div>
            )}
            {/* "Save your matches" — anonymous email opt-in (option A). Shows only
                for ANONYMOUS visitors on a COMPLETED scan with matches (post-scan
                results screen), is optional/dismissible, never a wall, and requires
                no account. Converts the bounce dead-end into an opted-in contact. */}
            {isAnonymous && scan.matches.length > 0 && locked === 0 && (
              <SaveMatchesCard
                certLabel={scan.certLabel}
                trade={trade}
                state={state}
                cert={cert ?? ""}
                sizePref={sizePref ?? ""}
                matchedCount={scan.matches.length}
              />
            )}
            {/* The email unlock card above already asks for the email (and
                signs it up for new-match emails), so the separate "by email
                instead?" alert card no longer shows under locked results. */}
            {/* Owner 2026-10-26: share buttons and the account nudge sat above the
                first bid, pushing it below the fold on a phone; they follow the bids. */}
            {scan.matches.length > 0 && <ShareResultsButton trade={trade} state={state} />}

            {/* Soft, NON-BLOCKING nudge — appears after the FIRST match is revealed.
                Dismissible; never a hard gate. The full locked-results card still
                only appears past the free cap (anonymous, real matches > cap).
                F2 (funnel QA 2026-09-26): ANONYMOUS ONLY — a just-signed-up user
                landed on /radar?first_run=1 by definition already has an account,
                so asking them to "Choose a plan" above the Save Opportunity
                primary was both confusing and wrong. Signed-in users never see it. */}
            {isAnonymous && scan.matches.length > 0 && locked === 0 && revealed >= 0 && !nudgeDismissed && (
              <div className="mt-5 flex items-start justify-between gap-3 rounded-xl border border-amber-500/40 bg-slate-900 px-4 py-3">
                <p className="text-sm leading-relaxed text-slate-200">
                  <span className="font-semibold text-amber-400">Keep these matches.</span>{" "}
                  Create your account to save opportunities and get deadline alerts.
                </p>
                <div className="flex shrink-0 items-center gap-2">
                  <a
                    href={radarSignupHref({ trade, state, cert, sizePref })}
                    onClick={() => trackEvent("radar_nudge_cta", scan.certLabel)}
                    className="whitespace-nowrap rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400"
                  >
                    Create account
                  </a>
                  <button
                    type="button"
                    aria-label="Dismiss"
                    onClick={() => { setNudgeDismissed(true); trackEvent("radar_nudge_dismiss", scan.certLabel); }}
                    className="px-1 text-slate-400 transition-colors hover:text-slate-200"
                  >
                    ✕
                  </button>
                </div>
              </div>
            )}
            {wantsRadarMore(localKnown ? localMatches : scan.matches.length, state) && (
              <RadarMoreOptions
                trade={trade.trim()}
                state={state}
                onPickState={(s) => {
                  trackEvent("radar_more_nearby", `${trade.trim()}|${state}>${s}`);
                  setState(s);
                  runScan({ trade: trade.trim(), state: s, cert: cert ?? DEFAULT_RADAR_CERT, sizePref: sizePref ?? DEFAULT_RADAR_SIZE });
                }}
              />
            )}
            {/* RELATED opportunities (owner v6.1) — adjacent work in the
                requested state, explicitly labeled, NEVER default matches. An
                empty section is an honest, documented outcome (current data/
                cert filters may legitimately leave it empty). */}
            {state !== "" && (scan.sections?.related ?? []).length > 0 && (
              <section
                aria-label="Related opportunities"
                className="mt-8 rounded-2xl border border-dashed border-amber-500/40 bg-slate-900/40 px-5 py-5"
              >
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-bold uppercase tracking-wide text-amber-300">
                    Related opportunities
                  </h3>
                  <span className="text-xs font-semibold text-slate-400">
                    {(scan.sections?.related ?? []).length}{" "}
                    {scan.sections && scan.sections.related.length === 1 ? "item" : "items"}
                  </span>
                </div>
                {scan.sections && scan.sections.related.length > 0 ? (
                  <div className="mt-3 flex flex-col gap-3">
                    {scan.sections.related.map((m) => (
                      <article
                        key={m.id}
                        className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-3"
                      >
                        <p className="text-sm font-semibold text-white">{cleanBidTitle(m.title).title || m.title}</p>
                        <p className="mt-1 text-xs text-slate-400">
                          {displayPlaceOfPerformance(m.title, m.location, m.agency) ??
                            "Place of performance not specified"}
                          {m.agency ? ` · ${agencyDisplay(m.agency) ?? m.agency}` : ""}
                          {m.due_date
                            ? ` · Due ${dueDayText(m.due_date)}`
                            : ""}
                        </p>
                        {m.reasons.slice(0, 2).map((r) => (
                          <p key={r} className="mt-1 text-xs text-slate-300">
                            {r}
                          </p>
                        ))}
                      </article>
                    ))}
                    <p className="mt-1 text-xs text-slate-500">
                      Adjacent work is shown ONLY here — it is never a default{" "}
                      {`"${trade.trim() || "trade"}"`} match.
                    </p>
                  </div>
                ) : (
                  <p className="mt-2 text-sm leading-relaxed text-slate-300">
                    No adjacent work currently matches in {STATE_CODE_TO_NAME[state] ?? state} —
                    an honest, documented outcome for this trade/state right now.
                  </p>
                )}
              </section>
            )}
            {/* Owner 2026-11-09: federal bids that name no set-aside, listed apart and never in the
                small-business counts above. */}
            {trade.trim() !== "" && <OpenToAllBids trade={trade.trim()} state={state} where="radar" />}
          </section>
        )}

        {/* Secondary paths, below the scan so the form is the first thing on the
            page (the shared SiteHeader above already links home). */}
        <nav aria-label="Other ways to find work" className="mt-auto flex flex-col gap-3 border-t border-slate-800 pt-6">
          <a href="/subcontracts" className="self-start text-sm font-semibold text-sky-300 hover:text-white">
            Browse verified subcontracting opportunities →
          </a>
          <a href="/forecasts" className="self-start text-sm font-semibold text-sky-300 hover:text-white">
            Explore upcoming procurement forecasts →
          </a>
        </nav>
      </div>
      {/* The Contrax app install prompt for phone visitors (owner 2026-11-07). */}
      <AppInstallBanner where="radar" />
    </main>
  );
}

function tradeLabel(t: string): string {
  if (!t || t === "any") return "broad market";
  return `"${t}"`;
}

/**
 * LAZY INCUMBENT-INTEL HOOK (owner 09-16) — the client half of the fix.
 *
 * The scan returns matches immediately and ships NO intel; this hook fills it in
 * AFTER the results render, per DISPLAYED opportunity (the free ≤3 the scan
 * minted a ticket for — the same matches that were enriched before), through the
 * bounded getRadarMatchIntel server fn. Every card state is one of
 * loading / ok / none / unavailable; the "loading" state is bounded client-side
 * by RADAR_INTEL_CLIENT_TIMEOUT_MS (~/lib/radar-intel), so a card can never sit
 * in a loading state and no request can hang. The 15 s scan cap is untouched.
 *
 * EXPORTED (owner 09-16) so any other Radar surface reuses THIS hook and the
 * getRadarMatchIntel server fn instead of growing a parallel loader. Only the first
 * FREE_ANONYMOUS_RADAR_RESULTS ids - the ones the scan's signed intel ticket
 * covers - are ever requested, so gated cards still cost zero requests.
 */
export function useRadarIntel(
  matches: RadarMatch[],
  intelTicket: string | null,
): Record<number, MatchIntelState> {
  const [intel, setIntel] = useState<Record<number, MatchIntelState>>({});
  // Bounded, serializable dependency: the entitled (first ≤3) match ids.
  const eligibleIds = matches.slice(0, FREE_ANONYMOUS_RADAR_RESULTS).map((m) => m.id);
  const eligibleKey = eligibleIds.join(",");
  useEffect(() => {
    if (!SHOW_FREE_INCUMBENT || !eligibleKey) return;
    const ids = eligibleKey.split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);
    if (!ids.length) return;
    if (!intelTicket) {
      // No entitlement ticket (e.g. missing server configuration): honest
      // "unavailable" — never a fabricated "no previous winner".
      setIntel(Object.fromEntries(ids.map((id) => [id, { status: "unavailable" as MatchIntelStatus, intel: null }])));
      return;
    }
    let cancelled = false;
    setIntel(Object.fromEntries(ids.map((id) => [id, { status: "loading" as MatchIntelStatus, intel: null }])));
    const ticket = intelTicket;
    for (const id of ids) {
      loadRadarIntel(() => getRadarMatchIntel({ data: { bidId: id, ticket } })).then((state) => {
        if (cancelled) return;
        setIntel((prev) => ({ ...prev, [id]: state }));
      });
    }
    return () => { cancelled = true; };
  }, [eligibleKey, intelTicket]);
  return intel;
}

/**
 * The Important-requirements body for a match that states no requirements.
 *
 * ANONYMOUS-ONLY signup CTA (funnel-QA copy fix, owner green-lit 2026-09-28):
 * an anonymous visitor keeps the exact signup line this block has always
 * rendered; a SIGNED-IN viewer gets the same honest pointer with NO
 * create-account link (they already have an account). The guard is computed by
 * the card (`isAnonymousViewer`, below) and passed in, so the rule is testable
 * without a router — this component renders nothing else, and the card's own
 * actions are untouched.
 */
export function RequirementsFallback({
  anonymous,
  signupHref,
  bidId,
}: {
  /** True only for a viewer with no account (see RadarCard's isAnonymousViewer). */
  anonymous: boolean;
  /** The /signup handoff built by radarSignupHref (anonymous branch only). */
  signupHref: string;
  bidId: number;
}) {
  if (!anonymous) {
    return (
      <p className="text-sm text-slate-300">
        Full requirements are listed in the original solicitation.
      </p>
    );
  }
  return (
    <p className="text-sm text-slate-300">
      Full requirements are listed in the original solicitation —{" "}
      <a
        href={signupHref}
        onClick={() => trackEvent("radar_requirements_cta", String(bidId))}
        className="font-semibold text-amber-400 hover:text-amber-300"
      >
        choose a plan with AI briefs to analyze the complete document
      </a>
      .
    </p>
  );
}
export function RadarCard({
  match,
  certLabel,
  index,
  total,
  trade,
  state,
  cert,
  sizePref,
  intel,
  user = null,
  bestMatch = false,
  showSaveInvite = false,
}: {
  match: RadarMatch;
  certLabel: string;
  index: number;
  /** Lazy incumbent-intel state for THIS card (owner 09-16). Absent for cards
   *  that are not entitled to / not part of the lazy load (Related section,
   *  gated matches) — they keep the honest "not available" placeholder. */
  intel?: MatchIntelState;
  /** How many matches this card is part of (real count; anonymous visitors see
   *  min(total, FREE_ANONYMOUS_RADAR_RESULTS) up front). */
  total: number;
  trade: string;
  state: string;
  cert: RadarCertId | null;
  sizePref: SizeId | null;
  /**
   * OWNER REWORK 2026-09-26 (PR-A) — the signed-in viewer, resolved client-side
   * by RadarLanding. NON-NULL ⇒ this card's primary action is "Save Opportunity"
   * (the existing SaveToPipeline, compact + labelled) and a successful save
   * shows the owner-verbatim tracking prompt. NULL/absent (every anonymous card,
   * and any other caller) ⇒ the card renders exactly as before.
   */
  user?: AuthUser | null;
  /**
   * Item 3 — the top-ranked match (matches[0], the server's score order):
   * badge + a subtle accent on THIS card only. Never reorders anything.
   */
  bestMatch?: boolean;
  /** Learners can create a free account to save a real opportunity. */
  showSaveInvite?: boolean;
}) {
  // Item 5 — the post-save tracking confirmation for THIS card (set by the
  // SaveToPipeline success hook below).
  const [trackedPrompt, setTrackedPrompt] = useState(false);
  const due = dueDayText(match.due_date);
  // v6.2: the REAL place of performance + whether this card is in the
  // nationwide-eligibility bucket (never a location claim — see the tag below).
  // Owner 09-14: a national-scope location is never state-local — the card's
  // "nationalwide" eligibility tag must show even when the buyer/agency field
  // names the requested state. Same single source of truth as the bucketing that
  // put this card in the local/nationwide section (matchGeographyBucket), so the
  // tag, the section and the score can never disagree; the narrow
  // agency-jurisdiction rule (Ohio Phase 3) flows through it.
  const isStateLocal = matchGeographyBucket(state, match.location, match.agency) === "local";
  const place = displayPlaceOfPerformance(match.title, match.location, match.agency);
  // Readable title for display (owner 2026-10-04); the stored title is unchanged.
  const shownTitle = cleanBidTitle(match.title);
  const courierSubtype = isCourierFamilyNaics(match.naics_code) && !tradeExpresslyCourier(trade);
  const rawVal = (match.estimated_value || "").trim();
  const VALUE_PLACEHOLDER = /^(not specified|not available|n\/a|unknown|tbd|none|to be determined|available upon request|see solicitation)$/i;
  const value =
    match.estimated_value_num != null
      ? money(match.estimated_value_num)
      : rawVal && !VALUE_PLACEHOLDER.test(rawVal)
        ? rawVal
        : null;

  // SIGNED-IN vs ANONYMOUS (funnel-QA fix 2026-09-28): the "sign up free to
  // analyze the complete document" CTA in the Important requirements block must
  // never be shown to a viewer who already has an account. Same anonymous
  // detector as the F2 first-run nudge (`!getTrackingUser()`), AND-ed with this
  // card's own server/client-resolved `user` prop so a signed-in viewer can
  // never see a create-account CTA (even if the tracking identity has not
  // resolved yet). A signed-in viewer keeps the honest pointer to the original
  // solicitation; the action itself (the full bid page + the notice link) stays
  // available to everyone.
  const isAnonymousViewer = !user && !getTrackingUser();
  // Item 3: presentation-only accent on the best-match card. The NON-best-match
  // class string is byte-for-byte the one this card has always rendered, so
  // every anonymous card is untouched.
  const cardClass = bestMatch
    ? "overflow-hidden rounded-2xl border border-amber-400/70 bg-slate-900 ring-1 ring-inset ring-amber-400/30"
    : "overflow-hidden rounded-2xl border border-slate-700 bg-slate-900";

  return (
    <article className={cardClass} aria-label={`Match ${index} — ${match.title}`}>
      <div className="flex items-center justify-between gap-3 border-b border-slate-800 bg-gradient-to-r from-amber-500/15 to-transparent px-5 py-4">
        <div>
          {bestMatch && (
            <p className="mb-1">
              <span className="inline-flex items-center rounded-full border border-amber-400/60 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-300">
                {BEST_MATCH_BADGE}
              </span>
            </p>
          )}
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-400">Match {index} of {total}</p>
          <p className={`mt-0.5 text-lg font-extrabold text-white ${match.score >= 80 ? "text-emerald-300" : match.score >= 65 ? "text-amber-300" : "text-blue-300"}`}>
            {match.score_label} — {match.score}%
          </p>
        </div>
        {match.days_remaining != null && (
          <div className="rounded-xl bg-slate-800 px-3 py-2 text-center">
            <p className="text-xl font-extrabold text-white">{match.days_remaining}</p>
            <p className="text-[10px] uppercase tracking-wide text-slate-400">
              {match.days_remaining === 1 ? "day" : "days"} left
            </p>
          </div>
        )}
      </div>

      <div className="px-5 py-4">
        {/* Contrax Learning ⚡ memory (Professional+ only — server-gated, PAID-ONLY).
            One line + the real % from the user's own autopsied loss. */}
        {match.learned && (
          <div className="mb-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3">
            <p className="text-sm font-semibold text-amber-300">⚡ Contrax learned from your previous loss</p>
            <p className="mt-1 text-xs leading-relaxed text-amber-100/90">
              This opportunity resembles the contract you lost in {match.learned.month}. Your previous bid was{" "}
              {match.learned.priceDiffPct.toFixed(1)}% {match.learned.direction} the winning price. Suggested action:{" "}
              {match.learned.direction === "above" ? "Review pricing before pursuing." : "Price was competitive — review scope and past performance."}
            </p>
          </div>
        )}
        {/* Owner 2026-11-11: 26 Facebook visitors reached their results in two weeks and almost none
            opened a bid, where the $9 offer is. The title now opens the bid for a visitor without an
            account, and the button below says what a tap gets. */}
        <h3 className="text-base font-bold leading-snug text-white">
          {user ? (
            shownTitle.title || "Solicitation"
          ) : (
            <a href={`/bid/${match.id}`} onClick={() => trackEvent("radar_match_title_click", String(match.id))} className="underline decoration-slate-600 underline-offset-4 hover:decoration-amber-400">
              {shownTitle.title || "Solicitation"}
            </a>
          )}
        </h3>
        {shownTitle.reference && <p className="mt-0.5 text-[11px] text-slate-500">Ref. {shownTitle.reference}</p>}
        {match.agency && <p className="mt-0.5 text-sm text-slate-400">{agencyDisplay(match.agency) ?? match.agency}</p>}
        {/* v6.2: ACTUAL place of performance + eligibility tag — "nationalwide"
            is a separate ELIGIBILITY tag, never the location. State-local cards
            show their verified state. */}
        {(place || !isStateLocal) && (
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
            {place ? (
              <span className="text-xs font-medium text-slate-300">📍 {place}</span>
            ) : (
              <span className="text-xs font-medium text-slate-500">Place of performance not specified — see solicitation</span>
            )}
            {!isStateLocal && (
              <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-300">
                nationwide
              </span>
            )}
          </p>
        )}
        {courierSubtype && (
          <p className="mt-1.5">
            <span className="rounded-full border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sky-300">
              Related logistics — courier delivery
            </span>
          </p>
        )}
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-slate-300">
          {value && <span>{value} estimated</span>}
          {value && <span aria-hidden="true">·</span>}
          {(match.set_aside_label ?? certLabel) && (
            <span>{match.set_aside_label ?? certLabel}</span>
          )}
          {due && (
            <>
              <span aria-hidden="true">·</span>
              <span>Due {due}</span>
            </>
          )}
        </p>

        {showSaveInvite && !user && <div className="mt-4"><SaveToPipeline bidId={match.id} user={null} compact label="Save Opportunity" returnPath={`/bid/${match.id}`} /><p className="mt-2 text-xs text-slate-400">Create a free account to save this opportunity.</p></div>}
        {/* CARD ACTIONS (owner rework 2026-09-26, PR-A, item 4). On a SIGNED-IN
            card the PRIMARY action is "Save Opportunity" — the EXISTING
            SaveToPipeline component, so the save_limit paywall, the logged-out
            signup wall and the save_success path are all unchanged — and the AI
            Executive Brief link (deep-link to the per-bid detail page that hosts
            RfpSummaryCard) stays on the card as the SECONDARY action. The
            ANONYMOUS card keeps exactly the one action it has today, markup and
            all. NO entitlement/pricing change here (items 7-8 are a later PR). */}
        {user ? (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <SaveToPipeline
              bidId={match.id}
              user={user}
              compact
              label={SAVE_OPPORTUNITY_LABEL}
              onSaved={() => setTrackedPrompt(true)}
            />
            <a
              href={`/bid/${match.id}`}
              onClick={() => trackEvent("radar_brief_cta", String(match.id))}
              className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-600 bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-200 transition-colors hover:bg-slate-700"
            >
              ✦ Get the AI Executive Brief <span aria-hidden="true">→</span>
            </a>
          </div>
        ) : (
          <a
            href={`/bid/${match.id}`}
            onClick={() => trackEvent("radar_brief_cta", String(match.id))}
            className="mt-4 inline-flex w-full items-center justify-center gap-1 rounded-xl bg-amber-500 px-4 py-3 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-500/20"
          >
            See this bid: the job, the due date and how to bid <span aria-hidden="true">→</span>
          </a>
        )}

        {/* Item 5 — the owner-verbatim tracking confirmation, inline on the card
            immediately after a successful save. Dismissible. */}
        {trackedPrompt && <SaveTrackingPrompt onDismiss={() => setTrackedPrompt(false)} />}

        {/* Why the business qualifies */}
        {match.qualifications.length > 0 && (
          <RadarSection title="Why this matches your search">
            <ul className="space-y-1.5">
              {match.qualifications.map((q, i) => (
                <li key={i} className="flex gap-2 text-sm text-slate-300">
                  <span className="text-emerald-400" aria-hidden="true">✓</span>
                  <span>{q}</span>
                </li>
              ))}
            </ul>
          </RadarSection>
        )}

        {/* Why Contrax considers it a strong match */}
        {match.reasons.length > 0 && (
          <RadarSection title="Why this is a strong match">
            <ul className="space-y-1.5">
              {match.reasons.map((r, i) => (
                <li key={i} className="flex gap-2 text-sm text-slate-300">
                  <span className="text-amber-400" aria-hidden="true">→</span>
                  <span>{r}</span>
                </li>
              ))}
            </ul>
          </RadarSection>
        )}

        {/* Previous winner + award price — SINGLE flagged code path */}
        <RadarSection title="Previous winner & award price">
          <IncumbentBlock
            match={match}
            intel={intel}
            trade={trade}
            state={state}
            cert={cert}
            sizePref={sizePref}
          />
        </RadarSection>

        {/* Important requirements */}
        <RadarSection title="Important requirements">
          {match.requirements.length > 0 ? (
            <ul className="space-y-1.5">
              {match.requirements.map((r, i) => (
                <li key={i} className="flex gap-2 text-sm text-slate-300">
                  <span className="text-blue-400" aria-hidden="true">•</span>
                  <span>{r}</span>
                </li>
              ))}
            </ul>
          ) : (
            <RequirementsFallback
              anonymous={isAnonymousViewer}
              signupHref={radarSignupHref({ trade, state, cert, sizePref })}
              bidId={match.id}
            />
          )}
        </RadarSection>

        {/* Recommended next action */}
        <div className="mt-4 rounded-xl bg-slate-800 px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Recommended next action</p>
          <p className="mt-1 text-sm leading-relaxed text-slate-200">{match.next_action}</p>
          {!match.source_url && match.head_start_until && (
            <div className="mt-2">
              <HeadStartLock until={match.head_start_until} compact />
            </div>
          )}
          {match.source_url && (
            <a
              href={match.source_url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => { trackEvent("radar_source_click", String(match.id)); noteNoticeOpen(match.id); }}
              className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-amber-400 hover:text-amber-300"
            >
              Open original notice <span aria-hidden="true">↗</span>
            </a>
          )}
          {!match.source_url && !match.head_start_until && (
            <a
              href={`/bid/${match.id}`}
              onClick={() => trackEvent("radar_card_unlock_click", String(match.id))}
              className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-amber-400 hover:text-amber-300"
            >
              {/* Owner 2026-11-02: the lock names its price. The bid page shows
                  the job and the $9 button that carries this bid to checkout. */}
              🔒 Unlock this government contract: ${STARTER_FIRST_MONTH_PRICE}/month <span aria-hidden="true">→</span>
            </a>
          )}
        </div>
      </div>
    </article>
  );
}

/**
 * POST-SAVE TRACKING PROMPT (owner rework 2026-09-26, PR-A, item 5).
 *
 * The owner-verbatim sentence, and nothing else: no second sentence, no CTA, no
 * upsell. Rendered inline on the Radar card the moment the save succeeded (the
 * SaveToPipeline `onSaved` hook, i.e. the same path that fires `save_success`).
 * Dismissible; the dismissal is presentation-only (the opportunity stays saved).
 * Fires `save_opportunity_prompt_shown` exactly once per mount.
 */
export function SaveTrackingPrompt({ onDismiss }: { onDismiss: () => void }) {
  const shownRef = useRef(false);
  useEffect(() => {
    if (shownRef.current) return;
    shownRef.current = true;
    trackEvent(FUNNEL_UX_EVENTS.saveOpportunityPromptShown);
  }, []);
  return (
    <div
      role="status"
      className="mt-3 flex items-start justify-between gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3"
    >
      <p className="text-sm font-semibold text-emerald-200">{SAVE_TRACKING_PROMPT}</p>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={onDismiss}
        className="px-1 text-emerald-300/70 transition-colors hover:text-white"
      >
        ✕
      </button>
    </div>
  );
}

export function RadarSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{title}</p>
      <div className="mt-1.5">{children}</div>
    </div>
  );
}

/** Single render path gated by SHOW_FREE_INCUMBENT (see ~/lib/radar-config.ts). */
function IncumbentBlock({
  match,
  intel,
  trade,
  state,
  cert,
  sizePref,
}: {
  match: RadarMatch;
  /** Lazy per-card intel state (owner 09-16); undefined ⇒ fall back to the
   *  (now always null) scan-payload field, preserving the honest placeholder. */
  intel?: MatchIntelState;
  trade: string;
  state: string;
  cert: RadarCertId | null;
  sizePref: SizeId | null;
}) {
  if (SHOW_FREE_INCUMBENT) {
    // OWNER 09-16: the scan ships NO incumbent data any more — each card loads
    // it lazily (useRadarIntel → getRadarMatchIntel). Four honest states; a card
    // is never a stuck spinner and never claims "no previous winner" when we
    // simply could not find out.
    const status: MatchIntelStatus = intel?.status ?? (match.incumbent ? "ok" : "none");
    const i = intel ? intel.intel : match.incumbent;
    if (status === "loading") {
      return (
        <p className="text-sm text-slate-400">Checking previous winner &amp; award price…</p>
      );
    }
    if (status === "unavailable") {
      return (
        <p className="text-sm text-slate-400">
          Previous winner &amp; award price unavailable right now — we couldn&rsquo;t reach the award database.
        </p>
      );
    }
    if (status === "ok" && i) {
      return (
        <div className="space-y-1.5">
          <p className="flex gap-2 text-sm text-slate-300">
            <span className="text-amber-400" aria-hidden="true">→</span>
            <span>Previous winner: <strong className="text-white">{i.incumbent_name}</strong></span>
          </p>
          <p className="flex gap-2 text-sm text-slate-300">
            <span className="text-amber-400" aria-hidden="true">→</span>
            <span>Prior award value: <strong className="text-white">{money(i.total_obligated)}</strong></span>
          </p>
          {/* WINNER-PRICE LINE (owner 2026-10-09): the owner's own framing —
              "last time this was bid: won by … for $ … (FY…)" — with the exact published
              dollars, the fiscal year of the award's period-of-performance start,
              and the "as published" provenance note. The two lines above are
              untouched; this one adds the year and the exact figure.
              ENTITLEMENT: the line unlocks at Starter ($12) via the
              server-resolved hasPaidBidAccess (see ~/components/WinnerPriceLine),
              but a Radar match card that rendered intel here is ALREADY showing
              this viewer the same winner and prior award value for free under the
              owner's SHOW_FREE_INCUMBENT free-match directive (~/lib/radar-config),
              so `revealed` renders the line in full rather than advertising a lock
              on data printed two lines above. Gated (4th+) cards never load intel
              at all, so no unentitled viewer can obtain it from this card. */}
          <WinnerPriceLine intel={i} paidAccess={false} revealed tone="dark" />
          <p className="mt-1 text-[11px] text-slate-500">Powered by FPDS / USASpending.gov</p>
        </div>
      );
    }
    // status "none" (upstream answered: no record for this notice), or an "ok"
    // state that carries no data — graceful placeholder, never fabricated.
    return (
      <p className="text-sm text-slate-400">
        Previous winner &amp; award price not available for this notice.
      </p>
    );
  }
  // DEFAULT (SHOW_FREE_INCUMBENT = false): teaser that preserves the
  // Professional+ paywall. No data is fetched; this line makes no factual claim
  // about this specific bid — it frames the feature behind a free account.
  return (
    <div className="rounded-xl border border-dashed border-slate-700 bg-slate-800/60 px-4 py-3">
      <p className="text-sm text-slate-300">
        Previous winner + award price —{" "}
        <a
          href={radarSignupHref({ trade, state, cert, sizePref })}
          onClick={() => trackEvent("radar_incumbent_teaser_cta", String(match.id))}
          className="font-semibold text-amber-400 hover:text-amber-300"
        >
          choose a plan to unlock
        </a>
      </p>
      <p className="mt-1 text-[11px] text-slate-500">
        Choose a plan for Incumbent Intelligence &amp; past pricing
        and full contract history on Professional.
      </p>
    </div>
  );
}

/**
 * Blurred stand-ins for the locked matches (owner 2026-10-19, item 5): one per
 * locked match up to three, so the visitor sees there is more behind the
 * signup card. Plain grey bars only — no titles, agencies or amounts are sent
 * to the browser for locked matches, so nothing here is made up.
 */
export function LockedMatchPreview({ locked }: { locked: number }) {
  const rows = Math.min(locked, 3);
  return (
    <div aria-hidden="true" className="relative flex flex-col gap-3">
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          data-locked-preview
          className="pointer-events-none select-none rounded-2xl border border-slate-800 bg-slate-900 p-5 blur-[3px]"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="h-3 w-24 rounded bg-emerald-500/40" />
            <div className="h-6 w-12 rounded-full bg-amber-500/40" />
          </div>
          <div className="mt-3 h-4 w-11/12 rounded bg-slate-600" />
          <div className="mt-2 h-4 w-2/3 rounded bg-slate-700" />
          <div className="mt-4 flex gap-2">
            <div className="h-3 w-20 rounded bg-slate-700" />
            <div className="h-3 w-16 rounded bg-slate-700" />
            <div className="h-3 w-24 rounded bg-slate-700" />
          </div>
        </div>
      ))}
      <div className="absolute inset-0 flex items-center justify-center">
        <span className="rounded-full bg-slate-950/90 px-4 py-2 text-sm font-bold text-amber-300 ring-1 ring-amber-500/40">
          🔒 {locked} more {locked === 1 ? "match" : "matches"}
        </span>
      </div>
    </div>
  );
}

/**
 * RADAR CONVERSION SPRINT PR1 (owner 2026-09-07) — ANONYMOUS RESULTS GATING.
 *
 * THREE rendering modes, driven by the real server-computed match count:
 *
 *   TOTAL  = scan.matches.length (real total, as produced today)
 *   VIS    = min(TOTAL, FREE_ANONYMOUS_RADAR_RESULTS)
 *   LOCKED = max(TOTAL − FREE_ANONYMOUS_RADAR_RESULTS, 0)
 *
 *   TOTAL ≤ FREE   → show ALL matches, NO locked card, NEVER "X more matches"
 *                    (no manufactured wall).
 *   TOTAL > FREE   → show the first FREE matches (full cards), then one honest
 *                    locked-results card with REAL numbers + "Unlock My N
 *                    Matches →" CTA routed to the EXISTING /signup for PR1
 *                    (PR2 adds the server/session restore — this href already
 *                    carries criteria + `?source=radar`, the hook point).
 *   TOTAL = 0      → "No strong matches yet." + Adjust Radar + email capture.
 *
 * Authenticated users of ANY tier NEVER see the anonymous gating (only
 * anonymous visitors get it). Events fire once per completed scan, guarded by
 * the app's existing dedupe approach (the intake server also collapses
 * same-event+visitor+path within 1s):
 *   radar_results_viewed        — first anonymous results render after a scan
 *   radar_results_unlock_shown  — ONLY when the locked card actually renders
 *   radar_results_unlock_clicked— CTA click
 * (owner 09-09, additive): the ≤3-match results CTA fires its OWN two events —
 * radar_results_cta_shown / radar_results_cta_clicked — see RadarResultsCta
 * below. Neither is part of the frozen 9-stage funnel map.
 */
export function SignupGate({
  certLabel,
  totalFound,
  trade,
  state,
  cert,
  sizePref,
}: {
  certLabel: string;
  totalFound: number;
  trade: string;
  state: string;
  cert: RadarCertId | null;
  sizePref: SizeId | null;
}) {
  const [showExtra, setShowExtra] = useState(false);
  // Funnel: fire exactly once when the gate is shown (a shown gate IS a real
  // locked-card display — the old `radar_signup_gate_shown` name is kept so the
  // historical funnel is not re-labeled; the new name is additive).
  useEffect(() => {
    trackEvent("radar_signup_gate_shown", certLabel);
    if (totalFound > FREE_ANONYMOUS_RADAR_RESULTS) trackEvent("radar_results_unlock_shown", certLabel);
  }, [certLabel, totalFound]);
  // R2: the gate CTA carries the visitor's radar criteria + the post-signup
  // brief return path (`next=/dashboard?brief=1`) so completing signup lands
  // directly on the "Run my first Executive Brief" moment.
  const ctaHref = radarSignupHref({ trade, state, cert, sizePref }, { unlock: true });
  const locked = Math.max(totalFound - FREE_ANONYMOUS_RADAR_RESULTS, 0);
  // Never render a wall for ≤3 real matches. (The component lifecycle already
  // gates the caller, but this stays as a second guard against the impossible.)
  if (totalFound <= FREE_ANONYMOUS_RADAR_RESULTS) return null;
  return (
    <div className="mt-5 rounded-2xl border border-amber-500/40 bg-slate-900 p-5 text-center ring-1 ring-slate-800">
      <p className="text-sm font-semibold uppercase tracking-wide text-amber-400">
        We found {totalFound} opportunities for your business.
      </p>
      <h3 className="mt-1.5 text-lg font-bold text-white">
        {FREE_ANONYMOUS_RADAR_RESULTS === 1 ? "Here's your top one." : `You can see ${FREE_ANONYMOUS_RADAR_RESULTS} now.`}
      </h3>
      <p className="mt-2 text-sm leading-relaxed text-slate-300">
        🔒 {locked} more matching {locked === 1 ? "opportunity" : "opportunities"}
      </p>
      <button
        type="button"
        onClick={() => setShowExtra(true)}
        className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-slate-400 hover:text-slate-200"
      >
        What&apos;s included? <span aria-hidden="true">▾</span>
      </button>
      {showExtra && (
        <ul className="mx-auto mt-2 max-w-sm space-y-1.5 text-left text-sm text-slate-300">
          <li className="flex gap-2"><span className="text-emerald-400">✓</span>All {totalFound} matching opportunities</li>
          <li className="flex gap-2"><span className="text-emerald-400">✓</span>Save this Radar and keep tracking it</li>
          <li className="flex gap-2"><span className="text-emerald-400">✓</span>Deadline alerts when new opportunities close</li>
        </ul>
      )}
      <a
        href={ctaHref}
        onClick={() => trackEvent("radar_results_unlock_clicked", certLabel)}
        className="mt-5 block w-full rounded-xl bg-amber-500 px-6 py-4 text-base font-bold text-slate-950 transition-all hover:bg-amber-400 active:scale-[0.98]"
      >
        {locked > 0 ? `Unlock My ${locked} Matches →` : `See Starter →`}
      </a>
      <p className="mt-3 text-xs leading-relaxed text-slate-400">
        Starter opens them all: $12 a month, or $90 a year.
      </p>
    </div>
  );
}

/**
 * Owner 09-09 — the ONE authorized exception to the frozen Radar Conversion
 * experiment: an anonymous signup CTA below the results list for visitors whose
 * REAL match count is 1..=FREE_ANONYMOUS_RADAR_RESULTS (they see ALL matches —
 * no manufactured wall — but had no signup prompt at all). Additive ONLY:
 *   - shown to anonymous visitors exactly when 1 <= totalFound <= 3; never for
 *     authenticated users (the caller only renders in the anonymous block),
 *     never for totalFound = 0, never for totalFound > 3 (those keep the
 *     locked card — unchanged).
 *   - two NEW events, NOT added to the frozen 9-stage funnel map:
 *       radar_results_cta_shown    — first render of the CTA (ref-guard)
 *       radar_results_cta_clicked  — CTA click (ref-guard)
 *   - click mints the SAME PR2 signed handoff cookie via
 *     mintRadarResultsCtaHandoff (which reuses signRadarHandoff exactly — no
 *     second mechanism), then navigates to the signup href with the new
 *     source=radar_results_cta — which /signup handles IDENTICALLY to
 *     source=radar_results_unlock (restore criteria + re-resolve matches +
 *     identity backfill attributes the anonymous journey).
 */
export function RadarResultsCta({
  certLabel,
  totalFound,
  trade,
  state,
  cert,
  sizePref,
}: {
  certLabel: string;
  totalFound: number;
  trade: string;
  state: string;
  cert: RadarCertId | null;
  sizePref: SizeId | null;
}) {
  const shownRef = useRef(false);
  const clickedRef = useRef(false);
  const ctaHref = radarSignupHref({ trade, state, cert, sizePref }, { cta: true });
  // Exactly-once impression (mirrors the results_viewed ref-guard pattern; the
  // intake server also collapses same-event+visitor+path within 1s).
  useEffect(() => {
    if (shownRef.current) return;
    if (totalFound < 1 || totalFound > FREE_ANONYMOUS_RADAR_RESULTS) return;
    shownRef.current = true;
    trackEvent("radar_results_cta_shown", certLabel);
  }, [certLabel, totalFound]);
  // Second guard against the impossible (caller already ensures it): this CTA
  // never renders outside the 1..=3 real-match anonymous window.
  if (totalFound < 1 || totalFound > FREE_ANONYMOUS_RADAR_RESULTS) return null;
  const handleClick = () => {
    if (clickedRef.current) return;
    clickedRef.current = true;
    trackEvent("radar_results_cta_clicked", certLabel);
    // Mint the SAME PR2 signed handoff cookie (helper + payload shape + cookie
    // name + setCookie options reused exactly; m=[] — nothing is locked on a
    // ≤3 scan, so /signup's restore falls back to all the matches the visitor
    // saw). Fail-open: a mint failure still navigates — the href carries the
    // criteria in the URL, so /signup recovers via its normal source=radar path.
    mintRadarResultsCtaHandoff({ data: { trade, state, cert: cert || "sb", sizePref: sizePref || "any" } })
      .catch(() => ({ minted: false }))
      .finally(() => {
        window.location.assign(ctaHref);
      });
  };
  return (
    <div className="mt-5 rounded-2xl border border-amber-500/40 bg-slate-900 p-5 text-center ring-1 ring-slate-800">
      <p className="text-sm font-semibold uppercase tracking-wide text-amber-400">
        Found {totalFound} matching {totalFound === 1 ? "opportunity" : "opportunities"} for your business.
      </p>
      <button
        type="button"
        onClick={handleClick}
        className="mt-4 block w-full rounded-xl bg-amber-500 px-6 py-4 text-base font-bold text-slate-950 transition-all hover:bg-amber-400 active:scale-[0.98]"
      >
        See all my matches
      </button>
      <p className="mt-3 text-xs leading-relaxed text-slate-400">
        Save these matches and unlock full opportunity details.
      </p>
    </div>
  );
}

/**
 * Helper: true when REAL matches exceed the anonymous free cap — the only
 * condition under which the locked-results card may be shown (never a
 * manufactured wall). Every consumer computes TOTAL from the real
 * server-computed `matches.length`.
 */
export function hasLockedMatches(totalFound: number): boolean {
  return totalFound > FREE_ANONYMOUS_RADAR_RESULTS;
}

/**
 * "Save your matches" — anonymous email opt-in (option A, owner-approved).
 *
 * Shown ONLY to anonymous visitors (never signed-in) AFTER they've engaged the
 * free radar matches. Low-friction: just an email (phone optional), no account.
 * Submitting creates a REAL row in `radar_saves` (unique on email, ON CONFLICT
 * update) storing the visitor's radar criteria so that when they create an
 * account with the same email, their saved matches are surfaced IN-APP on the
 * dashboard (never emailed to them). Honest copy — no bait-and-switch, no
 * false promise of email delivery. Fires the `radar_save` funnel event on
 * success so we can measure this capture against the FB drop-off.
 */
export function SaveMatchesCard({
  certLabel,
  trade,
  state,
  cert,
  sizePref,
  matchedCount,
}: {
  certLabel: string;
  trade: string;
  state: string;
  cert: string;
  sizePref: string;
  matchedCount: number;
}) {
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [status, setStatus] = useState<"idle" | "submitting" | "done" | "error">("idle");
  const [dismissed, setDismissed] = useState(false);
  const [error, setError] = useState("");

  if (dismissed) return null;

  const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  const submit = async (e: { preventDefault: () => void }) => {
    e.preventDefault();
    const normalized = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(normalized)) {
      setError("Please enter a valid email address.");
      setStatus("error");
      return;
    }
    setError("");
    setStatus("submitting");
    const ids = trackingIds();
    try {
      const res = await fetch("/api/radar-save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: normalized,
          phone: phone.trim() || undefined,
          trade: trade || undefined,
          state: state || undefined,
          cert: cert || undefined,
          sizePref: sizePref || undefined,
          matchedCount,
          visitor_id: ids.visitor_id || undefined,
          visit_id: ids.visit_id || undefined,
        }),
      });
      const data = (await res.json().catch(() => null)) as { success?: boolean } | null;
      if (!res.ok || !data?.success) {
        setStatus("error");
        setError("Something went wrong. Please try again.");
        return;
      }
      trackEvent("radar_save", certLabel);
      setStatus("done");
    } catch {
      setStatus("error");
      setError("Something went wrong. Please try again.");
    }
  };

  if (status === "done") {
    return (
      <div className="mt-6 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-5 text-center">
        <p className="text-base font-bold text-emerald-300">You&apos;re in ✓</p>
        <p className="mt-1 text-sm leading-relaxed text-slate-300">
          Saved. When you sign in with this email, we&apos;ll show you the bids matching
          your saved search on your dashboard.
        </p>
      </div>
    );
  }

  return (
    <section
      aria-label="Save your matches"
      className="mt-6 rounded-2xl border border-slate-700 bg-slate-900 p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-white">Save your matches</h3>
          <p className="mt-1 text-sm leading-relaxed text-slate-300">
            Leave your email and we send these matches to you. Starter keeps
            them, with deadline alerts, in your dashboard.
          </p>
        </div>
        <button
          type="button"
          aria-label="Dismiss"
          onClick={() => setDismissed(true)}
          className="-mt-0.5 px-1 text-slate-500 transition-colors hover:text-slate-200"
        >
          ✕
        </button>
      </div>
      <form onSubmit={submit} className="mt-4 space-y-3">
        <div>
          <label htmlFor="radar-save-email" className="sr-only">
            Email address
          </label>
          <input
            id="radar-save-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
            className="w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-sm text-white placeholder-slate-500 outline-none focus:border-amber-400"
          />
        </div>
        <div>
          <label htmlFor="radar-save-phone" className="sr-only">
            Phone (optional)
          </label>
          <input
            id="radar-save-phone"
            type="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Phone (optional)"
            className="w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-sm text-white placeholder-slate-500 outline-none focus:border-amber-400"
          />
        </div>
        {status === "error" && error && (
          <p className="text-sm font-medium text-red-400" role="alert">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={status === "submitting"}
          className="w-full rounded-xl bg-amber-500 px-6 py-3 text-base font-bold text-slate-950 transition-all hover:bg-amber-400 active:scale-[0.98] disabled:opacity-60"
        >
          {status === "submitting" ? "Saving…" : "Save my matches →"}
        </button>
      </form>
    </section>
  );
}

/**
 * "Want new matches when we find them?" — anonymous Radar match-alert capture
 * (owner's "feature I particularly want", 2026-09-06).
 *
 * Shown ONLY to anonymous visitors (never signed-in — they have accounts, out
 * of scope) AFTER a COMPLETED Radar scan (revealed >= 1; the owner framing is
 * post-scan, not mid-scan). A voluntary email — NO account required — opts the
 * visitor into FUTURE match-alert emails:
 *
 *   - explicit consent is given by submitting (the microcopy promises "We'll
 *     email you matching opportunities — unsubscribe anytime"),
 *   - on submit the visitor sees "You're on the list — check your inbox to
 *     confirm." — we do NOT send matches yet, only the ONE confirmation email
 *     (deliverability + real-address verification),
 *   - the endpoint is idempotent (no double confirmation, no resurrection of
 *     an unsubscribed address) and fail-open (email-send failure never blocks
 *     the capture or the Radar UX),
 *   - the same token powers the confirmation link AND the honest one-click
 *     unsubscribe the microcopy promises.
 *
 * This is the foundation for the queued abandoned-signup recovery email and
 * the periodic match-alert sender.
 */
/**
 * "Share these results" (owner 2026-10-03): a short /r/<trade>/<state> link
 * whose link preview shows the live match count (~/lib/radar-share). Phones
 * get the native share sheet; elsewhere the link is copied, with a Facebook
 * button alongside. Hidden when the search has no state (no share link).
 */
function ShareResultsButton({ trade, state }: { trade: string; state: string }) {
  const url = radarShareUrl(trade, state);
  const [copied, setCopied] = useState(false);
  if (!url) return null;
  const share = async () => {
    const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
    trackEvent("radar_share_clicked", canShare ? "native" : "copy");
    try {
      if (canShare) {
        await navigator.share({ title: "Open government contracts on Contrax", url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // share sheet dismissed or clipboard blocked: nothing to do
    }
  };
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={share}
        className="rounded-lg border border-slate-600 bg-slate-800 px-3 py-1.5 text-sm font-semibold text-white hover:bg-slate-700"
      >
        {copied ? "Link copied ✓" : "Share these results"}
      </button>
      <a
        href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => trackEvent("radar_share_clicked", "facebook")}
        className="rounded-lg border border-slate-600 px-3 py-1.5 text-sm font-semibold text-slate-200 no-underline hover:bg-slate-800"
      >
        Share on Facebook
      </a>
    </div>
  );
}

/**
 * EMAIL UNLOCK (owner 2026-10-23): the anonymous results screen's main unlock.
 * An email (no password, no account) shows every match of this search right
 * here and signs the visitor up for new-match emails (the same opt-in capture
 * as MatchAlertsCard, /api/radar/lead with unlock: true). The full signup stays
 * as a smaller second option.
 */
function EmailUnlockCard({
  locked,
  trade,
  state,
  cert,
  sizePref,
  signupHref,
  onUnlocked,
  compact = false,
  shown = 0,
  total = 0,
}: {
  locked: number;
  /** The short form at the top of the results: the count, one field, one button. */
  compact?: boolean;
  /** Compact only: bids on screen and matches in all. */
  shown?: number;
  total?: number;
  trade: string;
  state: string;
  cert: string;
  sizePref: string;
  signupHref: string;
  onUnlocked: () => void;
}) {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "submitting" | "error">("idle");
  const [error, setError] = useState("");
  const shownRef = useRef(false);
  useEffect(() => {
    // Counted once per results screen: the card at the bottom reports it, as before.
    if (shownRef.current || compact) return;
    shownRef.current = true;
    trackEvent("radar_email_unlock_shown", String(locked));
  }, [locked, compact]);

  const submit = async (e: { preventDefault: () => void }) => {
    e.preventDefault();
    const normalized = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) || normalized.length > 254) {
      setError("Please enter a valid email address.");
      setStatus("error");
      return;
    }
    setError("");
    setStatus("submitting");
    const ids = trackingIds();
    try {
      const res = await fetch("/api/radar/lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: normalized,
          trade: trade || undefined,
          state: state || undefined,
          cert: cert || undefined,
          sizePref: sizePref || undefined,
          visitor_id: ids.visitor_id || undefined,
          visit_id: ids.visit_id || undefined,
          unlock: true,
        }),
      });
      const data = (await res.json().catch(() => null)) as { success?: boolean; unlocked?: boolean } | null;
      if (!res.ok || !data?.success) {
        setStatus("error");
        setError(res.status === 429 ? "Too many tries. Please wait a few minutes." : "Something went wrong. Please try again.");
        return;
      }
      trackEvent("radar_lead_captured", compact ? "email_unlock_top" : "email_unlock");
      markEmailGiven();
      // The list opens at once, so nothing told the visitor a confirmation email was waiting (2026-11-23).
      try { sessionStorage.setItem(CONFIRM_NUDGE_KEY, "1"); } catch { /* private mode: no note */ }
      if (!data.unlocked) {
        // Saved for alerts, but this browser couldn't be unlocked (no visitor
        // cookie, or an unsubscribed address): the account is the way in.
        window.location.href = signupHref;
        return;
      }
      trackEvent("radar_email_unlocked", String(locked));
      onUnlocked();
    } catch {
      setStatus("error");
      setError("Something went wrong. Please try again.");
    }
  };

  if (compact) {
    const seeAll = total > RADAR_MATCH_CAP ? `your best ${RADAR_MATCH_CAP}` : `all ${total}`;
    return (
      <section aria-label="See all your matches" className="rounded-xl border border-amber-400/60 bg-amber-500/10 px-4 py-3">
        <p className="text-sm font-semibold text-amber-200">
          Showing {shown} of {total} matching bids. See {seeAll} now:
        </p>
        <form onSubmit={submit} className="mt-2 flex gap-2">
          <label htmlFor="radar-unlock-email-top" className="sr-only">
            Email address
          </label>
          <input
            id="radar-unlock-email-top"
            type="email"
            inputMode="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Your email"
            className="min-w-0 flex-1 rounded-lg border border-slate-600 bg-slate-800 px-3 py-2.5 text-base text-white placeholder-slate-500 outline-none focus:border-amber-400"
          />
          <button
            type="submit"
            disabled={status === "submitting"}
            className="shrink-0 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 active:scale-[0.98] disabled:opacity-60"
          >
            {status === "submitting" ? "Opening…" : `Show ${seeAll} →`}
          </button>
        </form>
        {status === "error" && error ? (
          <p className="mt-2 text-sm font-medium text-red-400" role="alert">
            {error}
          </p>
        ) : null}
        <p className="mt-2 text-xs text-slate-400">No password, no card. We also email you new matches; unsubscribe anytime.</p>
      </section>
    );
  }

  return (
    <section aria-label="Unlock your matches" className="rounded-2xl border-2 border-amber-400/70 bg-gradient-to-b from-amber-500/15 to-slate-900 p-5 shadow-lg shadow-amber-500/10">
      <h3 className="text-lg font-extrabold text-white">
        🔓 {locked} more matching bid{locked === 1 ? " is" : "s are"} ready
      </h3>
      <p className="mt-1 text-sm leading-relaxed text-slate-300">
        Enter your email and we&apos;ll show {locked === 1 ? "it" : "them"} right now, then send you new ones as they post.
      </p>
      <form onSubmit={submit} className="mt-4 flex flex-col gap-3 sm:flex-row">
        <label htmlFor="radar-unlock-email" className="sr-only">
          Email address
        </label>
        <input
          id="radar-unlock-email"
          type="email"
          inputMode="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@company.com"
          className="min-w-0 flex-1 rounded-xl border border-slate-600 bg-slate-800 px-4 py-3 text-base text-white placeholder-slate-500 outline-none focus:border-amber-400"
        />
        <button
          type="submit"
          disabled={status === "submitting"}
          className="rounded-xl bg-amber-500 px-6 py-3 text-base font-bold text-slate-950 transition-all hover:bg-amber-400 active:scale-[0.98] disabled:opacity-60"
        >
          {status === "submitting" ? "Unlocking…" : "Show my bids →"}
        </button>
      </form>
      {status === "error" && error ? (
        <p className="mt-2 text-sm font-medium text-red-400" role="alert">
          {error}
        </p>
      ) : null}
      <p className="mt-3 text-xs text-slate-400">No password. No credit card. Unsubscribe anytime.</p>
    </section>
  );
}

export function MatchAlertsCard({
  certLabel,
  trade,
  state,
  cert,
  sizePref,
  fewMatches,
  noMatches,
}: {
  certLabel: string;
  trade: string;
  state: string;
  cert: string;
  sizePref: string;
  /**
   * FEW-MATCHES OFFER (owner 2026-10-02): the real match count when a scan
   * found 1..=FREE_ANONYMOUS_RADAR_RESULTS. The card then leads the results
   * ("Only 3 open right now. Get new laundry bids by email.") instead of
   * sitting under them: a visitor who already sees every match has nothing to
   * unlock, so future matches are the reason to leave an email.
   */
  fewMatches?: number;
  /** Zero-match variant (owner 2026-10-05): the empty result offers the alert instead of a dead end. */
  noMatches?: boolean;
}) {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "submitting" | "done" | "error">("idle");
  const [dismissed, setDismissed] = useState(false);
  const [error, setError] = useState("");
  const shownRef = useRef(false);
  useEffect(() => {
    if (shownRef.current) return;
    shownRef.current = true;
    trackEvent("radar_alert_offer_shown", noMatches ? "zero" : fewMatches ? `few_${fewMatches}` : "standard");
  }, [fewMatches, noMatches]);

  if (dismissed) return null;
  const tradeText = trade.trim().slice(0, 40);
  const stateName = state ? STATE_NAMES[state] ?? state : "";
  const heading = noMatches
    ? `Nothing open right now. Get an email when a ${tradeText ? `${tradeText} ` : ""}bid posts${stateName ? ` in ${stateName}` : ""}.`
    : fewMatches
    ? `Only ${fewMatches} open right now. Get new ${tradeText ? `${tradeText} ` : ""}bids${stateName ? ` in ${stateName}` : ""} by email.`
    : "Want new matches by email instead?";

  const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  const submit = async (e: { preventDefault: () => void }) => {
    e.preventDefault();
    const normalized = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(normalized) || normalized.length > 254) {
      setError("Please enter a valid email address.");
      setStatus("error");
      return;
    }
    setError("");
    setStatus("submitting");
    const ids = trackingIds();
    try {
      const res = await fetch("/api/radar/lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: normalized,
          trade: trade || undefined,
          state: state || undefined,
          cert: cert || undefined,
          sizePref: sizePref || undefined,
          visitor_id: ids.visitor_id || undefined,
          visit_id: ids.visit_id || undefined,
        }),
      });
      const data = (await res.json().catch(() => null)) as { success?: boolean; status?: string } | null;
      if (!res.ok || !data?.success) {
        setStatus("error");
        setError("Something went wrong. Please try again.");
        return;
      }
      // Funnel event — measured against the anonymous-bounce drop-off. The
      // display label lives in tracking-intake EVENT_LABELS.
      trackEvent("radar_lead_captured", certLabel);
      markEmailGiven();
      setStatus("done");
    } catch {
      setStatus("error");
      setError("Something went wrong. Please try again.");
    }
  };

  if (status === "done") {
    return (
      <div className="mt-6 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-5 text-center">
        <p className="text-base font-bold text-emerald-300">You&apos;re on the list ✓</p>
        <p className="mt-1 text-sm leading-relaxed text-slate-300">
          Check your inbox to confirm. No account required — and you can
          unsubscribe anytime with one click.
        </p>
      </div>
    );
  }

  return (
    <section
      aria-label="Get match alerts"
      className="mt-6 rounded-2xl border border-slate-700 bg-slate-900 p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-white">{heading}</h3>
          <p className="mt-1 text-sm leading-relaxed text-slate-300">
            One email a week with your new matches. No account required; unsubscribe anytime.
          </p>
        </div>
        <button
          type="button"
          aria-label="Dismiss"
          onClick={() => setDismissed(true)}
          className="-mt-0.5 px-1 text-slate-500 transition-colors hover:text-slate-200"
        >
          ✕
        </button>
      </div>
      <form onSubmit={submit} className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <div className="min-w-0 flex-1">
          <label htmlFor="radar-lead-email" className="sr-only">
            Email address
          </label>
          <input
            id="radar-lead-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
            className="w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-sm text-white placeholder-slate-500 outline-none focus:border-amber-400"
          />
        </div>
        <button
          type="submit"
          disabled={status === "submitting"}
          className="rounded-xl bg-amber-500 px-6 py-3 text-base font-bold text-slate-950 transition-all hover:bg-amber-400 active:scale-[0.98] disabled:opacity-60"
        >
          {status === "submitting" ? "Sending…" : fewMatches || noMatches ? "Email me new matches →" : "Send My Matches →"}
        </button>
        {status === "error" && error && (
          <p className="w-full text-sm font-medium text-red-400" role="alert">
            {error}
          </p>
        )}
      </form>
    </section>
  );
}

/**
 * "Open now in your state" on the first Radar screen (owner 2026-10-06): three
 * real bids from the visitor's approximate state so a new visitor sees proof
 * before filling anything in. Renders nothing until loaded, and nothing at all
 * when the state is unknown or has no open bids.
 */
function BidsFirst({ signedIn }: { signedIn: boolean | null }) {
  const [data, setData] = useState<BidsFirstData | null | undefined>(undefined);
  const [tab, setTab] = useState<BidsFirstTab>("construction");
  // Returning-visitor prompt (owner 2026-11-08, "I want to know who people are"): visit days are
  // counted in this browser only; on the third day a signed-out visitor is asked to make an account.
  const [visitDays, setVisitDays] = useState(0);
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  useEffect(() => {
    setVisitDays(recordRadarVisitDay());
    setDismissedAt(readReturnDismissedAt());
  }, []);
  const showReturn = shouldShowReturnPrompt({ visitDays, signedIn, dismissedAt, now: Date.now() });
  const returnShown = useRef(false);
  useEffect(() => {
    if (showReturn && data && !returnShown.current) {
      returnShown.current = true;
      trackEvent("radar_return_prompt_shown", `${data.state}:${visitDays}`);
    }
  }, [showReturn, data, visitDays]);
  const load = (state: string) => {
    getBidsFirst({ data: { state } })
      .then((d) => {
        setData(d);
        if (d) trackEvent("radar_bids_first_shown", d.state);
      })
      .catch(() => setData(null));
  };
  useEffect(() => {
    load("");
  }, []);
  // Space is held while loading so the form below never jumps (owner
  // 2026-10-20 phone audit: the old box pushed the trade buttons down).
  if (data === undefined) {
    return <div className="mt-5 h-[23rem] animate-pulse rounded-2xl border border-slate-800 bg-slate-900/60" aria-hidden="true" />;
  }
  if (data === null) return null;
  const stateName = STATE_NAMES[data.state] ?? data.state;
  const active = BIDS_FIRST_TABS.find((t) => t.id === tab) ?? BIDS_FIRST_TABS[0];
  const list = data.bids[tab];
  // The year shows when it isn't this year: "due Sep 8" for Sep 8 next year read as long past.
  const due = (iso: string | null) => {
    if (!iso) return null;
    const d = new Date(iso);
    const otherYear = d.getUTCFullYear() !== new Date().getUTCFullYear();
    return dueDayText(d, { year: otherYear });
  };
  return (
    <div className="mt-5 rounded-2xl border border-emerald-500/40 bg-slate-900 px-4 py-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
          🟢 Open now in {stateName} · {data.total.toLocaleString("en-US")} bids
        </p>
        <select
          aria-label="Change state"
          value={data.state}
          onChange={(e) => {
            trackEvent("radar_bids_first_state", e.target.value);
            load(e.target.value);
          }}
          className="max-w-[7.5rem] rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-white"
        >
          {Object.entries(STATE_NAMES)
            .sort((a, b) => a[1].localeCompare(b[1]))
            .map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
        </select>
      </div>
      {showReturn ? (
        <div className="mt-3 rounded-xl border border-amber-500/50 bg-amber-500/10 px-3 py-3">
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-semibold text-amber-200">
              Welcome back. Want these {stateName} {active.label.toLowerCase()} bids waiting for you?
            </p>
            <button
              type="button"
              aria-label="Not now"
              onClick={() => {
                dismissReturnPrompt();
                setDismissedAt(Date.now());
                trackEvent("radar_return_prompt_dismiss", data.state);
              }}
              className="shrink-0 rounded px-1 text-lg leading-none text-slate-400 hover:text-white"
            >
              ×
            </button>
          </div>
          <p className="mt-1 text-xs text-slate-300">
            Create your Contrax account and it's set up for {active.label.toLowerCase()} in {stateName}, so you land right on your bids next time.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <a
              href={returnSignupHref(active.trade, data.state)}
              onClick={() => trackEvent("radar_return_prompt_click", data.state)}
              className="rounded-lg bg-amber-500 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
            >
              Create my account
            </a>
            <a
              href="/login"
              onClick={() => trackEvent("radar_return_prompt_signin", data.state)}
              className="text-xs font-semibold text-slate-300 underline hover:text-white"
            >
              I already have one: sign in
            </a>
          </div>
        </div>
      ) : null}
      <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Trades">
        {BIDS_FIRST_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => {
              setTab(t.id);
              trackEvent("radar_bids_first_tab", t.id);
            }}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
              tab === t.id ? "border-amber-500 bg-amber-500/15 text-amber-300" : "border-slate-700 text-slate-300 hover:border-slate-500"
            }`}
          >
            {t.label} <span className="text-slate-400">{data.counts[t.id].toLocaleString("en-US")}</span>
          </button>
        ))}
      </div>
      {list.length ? (
        <>
          {/* Owner 2026-11-11: 91 visitors saw this list in a week and 1 tapped a bid. A row was a
              white title with no sign it opened anything; now the whole row is the link, with an arrow. */}
          <p className="mt-3 text-xs text-slate-400">Tap a bid to see the job, the due date and how to bid.</p>
          {/* Owner 2026-11-11 ("I do like their layout better"): each bid is a card (agency, title,
              place and due date, one line saying what a tap gets), two across on a wide screen. */}
          <ul className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {list.map((b) => (
              <li key={b.id} className="flex">
                <a
                  href={`/bid/${b.id}`}
                  onClick={() => trackEvent("radar_bids_first_click", tab)}
                  className="flex w-full flex-col rounded-2xl border border-slate-700 bg-slate-800/60 px-4 py-3.5 hover:border-amber-400 active:bg-slate-800"
                >
                  {agencyCardLabel(b.agency) ? (
                    <span className="line-clamp-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{agencyCardLabel(b.agency)}</span>
                  ) : null}
                  <span className="mt-1 line-clamp-2 text-[15px] font-bold leading-snug text-white">{displayTitle(b.title)}</span>
                  <span className="mt-1.5 block text-xs text-slate-300">
                    {[stateName, due(b.due_date) && `Due ${due(b.due_date)}`].filter(Boolean).join(" · ")}
                  </span>
                  <span aria-hidden="true" className="mt-auto pt-2.5 text-xs font-semibold text-amber-400">
                    See the job and how to bid →
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-3 text-sm text-slate-400">
          No open {active.label.toLowerCase()} bids in {stateName} right now. Try another trade or state, or search below.
        </p>
      )}
      <a
        href={`/radar?trade=${encodeURIComponent(active.trade)}&state=${data.state}`}
        onClick={() => trackEvent("radar_bids_first_see_all", tab)}
        className="mt-2 block rounded-xl bg-amber-500 px-4 py-3 text-center text-sm font-bold text-slate-950 hover:bg-amber-400"
      >
        See every {active.label.toLowerCase()} match for {stateName} →
      </a>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <a
          href="/app?source=radar"
          onClick={() => trackEvent("radar_bids_first_app")}
          className="rounded-xl border border-slate-700 px-3 py-2.5 text-center text-xs font-semibold text-white hover:border-amber-400"
        >
          📱 Get these on your phone
        </a>
        <a
          href="/upgrade?plan=starter&source=radar-first"
          onClick={() => trackEvent("radar_bids_first_starter")}
          className="rounded-xl border border-emerald-500/50 px-3 py-2.5 text-center text-xs font-semibold text-emerald-300 hover:border-emerald-400"
        >
          📧 Daily bid email · $12 Starter
        </a>
      </div>
    </div>
  );
}

type RadarMore = {
  nearby: { state: string; count: number }[];
  rebids: { trade: string; count: number; total: number; list: { incumbent: string; amount: number; agency: string | null; ends: string }[] } | null;
  events: { count: number; list: { title: string; agency: string; date: string | null; url: string | null }[] };
};

const moneyShort = (n: number) =>
  n >= 1e9 ? `$${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}K` : `$${Math.round(n)}`;

/**
 * Owner 2026-10-26 ("visitors run Radar and then leave"): a search with 0–3
 * bids in a state ends with real next steps instead of a dead end. Data from
 * /api/radar/more; each block hides when it has nothing.
 */
const CONFIRM_NUDGE_KEY = "contrax_confirm_nudge";

/**
 * Owner 2026-11-23 ("just 3"): 20 visitors gave an email for bid alerts and 14 never confirmed it,
 * so they get nothing. The email opens the full list at once and nothing on the page said a
 * confirmation was waiting. Shown only in the visit where the email was given.
 */
function ConfirmEmailNudge() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    try { setShow(sessionStorage.getItem(CONFIRM_NUDGE_KEY) === "1"); } catch { /* no note */ }
  }, []);
  if (!show) return null;
  return (
    <p role="status" className="rounded-xl border border-emerald-400/50 bg-emerald-500/10 px-4 py-3 text-sm font-semibold text-emerald-200">
      📬 One more step: we just emailed you a Confirm button. Tap it and we&apos;ll send your new matching bids as they post.
    </p>
  );
}

function RadarMoreOptions({ trade, state, onPickState }: { trade: string; state: string; onPickState: (s: string) => void }) {
  const [more, setMore] = useState<RadarMore | null>(null);
  useEffect(() => {
    let live = true;
    setMore(null);
    fetch(`/api/radar/more?${new URLSearchParams({ trade, state })}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (live && d && !d.error) setMore(d); })
      .catch(() => {});
    return () => { live = false; };
  }, [trade, state]);
  if (!more || (!more.nearby.length && !more.rebids && !more.events.count)) return null;
  const stateName = STATE_NAMES[state] ?? state;
  return (
    <section aria-label="More options near you" className="mt-8 rounded-2xl border border-amber-500/40 bg-slate-900/60 px-5 py-5 text-left">
      <h3 className="text-sm font-bold uppercase tracking-wide text-amber-300">More work near you</h3>
      {more.nearby.length > 0 && (
        <div className="mt-3">
          <p className="text-sm text-slate-300">Open {trade || "matching"} bids in neighboring states:</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {more.nearby.map((n) => (
              <button key={n.state} type="button" onClick={() => onPickState(n.state)}
                className="rounded-xl border border-slate-600 bg-slate-800 px-3 py-2 text-sm font-semibold text-white hover:border-amber-400">
                {STATE_NAMES[n.state] ?? n.state} · {n.count} open →
              </button>
            ))}
          </div>
        </div>
      )}
      {more.rebids && (
        <div className="mt-5">
          <p className="text-sm text-slate-300">
            <strong className="text-white">{more.rebids.count}</strong> federal {more.rebids.count === 1 ? "contract" : "contracts"} in {stateName} ({moneyShort(more.rebids.total)}) end within 12 months and usually go back out to bid:
          </p>
          <ul className="mt-2 space-y-1 text-xs text-slate-400">
            {more.rebids.list.map((r, i) => (
              <li key={i}>{r.incumbent} · {moneyShort(r.amount)} · {r.agency ?? "Federal agency"} · ends {r.ends.slice(0, 10)}</li>
            ))}
          </ul>
          <a href={`/recompetes?trade=${more.rebids.trade}&state=${state}`} onClick={() => trackEvent("radar_more_rebids", `${trade}|${state}`)}
            className="mt-2 inline-block text-sm font-semibold text-amber-300 underline">See contracts ending soon →</a>
        </div>
      )}
      {more.events.count > 0 && (
        <div className="mt-5">
          <p className="text-sm text-slate-300">
            {more.events.count} upcoming {more.events.count === 1 ? "industry day" : "industry days"} in {stateName}, where buyers meet contractors:
          </p>
          <ul className="mt-2 space-y-1 text-xs text-slate-400">
            {more.events.list.map((e, i) => (
              <li key={i}>{e.title.slice(0, 90)} · {e.agency}{e.date ? ` · ${e.date.slice(0, 10)}` : ""}</li>
            ))}
          </ul>
          <a href="/industry-days" onClick={() => trackEvent("radar_more_events", state)}
            className="mt-2 inline-block text-sm font-semibold text-amber-300 underline">See industry days →</a>
        </div>
      )}
      {/* Moved off the homepage (owner 2026-11-10 cleanup): the big plant and highway jobs hiring local subs. */}
      <p className="mt-5 text-sm text-slate-300">
        Big plant and highway projects are hiring local subs too:{" "}
        <a href="/megaprojects?source=radar_more" onClick={() => trackEvent("radar_more_megaprojects", state)} className="font-semibold text-amber-300 underline">
          See megaprojects →
        </a>
      </p>
    </section>
  );
}
