import { SiteHeader } from "~/components/SiteHeader";
import { displayTitle } from "~/lib/bid-title";
import { createFileRoute } from "@tanstack/react-router";
import { dueDayText } from "~/lib/deadline-label";
import { UnlockBidSheet } from "~/components/UnlockBidSheet";
import { noteNoticeOpen } from "~/lib/notice-open";
import { BidPrepAfterNotice, BidPrepOffer, BidPrepTopLine } from "~/components/BidPrepOffer";
import { bidPrepFederalSource, bidPrepSource } from "~/lib/bid-prep";
import { openBidsHrefForState } from "~/lib/open-bids-list";
import { rememberCheckoutBid } from "~/lib/checkout-resume";
import { createServerFn } from "@tanstack/react-start";
import { WinnerPriceLine } from "~/components/WinnerPriceLine";
import { IntelTeaserCard } from "~/components/IntelTeaserCard";
import { RedFlagScanner } from "~/components/RedFlagScanner";
import { intelTeaser, recompeteLine, type IntelTeaser } from "~/lib/intel-teaser";
import { AreaAwardsBox } from "~/components/AreaAwardsBox";
import { addLookupSession, cleanLookupSessions, lookupSessionId, PRICE_LOOKUP_STORAGE_KEY } from "~/lib/price-lookup";
import { AppInstallBanner } from "~/components/AppInstallBanner";
import type { AreaAwards } from "~/lib/area-awards";
import { typicalRangeText } from "~/lib/area-awards";
import { deriveWinnerPrice } from "~/lib/winner-price";
import type { FPDSIntel } from "~/lib/fpds";
import { STARTER_FIRST_MONTH_PRICE } from "~/lib/starter-offer";
import { yearlyAlsoPick } from "~/lib/unlock-plan-choice";
import { holidaySaleOn } from "~/lib/holiday-sale";
import { BID_INSIDE_HEADING, bidInside } from "~/lib/bid-inside";
import { BID_PAGE_PACK_DETAIL, BID_PAGE_PACK_LEAD, BID_TOP_ALSO, PRICE_AGAINST_OTHERS, BID_TOP_HEADLINE, bidTopLockLine, bidTopTerms } from "~/lib/bid-top-offer";
import { URGENT_NEED_LINE, urgentButton, urgentCountdown, urgentLossLine, urgentNewInStateLine, urgentPostedLine, urgentValueLine } from "~/lib/bid-urgent-lock";
import { BID_PACK_NAME, BID_PACK_PATH, BID_PACK_PRICE } from "~/lib/bid-pack";
import { STARTER_PASS_CONTINUE_PRICE } from "~/lib/starter-pass";
import { useCallback, useEffect, useState } from "react";
import { sql } from "~/db";
import { RfpSummaryCard } from "~/components/RfpSummaryCard";
import { resolveBidState, STATE_CODE_TO_NAME } from "~/lib/location-state";
import { BidAlertCapture } from "~/components/BidAlertCapture";
import { MaxAssistant } from "~/components/MaxAssistant";
import {
  bidCanonicalUrl,
  bidSeoDescription,
  bidSeoTitle,
  isBidIndexable,
  stateLandingPath,
} from "~/lib/bid-seo";
import { getCurrentUser } from "~/lib/auth";
import { applyHeadStart } from "~/lib/head-start";
import { hasPaidBidAccess } from "~/lib/head-start.server";
import { FIRST_BID_HEADING, FIRST_BID_NOTE, SUBCONTRACT_NOTE, firstBidSteps, getPortalRegistrationGuide, isSubcontractTitle, portalNote, type PortalGuide } from "~/lib/first-bid-steps";
import { bidAnswers } from "~/lib/bid-answers";
import { BOARD_ONLY_SOURCES } from "~/lib/board-only-sources";
import { isPlanHoldersList, primesFromDescription, type ListedPrime } from "~/lib/subs-board";
import { faqLd } from "~/lib/region-trade-answers";
import { BID_PRIVATE_BODY, BID_PRIVATE_GOV_NOTE, bidPrivateHead, bidPrivateMarkets } from "~/lib/bid-private";
import { PassQuick } from "~/components/PassQuick";
import { agencyDisplay, bidStarterHref, daysLeftLabel, jobSummary, publicJobText, valueLabel, agencyInSentence } from "~/lib/bid-job-summary";
import { watermarkText } from "~/lib/bid-watermark";
import { isMarkerId, markerForNetwork, markerPageFor, markerRow, withMarker } from "~/lib/marker-listing";
import { publicAgency, publicTitle, scrubAgencyName } from "~/lib/public-bid";
import { trackEvent } from "~/lib/track";
import { redirectToCheckout } from "~/lib/checkout";
import { LOW_CONTENT_SQL } from "~/lib/low-content";
import { AWARD_EXCLUSION_SQL, SAMPLE_EXCLUSION_SQL } from "~/lib/source-class";
import { REMOVED_SOURCE_SQL } from "~/lib/open-bids";
import { INSURANCE_REFERRAL_BUTTON, INSURANCE_REFERRAL_DEFAULT_URL, INSURANCE_REFERRAL_DISCLOSURE, INSURANCE_REFERRAL_EVENT, INSURANCE_REFERRAL_HEADING, INSURANCE_REFERRAL_LINE, insuranceReferralFor, insuranceReferralLabel } from "~/lib/insurance-referral";
import { isSameJob, SIMILAR_BIDS_LIMIT, similarNaicsPrefixes, similarRadarHref } from "~/lib/similar-bids";
import { bidBreadcrumbs, bidKeyFacts, breadcrumbJsonLd } from "~/lib/bid-facts";
import { BidBreadcrumbs, BidKeyFacts } from "~/components/BidKeyFacts";
import {
  effectiveAutopsyTier,
  LEARNING_TIERS,
  findPriorLossForBid,
  type PriorLossBadge,
} from "~/lib/award-autopsy";

/**
 * /bid/$id — minimal per-bid detail surface that hosts the AI RFP Executive
 * Summary (RfpSummaryCard). This is the app's dedicated bid-detail page and is
 * reachable from the Contract Radar match cards ("AI Executive Brief" link) and
 * via direct URL /bid/<id>. It loads the live `bids` row by id and renders the
 * notice header + the executive-brief card.
 */

interface BidDetail {
  id: number;
  title: string;
  agency: string | null;
  description: string | null;
  location: string | null;
  set_aside: string | null;
  due_date: string | null;
  /** Bid Prep is offered on state and local bids only (src/lib/bid-prep.ts). */
  prep_ok?: boolean;
  /** A SAM.gov bid: sold as federal Bid Prep (owner 2026-12-09). */
  prep_federal?: boolean;
  estimated_value: string | null;
  source_url: string | null;
  /** Set while the bid is in its paid head start and this viewer is not paid (src/lib/head-start.ts). */
  head_start_until: string | null;
  /** Contrax Learning ⚡ memory (PAID-ONLY, Professional+ — never Basic/Starter). */
  learned: PriorLossBadge | null;
  /** Point of contact (owner 2026-10-19: paid plans only — never sent to anyone else). */
  contact: BidContact | null;
  /** The viewer has an account (Basic after its trial), so the lock offers a plan, not a trial. */
  signed_in: boolean;
  /** This viewer has paid access: only then are title, agency, description and bid number the real ones. */
  paid?: boolean;
  /** The agency's own bid number, shown in the $5 confirm step (owner 2026-11-08). */
  solicitation_number?: string | null;
  /** Which Starter checkout this viewer gets: "pass" ($5 once) or a $19/month subscription. */
  starter_kind?: "pass" | "subscription" | "subscription_full_price";
  /** The prime contractors a Subs Wanted bidder list names (free for everyone); empty for every other bid. */
  primes?: ListedPrime[];
}

interface BidContact {
  name: string | null;
  email: string | null;
  phone: string | null;
}

/**
 * The bid's stored point of contact, or null. Its own query so a database
 * without the contact columns yet (they arrive with the nightly SAM import)
 * still loads the page.
 */
