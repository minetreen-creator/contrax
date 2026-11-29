import { paidPlanReturn } from "~/lib/purchase-intent";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { closedDoorHref, signupDoorOpen, signupPaidPlan } from "~/lib/signup-door";
import { SIGNUP_SOURCE_NONPROFIT_APPLY as NONPROFIT_SOURCE } from "~/lib/signup-source";
import { createServerFn } from "@tanstack/react-start";
// Server-only module (tanstack-start-server-imports skill, rule 1): a route
// file may import these bindings as long as they are referenced ONLY inside
// createServerFn(...).handler() bodies — never in the loader (rule 2b) and
// never in any client-reachable code path. REV 5 moved attempt-token transport
// from cookie to tab-scoped sessionStorage; the loader returns attemptToken:
// null and the CLIENT mints via the mintSignupAttemptToken POST server fn
// (owner 09-12). Only getRequest (readRadarHandoff) and deleteCookie
// (clearRadarHandoff) are used — setCookie is intentionally not imported.
import { getRequest, deleteCookie } from "@tanstack/react-start/server";
import { useEffect, useMemo, useRef, useState } from "react";
import { SignupContextPanel } from "~/components/SignupContextPanel";
import { getCurrentUser } from "~/lib/auth";
import { trackEvent } from "~/lib/track";
import { LOGIN_EMAIL_HINT_KEY } from "~/lib/login-email-hint";
import {
  buildExitPayload,
  buildFieldErrorPayload,
  clearStoredAttemptToken,
  mintAttemptNonce,
  readStoredAttemptToken,
  resolveAcquisitionPath,
  resolveSignupAttemptToken,
  signSignupSessionToken,
  SIGNUP_ATTEMPT_MAX_AGE_S,
  SIGNUP_ATTEMPT_VERSION,
  storeAttemptToken,
  type AcquisitionBucket,
} from "~/lib/signup-telemetry";
import {
  isSearchPageSource,
  normalizeSignupSource,
  type SignupSource,
} from "~/lib/signup-source";
import { FREE_ANONYMOUS_RADAR_RESULTS } from "~/lib/radar-config";
import { embeddedAppName, IN_APP_GOOGLE_NOTE, isEmbeddedBrowser } from "~/lib/in-app-browser";
import { getOrCreateVisitorId, getOrCreateVisitId } from "~/lib/visitor";
import { setTrackingUser, getTrackingUser } from "~/lib/identity";
import { persistPendingDraft } from "~/lib/pending-draft";
import { storeRememberedNext } from "~/lib/remember-next";
import { sql } from "~/db";
import { LOW_CONTENT_SQL } from "~/lib/low-content";
import { AWARD_EXCLUSION_SQL } from "~/lib/source-class";
import {
  OPEN_BID_SQL,
  AWARD_NOTICE_EXCLUSION_SQL,
  CLOSED_EXCLUSION_SQL,
} from "~/lib/open-bids";
import { getGoogleAuthUrl } from "~/lib/google-oauth";
import { getLinkedInAuthUrl } from "~/lib/linkedin-oauth";
import { safeNext } from "~/lib/saved-matches";
import { US_PLACES } from "~/lib/states";
import { STATE_NAMES } from "~/lib/contract-map";
import {
  mergeRadarCriteria,
  resolvePostSignupDestination,
  type RadarCriteria,
} from "~/lib/funnel-ux";
import {
  getRadarAnswers,
  getRadarSeen,
  saveRadarPrefill,
  saveRadarSeen,
  RADAR_CERT_LABELS,
  RADAR_SIZE_LABELS,
  type RadarAnswers,
  type RadarCertId,
  type RadarSizeId,
  type RadarSeenMatch,
} from "~/lib/radar-session";


// ── Acquisition-path bucket (owner 09-12 signup-diagnostic instrumentation) ──
// Computed ONCE per page mount. The bucket logic now lives in
// src/lib/signup-telemetry.ts (pure, unit-tested): search.source param FIRST
// (survives SPA client-side nav, redirects and restored sessions — referrer
// alone dies on client-side nav), document.referrer as the fallback. Behavior
// when no source param is present is identical to the previous referrer-only
// resolution. Buckets (owner spec):
//   radar          — radar / unlock / radar-results-CTA source, or same-site /radar referrer
//   autopsy        — autopsy source, or same-site /autopsy referrer
//   bid_scout      — same-site referrer path starts with /bid-scout
//   awards         — incumbent source, or same-site /awards referrer
//   home           — closing_soon source, or any other same-site referrer
//   external       — cross-site referrer (facebook/google/etc.)
//   internal_other — no referrer / unknown / malformed
// (Type imported from signup-telemetry; the const set + resolver live there.)

type ScoreRec = "GO" | "CAUTIOUS" | "NO-GO";

type SignupSearch = {
  plan?: Plan;
  ticker_bid?: string;
  ticker_agency?: string;
  score_rec?: ScoreRec;
  save_bid?: string;
  next?: string;
  // Closing Soon → signup context: the specific bid's DB id and its closing
  // deadline (ISO). When both are present (with ticker_bid) the signup page
  // shows an urgency panel that frames signup around unlocking THIS bid before
  // it closes, instead of a generic account pitch.
  bid?: string;
  closes?: string;
  // Generalized context source — the SAME framing mechanism serves both:
  // `closing_soon` (bid + deadline, urgency-driven) and `incumbent`
  // (bid/opportunity title, value-driven — no deadline). The component that
  // renders these is SignupContextPanel. `opportunity_id` is the incumbent
  // gate's bid/opportunity DB id; `title`/`agency` carry its context so the
  // incumbent banner can name the bid. `radar` continues a Contract Radar scan
  // (criteria read from localStorage — no email capture).
  source?: SignupSource;
  opportunity_id?: string;
  title?: string;
  agency?: string;
  // Estimated contract value (USD string, e.g. "725682.23") carried from a
  // contextual entry point (homepage Closing Soon block) so the contextual
  // header can show "$X [title]". Shown ONLY when a REAL value is genuinely
  // present — never fabricated; formatEstimate() returns null unless the value
  // parses to a finite positive number.
  value?: string;
  // Radar source — URL search params carry the scan criteria so a directly
  // shared/served signup link (e.g. an ad) can show its filter context and
  // matches even with no local radar session. `trade` (or 6-digit NAICS),
  // `cert` (sdvosb|8a|wosb|hubzone|sb), `state` (2-letter), and optional `size`
  // (under250k|under1m|under10m|any). Read FIRST; the local radar session is
  // the fallback when these are absent.
  trade?: string;
  cert?: string;
  state?: string;
  size?: string;
};

const validPlans = ["basic", "starter", "professional", "agency"] as const;

type Plan = (typeof validPlans)[number];
// Radar cert ids — mirrors RADAR_CERTS in src/routes/radar.tsx. Used to gate
// the onboarding prefill on a known cert value (fail-open otherwise).
const RADAR_CERTS = ["sdvosb", "8a", "wosb", "hubzone", "sb"] as const;

/** Suggestions under the signup trade box; any trade can be typed. */
const SIGNUP_TRADE_SUGGESTIONS = ["Construction", "Janitorial", "Landscaping", "HVAC", "Plumbing", "Roofing", "Electrical", "Trucking", "Security guards", "Welding", "IT services"];

/**
 * The criteria the post-signup Radar landing carries (owner rework 2026-09-26,
 * PR-A). Directive order is the SAME one /signup already uses everywhere:
 * URL search params (an explicit deep link) > the VERIFIED locked-results
 * handoff > the visitor's saved radar session, per field.
 *
 * Values are validated against the known cert/size sets, so a malformed or
 * unknown param can never ride the landing URL (fail-open ⇒ the field is simply
 * omitted and /radar uses its own defaults). Exported for its unit test.
 */
export function resolveSignupRadarCriteria(input: {
  trade?: string | null;
  state?: string | null;
  cert?: string | null;
  size?: string | null;
  handoff?: { trade: string; state: string; cert: string; sizePref: string } | null;
}): RadarCriteria {
  const saved = getRadarAnswers();
  const merged = mergeRadarCriteria(
    { trade: input.trade, state: input.state, cert: input.cert, size: input.size },
    input.handoff
      ? {
          trade: input.handoff.trade,
          state: input.handoff.state,
          cert: input.handoff.cert,
          size: input.handoff.sizePref,
        }
      : null,
    saved ? { trade: saved.trade, state: saved.state, cert: saved.cert, size: saved.sizePref } : null,
  );
  return {
    trade: merged.trade ?? "",
    state: merged.state ?? "",
    cert: (RADAR_CERTS as readonly string[]).includes(String(merged.cert)) ? merged.cert : "",
    size: Object.prototype.hasOwnProperty.call(RADAR_SIZE_LABELS, String(merged.size))
      ? merged.size
      : "",
  };
}

// Plan facts mirror src/routes/pricing/index.tsx. Basic ($0) is the free
// default tier (plan_tier='basic'); Starter/Professional/Agency are the paid
// upgrades. Prices $19/$79/$199 mirror the live Stripe map.
const PLAN_OPTIONS: {
  slug: Plan;
  name: string;
  price: number;
  bullets: string[];
  featured?: boolean;
  free?: boolean;
}[] = [
  {
    slug: "basic",
    name: "Basic",
    price: 0,
    free: true,
    bullets: [
      "Basic Solicitations Search (new bids after 7 days)",
      "5 Radar searches a day",
      "1 saved bid",
      "No bid emails",
      "Standard set-aside filters",
    ],
  },
  {
    slug: "starter",
    name: "Starter",
    price: 19,
    bullets: [
      "Everything in Basic",
      "New bids the day they post, 7 days before free accounts",
      "A 6 AM email of new bids in your trade and states",
      "Unlimited saved bids",
    ],
  },
  {
    slug: "professional",
    name: "Professional",
    price: 79,
    bullets: ["Everything in Starter", "50 AI Executive Briefs monthly", "Full incumbent intelligence & past pricing", "AI match scoring"],
    featured: true,
  },
  {
    slug: "agency",
    name: "Agency",
    price: 199,
    bullets: ["Proposal Evaluator Red Team", "Team roles & permissions", "Integration connectors"],
  },
];