async function loadContact(id: number): Promise<BidContact | null> {
  try {
    const rows = (await sql()`
      SELECT contact_name, contact_email, contact_phone FROM bids WHERE id = ${id} LIMIT 1
    `) as any[];
    const r = rows[0];
    if (!r || !(r.contact_name || r.contact_email || r.contact_phone)) return null;
    return {
      name: r.contact_name ? String(r.contact_name) : null,
      email: r.contact_email ? String(r.contact_email) : null,
      phone: r.contact_phone ? String(r.contact_phone) : null,
    };
  } catch {
    return null;
  }
}

/** The public bid fields the page (and Google) sees. No user data. */
interface PublicBid extends Omit<BidDetail, "learned" | "contact" | "signed_in"> {
  state_name: string | null;
  /** For the "Get bids like this by email" box. */
  state_code: string | null;
  naics_code: string | null;
  /** True when a point of contact is on file — the details themselves are paid-only. */
  has_contact: boolean;
  /** Labels for what the locked notice holds (src/lib/bid-inside.ts). Labels only, never its text. */
  inside?: string[];
  /** True when the bid has an official notice link — the link itself is members-only. */
  has_link: boolean;
  /** Open bids like this one in the same state (src/lib/similar-bids.ts). */
  similar: SimilarBids;
  /** Invisible per-render watermark token (src/lib/bid-watermark.ts); null when not recorded. */
  wm: string | null;
  /** Free facts for the page and for search engines (src/lib/bid-facts.ts, owner 2026-11-11). */
  category: string | null;
  /** The insurance partner link for this bid, or null when the referral row is off (src/lib/insurance-referral.ts). */
  insurance_url?: string | null;
  posted_at: string | null;
  /** Open bids in the same state first seen in the last 7 days (the lock's "N new bids in Virginia this week"); null when unknown. */
  new_in_state_week?: number | null;
  /** NAICS name or category in plain words. */
  work_type: string | null;
  /** Typical size of similar federal contracts: two rounded percentiles, no winner, no single award. */
  size: { text: string; scope: "state" | "nation"; count: number } | null;
}

interface SimilarBid {
  id: number;
  title: string;
  agency: string | null;
  due_date: string | null;
}

interface SimilarBids {
  /** "naics": same NAICS code or industry group; "state": other open bids in the state. */
  scope: "naics" | "state" | null;
  total: number;
  bids: SimilarBid[];
}

const NO_SIMILAR: SimilarBids = { scope: null, total: 0, bids: [] };

/** Open bids in a state first seen in the last 7 days; null when the state is unknown or the count fails. */
async function loadNewInState(state: string | null): Promise<number | null> {
  if (!state) return null;
  try {
    const rows = (await sql()`SELECT COUNT(*)::int AS n FROM bids WHERE normalized_state = ${state} AND created_at > NOW() - INTERVAL '7 days' AND due_date > NOW()`) as any[];
    return Number(rows[0]?.n ?? 0);
  } catch {
    return null;
  }
}

/** Up to three real open bids in the same state, closest NAICS match first. */
async function loadSimilar(id: number, state: string | null, naics: string | null, self: { title: string | null; agency: string | null; due: string | Date | null } = { title: null, agency: null, due: null }): Promise<SimilarBids> {
  if (!state) return NO_SIMILAR;
  const stateName = STATE_CODE_TO_NAME[state] ?? null;
  const s = sql();
  const open = s`due_date > NOW() + INTERVAL '2 days' AND ${s.unsafe(LOW_CONTENT_SQL)} AND ${s.unsafe(AWARD_EXCLUSION_SQL)}`;
  const pick = (rows: any[]): SimilarBid[] => {
    const seen = new Set<string>();
    const out: SimilarBid[] = [];
    for (const r of rows) {
      const title = String(r.title ?? "").trim();
      const key = title.toLowerCase();
      if (!title || seen.has(key)) continue;
      // Owner 2026-12-08: this page's own job, listed again by another board, is not a similar bid.
      if (isSameJob({ title, due: r.due_date ?? null }, { title: self.title, due: self.due })) continue;
      seen.add(key);
      // Owner 2026-11-18 ("no more freebies"): the buyer is described, not named, and the agency's numbers are out of the title.
      // Owner 2026-12-08: this page's buyer is taken out as well, since a copy can carry another buyer label.
      const own = publicTitle(title, r.agency ? String(r.agency) : null, null, r.location ? String(r.location) : null);
      const shown = publicTitle(own, self.agency, null, null) || own;
      out.push({ id: Number(r.id), title: shown, agency: publicAgency(r.agency ? String(r.agency) : null, stateName), due_date: r.due_date ? new Date(r.due_date).toISOString() : null });
      if (out.length === SIMILAR_BIDS_LIMIT) break;
    }
    return out;
  };
  try {
    for (const prefix of similarNaicsPrefixes(naics)) {
      const like = `${prefix}%`;
      const [rows, count] = await Promise.all([
        s`SELECT id, title, agency, due_date FROM bids
          WHERE normalized_state = ${state} AND naics_code LIKE ${like} AND id <> ${id} AND ${open}
          ORDER BY due_date ASC LIMIT 12`,
        s`SELECT COUNT(*)::int AS n FROM bids
          WHERE normalized_state = ${state} AND naics_code LIKE ${like} AND id <> ${id} AND ${open}`,
      ]);
      const bids = pick(rows as any[]);
      if (bids.length) return { scope: "naics", total: Number((count as any[])[0]?.n ?? bids.length), bids };
    }
    const [rows, count] = await Promise.all([
      s`SELECT id, title, agency, due_date FROM bids
        WHERE normalized_state = ${state} AND id <> ${id} AND ${open}
          AND title !~ '^[0-9]{2}--' AND length(title) >= 15
        ORDER BY created_at DESC LIMIT 12`,
      s`SELECT COUNT(*)::int AS n FROM bids WHERE normalized_state = ${state} AND id <> ${id} AND ${open}`,
    ]);
    const bids = pick(rows as any[]);
    return bids.length ? { scope: "state", total: Number((count as any[])[0]?.n ?? bids.length), bids } : NO_SIMILAR;
  } catch (e) {
    console.error("[bid/$id] similar bids failed:", e);
    return NO_SIMILAR;
  }
}

/**
 * Server-rendered page data (route loader). Public fields only: the paid
 * "learned from your loss" banner is per-user, so it is still fetched in the
 * browser by getBid below and never rendered into the HTML a crawler sees.
 * The public render is always the FREE view, so it never carries the official
 * notice link (owner 2026-10-29: "no more living off the free tier" — free
 * accounts and visitors see what the job is, members get the link to act on
 * it). getBid unlocks it for paying members and active trials.
 */
/**
 * The plain-words type of work and the size estimate for the Key facts box, loaded with the page so
 * a search engine reads them. A failure leaves both out; it never stops the page.
 */
async function loadBidFacts(state: string | null, naics: string | null, category: string | null): Promise<Pick<PublicBid, "work_type" | "size">> {
  let work_type: string | null = null;
  let size: PublicBid["size"] = null;
  try {
    const { NAICS_NAMES } = await import("~/lib/naics-names");
    work_type = (naics && NAICS_NAMES[naics]) || (category && category !== "Other" ? category : null);
  } catch {
    work_type = category && category !== "Other" ? category : null;
  }
  try {
    const { loadAreaAwards } = await import("~/lib/area-awards.server");
    const a = await loadAreaAwards(state, naics, category, false);
    if (a?.typical) size = { text: typicalRangeText(a.typical), scope: a.typical.scope, count: a.typical.count };
  } catch (e) {
    console.error("[bid/$id] key facts size failed (left out):", e);
  }
  return { work_type, size };
}

/** The network number of the request being served (Vercel's own header), or null. Never throws. */
async function requestNetwork(): Promise<string | null> {
  try {
    const { getRequest } = await import("@tanstack/react-start/server");
    return getRequest().headers.get("x-vercel-ip-as-number");
  } catch {
    return null;
  }
}

const getPublicBid = createServerFn({ method: "GET" })
  .validator((d: unknown) => {
    const id = Number((d as any)?.id);
    return Number.isInteger(id) && id > 0 ? id : -1;
  })
  .handler(async ({ data: id }): Promise<PublicBid | null> => {
    if (id <= 0) return null;
    try {
      // Owner 2026-12-16 ("yes"): marker listings for the proxy pools (src/lib/marker-listing.ts).
      // A marker id is never in the database; its page exists only for its own networks.
      const asn = await requestNetwork();
      const poolMarker = markerForNetwork(asn);
      const rows = isMarkerId(id)
        ? [markerPageFor(id, asn)].filter(Boolean).map((m) => markerRow(m!))
        : ((await sql()`
        SELECT id, title, agency, description, location, set_aside,
               due_date, estimated_value, source_url, naics_code, created_at, solicitation_number, category, source
        FROM bids
        WHERE id = ${id} AND ${sql().unsafe(SAMPLE_EXCLUSION_SQL)} AND ${sql().unsafe(REMOVED_SOURCE_SQL)}
        LIMIT 1
      `) as any[]);
      if (!rows.length) return null;
      const r: any = rows[0];
      const location = r.location ? String(r.location) : null;
      const agency = r.agency ? String(r.agency) : null;
      const code = resolveBidState(location, agency);
      const { head_start_until } = applyHeadStart(
        { source_url: r.source_url ? String(r.source_url) : null, created_at: r.created_at ?? null },
        false,
      );
      const page: PublicBid = {
        id: Number(r.id),
        // Owner 2026-11-18 ("we need to make it for all visitors, no more freebies"): the public page
        // describes the buyer and never names it, and the title carries none of the agency's numbers.
        // getBid gives a paying member the real ones.
        title: publicTitle(String(r.title ?? ""), agency, r.solicitation_number ? String(r.solicitation_number) : null, r.location ? String(r.location) : null),
        agency: publicAgency(agency, code ? (STATE_CODE_TO_NAME[code] ?? null) : null, r.source ? String(r.source) : null),
        // The free page's data is readable in the browser: the agency's numbers and the "where the
        // documents are" notes are removed here, on the server (owner 2026-11-12).
        // Owner 2026-12-08 ("I need to stop showing bid information, nobody is paying"): the public
        // page carries no description at all. Even scrubbed, its text named the buyer in other words
        // ("Hampton Regional…") and was enough to find the notice with a search. A paying member's
        // own fetch (getBid) brings the description.
        description: null,
        location,
        set_aside: r.set_aside ? String(r.set_aside) : null,
        due_date: r.due_date ? new Date(r.due_date).toISOString() : null,
        prep_ok: bidPrepSource(r.source),
        prep_federal: bidPrepFederalSource(r.source),
        estimated_value: r.estimated_value ? String(r.estimated_value) : null,
        source_url: null,
        has_link: !!r.source_url,
        head_start_until,
        state_name: code ? (STATE_CODE_TO_NAME[code] ?? null) : null,
        state_code: code ?? null,
        naics_code: r.naics_code ? String(r.naics_code) : null,
        has_contact: (await loadContact(id)) !== null,
        // Owner 2026-12-13 ("yes"): what the lock holds, named but not shown. Read here on the server
        // from the description this page never sends.
        inside: bidInside({ description: r.description ? String(r.description) : null, hasContact: (await loadContact(id)) !== null, hasLink: !!r.source_url }),
        similar: withMarker(await loadSimilar(Number(r.id), code ?? null, r.naics_code ? String(r.naics_code) : null, { title: r.title ? String(r.title) : null, agency, due: r.due_date ?? null }), poolMarker, Number(r.id)),
        // Owner 2026-11-05 ("Do all"): traces copied listings back to the visit (src/lib/bid-watermark.ts).
        wm: await (await import("~/lib/bid-watermark.server")).recordBidWatermark(Number(r.id)),
        category: r.category ? String(r.category) : null,
        insurance_url: insuranceReferralFor(r.category ? String(r.category) : null, process.env.INSURANCE_REFERRAL_URL || INSURANCE_REFERRAL_DEFAULT_URL),
        posted_at: r.created_at ? new Date(r.created_at).toISOString() : null,
        new_in_state_week: await loadNewInState(code ?? null),
        ...(await loadBidFacts(code ?? null, r.naics_code ? String(r.naics_code) : null, r.category ? String(r.category) : null)),
      };
      // The buyer's name is taken out of the description too.
      if (page.description) page.description = scrubAgencyName(page.description, agency);
      return page;
    } catch (e) {
      console.error("[bid/$id] public load failed:", e);
      return null;
    }
  });

const getBid = createServerFn({ method: "GET" })
  .validator((d: unknown) => {
    const id = Number((d as any)?.id);
    return Number.isInteger(id) && id > 0 ? id : -1;
  })
  .handler(async ({ data: id }): Promise<BidDetail | null> => {
    if (id <= 0) return null;
    try {
      const rows = (await sql()`
        SELECT id, title, agency, description, location, set_aside,
               due_date, estimated_value, source_url, naics_code, created_at, solicitation_number, source
        FROM bids
        WHERE id = ${id} AND ${sql().unsafe(SAMPLE_EXCLUSION_SQL)} AND ${sql().unsafe(REMOVED_SOURCE_SQL)}
        LIMIT 1
      `) as any[];
      if (!rows.length) return null;
      const r = rows[0];
      // Contrax Learning ⚡ memory (PAID-ONLY, Professional+): only the SAME user's
      // autopsied losses ever surface, and only on a paid tier. Anonymous
      // visitors and Basic users get no banner. Failure → no banner.
      let learned: PriorLossBadge | null = null;
      let paid = false;
      let signedIn = false;
      // Which Starter checkout this viewer gets (owner 2026-11-08): only a first-time buyer gets the
      // one-time $5 pass; someone who already used it is offered $19/month. The lock says which.
      let starterKind: "pass" | "subscription" | "subscription_full_price" = "pass";
      try {
        const user = await getCurrentUser();
        signedIn = !!user;
        if (user) {
          try {
            const { starterKindForUser } = await import("~/lib/starter-pass.server");
            starterKind = await starterKindForUser(user.id);
          } catch {
            starterKind = "pass";
          }
        }
        paid = await hasPaidBidAccess(user);
        if (user) {
          const tier = await effectiveAutopsyTier(user.id, user);
          if (LEARNING_TIERS.has(tier)) {
            learned = await findPriorLossForBid(user.email, r.agency ? String(r.agency) : null, r.naics_code ? String(r.naics_code) : null);
          }
        }
      } catch (e) {
        console.error("[bid/$id] learning banner failed (no banner):", e);
        learned = null;
      }
      // Subs Wanted board listings are free for everyone (owner 2026-12-08); every other bid needs a paid plan.
      const open = paid || BOARD_ONLY_SOURCES.includes(String(r.source ?? ""));
      const { source_url, head_start_until } = applyHeadStart(
        { source_url: r.source_url ? String(r.source_url) : null, created_at: r.created_at ?? null },
        open,
      );
      return {
        id: Number(r.id),
        // The real title, buyer and description go only to a paying member (owner 2026-11-18).
        title: open ? String(r.title ?? "") : "",
        agency: open ? (r.agency ? String(r.agency) : null) : null,
        description: open ? (r.description ? String(r.description) : null) : null,
        paid: open,
        location: r.location ? String(r.location) : null,
        set_aside: r.set_aside ? String(r.set_aside) : null,
        due_date: r.due_date ? String(r.due_date) : null,
        prep_ok: bidPrepSource(r.source),
        prep_federal: bidPrepFederalSource(r.source),
        estimated_value: r.estimated_value ? String(r.estimated_value) : null,
        // Members only (paid plans and active trials); see getPublicBid.
        source_url: open ? source_url : null,
        head_start_until,
        learned,
        contact: paid ? await loadContact(id) : null,
        signed_in: signedIn,
        solicitation_number: open ? (r.solicitation_number ? String(r.solicitation_number).slice(0, 80) : null) : null,
        starter_kind: starterKind,
        primes: BOARD_ONLY_SOURCES.includes(String(r.source ?? "")) ? primesFromDescription(r.description ? String(r.description) : null) : [],
      };
    } catch (e) {
      console.error("[bid/$id] load failed:", e);
      return null;
    }
  });

/**
 * "What's this job worth?" (owner 2026-10-29): who won this work last time and
 * for how much, from public FPDS / USAspending records (the same lookup Radar
 * cards use, cached in fpds_lookups). Members get the line; everyone else
 * learns only that a record exists, so the response never carries the winner
 * or amount for a free viewer. Rate-limited per IP because the first lookup
 * for a bid calls USAspending.
 */