// Countdown helper for the Closing Soon → signup urgency panel. Returns a
// human short-form "Xd Yh / Xh Ym / Xm" remaining until the given ISO deadline,
// or null when the value is absent/invalid/expired. Pure besides passing `now` (the
// caller supplies Date.now()) so it renders identically in SSR and on the
// client's first paint, then ticks client-side.
const closingCountdown = (iso: string | undefined, now: number): string | null => {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return null;
  const ms = Math.max(0, t - now);
  if (ms <= 0) return null; // already closed — caller falls back to "today"
  const mins = Math.floor(ms / 60000);
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  const remMins = mins % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${remMins}m`;
  return `${Math.max(1, remMins)}m`;
};

// Format a REAL estimated contract value (the URL `value` param) as USD for the
// contextual signup header. Returns null unless a finite, positive number is
// actually present — a dollar figure is NEVER fabricated, so a missing/zero/
// malformed value simply yields no "$X" (honest fallback to plain "track").
const formatEstimate = (v: string | undefined): string | null => {
  if (!v || !String(v).trim()) return null;
  const amount = Number(v);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return amount.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
};

// Live solicitation-counts for the social-proof line — reconciled so the
// "tracked" number (EVERY solicitation ever synced, including closed/past-due
// ones) is clearly distinguished from the "currently open" subset (the same
// population as the homepage `totalOpen` counter). Returns { tracked: 0,
// open: 0 } if the DB is unreachable so the page always renders; the component
// falls back to static truthful copy when no live count is available.
const getTrackedBidCount = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const [trackedRows, openRows] = await Promise.all([
      sql()`SELECT COUNT(*)::int AS count FROM bids`,
      // Open count reuses the exact homepage /map definition so it matches the
      // homepage "open opportunities" number bit-for-bit.
      sql()`SELECT COUNT(*)::int AS count FROM bids
            WHERE ${sql().unsafe(OPEN_BID_SQL)}
              AND ${sql().unsafe(LOW_CONTENT_SQL)}
              AND ${sql().unsafe(AWARD_EXCLUSION_SQL)}
              AND ${sql().unsafe(AWARD_NOTICE_EXCLUSION_SQL)}
              AND ${sql().unsafe(CLOSED_EXCLUSION_SQL)}`,
    ]);
    return {
      tracked: Number((trackedRows[0] as any)?.count || 0),
      open: Number((openRows[0] as any)?.count || 0),
    };
  } catch {
    return { tracked: 0, open: 0 };
  }
});

// PR2 (owner 2026-09-07) — signed unlock-handoff reader. Runs inside a
// createServerFn handler (the build-safe server scope: node:crypto stays out
// of the client bundle — see the tanstack-start-server-imports skill). Reads
// the HMAC-signed first-party handoff cookie minted by runRadarScan, verifies
// it fail-closed, and returns the NON-PII scan state (criteria + locked match
// ids) or null. NO email/PII ever rides in the URL.
const readRadarHandoff = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const { verifyRadarHandoff, RADAR_HANDOFF_COOKIE } = await import("~/lib/radar-handoff.server");
    const cookie = getRequest().headers.get("cookie") ?? "";
    const hit = cookie.split(";").map((c) => c.trim()).find((c) => c.startsWith(RADAR_HANDOFF_COOKIE + "="));
    if (!hit) return null;
    const raw = decodeURIComponent(hit.slice(RADAR_HANDOFF_COOKIE.length + 1)).trim();
    const h = verifyRadarHandoff(raw);
    if (!h) return null;
    return { visitorId: h.v, trade: h.t, cert: h.c, state: h.s, sizePref: h.z, lockedIds: h.m, scannedAt: h.k };
  } catch (err) {
    // Fail-open unchanged (no verified handoff, page behaves as before) — but
    // LOUD on the config failure so a missing Vercel env var can't silently
    // disable the restore path (owner 09-07). Constant string only: never the
    // secret value, never the payload/cookie, never PII, never err.stack.
    if (err instanceof Error && err.message.includes("RADAR_HANDOFF_SECRET is required")) {
      console.error("[radar-handoff] restore unavailable: missing server configuration (RADAR_HANDOFF_SECRET)");
    }
    return null;
  }
});
// PR2 — consume the handoff cookie after a successful unlock signup so a
// later /signup visit never restores a stale scan. Same build-safe scope.
const clearRadarHandoff = createServerFn({ method: "POST" }).handler(async () => {
  try {
    const { RADAR_HANDOFF_COOKIE } = await import("~/lib/radar-handoff.server");
    deleteCookie(RADAR_HANDOFF_COOKIE, { path: "/" });
    return { cleared: true };
  } catch {
    return { cleared: false };
  }
});
// REV 5 (owner 09-12) — server-issued attempt token bound to the TAB's real
// visitor/visit identity. The SSR loader's token cannot know the per-tab
// sessionStorage visit id, so the client init calls THIS when it needs a
// properly-bound token (new tab first visit, or after completion rotation).
// The server signs {v, n, exp, visitorId, visitId} — the client never mints,
// never sees the secret, and the payload carries no PII. Fail-open: any
// failure returns null → no token → events record without dedupe.
const mintSignupAttemptToken = createServerFn({ method: "POST" })
  .validator((d: unknown) => {
    const v = (d as any) ?? {};
    return {
      visitorId: String(v.visitorId ?? "").trim().slice(0, 64),
      visitId: String(v.visitId ?? "").trim().slice(0, 64),
    };
  })
  .handler(async ({ data }) => {
    try {
      if (!data.visitorId || !data.visitId) return { token: null }; // cannot bind a partial identity
      const token = await signSignupSessionToken({
        v: SIGNUP_ATTEMPT_VERSION,
        n: mintAttemptNonce(),
        exp: Date.now() + SIGNUP_ATTEMPT_MAX_AGE_S * 1000,
        visitorId: data.visitorId,
        visitId: data.visitId,
      });
      return { token };
    } catch (err) {
      // Constant string only — never the secret, never the token payload.
      console.error("[signup] attempt-token mint unavailable (non-fatal, dedupe off):", (err as Error).message);
      return { token: null };
    }
  });
// ── Route ─────────────────────────────────────────────────────────────────────

export const Route = createFileRoute("/signup")({
  validateSearch: (search: Record<string, unknown>): SignupSearch => ({
    // Cold arrivals (no ?plan= — homepage/awards CTAs) default to the free
    // Basic package so non-paying signups are auto-provisioned on the free
    // tier (no-bifurcation rule). Intent links (?plan=starter|professional
    // from the pricing page, or ?plan=professional from an Incumbent gate)
    // still preselect a paid plan via the URL.
    plan: typeof search.plan === "string" && validPlans.includes(search.plan as typeof validPlans[number]) ? (search.plan as Plan) : "basic",
    ticker_bid: typeof search.ticker_bid === "string" ? search.ticker_bid : undefined,
    ticker_agency: typeof search.ticker_agency === "string" ? search.ticker_agency : undefined,
    score_rec:
      search.score_rec === "GO" || search.score_rec === "CAUTIOUS" || search.score_rec === "NO-GO"
        ? (search.score_rec as ScoreRec)
        : undefined,
    // Save-to-pipeline deep link (`/signup?plan=professional&save_bid=123&next=/awards`).
    // save_bid is validated as a plain integer string; `next` is re-validated by
    // safeNext() at redirect time (open-redirect guard).
    save_bid:
      typeof search.save_bid === "string" && /^\d{1,10}$/.test(search.save_bid)
        ? search.save_bid
        : undefined,
    next: typeof search.next === "string" ? search.next.slice(0, 500) : undefined,
    bid: typeof search.bid === "string" && /^\d{1,10}$/.test(search.bid) ? search.bid : undefined,
    closes: typeof search.closes === "string" ? search.closes.slice(0, 120) : undefined,
    // PR2 (owner 2026-09-07): the anonymous locked-results card carries
    // source=radar_results_unlock so the unlock handoff (signed cookie restore
    // + signup_viewed_from_radar) is attributed distinctly from generic
    // source=radar CTAs. Owner 09-09: source=radar_results_cta (the ≤3-match
    // results CTA) is handled IDENTICALLY to radar_results_unlock — same
    // restore + attribution. Both are radar-family sources everywhere below.
    //
    // The allowlist now lives in src/lib/signup-source.ts (ONE normaliser shared
    // with /api/signup) and gained the nonprofit-apply member (owner 09-28), so
    // this page and the write path can never disagree about what a source is.
    // Values that were accepted before are accepted identically; an unknown
    // value is still dropped (undefined) — and the new member maps to NO new
    // acquisition bucket, so every funnel number is unchanged.
    source: normalizeSignupSource(search.source) ?? undefined,
    opportunity_id:
      typeof search.opportunity_id === "string" && /^\d{1,10}$/.test(search.opportunity_id)
        ? search.opportunity_id
        : undefined,
    title: typeof search.title === "string" ? search.title.slice(0, 300) : undefined,
    agency: typeof search.agency === "string" ? search.agency.slice(0, 200) : undefined,
    value: typeof search.value === "string" ? search.value.slice(0, 40) : undefined,
    trade: typeof search.trade === "string" ? search.trade.slice(0, 120) : undefined,
    cert: typeof search.cert === "string" ? search.cert.slice(0, 24) : undefined,
    state: typeof search.state === "string" ? search.state.slice(0, 4) : undefined,
    size: typeof search.size === "string" ? search.size.slice(0, 24) : undefined,
  }),
  // Owner 2026-11-29 ("close it"): no new free accounts. A signup link that is not on the way to a
  // paid plan (and is not the nonprofit application) lands on the plan page (src/lib/signup-door.ts).
  beforeLoad: ({ search }) => {
    if (!signupDoorOpen(search)) throw redirect({ href: closedDoorHref(search), statusCode: 302 });
  },
  loader: async () => {
    // Owner 09-12 — the SSR loader returns attemptToken: null BY DESIGN. The
    // loader body is client-bundled, so it must not import or call the
    // server-only module or mint tokens (import-protection build rule 2b). The
    // CLIENT mints the signed tab-bound token via the mintSignupAttemptToken
    // POST createServerFn (handler signs {v, n, exp, visitorId, visitId} with
    // RADAR_HANDOFF_SECRET server-side — the client never sees the secret and
    // never mints client-side crypto). Client init: an unexpired, identity-bound
    // sessionStorage token is reused (SPA nav / reloads); otherwise a fresh
    // server mint; fail-open null → events record without dedupe (dedupe_key
    // NULL, dedupe_status fail_open_missing), identical to pre-PR behavior.
    const bidCounts = await getTrackedBidCount();
    return {
      currentUser: await getCurrentUser(),
      trackedBids: bidCounts.tracked,
      openBids: bidCounts.open,
      // True when LINKEDIN_CLIENT_ID is configured. While absent, the LinkedIn
      // button renders disabled ("coming soon") and never builds a broken URL.
      linkedInAuthUrl: await getLinkedInAuthUrl(),
      // Google is gated at runtime: null unless BOTH GOOGLE_CLIENT_ID and
      // GOOGLE_CLIENT_SECRET are configured. When null the CTA renders disabled
      // with an honest reason instead of a live-looking link to a handshake
      // that would fail server-side (the callback needs both env vars).
      googleAuthUrl: await getGoogleAuthUrl(),
      // Owner 09-12: always null by design — the client mints via the
      // mintSignupAttemptToken server fn (tab-bound, expiring, fail-open).
      attemptToken: null,
    };
  },
  component: SignupPage,
  head: () => ({
    meta: [
      { title: "Create your Contrax account | Contrax" },
      {
        name: "description",
        content:
          "Create your Contrax account to discover government bids, analyze opportunities, and draft proposals.",
      },
      { name: "robots", content: "noindex, nofollow" },
      // Open Graph
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://www.contrax.company/signup" },
      { property: "og:title", content: "Create your Contrax account | Contrax" },
      {
        property: "og:description",
        content:
          "Create your Contrax account to discover government bids, analyze opportunities, and draft proposals.",
      },
      { property: "og:image", content: "https://www.contrax.company/logo-square.png" },
      { property: "og:image:type", content: "image/png" },
      { property: "og:image:alt", content: "Contrax — government contract bidding platform" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:site_name", content: "Contrax" },
      // Twitter Card
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Create your Contrax account | Contrax" },
      {
        name: "twitter:description",
        content:
          "Create your Contrax account to discover government bids, analyze opportunities, and draft proposals.",
      },
      { name: "twitter:image", content: "https://www.contrax.company/logo-square.png" },
      { name: "twitter:image:alt", content: "Contrax — government contract bidding platform" },
    ],
    links: [{ rel: "canonical", href: "https://www.contrax.company/signup" }],
  }),
});

// ── Page Component ────────────────────────────────────────────────────────────

function SignupPage() {
  const { currentUser, trackedBids, openBids, linkedInAuthUrl, googleAuthUrl: baseGoogleAuthUrl, attemptToken: loaderAttemptToken } =
    Route.useLoaderData();
  const navigate = useNavigate();
  const { plan, ticker_bid, ticker_agency, score_rec, save_bid, next: requestedNext, closes, source, title, agency, trade, cert, state, size, value } =
    Route.useSearch();

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  // The free door is closed: unless this is the nonprofit application, the plan is a paid one.
  const freeAllowed = source === NONPROFIT_SOURCE;
  const startPlan = (freeAllowed || plan !== "basic" ? plan : signupPaidPlan({ next: requestedNext, plan })) as Plan;
  const [selectedPlan, setSelectedPlan] = useState<Plan>(startPlan);
  // Owner 2026-11-02 (checkout check): the plan return keeps the bid the $5
  // click came from (paidPlanReturn keeps a numeric `bid`), so the plan page
  // can link back to it.
  const purchaseReturn = paidPlanReturn(requestedNext);
  const next = purchaseReturn
    ? selectedPlan === "basic" ? undefined : purchaseReturn.replace(/^\/upgrade\?plan=[a-z]+/, `/upgrade?plan=${selectedPlan}`)
    : requestedNext;
  // Browser-tab title matches the selected plan (P2): Basic is genuinely free
  // forever (no card), paid tiers carry the 7-day trial. Kept in sync client-
  // side so the tab reads truthfully however the visitor arrived.
  useEffect(() => {
    document.title =
      selectedPlan === "basic"
        ? "Contrax — Free, No Card Required"
        : "Contrax — Create Your Account";
  }, [selectedPlan]);

  // Live countdown for the Closing Soon → signup urgency panel. Initial value is
  // computed at render (Date.now() at first paint — matches SSR), then re-ticked
  // once a minute so the "closes in Xd Yh" copy stays accurate while the visitor
  // reads the form. Harmless when no `closes` context is present.
  const [closingNow, setClosingNow] = useState(() => Date.now());
  useEffect(() => {
    if (!closes) return;
    const t = setInterval(() => setClosingNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, [closes]);
  const closingLabel = closingCountdown(closes, closingNow);

  // Radar continuation (owner-directed, NO email capture): when the visitor
  // arrives from a Contract Radar scan (?source=radar), read their anonymous
  // scan criteria from localStorage and (a) show a "resume your scan" panel and
  // (b) forward the criteria to /onboarding (session-scoped) so the profile
  // fields arrive pre-filled — signup feels like a ~10s continuation.
  const [radarAnswers, setRadarAnswers] = useState<{
    trade: string; state: string; certLabel: string; sizeLabel: string;
  } | null>(null);
  // The visitor's SEEN radar matches (server-computed top-3, never fabricated).
  // Displayed on the signup page and preserved for them.
  const [radarMatches, setRadarMatches] = useState<RadarSeenMatch[] | null>(null);
  // PR2 unlock-handoff state (owner 2026-09-07): the VERIFIED signed scan
  // state from the anonymous locked-results card (criteria + locked match ids,
  // non-PII). Null unless source=radar_results_unlock AND the handoff cookie
  // verifies. Restores the scan's criteria/matches into the local session and
  // fires signup_viewed_from_radar exactly once. Owner 09-09: the ≤3-match
  // results CTA (source=radar_results_cta) restores through the SAME path —
  // the cookie its click mints has m=[] (nothing locked), so the restore falls
  // back to all the matches the visitor saw.
  const [unlockHandoff, setUnlockHandoff] = useState<{
    trade: string; cert: string; state: string; sizePref: string; lockedIds: number[];
  } | null>(null);
  const unlockViewedRef = useRef(false);
  const unlockCompletedRef = useRef(false);
  // Trade and state on the form (owner 2026-11-14): half of new accounts had
  // no trade, so the 6 AM email could not match them. Both are asked here and
  // arrive filled in when the visitor already searched (URL > handoff > saved
  // radar session, the same order the Radar landing uses). Typing wins: once
  // the visitor edits a field, the prefill never overwrites it.
  const [tradeAnswer, setTradeAnswer] = useState("");
  const [stateAnswer, setStateAnswer] = useState("");
  const tradeTouchedRef = useRef(false);
  const stateTouchedRef = useRef(false);
  useEffect(() => {
    const known = resolveSignupRadarCriteria({ trade, state, cert, size, handoff: unlockHandoff });
    if (!tradeTouchedRef.current && known.trade) setTradeAnswer(known.trade.slice(0, 120));
    const st = (known.state || "").toUpperCase();
    if (!stateTouchedRef.current && (US_PLACES as readonly string[]).includes(st)) setStateAnswer(st);
  }, [trade, state, cert, size, unlockHandoff]);
  // PR2 unlock handoff (owner 2026-09-07): when the visitor arrives from the
  // anonymous locked-results card (source=radar_results_unlock), verify the
  // signed first-party handoff cookie server-side and restore the EXACT scan:
  // criteria seed the local radar session (same store /radar + dashboard read)
  // and the locked match ids re-resolve to full bid cards via a REAL server
  // scan with the SAME criteria (never fabricated). Fires
  // signup_viewed_from_radar exactly once. Fail-open: without a verified
  // handoff the page behaves exactly as before.
  useEffect(() => {
    if (source !== "radar_results_unlock" && source !== "radar_results_cta") return;
    if (unlockViewedRef.current) return;
    unlockViewedRef.current = true;
    readRadarHandoff()
      .then((h) => {
        if (!h || !h.trade) return;
        setUnlockHandoff({ trade: h.trade, cert: h.cert, state: h.state, sizePref: h.sizePref, lockedIds: h.lockedIds || [] });
        const certLabel = (RADAR_CERT_LABELS as Record<string, string>)[h.cert] || h.cert || "";
        const sizeLabel = RADAR_SIZE_LABELS[h.sizePref] || "";
        setRadarAnswers({ trade: h.trade, state: h.state, certLabel, sizeLabel });
        if ((RADAR_CERTS as readonly string[]).includes(h.cert)) {
          saveRadarPrefill({ trade: h.trade, state: h.state, cert: h.cert as RadarCertId, sizePref: (h.sizePref || "any") as RadarSizeId });
        }
        trackEvent("signup_viewed_from_radar", certLabel);
        // Reproduce the scan's matches: run the SAME real server scan and keep
        // the locked ids the cookie named (they are real bid ids from the scan
        // the visitor just ran — validated against the live bids table below).
        import("~/routes/radar")
          .then(({ runRadarScan }) =>
            runRadarScan({ data: { trade: h.trade, state: h.state, cert: h.cert || "sb", sizePref: h.sizePref || "any" } }),
          )
          .then((res) => {
            const locked = new Set((h.lockedIds || []).map(Number));
            const keep = res.matches.filter((m) => locked.has(m.id)).map((m) => ({
              id: m.id, title: m.title, agency: m.agency, score: m.score,
              score_label: m.score_label, due_date: m.due_date, source_url: m.source_url,
            }));
            const fallback = res.matches.slice(0, FREE_ANONYMOUS_RADAR_RESULTS).map((m) => ({
              id: m.id, title: m.title, agency: m.agency, score: m.score,
              score_label: m.score_label, due_date: m.due_date, source_url: m.source_url,
            }));
            const shown = keep.length > 0 ? keep : fallback;
            if (shown.length > 0) {
              setRadarMatches(shown);
              saveRadarSeen({
                answers: {
                  trade: h.trade, state: h.state,
                  cert: ((RADAR_CERTS as readonly string[]).includes(h.cert) ? h.cert : "sb") as RadarCertId,
                  sizePref: (h.sizePref || "any") as RadarSizeId,
                },
                certLabel,
                total: res.matches.length,
                seenCount: Math.min(FREE_ANONYMOUS_RADAR_RESULTS, shown.length),
                matches: shown,
              });
            }
          })
          .catch(() => { /* fail-open: criteria panel still shows */ });
      })
      .catch(() => { /* fail-open: no verified handoff */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);
  // Search-page doors (owner 2026-10-12): carry the page's state to onboarding
  // so the new account's first matches are for that area. State only; no trade
  // or set-aside is assumed.
  useEffect(() => {
    if (!isSearchPageSource(source)) return;
    const st = (state || "").trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(st)) saveRadarPrefill({ trade: "", state: st, cert: "" as RadarCertId, sizePref: "any" as RadarSizeId });
  }, [source, state]);
  useEffect(() => {
    if (source !== "radar" && source !== "radar_results_unlock" && source !== "radar_results_cta") return;
    // SOURCE PRECEDENCE (owner rule): criteria come from the URL search params
    // FIRST (?source=radar&trade=…&cert=…&state=…&size=…), so a directly
    // shared/served signup link (e.g. an FB ad) shows its filter context and
    // matches even when the visitor has no local radar session. Only when no
    // relevant param is present do we fall back to the local radar session
    // (getRadarAnswers / getRadarSeen). Fail-open: unknown/malformed values
    // degrade to the current behavior, never crash.
    const urlTrade = (trade || "").trim();
    const urlCert = (cert || "").trim();
    const urlState = (state || "").trim().toUpperCase();
    const urlSize = (size || "").trim();
    const hasUrlCriteria = !!(urlTrade || urlCert || urlState || urlSize);
    const local = getRadarAnswers();
    const criteria = {
      trade: (hasUrlCriteria ? urlTrade : "") || local?.trade || "",
      state: (hasUrlCriteria ? urlState : "") || local?.state || "",
      cert: (hasUrlCriteria ? urlCert : "") || local?.cert || "",
      size: (hasUrlCriteria ? urlSize : "") || local?.sizePref || "",
    };
    const certLabel =
      (RADAR_CERT_LABELS as Record<string, string>)[criteria.cert] || criteria.cert || "";
    const sizeLabel = RADAR_SIZE_LABELS[criteria.size] || "";
    const showCriteria = !!(criteria.trade || criteria.state || criteria.cert);
    if (showCriteria) {
      setRadarAnswers({
        trade: criteria.trade,
        state: criteria.state,
        certLabel,
        sizeLabel,
      });
      // Forward the criteria to onboarding prefill (session-only; no email, no
      // server write) so the profile fields arrive pre-filled after signup.
      const prefill: RadarAnswers = {
        trade: criteria.trade,
        state: criteria.state,
        cert: criteria.cert as RadarCertId,
        sizePref: criteria.size as RadarSizeId,
      };
      if ((RADAR_CERTS as readonly string[]).includes(criteria.cert)) saveRadarPrefill(prefill);
      trackEvent("radar_prefill_shown", certLabel);
    }
    // Matches: reuse the local SEEN session when it reflects the resolved
    // criteria (radar → signup continuation, no extra work). Otherwise — a
    // URL-served link with no matching local session — run a REAL server scan
    // so the visitor still sees their matching bids (never fabricated). When no
    // local session and no URL criteria exist, nothing is shown (current
    // behavior).
    const seen = getRadarSeen();
    const seenMatchesCriteria =
      !!seen?.answers &&
      seen.answers.cert === criteria.cert &&
      seen.answers.trade.trim().toLowerCase() === criteria.trade.trim().toLowerCase();
    if (seen && seen.matches.length > 0 && (!hasUrlCriteria || seenMatchesCriteria)) {
      setRadarMatches(seen.matches);
      return;
    }
    if (hasUrlCriteria && showCriteria) {
      import("~/routes/radar")
        .then(({ runRadarScan }) =>
          runRadarScan({
            data: {
              trade: criteria.trade,
              state: criteria.state,
              cert: criteria.cert || "sb",
              sizePref: criteria.size || "any",
            },
          }),
        )
        .then((res) => {
          const matches: RadarSeenMatch[] = res.matches.slice(0, 3).map((m) => ({
            id: m.id,
            title: m.title,
            agency: m.agency,
            score: m.score,
            score_label: m.score_label,
            due_date: m.due_date,
            source_url: m.source_url,
          }));
          if (matches.length > 0) {
            setRadarMatches(matches);
            saveRadarSeen({
              answers: {
                trade: criteria.trade,
                state: criteria.state,
                cert: (criteria.cert || "sb") as RadarCertId,
                sizePref: (criteria.size || "any") as RadarSizeId,
              },
              certLabel,
              total: res.matches.length,
              seenCount: Math.min(FREE_ANONYMOUS_RADAR_RESULTS, matches.length),
              matches,
            });
          }
        })
        .catch(() => {
          /* fail-open: never let a scan error break the signup page */
        });
    }
  }, [source, trade, cert, state, size]);

  // ── Signup diagnostic context (owner 09-12 instrumentation): captured ONCE
  // at mount. `acquisitionBucketRef` = acquisition-path bucket from
  // document.referrer (attached to every signup event below); 
  // `signupPageViewedAtRef` = page-view wall-clock so the signup_exit beacon
  // can report seconds-on-page for EVERY visitor (not just form-starters).
  // Pure measurement — nothing here changes the conversion flow. Declared
  // BEFORE the view/exit effects so they can read the mounted values.
  const acquisitionBucketRef = useRef<AcquisitionBucket>("internal_other");
  const signupPageViewedAtRef = useRef<number>(0);
  // ── Attempt token (owner REV 5 / 09-12): server-issued, signed, expiring,
  // stored in TAB-SCOPED sessionStorage ("signup_attempt_token"), attached to
  // EVERY signup-family telemetry request body (field `attempt_token`: beacons
  // via trackEvent (src/lib/track.ts), the signup_exit/signup_abandon
  // sendBeacon payloads, and the /api/signup POST). The loader returns
  // attemptToken: null by design (owner 09-12), so this init ALWAYS falls
  // through to a server mint: an existing sessionStorage token whose
  // client-readable exp is in the future and whose binding matches this tab is
  // REUSED (preserved across SPA nav and ordinary reloads); otherwise
  // mintSignupAttemptToken (POST server fn — handler signs with
  // RADAR_HANDOFF_SECRET server-side, the client never mints) issues a fresh
  // tab-bound token. Completion rotates: clearStoredAttemptToken() after
  // signup_success → the next page load mints a fresh token.
  const attemptTokenRef = useRef<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    const visitorId = getOrCreateVisitorId();
    const visitId = getOrCreateVisitId();
    resolveSignupAttemptToken({
      storedToken: readStoredAttemptToken(),
      loaderToken: loaderAttemptToken,
      nowMs: Date.now(),
      visitorId,
      visitId,
      mint: async (vid, sid) => {
        const res = await mintSignupAttemptToken({ data: { visitorId: vid, visitId: sid } });
        return res?.token ?? null;
      },
    })
      .then((r) => {
        if (cancelled) return;
        attemptTokenRef.current = r.token;
        if (r.token && !r.reused) storeAttemptToken(r.token);
      })
      .catch(() => {
        // fail-open: no token → events record without dedupe
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaderAttemptToken]);
  useEffect(() => {
    // Source-param-first acquisition attribution (owner 09-12): ?source= wins
    // because it survives SPA client-side nav, redirects and restored sessions;
    // document.referrer is the fallback (identical behavior to the PR when the
    // param is absent).
    acquisitionBucketRef.current = resolveAcquisitionPath(
      source,
      typeof document !== "undefined" ? document.referrer : undefined,
    );
    signupPageViewedAtRef.current = Date.now();
  }, []);
  // Same extra-payload channel the signup_field_error event already uses (the
  // `path` argument of trackEvent → funnel_events.path, a JSON string — the
  // ONE precedent for structured event extras; no schema change needed).
  const signupFromExtra = () => JSON.stringify({ from: acquisitionBucketRef.current });

  // Funnel: fire exactly ONE signup-page-view event per visit, once. The cold
  // path (e.g. the homepage Closing Soon → /signup) fires a plain `signup_view`;
  // the score-recommendation path keeps its distinct `signup_view_with_score`
  // so the funnel's "viewed signup" step is measurable for BOTH. Mutual
  // exclusion keeps a single visit from double-counting a view.
  const scoredViewFiredRef = useRef(false);
  useEffect(() => {
    if (scoredViewFiredRef.current) return;
    scoredViewFiredRef.current = true;
    if (score_rec) trackEvent("signup_view_with_score", score_rec, signupFromExtra());
    else trackEvent("signup_view", undefined, signupFromExtra());
  }, [score_rec]);

  // ── signup_start: fire EXACTLY ONCE when the visitor begins the form (first
  // focus into any field — focusin bubbles on the <form>, listening there). The
  // most meaningful "start" is the first interaction with the signup form. Other
  // CTAs (Google/LinkedIn buttons, plan cards) sit OUTSIDE the <form>, so this
  // stays a true form-start signal and never re-fires (ref guard).
  const signupStartedRef = useRef(false);
  // signupStartedAtRef: wall-clock time (ms) when the visitor BEGAN the form
  // (first focus). Feeds the signup_exit beacon's label below: null → the
  // visitor never touched the form ("view" cohort), non-null → "form_started".
  const signupStartedAtRef = useRef<number | null>(null);
  const handleSignupStart = () => {
    if (signupStartedRef.current) return;
    signupStartedRef.current = true;
    signupStartedAtRef.current = Date.now();
    trackEvent("signup_start", (source === "radar" || source === "radar_results_unlock" || source === "radar_results_cta") ? "radar" : selectedPlan, signupFromExtra());
  };

  // ── signup_field_reached: fire exactly ONCE per field per visit. The funnel
  // board needs to see how far a visitor actually got in the form (email →
  // company → password) vs. stalling at the first field. Per-field ref-guard (a
  // record of fields already reported) so tabbing email → password → back to
  // email does NOT re-fire email's event. These fire from onFocus directly on
  // each input; the form-level onFocus (focusin bubbling) fires `signup_start`,
  // a distinct event, so both coexist without interference.
  const signupFieldReachedRef = useRef<Record<string, boolean>>({});
  const handleFieldReached = (field: "email" | "password" | "company") => {
    if (signupFieldReachedRef.current[field]) return;
    signupFieldReachedRef.current[field] = true;
    trackEvent("signup_field_reached", field);
  };

  // ── Abandonment: fire-and-forget, at most once per visit, ONLY if the
  // visitor leaves WITHOUT completing a signup. Never fires after signup_success
  // (guarded by signupSucceededRef, set on success) and never after an already
  // tracked abandon (abandonedFiredRef). Uses navigator.sendBeacon so the
  // request survives the unload; never breaks navigation or SSR.
  const signupSucceededRef = useRef(false);
  const abandonedFiredRef = useRef(false);
  // ── signup_exit: a DISTINCT page-unload event (NOT folded into signup_abandon
  // — signup_abandon stays byte-for-byte unchanged) carrying how many seconds the
  // visitor spent on the signup page before leaving. At most once per visit
  // (exitFiredRef), never after signup_success, never on the logged-in redirect.
  //
  // OWNER 09-12 FIX: the old extra guard `signupStartedAtRef.current === null`
  // meant the beacon fired ONLY when the visitor had started the form — nearly
  // everyone bails in 2–17s BEFORE typing, so prod has 0 signup_exit rows ever.
  // The guard is now exactly the signup_abandon guard set below (no logged-in
  // redirect, no success, once-only), so EVERY visitor fires it. `label`
  // distinguishes the cohort: "view" (never touched the form) vs
  // "form_started". Seconds are measured from PAGE VIEW (mount), not form
  // start, and the payload field is renamed seconds_on_page (0 legacy rows
  // exist, so the rename breaks nothing). The seconds + acquisition bucket
  // ride the same funnel_events.path JSON channel as signup_field_error.
  // event_name stays signup_exit exactly.
  const exitFiredRef = useRef(false);
  // redirectingRef guards the logged-in redirect path below: when an
  // already-signed-in user lands on /signup we redirect (or complete a
  // save_bid then redirect) without ever firing signup_success, so the
  // abandonment listener must not treat that unload as an abandon. Also set
  // when a Google or LinkedIn button hands the visitor to that provider. Set when
  // the redirect effect begins; the component unmounts right after, so it is
  // never reset (a stale `true` only silences a dead listener).
  const redirectingRef = useRef(false);
  useEffect(() => {
    const fireSignupExit = () => {
      // Same guards as signup_abandon: no-op on the logged-in redirect, after
      // signup_success, or once already fired. No form-start guard — every
      // visitor who loaded the page gets a beacon.
      if (typeof navigator === "undefined") return;
      if (redirectingRef.current) return;
      if (signupSucceededRef.current || exitFiredRef.current) return;
      exitFiredRef.current = true;
      const formStarted = signupStartedAtRef.current !== null;
      // Seconds since PAGE VIEW (mount), not since form start — a visitor who
      // never typed still gets a meaningful dwell time.
      const base = signupPageViewedAtRef.current || Date.now();
      const seconds = Math.max(0, Math.round((Date.now() - base) / 1000));
      // Pure payload builder (src/lib/signup-telemetry.ts) — unit-tested:
      // label distinguishes the cohort (view | form_started), seconds are the
      // dwell time, and the acquisition bucket rides along.
      const exit = buildExitPayload({
        secondsOnPage: seconds,
        formStarted,
        from: acquisitionBucketRef.current,
      });
      const payload: Record<string, string> = {
        event: "signup_exit",
        visitor_id: getOrCreateVisitorId(),
        visit_id: getOrCreateVisitId(),
        label: exit.label,
        path: JSON.stringify({ from: exit.from, seconds_on_page: String(exit.seconds_on_page) }),
      };
      // REV 5: the server-issued attempt token rides the beacon BODY (the
      // server binds it to this request's visitor/visit before dedupe).
      const attempt = attemptTokenRef.current ?? readStoredAttemptToken();
      if (attempt) payload.attempt_token = attempt;
      const user = getTrackingUser();
      if (user) {
        payload.user_id = user.id;
        payload.user_email = user.email;
      }
      try {
        navigator.sendBeacon(
          "/api/event",
          new Blob([JSON.stringify(payload)], { type: "application/json" }),
        );
      } catch {
        /* never let exit tracking break anything */
      }
    };
    window.addEventListener("pagehide", fireSignupExit);
    window.addEventListener("beforeunload", fireSignupExit);
    // signup_abandon — event/labels byte-for-byte unchanged; the acquisition
    // bucket rides the same extra-payload channel (path JSON) as signup_exit.
    const fireAbandoned = () => {
      if (typeof navigator === "undefined") return;
      if (redirectingRef.current) return; // logged-in redirect, not an abandon
      if (signupSucceededRef.current || abandonedFiredRef.current) return;
      abandonedFiredRef.current = true;
      const payload: Record<string, string> = {
        event: "signup_abandon",
        visitor_id: getOrCreateVisitorId(),
        visit_id: getOrCreateVisitId(),
        path: JSON.stringify({ from: acquisitionBucketRef.current }),
      };
      // REV 5: the server-issued attempt token rides the beacon BODY.
      const attempt = attemptTokenRef.current ?? readStoredAttemptToken();
      if (attempt) payload.attempt_token = attempt;
      const user = getTrackingUser();
      if (user) {
        payload.user_id = user.id;
        payload.user_email = user.email;
      }
      try {
        navigator.sendBeacon(
          "/api/event",
          new Blob([JSON.stringify(payload)], { type: "application/json" }),
        );
      } catch {
        /* never let abandonment tracking break anything */
      }
    };
    window.addEventListener("pagehide", fireAbandoned);
    window.addEventListener("beforeunload", fireAbandoned);
    return () => {
      window.removeEventListener("pagehide", fireSignupExit);
      window.removeEventListener("beforeunload", fireSignupExit);
      window.removeEventListener("pagehide", fireAbandoned);
      window.removeEventListener("beforeunload", fireAbandoned);
    };
  }, []);

  // If already logged in, redirect to dashboard (in an effect so hooks
  // always run in the same order on every render). When arriving with a
  // save_bid intent (e.g. the user logged in in another tab after clicking
  // Save), complete the save before redirecting — never block the redirect on
  // the save, and never let an open redirect escape (safeNext guard).
  useEffect(() => {
    if (currentUser) {
      redirectingRef.current = true;
      if (save_bid) {
        fetch("/api/bids-save", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bidId: Number(save_bid) }),
        })
          .then((res) => {
            if (res.ok) trackEvent("save_success", save_bid, next);
          })
          .catch(() => {})
          .finally(() => {
            window.location.assign(safeNext(next) ?? "/dashboard");
          });
      } else {
        window.location.assign(paidPlanReturn(safeNext(next)) ?? safeNext(next) ?? "/dashboard");
      }
    }
  }, [currentUser, navigate, save_bid, next]);

  // Keep the selector in sync if the ?plan= search param changes (e.g. a
  // pricing page CTA navigates here while the component is mounted).
  useEffect(() => {
    setSelectedPlan(startPlan);
  }, [startPlan]);

  // Google OAuth URL, built from the runtime-verified base the loader's
  // getGoogleAuthUrl() returned. That base is null unless BOTH GOOGLE_CLIENT_ID
  // and GOOGLE_CLIENT_SECRET are configured — so this CTA is only ever a live
  // link when the handshake can genuinely complete. When arriving from the
  // Save-to-Pipeline signup wall, the intent (save_bid / next / plan) is carried
  // through OAuth `state` so the callback can complete the save after creation.
  // Owner 2026-11-03: Google refuses sign-in inside Facebook's (and other apps')
  // in-app browsers, so there the Google button becomes a note (~/lib/in-app-browser).
  const [inAppBrowser, setInAppBrowser] = useState<string | null>(null);
  useEffect(() => {
    if (typeof navigator !== "undefined" && isEmbeddedBrowser(navigator.userAgent)) {
      setInAppBrowser(embeddedAppName(navigator.userAgent));
    }
  }, []);
  const googleAuthUrl = useMemo(() => {
    if (!baseGoogleAuthUrl) return null;
    const url = new URL(baseGoogleAuthUrl);
    if (save_bid || next) {
      url.searchParams.set(
        "state",
        JSON.stringify({ save_bid: save_bid ?? null, next: safeNext(next), plan: selectedPlan }),
      );
    }
    return url.toString();
  }, [baseGoogleAuthUrl, save_bid, next, selectedPlan]);

  // LinkedIn OAuth start URL (relative — hits /api/linkedin/start, which sets a
  // CSRF nonce cookie and 302-redirects to LinkedIn). Carries the same
  // save-to-pipeline / plan intent as Google through LinkedIn's `state`. Only
  // meaningful when linkedInAuthUrl is non-null (LINKEDIN_CLIENT_ID configured).
  const linkedInStartUrl = useMemo(() => {
    const p = new URLSearchParams();
    if (save_bid) p.set("save_bid", save_bid);
    const safeN = safeNext(next);
    if (safeN) p.set("next", safeN);
    p.set("plan", selectedPlan);
    const q = p.toString();
    return `/api/linkedin/start${q ? `?${q}` : ""}`;
  }, [save_bid, next, selectedPlan]);

  if (currentUser) return null;

  const planInfo = PLAN_OPTIONS.find((p) => p.slug === selectedPlan) ?? PLAN_OPTIONS[0];

  // ── Contextual signup header (Task B): when the visitor arrives from a
  // contextual entry point — a specific RFP/award (closing_soon ticker title, or
  // the incumbent gate carrying `title`), or a Contract Radar scan (?source=radar
  // / trade / cert / state) — name that context in the H1 instead of the generic
  // workflow headline. Deterministic + pure (derived only from URL search
  // params), so it renders identically in SSR and on the client's first paint.
  // The contract value, when genuinely carried in the URL (`value`), is formatted
  // from the REAL number only — never fabricated (formatEstimate returns null
  // unless a finite positive value is present).
  const bidTitle = (title || ticker_bid || "").trim();
  const hasBidContext = !!bidTitle;
  const isRadarFamily = source === "radar" || source === "radar_results_unlock" || source === "radar_results_cta";
  const radarContext = isRadarFamily || !!(trade || cert || state);
  const estimate = formatEstimate(value);
  // PR2 contextual copy (owner 2026-09-07): unlock arrivals see "Your matches
  // are waiting…" — the verified scan is being restored, not a generic pitch.
  const unlockHeader = (source === "radar_results_unlock" || source === "radar_results_cta") && unlockHandoff ? "Your matches are waiting…" : "";
  const contextualHeader = unlockHeader || hasBidContext
    ? estimate
      ? `Sign up to track this ${estimate} ${bidTitle}`
      : `Sign up to track ${bidTitle}`
    : radarContext
      ? "Sign up to see your radar matches"
      : "";

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    // Attempt identity is SERVER-ISSUED (owner REV 5): the tab-scoped
    // sessionStorage token (attemptTokenRef / readStoredAttemptToken) is
    // attached to the POST body and every signup event beacon. submit /
    // submit_error / success all carry the SAME token, so the server derives
    // the SAME dedupe key for retries of the same attempt and a NEW key after
    // completion rotation / a new tab. The server validates
    // signature+expiry+scope+binding before deriving (fail-open → no key, flag
    // dedupe_status).

    const formData = new FormData(e.currentTarget);
    const email = (formData.get("email") as string || "").trim().toLowerCase();
    const password = formData.get("password") as string || "";
    // Optional company name — trimmed and capped client-side (server cap is the
    // authoritative guard). Never required, so no validation failure when empty.
    const company = ((formData.get("company") as string) || "").trim().slice(0, 120);

    // Client-side validation short-circuit — mirror the server's /api/signup
    // checks (email format + password length) so a form that fails ITS OWN
    // validation never dispatches a network call. Keeps the exact same
    // user-facing message the server would return and avoids the loading
    // spinner. The server remains the authoritative second guard.
    const clientErrors: string[] = [];
    const invalidEmail = !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    const invalidPassword = !password || password.length < 8;
    // Trade and state are required on this form (owner 2026-11-14). The server
    // keeps them optional, so Google sign-up and older clients still work.
    const signupTrade = tradeAnswer.replace(/\s+/g, " ").trim().slice(0, 120);
    const signupState = stateAnswer.trim().toUpperCase();
    const invalidTrade = signupTrade.length < 2 || signupTrade.includes("@");
    const invalidState = !(US_PLACES as readonly string[]).includes(signupState);
    if (invalidEmail) {
      clientErrors.push("Please enter a valid email address.");
    }
    if (invalidTrade) {
      clientErrors.push("Tell us what kind of work you do.");
    }
    if (invalidState) {
      clientErrors.push("Choose your state.");
    }
    if (invalidPassword) {
      clientErrors.push("Password must be at least 8 characters.");
    }
    if (clientErrors.length > 0) {
      setError(clientErrors.join(" "));
      // Track the validation failure so failed submissions are visible in the
      // funnel. Structured payload { field, error, from } (owner spec): `field`
      // is email | password | trade | state | multiple; `error` is the short human message;
      // `from` is the acquisition-path bucket (owner 09-12). NEVER logs the
      // entered email/password/company values — field NAME and reason only.
      // The field also rides as a plain label for easy filtering; the full
      // {field,error,from} object is serialized via the same path "extra
      // payload" channel trackEvent already uses.
      const invalidFields = [
        invalidEmail && "email",
        invalidTrade && "trade",
        invalidState && "state",
        invalidPassword && "password",
      ].filter(Boolean) as string[];
      const fieldErr = invalidFields.length === 1 ? invalidFields[0] : "multiple";
      // Pure payload builder — strict allowlist (email|password|multiple) and
      // short reason only, NEVER the entered email/password/company values.
      const fieldErrorPayload = buildFieldErrorPayload(fieldErr, clientErrors.join(" "));
      trackEvent(
        "signup_field_error",
        fieldErrorPayload.field,
        JSON.stringify({ ...fieldErrorPayload, from: acquisitionBucketRef.current }),
      );
      return;
    }

    // Fire exactly once per submit — the button is disabled while loading, so
    // double-clicks can't double-fire. The signed attempt token (tab-scoped
    // sessionStorage, server-issued) makes the server's dedupe_key
    // authoritative even if a keepalive/delivery retry re-sends the SAME
    // page-session attempt (trackEvent attaches attempt_token automatically).
    trackEvent("signup_submit", undefined, signupFromExtra());
    setLoading(true);

    try {
      const res = await fetch("/api/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          confirmPassword: password,
          plan: selectedPlan,
          company: company || undefined,
          // Becomes the account's business profile (trade + state), so the
          // morning email matches from day one.
          trade: signupTrade,
          state: signupState,
          // Signup-source marker (owner 09-28): the allowlisted ?source= value
          // this signup arrived through, so the ACCOUNT itself records which
          // door created it (users.signup_source) — the family's new
          // 'nonprofit_apply' member is the reason it exists, and the six
          // pre-existing members are recorded verbatim when they are present.
          // Attribution ONLY: no tier, entitlement, billing or approval path
          // reads it. The search validator above already normalised the param
          // against the shared allowlist; the server re-normalises (authority).
          signup_source: source ?? undefined,
          // Persistent per-visitor id — lets the server backfill this visitor's
          // anonymous funnel rows to the new account. Optional; never required.
          visitor_id: getOrCreateVisitorId(),
          // REV 5: the request's resolved session identity + the server-issued
          // attempt token ride the POST body so the server can BIND the token
          // to this visitor/visit before deriving the dedupe key. Missing
          // token → dedupe_key NULL + dedupe_status fail_open_* → the event
          // still records (fail-open).
          visit_id: getOrCreateVisitId(),
          attempt_token: attemptTokenRef.current ?? readStoredAttemptToken() ?? undefined,
        }),
      });
      const json = await res.json() as {
        error?: string;
        success?: boolean;
        user?: { id?: number | string; email?: string };
      };
      if (!res.ok || json.error) {
        throw new Error(json.error || "Signup failed. Please try again.");
      }
      // Stamp the new user into the tracking layer so the signup_success event
      // (and every subsequent tracking call) carries their id+email.
      setTrackingUser(json.user ?? null);
      // Completed a signup — guarantee the abandonment beacon can never fire
      // for this visit (guarded in the pagehide/beforeunload listener).
      signupSucceededRef.current = true;
      trackEvent("signup_success");
      // REV 5 rotation: completion RETIRES the attempt token — the next page
      // load adopts/mints a fresh one (never before the success beacon above,
      // which still needs the same token to key the success event).
      clearStoredAttemptToken();
      // PR2 unlock completion (owner 2026-09-07): an unlock-handoff signup
      // ATTRIBUTES the anonymous journey to the new account (the server's
      // /api/signup identity backfill already ties visitor_id rows to the
      // account — the handoff cookie's visitor id matches this browser, so no
      // extra write is needed and no duplicate account is created), returns
      // the user to their results (dashboard radar banner reads the restored
      // radar_seen session), consumes the handoff cookie, and fires
      // signup_completed_from_radar exactly once.
      if ((source === "radar_results_unlock" || source === "radar_results_cta") && unlockHandoff && !unlockCompletedRef.current) {
        unlockCompletedRef.current = true;
        trackEvent("signup_completed_from_radar", (RADAR_CERT_LABELS as Record<string, string>)[unlockHandoff.cert] || unlockHandoff.cert || "");
        clearRadarHandoff().catch(() => { /* fail-open */ });
      }
      // Part B — the draft promise: persist the scored solicitation
      // server-side keyed to this new user BEFORE any redirect. Fail-open by
      // design — a persist failure must never block signup, the save-to-
      // pipeline intent, or the redirect to /onboarding. On failure the
      // sessionStorage carry survives, so the first /onboarding mount retries.
      await persistPendingDraft();
      if (save_bid) {
        // Save-to-pipeline intent: persist the bid to the new user's pipeline,
        // then land them where they were. The save must NEVER fail the signup —
        // the redirect happens whether or not the save succeeds.
        let savedOk = false;
        try {
          const saveRes = await fetch("/api/bids-save", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ bidId: Number(save_bid) }),
          });
          savedOk = saveRes.ok;
        } catch {
          savedOk = false;
        }
        if (savedOk) trackEvent("save_success", save_bid, next);
        window.location.assign(safeNext(next) ?? "/dashboard");
        return;
      }
      // New user, no save_bid intent. If a same-site `next` return path was
      // provided (e.g. /awards or /#closing-soon), latch it now so onboarding
      // can route the user there after they complete profile setup — mirroring
      // how Google OAuth carries `next` through state, and using the same
      // sessionStorage pattern as the pending-draft promise. Fail-open: a
      // storage failure must never block the redirect.
      if (!paidPlanReturn(next)) storeRememberedNext(next);
      // OWNER REWORK 2026-09-26 (PR-A, item 1) — THE ONE LANDING RULE:
      // a radar-family signup and a cold signup both land DIRECTLY on /radar
      // with `first_run=1` + the visitor's criteria pre-filled (was /dashboard
      // for radar-family and /onboarding for cold). save_bid (handled above),
      // source=autopsy and every other explicit `next` keep their exact
      // previous destinations — see resolvePostSignupDestination.
      const destination = resolvePostSignupDestination(
        { saveBid: save_bid, next, source },
        resolveSignupRadarCriteria({ trade: trade || signupTrade, state: state || signupState, cert, size, handoff: unlockHandoff }),
        safeNext,
      );
      if (destination.kind === "purchase") {
        window.location.assign(destination.href);
      } else if (destination.kind === "radar") {
        // Funnel: the new account's landing is Radar (item 9 — every step is
        // tracked). Label = the signup source that produced the landing.
        trackEvent("signup_landed_radar", source ?? "direct");
        navigate({ to: "/radar", search: destination.search });
      } else if (destination.kind === "autopsy") {
        // Free-First-Autopsy funnel (owner 2026-09-05): the new account lands
        // DIRECTLY on /autopsy where the stored draft delivers their gifted
        // COMPLETE first autopsy — the acquisition gift. No onboarding detour.
        navigate({ to: "/autopsy" });
      } else {
        // destination.kind === "onboarding" — reached only for a non-radar,
        // non-autopsy source that carried an explicit `next` (unchanged).
        navigate({ to: "/onboarding" });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Signup failed. Please try again.";
      // Owner 2026-11-21: 2 of 4 people who pressed submit that week already had an account. The
      // sign-in page picks this up so they do not type the email twice. Kept in this tab only,
      // never in the address, so it is not logged with the page view.
      if (/already exists/i.test(msg)) {
        try {
          window.sessionStorage.setItem(LOGIN_EMAIL_HINT_KEY, email);
        } catch {
          // Storage can be blocked: the sign-in page then starts empty, as before.
        }
        trackEvent("signup_existing_account", "shown");
      }
      setError(msg);
      // Track the server-side signup failure so failed submissions are visible
      // in the funnel (distinct event from client-side field errors).
      trackEvent("signup_error", msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg">
        {/* Logo */}
        <div className="text-center mb-8">
          <a href="/" className="inline-flex items-center gap-2">
            <img src="/logo-horizontal.png" alt="Contrax" height={32} className="block h-8 w-auto mix-blend-multiply" />
          </a>
        </div>

        {/* Ticker / contextual banner — generalized framing mechanism
            (SignupContextPanel). The closing_soon source (bid + deadline from
            a Closing Soon CTA, or a plain ticker deep-link) preserves PR #196
            exactly: urgency panel with live countdown when a deadline is
            carried, plain ticker panel otherwise. The incumbent source (from
            an Incumbent Intelligence gate CTA) renders the value-driven
            "unlock incumbent contract history & past pricing" banner — no
            countdown. */}
        {isRadarFamily ? (
          <SignupContextPanel source="radar" radar={radarAnswers} matches={radarMatches ?? undefined} />
        ) : source === "incumbent" ? (
          <SignupContextPanel source="incumbent" title={title || ticker_bid} agency={agency || ticker_agency} />
        ) : ticker_bid ? (
          <SignupContextPanel source="closing_soon" title={ticker_bid} agency={ticker_agency} closingLabel={closingLabel} />
        ) : null}

        {/* Score contextual banner — arriving from the /score tool (Feature B) */}
        {score_rec && (
          <div className="mb-6 rounded-xl border border-blue-200 bg-blue-50 p-4">
            <p className="text-sm leading-relaxed text-blue-800">
              <span className="font-semibold">You scored a solicitation {score_rec}</span> —
              finish signing up to track it and get deadline alerts.
            </p>
          </div>
        )}

        {/* Card */}
        <div className="rounded-2xl border border-gray-200 bg-white p-8 shadow-sm">
          {/* H1: the owner-ratified score-flow copy ("Get your Technical
              Approach in 60 seconds.") is restored as the score_rec variant —
              part B now delivers that promise (solicitation persisted at
              signup → draft fires on onboarding completion). Cold arrivals
              keep the honest workflow headline. */}
          <h1 className="text-2xl font-bold text-slate-900">
            {save_bid
              ? "Create your free account to save this bid"
              : score_rec
              ? "Get your Technical Approach in 60 seconds."
              : contextualHeader || (freeAllowed ? "Create your free Contrax account" : "Create your Contrax account")}
          </h1>
          {save_bid && (
            <p className="mt-2 text-sm text-slate-700">
              We'll save this bid to your pipeline automatically and return you to your results.
            </p>
          )}
          {/* ONE-TAP PRIMARY — Continue with Google, gated at runtime. The big
              primary CTA only renders as a live link when the loader's
              getGoogleAuthUrl() returned a fully-configured URL (both
              GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET present). Otherwise it
              renders disabled with an honest reason — never a live-looking link
              to a handshake that would fail server-side. */}
          {googleAuthUrl && inAppBrowser ? (
            <p className="mt-5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
              {IN_APP_GOOGLE_NOTE(inAppBrowser)}
            </p>
          ) : googleAuthUrl ? (
            <a
              href={googleAuthUrl}
              // Owner 2026-10-19: a Google tap leaves the page, so without this it
              // read as "left without typing" in the funnel report. The tap is a
              // hand-off to Google, not an exit, so the signup_exit/abandon
              // beacons stay quiet (owner 2026-10-29: Google taps showed up as
              // 1-second exits from the homepage).
              onClick={() => {
                redirectingRef.current = true;
                trackEvent("signup_google_click");
              }}
              className="mt-5 flex w-full items-center justify-center gap-3 rounded-xl border-2 border-slate-900 bg-white px-6 py-4 text-base font-bold text-slate-900 shadow-md transition-all hover:bg-slate-50 hover:shadow-lg active:scale-[0.98]"
            >
              <svg className="h-6 w-6" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
                <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z" />
              </svg>
              Continue with Google
            </a>
          ) : (
            <div className="mt-6 space-y-2">
              <button
                type="button"
                disabled
                title="Google sign-in is not configured right now"
                className="flex w-full cursor-not-allowed items-center justify-center gap-3 rounded-xl border-2 border-gray-200 bg-gray-50 px-6 py-4 text-base font-bold text-gray-400"
              >
                <svg className="h-6 w-6" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#9AA0A6" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
                  <path fill="#9AA0A6" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
                  <path fill="#9AA0A6" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
                  <path fill="#9AA0A6" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z" />
                </svg>
                Continue with Google
              </button>
              <p className="text-center text-xs text-gray-400">
                Google sign-up isn't available right now — you can still sign up with email &amp; password below.
              </p>
            </div>
          )}

          {/* Continue with LinkedIn — OAuth implemented, GATED until the owner
              supplies LINKEDIN_CLIENT_ID / LINKEDIN_CLIENT_SECRET. While the key
              is absent the button is hidden (owner 2026-10-06: the disabled "coming
              soon" button wrapped badly on phones) and never produces a broken
              OAuth URL. The moment the env vars are set
              server-side the flow becomes active with no further code change. */}
          {linkedInAuthUrl ? (
            <a
              href={linkedInStartUrl}
              onClick={() => {
                redirectingRef.current = true;
              }}
              className="mt-3 flex w-full items-center justify-center gap-3 rounded-xl border border-gray-300 bg-white px-6 py-4 text-base font-semibold text-gray-700 shadow-sm transition-all hover:bg-gray-50 hover:shadow-md active:scale-[0.98]"
            >
              <svg className="h-6 w-6" viewBox="0 0 24 24" fill="#0A66C2" aria-hidden="true">
                <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 110-4.12 2.06 2.06 0 010 4.12zM7.12 20.45H3.56V9h3.56v11.45z" />
              </svg>
              Continue with LinkedIn
            </a>
          ) : null}

          {/* Owner 2026-10-19 (item 6): most visitors left /signup within
              seconds without typing, so the one-tap Google button now sits
              right under the headline and the trial details follow it. */}
          <p className="mt-4 text-sm text-gray-500">
            {save_bid
              ? "Your free account keeps 1 saved bid, with no credit card. When you want every bid and the daily bid email, Starter is $19 a month, and you can cancel anytime."
              : "Creating your account is free, with no credit card. When you want the daily bid email and every state and trade, Starter is $19 a month, and you can cancel anytime."}
          </p>

          {/* Social proof — live tracked-solicitation count (mirrors the homepage counter) */}
          {!save_bid && trackedBids > 0 && (
            <p className="mt-2 flex items-center gap-1.5 text-xs text-gray-500">
              <span className="relative flex h-2 w-2 shrink-0">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
              Tracking {trackedBids.toLocaleString()} solicitations{openBids > 0 ? `, including ${openBids.toLocaleString()} currently open` : ""} — updated every 4 hours on weekdays
            </p>
          )}

          {/* Divider */}
          <div className="relative mt-5">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-gray-200" />
            </div>
            <div className="relative flex justify-center text-xs uppercase tracking-wide text-gray-400">
              <span className="bg-white px-3">or</span>
            </div>
          </div>

          <form onSubmit={handleSubmit} onFocus={handleSignupStart} className="mt-5 space-y-5" noValidate>
            {/* Email */}
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-gray-700">
                Email
              </label>
              {/* ZERO-CARD REASSURANCE — large, unmissable badge right by the
                  email field. Plan-conditional: for the Basic/free tier we say
                  "100% Free Forever"; for a paid plan (starter/professional/
                  agency) we use honest 7-day trial framing instead so a paid
                  plan is never claimed to be free. Styling/placement identical
                  for both branches. */}
              {/* A note, not a button (owner 2026-10-06): light fill, no shadow,
                  so on a phone it is not mistaken for a tap target above the email box. */}
              {!save_bid && <p className="mt-1.5 rounded-md bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">
                🔒 Free account • No credit card
              </p>}
              <input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="email"
                autoCapitalize="none"
                inputMode="email"
                onFocus={() => handleFieldReached("email")}
                className="mt-2 block w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-900 placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                placeholder="you@company.com"
              />
              {/* ANTI-SPAM MICRO-COPY */}
              <p className="mt-1.5 text-xs text-gray-500">
                No spam. Instant access to live federal solicitations.
              </p>
            </div>

            {/* Trade and state (owner 2026-11-14) — required, and already filled
              in for anyone who searched first. Saved as the account's profile. */}
            <div className="grid gap-5 sm:grid-cols-[1fr_11rem]">
              <div>
                <label htmlFor="trade" className="block text-sm font-medium text-gray-700">
                  What kind of work do you do?
                </label>
                <input
                  id="trade"
                  name="trade"
                  type="text"
                  required
                  list="signup-trades"
                  maxLength={120}
                  autoComplete="off"
                  value={tradeAnswer}
                  onChange={(e) => {
                    tradeTouchedRef.current = true;
                    setTradeAnswer(e.target.value);
                  }}
                  className="mt-2 block w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-900 placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  placeholder="e.g. Janitorial, Roofing, HVAC"
                />
                <datalist id="signup-trades">
                  {SIGNUP_TRADE_SUGGESTIONS.map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
              </div>
              <div>
                <label htmlFor="state" className="block text-sm font-medium text-gray-700">
                  State
                </label>
                <select
                  id="state"
                  name="state"
                  required
                  value={stateAnswer}
                  onChange={(e) => {
                    stateTouchedRef.current = true;
                    setStateAnswer(e.target.value);
                  }}
                  className="mt-2 block w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                >
                  <option value="">Choose</option>
                  {[...US_PLACES]
                    .map((code) => ({ code, name: STATE_NAMES[code] ?? code }))
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .map((p) => (
                      <option key={p.code} value={p.code}>{p.name}</option>
                    ))}
                </select>
              </div>
            </div>
            <p className="-mt-3 text-xs text-gray-500">
              So your bid emails only bring work you can do, where you do it. You can change both later.
            </p>

            {/* Company name (optional) — no friction: never required, never blocks
              signup when empty. Stored on the account (users.company_name). */}
            <div>
              <label htmlFor="company" className="block text-sm font-medium text-gray-700">
                Company name <span className="font-normal text-gray-400">(optional)</span>
              </label>
              <input
                id="company"
                name="company"
                type="text"
                autoComplete="organization"
                maxLength={120}
                onFocus={() => handleFieldReached("company")}
                className="mt-2 block w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-900 placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                placeholder="e.g. Acme Construction LLC"
              />
            </div>

            {/* Password */}
            <div>
              <label htmlFor="password" className="block text-sm font-medium text-gray-700">
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="new-password"
                  minLength={8}
                  onFocus={() => handleFieldReached("password")}
                  className="block w-full rounded-lg border border-gray-300 px-4 py-3 pr-12 text-gray-900 placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  placeholder="At least 8 characters"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute inset-y-0 right-0 flex items-center pr-3 text-gray-400 hover:text-gray-600"
                  tabIndex={-1}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228l3.65 3.65m7.894 7.894L21 21m-3.228-3.228l-3.65-3.65m0 0a3 3 0 10-4.243-4.243m4.242 4.242L9.88 9.88" />
                    </svg>
                  ) : (
                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            {/* Error */}
            {error && (
              <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">
                {error}
              </div>
            )}
            {/* Owner 2026-11-19: a buyer paid under one email, landed here without a password, was told
                "an account with this email already exists", and made a second account with another
                email, which had no pass. Say what that account is and how to get into it. */}
            {/already exists/i.test(error) && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-slate-800">
                <p className="font-semibold">You already have a Contrax account with this email.</p>
                <p className="mt-1">
                  Sign in to it below. If you just paid, your plan is on that account, so please don&apos;t make a second one with a different
                  email. We emailed you a link to set your password.
                </p>
                <a
                  href="/login"
                  onClick={() => trackEvent("signup_existing_account", "sign_in")}
                  className="mt-3 block rounded-lg bg-slate-900 px-4 py-2.5 text-center font-semibold text-white hover:bg-slate-800"
                >
                  Sign in with this email →
                </a>
                <a href="/forgot-password" className="mt-2 inline-block font-semibold text-blue-700 underline">No password yet? Send me a link to set one →</a>
              </div>
            )}

            {/* Submit */}
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-slate-900 px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-slate-800 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-60 active:scale-[0.98]"
            >
              {loading ? (
                <span className="inline-flex items-center gap-2">
                  <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  Creating account...
                </span>
              ) : (
                // Honest CTA: no draft promise until the draft flow (part B) lands.
                // Owner 2026-11-02 (checkout check): a $5 buyer is not told the
                // account is "free"; the next step is the Starter checkout.
                save_bid ? "Create account & save bid →" : purchaseReturn && selectedPlan === "starter" ? "Create my account, then pay $19 →" : purchaseReturn && selectedPlan !== "basic" ? "Create my account →" : "Create my free account →"
              )}
            </button>

            {/* Owner 2026-10-26: 25 of 32 visitors left /signup without typing; this
                scope note sat between the badge and the email box. It stays (the
                free plan is limited) but under the button. */}
            {!save_bid && selectedPlan === "basic" && (
              <p className="text-center text-xs text-gray-500">
                Free Basic includes 1 saved bid. AI Executive Briefs, Incumbent Intelligence, and AI Match Scoring are on Professional. Proposal drafting and pipeline CSV export come with every paid plan.
              </p>
            )}
            {/* Trial trust row — one visible line near the CTA. Communicates
                all three free/basic assurances: no card, free forever, and fast
                (takes under 30 seconds). Paid plans keep honest 14-day-trial
                framing instead of the "free forever" claim. */}
            {!save_bid && <p className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-gray-500">
              <span>No credit card required</span>
              <span aria-hidden="true" className="text-gray-300">·</span>
              <span>Takes under 30 seconds</span>
              <span aria-hidden="true" className="text-gray-300">·</span>
              <span>{selectedPlan === "basic" ? "Free forever" : "Cancel anytime"}</span>
            </p>}
          </form>
          {/* Plan selector — selectable cards. Cold arrivals default to Starter
              ($14/mo, the homepage promise); ?plan=professional intent links
              preselect Professional via the URL. selectedPlan feeds both the
              signup POST body and the Google OAuth state. */}
          {!save_bid && <div className="mt-6 border-t border-gray-100 pt-5">
            <p className="text-sm font-semibold text-slate-900">Select your plan</p>
            <p className="mt-0.5 text-xs text-gray-500">
              Creating your account is free, with no credit card. When you want the daily bid email and every state and trade, Starter is $19 a month, and you can cancel anytime.
            </p>
            <div className="mt-2.5 space-y-2" role="radiogroup" aria-label="Plan">
              {PLAN_OPTIONS.filter((opt) => freeAllowed || opt.slug !== "basic").map((opt) => {
                const isSelected = selectedPlan === opt.slug;
                // De-emphasize the paid tiers on the free flow (?plan=basic) so the
                // "Basic is free forever" path reads unmistakably free — the paid
                // cards stay selectable, just visually quieter with a PAID tag.
                const freeFlowPaidCard = plan === "basic" && opt.slug !== "basic";
                return (
                  <button
                    key={opt.slug}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => setSelectedPlan(opt.slug)}
                    className={`w-full rounded-xl border p-4 text-left transition-all ${
                      isSelected
                        ? "border-blue-500 bg-blue-50/50 shadow-sm ring-1 ring-blue-500/30"
                        : freeFlowPaidCard
                          ? "border-gray-200 bg-gray-50/60 text-gray-500 opacity-80 hover:border-gray-300 hover:opacity-100"
                          : opt.featured
                            ? "border-amber-300 bg-white hover:border-amber-400 hover:bg-amber-50/40"
                            : "border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="flex flex-1 items-center gap-2 text-sm font-bold text-slate-900">
                        {opt.name}
                        {opt.slug === "basic" && (
                          <span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700">
                            Free forever
                          </span>
                        )}
                        {freeFlowPaidCard && (
                          <span className="inline-flex rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-600">
                            Paid plan
                          </span>
                        )}
                      </span>
                      <span className="text-sm font-semibold text-slate-700">
                        {opt.slug === "starter" ? "$19" : `$${opt.price}`}
                        <span className="text-xs font-normal text-gray-500">/mo</span>
                      </span>
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                          isSelected ? "border-blue-500 bg-blue-500" : "border-gray-300 bg-white"
                        }`}
                      >
                        {isSelected && (
                          <svg className="h-3 w-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                          </svg>
                        )}
                      </span>
                    </div>
                    <ul className="mt-2 space-y-1">
                      {opt.bullets.map((b) => (
                        <li key={b} className="flex items-start gap-1.5 text-xs text-gray-600">
                          <svg className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-emerald-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                          </svg>
                          {b}
                        </li>
                      ))}
                    </ul>
                  </button>
                );
              })}
            </div>
            {/* Selected plan — price clearly tied to the trial (Basic is free forever) */}
            <p className="mt-2.5 text-sm text-gray-500">
              {selectedPlan === "basic"
                ? "Basic — $0/mo, free forever"
                : selectedPlan === "starter"
                  ? "Starter — $19 a month. Renews each month until you cancel. Your account is free to create."
                  : `${planInfo.name} — $${planInfo.price}/mo. Your account is free to create; you pay only when you choose to.`}
            </p>
          </div>}

          {/* What you get after setup — each item is delivered once the
              onboarding profile is saved (matched bids, AI summaries/scores,
              deadline alerts). Heading deliberately avoids a time promise. */}
          {!save_bid && <ul className="mt-4 space-y-2 rounded-lg border border-gray-100 bg-slate-50 px-4 py-3">
            <li className="flex items-start gap-2 text-sm text-slate-700">
              <svg className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
              Matched set-aside bids from {trackedBids > 0 ? `${trackedBids.toLocaleString()} tracked solicitations` : "thousands of tracked solicitations"}
            </li>
            <li className="flex items-start gap-2 text-sm text-slate-700">
              <svg className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
              AI bid summaries and win scores on Professional
            </li>
            <li className="flex items-start gap-2 text-sm text-slate-700">
              <svg className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
              Deadline alerts so you never miss a response
            </li>
          </ul>}


        </div>

        {/* Footer link */}
        <p className="mt-6 text-center text-sm text-gray-500">
          Already have an account?{" "}
          <a href="/login" className="font-semibold text-blue-600 hover:text-blue-500">
            Sign in
          </a>
        </p>
      </div>
    </div>
  );
}