const getBidPriceIntel = createServerFn({ method: "GET" })
  .validator((d: unknown) => {
    const id = Number((d as any)?.id);
    return Number.isInteger(id) && id > 0 ? id : -1;
  })
  .handler(async ({ data: id }): Promise<{ intel: FPDSIntel | null; hasRecord: boolean; teaser: IntelTeaser | null }> => {
    const none = { intel: null, hasRecord: false, teaser: null };
    if (id <= 0) return none;
    try {
      const { getRequest } = await import("@tanstack/react-start/server");
      const { checkIpLimit } = await import("~/lib/rate-limit");
      const limit = await checkIpLimit(getRequest(), "bid-price-intel", 60, 3600);
      if (!limit.allowed) return none;
      const rows = (await sql()`
        SELECT title, agency, naics_code, source, external_id FROM bids WHERE id = ${id} LIMIT 1
      `) as { title: string | null; agency: string | null; naics_code: string | null; source: string | null; external_id: string | null }[];
      const r = rows[0];
      if (!r?.naics_code) return none;
      const { lookupFPDSIntel, FPDS_RADAR_LOOKUP_TIMEOUT_MS } = await import("~/lib/fpds");
      const res = await lookupFPDSIntel(r.naics_code, r.agency ?? "", r.title ?? "", {
        totalTimeoutMs: FPDS_RADAR_LOOKUP_TIMEOUT_MS,
        key: { source: r.source, opportunityId: r.external_id },
      });
      const intel = res.status === "ok" ? res.intel : null;
      const hasRecord = !!deriveWinnerPrice(intel, null);
      if (!hasRecord) return none;
      const paid = await hasPaidBidAccess(await getCurrentUser());
      // Free viewers get only the teaser facts (end year, re-bid soon, years of history): never the winner or a dollar amount.
      return { intel: paid ? intel : null, hasRecord: true, teaser: intelTeaser(intel) };
    } catch (e) {
      console.error("[bid/$id] price intel failed (nothing shown):", e);
      return none;
    }
  });

/**
 * The $9 lookups this browser has bought (owner 2026-11-14). A purchase just made arrives as
 * ?lookup=<checkout session id> and is remembered first. Storage can be blocked: then only the
 * signed-in email carries the purchase.
 */
function storedPriceLookups(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const fresh = lookupSessionId(new URLSearchParams(window.location.search).get("lookup"));
    if (fresh) window.localStorage.setItem(PRICE_LOOKUP_STORAGE_KEY, addLookupSession(window.localStorage.getItem(PRICE_LOOKUP_STORAGE_KEY), fresh));
    const raw = window.localStorage.getItem(PRICE_LOOKUP_STORAGE_KEY);
    return cleanLookupSessions(raw ? JSON.parse(raw) : []);
  } catch {
    const fresh = lookupSessionId(new URLSearchParams(window.location.search).get("lookup"));
    return fresh ? [fresh] : [];
  }
}

/**
 * Federal winning prices near this bid (owner 2026-11-07): recent federal
 * contracts for the same kind of work in the same state, from award_leads.
 * Winners and amounts only for paid plans; everyone else gets the count.
 */
const getBidAreaAwards = createServerFn({ method: "GET" })
  .validator((d: unknown) => {
    const id = Number((d as any)?.id);
    return { id: Number.isInteger(id) && id > 0 ? id : -1, lookups: cleanLookupSessions((d as any)?.lookups) };
  })
  .handler(async ({ data: { id, lookups } }): Promise<AreaAwards | null> => {
    if (id <= 0) return null;
    try {
      const { getRequest } = await import("@tanstack/react-start/server");
      const { checkIpLimit } = await import("~/lib/rate-limit");
      const limit = await checkIpLimit(getRequest(), "bid-area-awards", 120, 3600);
      if (!limit.allowed) return null;
      const rows = (await sql()`
        SELECT location, agency, naics_code, category FROM bids WHERE id = ${id} LIMIT 1
      `) as { location: string | null; agency: string | null; naics_code: string | null; category: string | null }[];
      const r = rows[0];
      if (!r) return null;
      const state = resolveBidState(r.location, r.agency) ?? null;
      const { loadAreaAwards } = await import("~/lib/area-awards.server");
      const user = await getCurrentUser();
      let paid = await hasPaidBidAccess(user);
      // A $9 lookup bought for this bid shows the same winners and amounts (owner 2026-11-14).
      if (!paid && (lookups.length || user)) {
        const { hasPriceLookup } = await import("~/lib/price-lookup.server");
        paid = await hasPriceLookup(id, lookups, user?.email ?? null);
      }
      return await loadAreaAwards(state, r.naics_code, r.category, paid);
    } catch (e) {
      console.error("[bid/$id] area awards failed (nothing shown):", e);
      return null;
    }
  });

function BidDetailPage() {
  const pub = Route.useLoaderData();
  const bidId = pub?.id ?? 0;
  // A paying member's own fetch brings the real title, buyer, description and bid number; the
  // public page data never carries them (owner 2026-11-18).
  const [full, setFull] = useState<{ title: string; agency: string | null; description: string | null; solicitation_number: string | null } | null>(null);
  const bid = pub && full ? { ...pub, ...full } : pub;
  // The per-user "learned from your loss" banner loads in the browser only.
  const [learned, setLearned] = useState<PriorLossBadge | null>(null);
  // A paying member's own view of the bid unlocks a head-start link the
  // public render withheld.
  const [unlockedUrl, setUnlockedUrl] = useState<string | null>(null);
  // The primes on a Subs Wanted bidder list, free for everyone.
  const [primes, setPrimes] = useState<ListedPrime[]>([]);
  // False until this viewer's own check returns, so a member never sees the
  // locked panel flash first.
  const [checked, setChecked] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [price, setPrice] = useState<{ intel: FPDSIntel | null; hasRecord: boolean; teaser: IntelTeaser | null } | null>(null);
  const [areaAwards, setAreaAwards] = useState<AreaAwards | null>(null);
  // The point of contact, for paid plans only (fetched per user, never in the HTML).
  // undefined until this viewer's own check returns, so a paying member never
  // sees the locked teaser flash first.
  const [contact, setContact] = useState<BidContact | null | undefined>(undefined);
  // One $5 confirm step for the whole page (owner 2026-11-09): the top line, the lock and the
  // contact panel all open it. Only a first-time buyer gets the one-time $5 pass; a used pass
  // means Starter at $19/month and goes straight to checkout.
  const [confirming, setConfirming] = useState(false);
  // The app banner waits until the visitor has seen the $5 offer (scrolled past it or closed it).
  const [offerSeen, setOfferSeen] = useState(false);
  const pass = (bid?.starter_kind ?? "pass") === "pass";

  useEffect(() => {
    let active = true;
    setLearned(null);
    setFull(null);
    setUnlockedUrl(null);
    setPrimes([]);
    setChecked(false);
    setContact(undefined);
    setPrice(null);
    setAreaAwards(null);
    if (bidId > 0) {
      getBidAreaAwards({ data: { id: bidId, lookups: storedPriceLookups() } })
        .then((a) => {
          if (!active || !a) return;
          setAreaAwards(a);
          trackEvent("bid_area_awards_shown", a.detail ? "full" : "teaser");
        })
        .catch(() => {});
      getBidPriceIntel({ data: { id: bidId } })
        .then((p) => {
          if (!active) return;
          setPrice(p);
          if (p.hasRecord) trackEvent("bid_price_intel_shown", p.intel ? "full" : "teaser");
        })
        .catch(() => {});
      getBid({ data: { id: bidId } }).then((b) => {
        if (!active) return;
        setLearned(b?.learned ?? null);
        setFull(b?.paid && b.title ? { title: b.title, agency: b.agency, description: publicJobText(b.description, null), solicitation_number: b.solicitation_number ?? null } : null);
        setUnlockedUrl(b?.source_url ?? null);
        setPrimes(b?.primes ?? []);
        setChecked(true);
        setSignedIn(!!b?.signed_in);
        setContact(b?.contact ?? null);
      });
    }
    return () => {
      active = false;
    };
  }, [bidId]);
  const stateHref = stateLandingPath(bid?.state_name);
  const crumbs = bid ? bidBreadcrumbs({ title: displayTitle(bid.title), state_name: bid.state_name, naics_code: bid.naics_code, category: bid.category }) : [];
  const sourceUrl = bid?.source_url ?? unlockedUrl;
  const [noticeOpened, setNoticeOpened] = useState(false);
  const locked = !!bid?.head_start_until && !sourceUrl;
  const membersOnly = !!bid?.has_link && !locked && !sourceUrl && checked;
  const lockShown = locked || membersOnly;
  const unlock = () => {
    if (pass) {
      setConfirming(true);
    } else {
      rememberCheckoutBid(bidId);
      void redirectToCheckout("starter");
    }
  };
  const closeSheet = useCallback(() => {
    setConfirming(false);
    setOfferSeen(true);
    trackEvent("bid_lock_sheet_close", locked ? "new" : "members");
  }, [locked]);
  useEffect(() => {
    if (!lockShown || offerSeen) return;
    const onScroll = () => {
      if (window.scrollY > 700) setOfferSeen(true);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [lockShown, offerSeen]);

  const due = dueDayText(bid?.due_date);
  // Where the notice opens and how to register there; null for federal bids and Subs Wanted listings.
  const portalGuide = bid ? getPortalRegistrationGuide(sourceUrl, { federal: !bid.prep_ok, subcontract: isSubcontractTitle(bid.title) }) : null;

  return (
    <>
    {/* The normal site menu (owner 2026-11-13, "fix all four"): bid pages are where most visitors land,
        and the old small "CONTRAX" label left them no way to search, see pricing or sign in. */}
    <SiteHeader />
    <main className="min-h-screen bg-slate-950 text-slate-100">
      {/* Owner 2026-12-20: old Facebook posts still send people to government bid pages, which Contrax no
          longer sells. A visitor who is not signed in is told what Contrax offers now. Members see the page as before. */}
      {/* Owner 2026-12-31: the thin banner became the offer itself (src/lib/bid-private.ts). */}
      {!signedIn && (() => {
        const markets = bidPrivateMarkets(bid?.state_code);
        return (
          <section aria-label="Private building projects" className="border-b border-amber-400/40 bg-slate-900 px-5 py-6">
            <div className="mx-auto w-full max-w-2xl">
              <h2 className="text-xl font-extrabold text-amber-300 sm:text-2xl">{bidPrivateHead(bid?.state_name, markets)}</h2>
              <p className="mt-2 text-sm text-slate-200">{BID_PRIVATE_BODY}</p>
              <div className="mt-4">
                <PassQuick where="bid" dark market={markets.length === 1 ? markets[0] : ""} />
              </div>
              <p className="mt-3 text-xs text-slate-400">
                {BID_PRIVATE_GOV_NOTE} <a href="/login" className="underline hover:text-white">Sign in →</a>
              </p>
            </div>
          </section>
        );
      })()}
      <div className="mx-auto w-full max-w-2xl px-5 py-8">

        {!bid && (
          <div className="mt-8 rounded-2xl border border-dashed border-slate-700 bg-slate-900/60 px-5 py-10 text-center text-sm text-slate-300">
            This solicitation could not be found or is no longer available.
          </div>
        )}

        {bid && (
          <>
            {learned && (
              <div className="mt-6 rounded-2xl border border-amber-500/50 bg-amber-500/10 px-5 py-4">
                <p className="text-sm font-bold text-amber-300">⚡ Contrax learned from your previous loss</p>
                <p className="mt-1 text-sm leading-relaxed text-amber-100">
                  This opportunity resembles the contract you lost in {learned.month}. Your previous bid was{" "}
                  {learned.priceDiffPct.toFixed(1)}% {learned.direction} the winning price. Suggested action:{" "}
                  {learned.direction === "above"
                    ? "Review pricing before pursuing."
                    : "Price was competitive — review scope and past performance."}
                </p>
              </div>
            )}
            {/* Owner 2026-11-11 ("build it"): a trail up to the state and trade pages, for visitors and
                search engines. The JSON-LD says the same thing in the form Google reads. */}
            {!signedIn && <ArrivalNote stateName={bid.state_name} stateHref={stateHref} openInState={bid.similar?.scope !== "naics" ? (bid.similar?.total ?? 0) : 0} />}
            <BidBreadcrumbs crumbs={crumbs} />
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd(crumbs, `https://www.contrax.company/bid/${bid.id}`)) }} />
            <article className="mt-3 overflow-hidden rounded-2xl border border-slate-700 bg-slate-900">
              <div className="border-b border-slate-800 px-5 py-4">
                <h1 className="text-xl font-extrabold leading-snug text-white sm:text-2xl">
                  {displayTitle(bid.title) || "Solicitation"}
                </h1>
                {agencyDisplay(bid.agency) && (
                  <p className="mt-1 text-sm text-slate-400">{agencyDisplay(bid.agency)}</p>
                )}
                {/* Each fact carries its own dot, so a dot is never left alone on a line of a phone (2026-12-16). */}
                <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium text-slate-300">
                  {due && (
                    <span className="font-semibold text-white">
                      Due {due}
                      {daysLeftLabel(bid.due_date) && <span className="font-normal text-amber-300"> · {daysLeftLabel(bid.due_date)}</span>}
                    </span>
                  )}
                  {bid.location && (
                    <span>{due ? <span aria-hidden="true" className="mr-2">·</span> : null}{bid.location}</span>
                  )}
                  {valueLabel(bid.estimated_value) && (
                    <span><span aria-hidden="true" className="mr-2">·</span>{valueLabel(bid.estimated_value)} estimated</span>
                  )}
                  {/* Owner 2026-11-11 ("add the budget estimate"): when the bid states no value, the
                      typical size of similar federal contracts in the state, labelled as an estimate. */}
                  {!valueLabel(bid.estimated_value) && areaAwards?.typical && (
                    <span>
                      <span aria-hidden="true" className="mr-2">·</span>
                      <a href="#typical-size" onClick={() => trackEvent("bid_typical_size_click")} className="underline decoration-dotted hover:text-white">
                        Similar jobs{areaAwards.typical.scope === "nation" ? " nationwide" : ""}: {typicalRangeText(areaAwards.typical)} (estimate)
                      </a>
                    </span>
                  )}
                  <span><span aria-hidden="true" className="mr-2">·</span>{bid.set_aside || "Open to small business"}</span>
                </p>
                {/* Owner 2026-11-09: 110 real people opened a bid page in a week and 4 tapped $5;
                    on a phone the lock's button sat below the first screen. */}
                {/* Owner 2026-11-27 ("1,3"): what is locked, one full-width button with the price, and
                    what else comes with it, in the first screen (it was one thin line). */}
                {/* Owner 2026-12-11 ("do 1 through 6", "just go live with it"): every reader saw this box
                    and 4 of 65 tapped it. It now leads with the bid's own countdown, sets the job's
                    published size beside the price, says what is lost after the deadline and why the
                    documents are needed, shows how fresh the bid and the state's list are, and the
                    button names what is bought (src/lib/bid-urgent-lock.ts). All of it is this bid's facts. */}
                {lockShown && signedIn && (() => {
                  const price = pass ? STARTER_FIRST_MONTH_PRICE : STARTER_PASS_CONTINUE_PRICE;
                  const countdown = urgentCountdown(bid.due_date);
                  const valueLine = urgentValueLine(valueLabel(bid.estimated_value), price);
                  const lossLine = urgentLossLine(dueDayText(bid.due_date, { year: false }));
                  const fresh = [urgentPostedLine(bid.posted_at), urgentNewInStateLine(bid.new_in_state_week, bid.state_name)].filter(Boolean);
                  return (
                  <div className="mt-4 rounded-xl border border-amber-500/50 bg-amber-500/10 p-3">
                    {countdown && (
                      <p className={`text-2xl font-black tracking-tight sm:text-3xl ${countdown.soon ? "text-red-400" : "text-amber-300"}`}>⏰ {countdown.text}</p>
                    )}
                    <p className="mt-1 text-base font-extrabold text-white">🔒 {BID_TOP_HEADLINE}</p>
                    {valueLine && <p className="mt-1 text-base font-bold text-white">{valueLine}</p>}
                    <p className="mt-1 text-sm font-semibold text-white">{URGENT_NEED_LINE}</p>
                    <p className="mt-1 text-sm text-amber-100">{bidTopLockLine(!!bid.has_contact)}</p>
                    {bid.inside && bid.inside.length > 0 && (
                      <div className="mt-3 rounded-lg border border-white/15 bg-black/20 p-3">
                        <p className="text-xs font-bold uppercase tracking-wide text-amber-200">{BID_INSIDE_HEADING}</p>
                        <ul className="mt-1.5 space-y-1 text-sm text-white">
                          {bid.inside.map((line) => (
                            <li key={line} className="flex gap-2"><span aria-hidden="true">🔒</span><span>{line}</span></li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <a
                      href={bidStarterHref(bid.id, signedIn)}
                      onClick={(e) => {
                        e.preventDefault();
                        trackEvent("bid_top_starter_click", locked ? "new" : "members");
                        unlock();
                      }}
                      className="mt-3 flex min-h-[52px] w-full items-center justify-center gap-1.5 rounded-lg bg-amber-400 px-4 py-3 text-center text-base font-extrabold text-slate-950 hover:bg-amber-300 sm:text-lg"
                    >
                      <span>{urgentButton(price)}</span>
                      <span aria-hidden="true">→</span>
                    </a>
                    {lossLine && <p className="mt-2 text-center text-sm font-bold text-amber-200">{lossLine}</p>}
                    <p className="mt-2 text-center text-sm font-semibold text-white">
                      {bidTopTerms(pass ? STARTER_FIRST_MONTH_PRICE : STARTER_PASS_CONTINUE_PRICE)}
                    </p>
                    <p className="mt-1 text-center text-sm text-amber-100">{PRICE_AGAINST_OTHERS}</p>
                    {fresh.length > 0 && <p className="mt-2 text-center text-xs font-semibold uppercase tracking-wide text-amber-200">{fresh.join(" · ")}</p>}
                    <p className="mt-2 text-sm font-semibold text-amber-200">{yearlyAlsoPick(holidaySaleOn())}</p>
                    <p className="mt-1 text-xs text-slate-300">{BID_TOP_ALSO}</p>
                  </div>
                  );
                })()}
                {/* Owner 2026-12-01: the done-for-you offer in the first screen, for members and visitors alike. */}
                {signedIn && <BidPrepTopLine bidId={bid.id} dueDate={bid.prep_ok || bid.prep_federal ? bid.due_date : null} federal={!!bid.prep_federal} />}
              </div>
              {primes.length > 0 && (
                <section aria-label="Primes bidding this project" className="border-b border-slate-800 px-5 py-4">
                  {/* Owner 2026-12-09: a county plan holders list names everyone who took the plans, not only primes. */}
                  <h2 className="text-sm font-semibold text-slate-200">{isPlanHoldersList(bid.agency) ? "Companies that took the plans for this job" : "Primes bidding this project"}</h2>
                  <p className="mt-1 text-xs text-slate-400">
                    {isPlanHoldersList(bid.agency)
                      ? "From the county's own plan holders list. It includes the primes that will bid, and also suppliers and subcontractors. Send your quote to the primes before bids are due."
                      : "From the state's own bidder list. Send your quote to them before the letting."}
                  </p>
                  <ul className="mt-3 space-y-2 text-sm">
                    {primes.map((p) => (
                      <li key={p.name} className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-2">
                        <span className="font-semibold text-white">{p.name}</span>
                        {p.phone && <span className="ml-2 text-slate-300">{p.phone}</span>}
                        {p.email && (
                          <a href={`mailto:${p.email}`} onClick={() => trackEvent("bid_prime_email_click", String(bid.id))} className="ml-2 font-semibold text-amber-400 hover:text-amber-300">
                            {p.email}
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {/* Owner 2026-11-02 (design critique): the job is free to read; only
                  the official notice and its documents are for members. */}
              <section aria-label="What the job is" className="border-b border-slate-800 px-5 py-4">
                <h2 className="text-sm font-semibold text-slate-200">What the job is</h2>
                <p className="mt-1 text-sm leading-relaxed text-slate-300">
                  {watermarkText(
                    jobSummary(bid.description, bid.title, bid.solicitation_number) ??
                      `${displayTitle(bid.title) || "This bid"}${bid.agency ? `, for ${(agencyInSentence(bid.agency) ?? "").replace(/^An? /, (m) => m.toLowerCase())}` : ""}. The agency's official notice has the full scope of work, the documents and how to submit.`,
                    bid.wm,
                  )}
                </p>
              </section>
              {(locked || membersOnly) && signedIn && (
                <div className="px-5 py-4">
                  <NoticeLock bidId={bid.id} signedIn={signedIn} isNew={locked} pass={pass} onUnlock={unlock} />
                </div>
              )}
              {/* Owner 2026-12-08: an insurance partner row under the paywall block. Hidden until a partner link is set. */}
              {bid.insurance_url && (
                <aside aria-label={INSURANCE_REFERRAL_HEADING} className="border-t border-slate-800 px-5 py-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-200">{INSURANCE_REFERRAL_HEADING}</h2>
                      <p className="mt-1 text-sm text-slate-400">{INSURANCE_REFERRAL_LINE}</p>
                    </div>
                    <a
                      href={bid.insurance_url}
                      target="_blank"
                      rel="sponsored noopener noreferrer"
                      onClick={() => trackEvent(INSURANCE_REFERRAL_EVENT, insuranceReferralLabel(bid.id, bid.category))}
                      className="inline-flex shrink-0 items-center justify-center rounded-lg border border-slate-600 px-4 py-2 text-sm font-semibold text-slate-100 hover:border-slate-400"
                    >
                      {INSURANCE_REFERRAL_BUTTON} →
                    </a>
                  </div>
                  <p className="mt-2 text-xs text-slate-500">{INSURANCE_REFERRAL_DISCLOSURE}</p>
                </aside>
              )}
              {sourceUrl && (
                <div className="px-5 py-3">
                  <a
                    href={sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      noteNoticeOpen(bid.id);
                      setNoticeOpened(true);
                    }}
                    className="text-sm font-semibold text-amber-400 hover:text-amber-300"
                  >
                    Open original notice ↗
                  </a>
                  {portalNote(portalGuide) && <p className="mt-1 text-xs text-slate-400">{portalNote(portalGuide)}</p>}
                </div>
              )}
              {/* Owner 2026-12-10 ("do 3 now"): the Bid Prep offer at the moment the member opens the notice. */}
              {sourceUrl && <BidPrepAfterNotice bidId={bid.id} dueDate={bid.prep_ok || bid.prep_federal ? bid.due_date : null} federal={!!bid.prep_federal} shown={noticeOpened} />}
              {/* Owner 2026-12-06 ("1 through 3"): the steps to send this bid, for the member who opened it. */}
              {sourceUrl && <FirstBidSteps federal={!bid.prep_ok} subcontract={isSubcontractTitle(bid.title)} guide={portalGuide} />}
              {signedIn && bid.has_contact && contact !== undefined && <BidContactPanel contact={contact} bidId={bid.id} pass={pass} onUnlock={unlock} />}
              {price?.hasRecord && (price.intel || signedIn) && (
                <div className="px-5 pb-4">
                  {price.intel ? (
                    <>
                      <WinnerPriceLine intel={price.intel} paidAccess revealed />
                      {recompeteLine(price.intel.pop_end_date) ? (
                        <p className="mt-2 text-sm text-slate-300">🔁 {recompeteLine(price.intel.pop_end_date)}</p>
                      ) : null}
                    </>
                  ) : (
                    <IntelTeaserCard teaser={price.teaser} bidId={bid.id} />
                  )}
                </div>
              )}
            </article>
            {/* Owner 2026-12-06 ("yes"): the questions an assistant is asked about this bid, answered from
                the page's own public data, and the same pairs as FAQPage data. */}
            {(() => {
              const qa = bidAnswers({ title: displayTitle(bid.title), place: bid.location || bid.state_name || null, buyer: agencyDisplay(bid.agency), due: bid.due_date, prepOk: !!bid.prep_ok });
              if (qa.length === 0) return null;
              return (
                <section aria-label="Questions about this bid" className="mt-4 rounded-2xl border border-slate-700 bg-slate-900 px-5 py-4">
                  <h2 className="text-sm font-semibold text-slate-200">Questions about this bid</h2>
                  <dl className="mt-2 space-y-3">
                    {qa.map((p) => (
                      <div key={p.q}>
                        <dt className="text-sm font-semibold text-white">{p.q}</dt>
                        <dd className="mt-0.5 text-sm leading-relaxed text-slate-300">{p.a}</dd>
                      </div>
                    ))}
                  </dl>
                  <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqLd(qa)) }} />
                </section>
              );
            })()}

            {/* Owner 2026-11-11: this sat at the very bottom of the page (the third screen on a phone);
                152 visitors were counted as shown an email ask in a week and 4 gave one. It is now the
                first thing under the bid, for visitors without an account. */}
            <BidAlertCapture
              naicsCode={bid.naics_code}
              stateCode={bid.state_code}
              heading="Not ready to bid this one? Get the next ones by email"
            />

            {/* Owner 2026-11-11 ("build it"): the facts we hold, free on every bid. The notice link,
                documents and contact stay for members. */}
            <BidKeyFacts
              facts={bidKeyFacts({
                buyer: agencyDisplay(bid.agency),
                place: bid.location,
                state_name: bid.state_name,
                work_type: bid.work_type,
                naics_code: bid.naics_code,
                set_aside: bid.set_aside,
                posted: dueDayText(bid.posted_at),
                due: due ?? null,
                days_left: daysLeftLabel(bid.due_date) ?? null,
                stated_value: valueLabel(bid.estimated_value) ?? null,
                size: bid.size,
                similar_total: bid.similar.total,
              })}
            />

            {/* Red-flag scanner (owner 2026-11-08). */}
            {signedIn && <RedFlagScanner noticeText={bid.description} bidId={bid.id} />}

            {/* Bid Prep (owner 2026-11-17): the $199 done-for-you bid package, on bids with a week or more left. */}
            {signedIn && <BidPrepOffer bidId={bid.id} dueDate={bid.prep_ok || bid.prep_federal ? bid.due_date : null} federal={!!bid.prep_federal} />}

            {/* Owner 2026-11-27 ("1,3"): the $19 paperwork pack, offered where someone is reading a bid. */}
{signedIn && (
            <a
              href={`${BID_PACK_PATH}?source=bid`}
              onClick={() => trackEvent("bid_pack_click", String(bid.id))}
              className="mt-4 block rounded-2xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm hover:border-amber-400"
            >
              <span className="font-semibold text-white">{BID_PAGE_PACK_LEAD}: {BID_PACK_NAME}, {BID_PACK_PRICE} →</span>
              <span className="mt-0.5 block text-xs text-slate-400">{BID_PAGE_PACK_DETAIL}</span>
            </a>
            )}

            {areaAwards && <AreaAwardsBox data={areaAwards} stateName={bid.state_name} bidId={bidId} />}

            <SimilarBidsBox
              similar={bid.similar}
              stateName={bid.state_name}
              radarHref={similarRadarHref(bid.naics_code, bid.state_code)}
              stateHref={stateHref}
            />

            {stateHref && bid.state_name && (
              <p className="mt-4 text-sm">
                <a href={stateHref} className="font-semibold text-amber-400 hover:text-amber-300">
                  More open government contracts in {bid.state_name} →
                </a>
                {openBidsHrefForState(bid.state_name) ? (
                  <>
                    {" · "}
                    <a href={openBidsHrefForState(bid.state_name)!} className="font-semibold text-amber-400 hover:text-amber-300">
                      Full list of open bids in {bid.state_name}
                    </a>
                  </>
                ) : null}
              </p>
            )}

            {/* Sub Finder (owner 2026-11-09): a prime going after this bid finds subs and sends a Trade Package. */}
            <a
              href={`/sub-finder?bid=${bid.id}${bid.state_code ? `&state=${bid.state_code}` : ""}`}
              onClick={() => trackEvent("bid_sub_finder_click", String(bid.id))}
              className="mt-4 block rounded-2xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm hover:border-amber-400"
            >
              <span className="font-semibold text-white">Bidding as the prime? Find subs for this bid →</span>
              <span className="mt-0.5 block text-xs text-slate-400">Sub Finder: listed subs by trade and certification, plus a Trade Package link to collect quotes.</span>
            </a>

            <MaxAssistant bid={{ id: bid.id, title: bid.title }} />

            <a
              href="/app?source=bid"
              onClick={() => trackEvent("bid_app_click", String(bid.id))}
              className="mt-4 flex items-center gap-3 rounded-2xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm hover:border-amber-400"
            >
              <img src="/app-icon-192.png" alt="" width={36} height={36} className="h-9 w-9 rounded-lg" />
              <span>
                <span className="block font-semibold text-white">📱 Get bids like this on your phone</span>
                <span className="block text-xs text-slate-400">The Contrax app buzzes you when a new one posts.</span>
              </span>
            </a>

            {/* The AI brief is a member feature; a visitor deciding on $5 does not
                get a $79/mo pitch (owner 2026-11-02, design critique). */}
            {checked && signedIn && (
              <div className="mt-5">
                <RfpSummaryCard
                  bidId={bid.id}
                  description={bid.description}
                  title={bid.title}
                  value={bid.estimated_value}
                />
              </div>
            )}
          </>
        )}
      </div>
      {/* The Contrax app install prompt for phone visitors (owner 2026-11-07), held until the
          visitor has seen the $9 offer so it never covers the first screen (owner 2026-11-09). */}
      {bid && <AppInstallBanner where="bid" hold={!checked || (lockShown && !offerSeen)} />}
      {bid && confirming ? <UnlockBidSheet bidId={bid.id} bid={bid} onClose={closeSheet} /> : null}
    </main>
    </>
  );
}

/**
 * Owner 2026-11-24 ("do it"): in 30 days ChatGPT sent 225 visitors, 141 of them straight to a single
 * bid page, and two in three left from it. Someone arriving cold has never heard of Contrax and the
 * page said nothing about what it is. Shown only to a signed-out visitor who arrived from outside
 * the site (a link from ChatGPT, a search result, a post), never while moving around the site.
 */
function ArrivalNote({ stateName, stateHref, openInState }: { stateName: string | null; stateHref: string | null; openInState: number }) {
  const [from, setFrom] = useState<string | null>(null);
  useEffect(() => {
    try {
      const tagged = new URLSearchParams(window.location.search).get("utm_source");
      let host = "";
      try { host = document.referrer ? new URL(document.referrer).hostname.toLowerCase() : ""; } catch { host = ""; }
      const inside = /(^|\.)contrax\.company$/.test(host);
      if (inside && !tagged) return;
      if (!host && !tagged) return;
      const label = /chatgpt|openai/i.test(`${tagged ?? ""} ${host}`) ? "chatgpt" : tagged ? "tagged" : "outside";
      setFrom(label);
      trackEvent("bid_arrival_note_shown", label);
    } catch { /* no note */ }
  }, []);
  if (!from) return null;
  return (
    <aside aria-label="About Contrax" className="mb-3 rounded-xl border border-sky-500/40 bg-sky-500/10 px-4 py-3 text-sm leading-relaxed text-sky-100">
      <span className="font-bold text-white">New to Contrax?</span> We gather open public bids from cities, counties, schools, state and federal
      agencies in one place, updated every weekday.
      {stateHref && stateName && (
        <>
          {" "}
          <a href={stateHref} onClick={() => trackEvent("bid_arrival_note_click", from)} className="font-bold text-amber-300 underline hover:text-amber-200">
            {openInState > 1 ? `This is one of ${openInState.toLocaleString("en-US")} open in ${stateName}. See them all →` : `See every open bid in ${stateName} →`}
          </a>
        </>
      )}
    </aside>
  );
}

/**
 * "Similar open bids" (owner 2026-10-26): Radar visitors who opened a bid from
 * the "Open now" box left from this page. Real open bids only; hidden when none.
 */
function SimilarBidsBox({
  similar,
  stateName,
  radarHref,
  stateHref,
}: {
  similar: SimilarBids;
  stateName: string | null;
  radarHref: string | null;
  stateHref: string | null;
}) {
  if (!similar?.bids.length) return null;
  const where = stateName ? ` in ${stateName}` : "";
  const heading = similar.scope === "naics" ? `Similar open bids${where}` : `More open bids${where}`;
  const allHref = similar.scope === "naics" && radarHref ? radarHref : stateHref;
  const due = (iso: string | null) => dueDayText(iso, { year: false });
  return (
    <section aria-label={heading} className="mt-6 rounded-2xl border border-amber-500/40 bg-slate-900 px-5 py-4">
      <h2 className="text-sm font-bold uppercase tracking-wide text-amber-300">{heading}</h2>
      <ul className="mt-3 divide-y divide-slate-800">
        {similar.bids.map((b) => (
          <li key={b.id} className="py-2.5">
            <a
              href={`/bid/${b.id}`}
              onClick={() => trackEvent("bid_similar_click", String(b.id))}
              className="block text-sm font-semibold leading-snug text-white hover:text-amber-300"
            >
              {b.title}
            </a>
            <span className="text-xs text-slate-400">
              {agencyDisplay(b.agency) || "Government buyer"}
              {due(b.due_date) ? ` · due ${due(b.due_date)}` : ""}
            </span>
          </li>
        ))}
      </ul>
      {allHref && similar.total > similar.bids.length && (
        <a
          href={allHref}
          onClick={() => trackEvent("bid_similar_all", similar.scope ?? "")}
          className="mt-2 inline-block text-sm font-bold text-amber-400 hover:text-amber-300"
        >
          See all {similar.total.toLocaleString("en-US")} →
        </a>
      )}
    </section>
  );
}

/**
 * Who to contact (owner 2026-10-19). Paid plans see the name, email and phone;
 * everyone else sees that a contact is on file and how to unlock it.
 */
function BidContactPanel({ contact, bidId, pass, onUnlock }: { contact: BidContact | null; bidId: number; pass: boolean; onUnlock: () => void }) {
  if (contact) {
    return (
      <div className="border-t border-slate-800 px-5 py-4">
        <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">Who to contact</p>
        {contact.name && <p className="mt-1 text-sm font-semibold text-white">{contact.name}</p>}
        <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {contact.email && (
            <a href={`mailto:${contact.email}`} className="font-semibold text-amber-400 hover:text-amber-300">
              {contact.email}
            </a>
          )}
          {contact.phone && (
            <a href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`} className="font-semibold text-amber-400 hover:text-amber-300">
              {contact.phone}
            </a>
          )}
        </p>
      </div>
    );
  }
  return (
    <div className="border-t border-slate-800 px-5 py-4">
      <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">Who to contact</p>
      <p className="mt-1 text-sm text-slate-300">
        🔒 The contracting officer&apos;s name, email and phone are on file for this bid.{" "}
        {pass ? `They're included with Starter, $${STARTER_FIRST_MONTH_PRICE} a month.` : "Starter members see them."}
      </p>
      <a
        href={`/upgrade?utm_source=bid&utm_campaign=contact&bid=${bidId}`}
        onClick={(e) => {
          e.preventDefault();
          trackEvent("bid_contact_upgrade_click", String(bidId));
          onUnlock();
        }}
        className="mt-2 inline-block text-sm font-semibold text-amber-400 hover:text-amber-300"
      >
        {pass ? `See who to contact: Starter, $${STARTER_FIRST_MONTH_PRICE} a month →` : `See who to contact: Starter, $${STARTER_PASS_CONTINUE_PRICE}/month →`}
      </a>
    </div>
  );
}

export const Route = createFileRoute("/bid/$bidId")({
  loader: ({ params }) => getPublicBid({ data: { id: Number(params.bidId) } }),
  head: ({ loaderData }) => {
    const bid = loaderData ?? null;
    if (!bid) {
      return { meta: [{ title: "Solicitation not found | Contrax" }, { name: "robots", content: "noindex, follow" }] };
    }
    const title = bidSeoTitle(bid);
    const description = bidSeoDescription(bid);
    const url = bidCanonicalUrl(bid.id);
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { name: "robots", content: isBidIndexable(bid) ? "index, follow" : "noindex, follow" },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: url },
        { property: "og:type", content: "website" },
      ],
      links: [{ rel: "canonical", href: url }, { rel: "manifest", href: "/app.webmanifest" }],
    };
  },
  component: BidDetailPage,
});

/**
 * The official notice link is for members (owner 2026-10-29: "no more living
 * off the free tier"). Free accounts and visitors see what the job is; the $5
 * Starter pass is the one button to act on it (owner 2026-11-01).
 */
function NoticeLock({ bidId, signedIn, isNew = false, pass, onUnlock }: { bidId: number; signedIn: boolean; isNew?: boolean; pass: boolean; onUnlock: () => void }) {
  // Owner 2026-11-02 (design critique): one lock for every locked bid, the $5
  // as the one clear button, and the bid carried through signup to the plan.
  return (
    <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-4">
      <p className="text-sm font-semibold text-amber-200">
        {isNew && <span className="mr-2 rounded bg-amber-400 px-1.5 py-0.5 text-xs font-bold text-slate-950">New this week</span>}
        The official notice and bid documents are for Starter members
      </p>
      <ul className="mt-2 space-y-1 text-sm text-slate-200">
        <li>✓ Open this notice and its documents today</li>
        <li>✓ Every new bid in your trade, emailed at 6 AM</li>
        <li>{pass ? `✓ $${STARTER_FIRST_MONTH_PRICE} a month.` : `✓ Starter is $${STARTER_PASS_CONTINUE_PRICE}/month.`}</li>
      </ul>
      <a
        href={bidStarterHref(bidId, signedIn)}
        onClick={(e) => {
          // Pay first, account after (CEO 2026-10-22). Owner 2026-11-08: 4 of 6 checkouts that
          // day came from this button and none paid, so it opens a short confirm step (this bid,
          // what $5 gets, no auto-renew) before Stripe. The href is the no-JS fallback.
          e.preventDefault();
          trackEvent("bid_lock_starter_click", isNew ? "new" : "members");
          onUnlock();
        }}
        className="mt-3 block w-full rounded-lg bg-amber-400 px-4 py-3 text-center text-base font-bold text-slate-950 hover:bg-amber-300 sm:inline-block sm:w-auto"
      >
        {pass ? `Open this bid + every new one: $${STARTER_FIRST_MONTH_PRICE} a month` : `Open this bid with Starter: $${STARTER_PASS_CONTINUE_PRICE}/month`}
      </a>
      <p className="mt-2 text-sm text-amber-200">{yearlyAlsoPick(holidaySaleOn())}</p>
    </div>
  );
}

/** The steps to submit a bid, in order (src/lib/first-bid-steps.ts). Rendered only where the notice link is. */
/** Where the notice opens, what an account costs and how to register (src/lib/first-bid-steps.ts). */
function PortalGuideBlock({ guide }: { guide: PortalGuide }) {
  return (
    <div className="mt-2 rounded-lg border border-emerald-500/30 bg-slate-900 p-3 text-sm text-slate-300">
      <p className="font-semibold text-white">Where this bid is: {guide.portal}</p>
      <p className="mt-1"><span className="font-semibold text-emerald-300">Cost:</span> {guide.cost}</p>
      <p className="mt-2 font-semibold text-white">How to register</p>
      <ol className="mt-1 list-decimal space-y-1 pl-5">
        {guide.steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <p className="mt-2"><span className="font-semibold text-emerald-300">Good to know:</span> {guide.tip}</p>
    </div>
  );
}

function FirstBidSteps({ federal, subcontract, guide }: { federal: boolean; subcontract: boolean; guide: PortalGuide | null }) {
  return (
    <section aria-label={FIRST_BID_HEADING} className="mx-5 mb-4 rounded-xl border border-emerald-500/40 bg-emerald-500/5 p-4">
      <h2 className="text-sm font-bold text-white">{FIRST_BID_HEADING}</h2>
      {guide && <PortalGuideBlock guide={guide} />}
      <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm text-slate-300">
        {firstBidSteps(federal, subcontract).map((s) => (
          <li key={s.title}>
            <span className="font-semibold text-white">{s.title}.</span> {s.detail}
          </li>
        ))}
      </ol>
      <p className="mt-3 text-xs text-slate-400">{subcontract ? SUBCONTRACT_NOTE : FIRST_BID_NOTE}</p>
    </section>
  );
}
