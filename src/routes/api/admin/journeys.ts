import { createFileRoute } from "@tanstack/react-router";
import { isCharterHomeIp } from "~/lib/home-networks";
import { sql } from "~/db";
import { getUserFromRequest } from "~/lib/api-auth";
import { BOT_EXCLUSION_SQL } from "~/lib/bot-exclusion";
import { BLOCKED_USER_AGENT_SQL, HIDDEN_AD_CLICK_SQL, summaryBotEvidence, type SummaryBotDetailEvidence } from "~/lib/blocked-user-agents";
import { qaFunnelExclusionSQL, adminFunnelExclusionSQL } from "~/lib/qa-exclusion";
import { ADMIN_EMAILS } from "~/lib/admin";
import { ensureVisitorsTable } from "~/lib/tracking-intake";
import { computeLeadScore, bidIdsFromPaths, getWatchedMap, spanSeconds, sameMinuteClusters, dataCenterLocation, sourceLabel, isActiveRadarEvent, isQaSource, sameDeviceDuplicates, type ClusterCandidate } from "~/lib/visitor-intel";
import { blockedIps } from "~/lib/ip-block.server";
import { buildConversionOpportunity, type ConversionOpportunity } from "~/lib/conversion-opportunity";

/**
 * GET /api/admin/journeys?days=30
 *
 * Admin-only "Visitor Journeys" board (owner, 2026-09-01). One row per real
 * person/session, each expanding into a timestamped timeline. Returns:
 *
 *   funnel   — a unified funnel: Active Visitors → Radar completed → Signup
 *              completed → Activated → Paid, with counts + drop-off % at each stage.
 *   journeys — one object per visitor_id: label (recognizable, NO raw plaintext
 *              PII), first-touch source, landing page, radar/signup/activated/paid
 *              flags, last activity + timestamp, step count, badges, and
 *              (since the fast read-path) an EMPTY `events` array — the timeline
 *              is fetched lazily per-expanded-row from
 *              GET /api/admin/journeys-timeline?visitor_id=<id>.
 *
 * FAST READ-PATH (PR #2xx): the per-visitor ROW SUMMARIES now come from the
 * `visitors` SUMMARY cache table (written at intake by /api/track-visitor) via a
 * single indexed SELECT over last_seen_at — NOT the previous heavy per-load
 * aggregate over funnel_events + page_views. The detailed timeline stays in
 * funnel_events + page_views and is read lazily only when a row is expanded.
 *
 * LEGACY FALLBACK: visitor_ids that were active within the window but have NO
 * `visitors` row (rows that predate the cache, or intake that skipped the
 * summary) are still derived the current live way from the detail tables
 * (buildFromDetail) so nothing that used to appear disappears. This is the only
 * path that touches the detail tables, and it is bounded to just those orphan
 * visitor ids.
 *
 * DATA-HYGIENE: masks PII. UNAUTHENTICATED visitors → geo/behavioral display
 * name ("Dallas, TX · Desktop", or "Direct Lead · /example-brief" when no geo),
 * with only a subtle muted "#last4" visitor-hash badge for debugging — the word
 * "Anonymous" never appears. Linked users → "local-part@…" (local-part + masked
 * domain). Each row also carries behavioral-intent badges (💰 Pricing Evaluator
 * / 📑 Brief Viewer) derived from the stored summary flags.
 * No full emails, raw IPs, or full user-agent strings leave the server.
 *
 * EXCLUSIONS (owner rules): bot traffic, the @test.contrax QA-email exclusion
 * (2026-08-28), and the ADMIN_EMAILS admin-email exclusion (2026-08-31) never get
 * a `visitors` row (write-time, PR #291) and are re-excluded at read here, so
 * QA / admin / test / bot traffic never appears on the board or in the funnel.
 */

const ACTIVATION_EVENTS = [
  "rfp_brief_result", // first successful AI Brief
  "save_success", // saved a bid
  "score_result", // match-score result shown
  "score_submit", // match-score submitted
  "alert_created", // bid alert created (recorded server-side at sync)
] as const;

/** Signup-progress events, ordered from earliest intent to success. */
const SIGNUP_EVENTS = {
  viewed: ["signup_view", "signup_view_with_score"],
  started: ["signup_start", "signup_submit"],
} as const;

const RADAR_COMPLETE = "radar_scan_complete";

/** Human-readable timeline labels for known funnel events. */
const EVENT_LABELS: Record<string, string> = {
  learn_page_view: "Learn page viewed",
  course_radar_clicked: "Course to Radar search clicked",
  course_started: "Course opened",
  course_completed: "Course completed / certificate recorded",
  course_lesson_complete: "Course lesson completed",
  course_engaged: "Started a course (answered or finished a lesson)",
  course_all_lessons_complete: "Finished every lesson in a course",
  course_worksheet_download: "Course worksheet downloaded",

  hero_cta_click: "Trial CTA clicked",
  hero_search: "Hero search submitted",
  homepage_radar_cta_clicked: "Homepage Radar CTA clicked",
  page_engaged: "Stayed and read (15+ seconds or scrolled halfway)",
  radar_live_bid_click: "Opened a live bid from their state on Radar",
  radar_scan_start: "Radar scan started",
  radar_scan_complete: "Radar scan completed",
  radar_results_viewed: "Radar results viewed (anonymous)",
  radar_save: "Saved radar match",
  signup_view: "Signup viewed",
  signup_view_with_score: "Signup viewed (with score)",
  signup_start: "Signup started",
  signup_submit: "Signup submitted",
  signup_success: "Signup completed",
  signup_error: "Signup error",
  signup_cta_click: "Signup CTA clicked",
  save_success: "Bid saved",
  save_click: "Save clicked",
  score_cta_click: "Match-score CTA clicked",
  score_submit: "Match-score submitted",
  score_result: "Match-score result shown",
  rfp_brief_result: "AI Brief generated",
  rfp_brief_locked: "AI Brief locked (limit)",
  ai_brief_attempted: "Premium AI Brief blocked (Radar Pro required)",
  rfp_brief_generate: "AI Brief generation attempted",
  radar_results_unlock_shown: "Anonymous Radar results restriction shown",
  radar_results_unlock_clicked: "Anonymous Radar signup CTA clicked",
  save_signup_wall: "Save requires signup",
  save_limit_wall: "Save limit reached",
  alert_created: "Bid alert created",
  fb_funnel_signup_cta: "FB funnel signup CTA",
  fb_funnel_email_submitted: "FB funnel email captured",
  fb_funnel_cert_selected: "FB funnel cert selected",
  fb_funnel_bid_clicked: "FB funnel bid clicked",
  fb_funnel_reveal_clicked: "FB funnel reveal clicked",
  incumbent_first_free_view: "Incumbent (free) viewed",
  incumbent_gate_view: "Incumbent gate shown",
  radar_login_notify_shown: "Saved-matches banner shown",
  radar_login_notify_save: "Saved-match saved to pipeline",
  radar_login_notify_open_bid: "Opened a saved match's bid page",
  pending_draft_created: "Draft created",
  pending_draft_fulfilled: "Draft fulfilled",
  onboarding_match_count: "Onboarding matches shown",
};

interface TimelineItem {
  t: string; // ISO timestamp
  label: string;
  kind: "page" | "event";
}

/** A behavioral-intent badge, derived server-side from the row's own events. */
interface JourneyBadge {
  key: "pricing" | "brief";
  label: string; // e.g. "💰 Pricing Evaluator"
}

interface Journey {
  visitor_id: string;
  label: string; // masked, recognizable identifier (NO full PII)
  visitor_hash: string | null; // subtle "#last4" debugging badge (anonymous rows)
  source: string | null;
  /** Display label when it differs from `source`, e.g. "Google Ads" for a paid click. */
  source_label?: string | null;
  landing_page: string | null;
  city: string | null;
  region: string | null;
  /** ISO country code (x-vercel-ip-country); null for rows from before 2026-10-06. */
  country?: string | null;
  /** True when the visit came from a paid ad click (Google/Bing cpc). */
  paid_click?: boolean;
  first_ip?: string | null;
  last_ip?: string | null;
  device_type: string | null;
  browser_label: string | null;
  radar: boolean;
  /** Stayed 15+ seconds or scrolled halfway on some page (page_engaged, owner 2026-10-06). */
  engaged?: boolean;
  signup: "Not started" | "Viewed" | "Started" | "Abandoned" | "Success";
  activated: boolean;
  paid: boolean;
  /**
   * Highest radar-leads stage reached for this visitor (owner 2026-09-07 refined
   * Overview — the "where-in-funnel" marker: captured → confirmed → alerted →
   * clicked). READ-SIDE enrichment of radar_leads; stage ONLY — the raw email
   * and unsubscribe token never leave the server. Absent for rows with no lead.
   */
  radar_lead_stage?: "captured" | "confirmed" | "alerted" | "clicked" | null;
  last_activity: string | null; // ISO
  steps: number; // step count — the collapsed "Steps" count (timeline is lazy)
  badges: JourneyBadge[];
  events: TimelineItem[]; // RELIABLY EMPTY on the board — timeline fetched lazily
  // Watch-state enrichment (owner spec 2026-09-05) — set after the watched-map
  // lookup; false/unset for the vast majority of rows.
  watched?: boolean;
  watched_since?: string | null;
  /** Active AFTER the admin last viewed this visitor (server-authoritative). */
  returned_since_view?: boolean;
  /**
   * Lead score (score + level + reasons) for this row (owner 2026-09-06). The
   * SAME computeLeadScore heuristic the per-row Visitor Intelligence panel uses,
   * assembled board-side from the summary-cache flags + a windowed detail-rows
   * prefetch (fail-open). Only High / Very High rows carry a
   * `conversion_opportunity`.
   */
  lead_score?: {
    score: number;
    level: "Very High" | "High" | "Medium" | "Low";
    reasons: { points: number; reason: string }[];
    /** Observed evidence when the visitor looks like a script (score forced to 0). */
    automated?: string | null;
  };
  /** Rule-based "what to do next" — present ONLY on High / Very High rows. */
  conversion_opportunity?: ConversionOpportunity;
  /** Browsers folded into this row by the same-device rule (2 = ad app + Safari). */
  same_device_browsers?: number;
}
interface FunnelStage {
  stage: "qualified" | "radar" | "signup" | "activated" | "paid";
  label: string;
  count: number;
  dropOffPct: number | null; // % lost from previous stage
}
/**
 * Max (owner 2026-10-25: "Yes" to counting Max in the funnel). Asking Max a
 * question is a visitor trying the product, like a Radar search, so the board
 * shows it next to the frozen funnel without changing those five stages.
 */
interface MaxFunnel {
  askedMax: number;
  /** Ran Radar OR asked Max: everyone who tried the product. */
  triedProduct: number;
  /** Gave Max an email (bid alerts or a deadline reminder). */
  emailFromMax: number;
}
interface JourneysResult {
  rangeDays: number;
  from: string;
  to: string;
  funnel: FunnelStage[];
  maxFunnel?: MaxFunnel;
  journeys: Journey[];
  /** Radar-leads stage per visitor_id (read-side enrichment; absent → no lead). */
  radarLeadStages?: Record<string, "captured" | "confirmed" | "alerted" | "clicked">;
  /** Watched visitors active since the admin last viewed them (PII-masked). */
  watched_returned: {
    visitor_id: string;
    label: string;
    visitor_hash: string | null;
    last_activity: string | null;
    watched_since: string | null;
  }[];
}

const EMPTY: JourneysResult = {
  rangeDays: 30,
  from: "",
  to: "",
  funnel: [],
  journeys: [],
  watched_returned: [],
};

/** last-4 of a visitor id for the subtle "#last4" debugging badge. */
function visitorHash(id: string): string {
  const h = id.replace(/[^0-9a-zA-Z]/g, "").slice(-4).toLowerCase() || "????";
  return `#${h}`;
}

/**
 * Geo/behavioral display label for an UNAUTHENTICATED visitor (no linked email).
 * Precedence: city+region → city → "Direct Lead · <first page>". Never shows a
 * raw IP, full UA, or the word "Anonymous".
 */
function buildAnonymousLabel(ctx: {
  city: string | null;
  region: string | null;
  deviceType: string | null;
  landingPage: string | null;
}): string {
  const { city, region, deviceType, landingPage } = ctx;
  const device = deviceType ? deviceType : null;
  if (city && region) {
    return device ? `${city}, ${region} · ${device}` : `${city}, ${region}`;
  }
  if (city) {
    return device ? `${city} · ${device}` : city;
  }
  if (landingPage) {
    const clean = landingPage.startsWith("/") ? landingPage : `/${landingPage}`;
    return `Direct Lead · ${clean}`;
  }
  return "Direct Lead";
}

/** Masked, recognizable identity — never a full email. */
function buildLabel(userEmail: string | null | undefined, _visitorId: string): string {
  const email = userEmail?.trim().toLowerCase();
  if (email && email.includes("@")) {
    const [local] = email.split("@");
    // "ali@…" style — recognizable local-part, masked domain (no full email).
    return `${local}@…`;
  }
  return buildAnonymousLabel({
    city: null,
    region: null,
    deviceType: null,
    landingPage: null,
  });
}

/** Behavioral-intent badges for a row, derived from its stored flags. */
function computeBadges(sawPricing: boolean, sawBrief: boolean): JourneyBadge[] {
  const badges: JourneyBadge[] = [];
  if (sawPricing) badges.push({ key: "pricing", label: "💰 Pricing Evaluator" });
  if (sawBrief) badges.push({ key: "brief", label: "📑 Brief Interest" });
  return badges;
}

function pageLabel(path: string): string {
  const clean = path.startsWith("/") ? path : `/${path}`;
  if (clean === "/") return "Homepage viewed";
  return `Viewed ${clean}`;
}

/** Signup status from the raw event-name set, with abandonment semantics. */
function signupStatus(events: Set<string>): Journey["signup"] {
  if (events.has("signup_success")) return "Success"; // a success must never show Abandoned
  const abandoned = events.has("signup_abandon"); // explicit abandon beacon (also covers started-but-no-success)
  const started = SIGNUP_EVENTS.started.some((e) => events.has(e));
  const viewed = SIGNUP_EVENTS.viewed.some((e) => events.has(e));
  if (started) return "Abandoned"; // actual form interaction without completion
  if (viewed || abandoned) return "Viewed"; // leaving a page is not a form start
  return "Not started";
}

function pct(n: number, d: number): number | null {
  if (d === 0) return null;
  return Math.round((1 - n / d) * 1000) / 10;
}

/** @test.contrax / admin-email READ-side exclusion for converted (linked) rows. */
function isExcludedEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const lower = email.trim().toLowerCase();
  if (!lower.includes("@")) return false;
  if (lower.endsWith("@test.contrax")) return true;
  return ADMIN_EMAILS.has(lower);
}

/**
 * Bot/QA/test READ-side exclusion for a `visitors` SUMMARY row (OWNER
 * 2026-09-02 — funnel-integrity). The fast read-path previously skipped the
 * BOT_EXCLUSION_SQL that the timeline+legacy paths apply, so explicitly
 * excluded test IP (34.214.71.218) still rendered as labeled
 * journeys and inflated "Active Visitors" / "Signup completed". This mirrors
 * BOT_EXCLUSION_SQL's ip + referrer arms against the columns the `visitors`
 * table actually has (first_ip / last_ip / last_action), plus self-evident
 * `qa-*` probe/manual-exit visitor ids. Apply it the same way the timeline
 * applies its filters — the board must match its own expanded rows.
 */
/** Anthropic's outbound range 160.79.104.0/21 — mirrors BOT_EXCLUSION_SQL. */
export function isAnthropicIp(ip: string): boolean {
  const m = /^160\.79\.(\d{1,3})\./.exec(ip);
  return !!m && +m[1] >= 104 && +m[1] <= 111;
}

function isBotVisitorRow(v: {
  first_ip: string | null;
  last_ip: string | null;
  last_action: string | null;
  visitor_id: string | null;
}): boolean {
  const ip1 = v.first_ip;
  const ip2 = v.last_ip;
  const ref = (v.last_action ?? "").toLowerCase();
  const any = (fn: (ip: string) => boolean) => {
    if (ip1 && fn(ip1)) return true;
    return !!(ip2 && fn(ip2));
  };
  if (any((ip) => ip === "34.214.71.218")) return true;
  if (any(isAnthropicIp)) return true;
  // One-page site scanner networks (owner 2026-10-30) — mirrors BOT_EXCLUSION_SQL.
  if (any((ip) => ip.startsWith("69.25.91.") || ip.startsWith("155.103.64."))) return true;
  // The San Jose mail security scanner (bot-exclusion.ts, 2026-11-17).
  if (any((ip) => ip.startsWith("72.153.230.") || ip.startsWith("72.153.231."))) return true;
  if (any((ip) => ip.startsWith("66.249.") || ip.startsWith("66.102.") || ip.startsWith("74.125.") || ip.startsWith("40.77.") || ip.startsWith("157.55.") || ip.startsWith("207.46."))) return true;
  if (any((ip) => ip.startsWith("66.220.") || ip.startsWith("31.13.") || ip.startsWith("173.252.") || ip.startsWith("104.189.") || ip.startsWith("69.171.") || ip.startsWith("157.240."))) return true;
  if (
    any((ip) => ip.startsWith("52.") || ip.startsWith("54.") || (ip.startsWith("35.") && !isCharterHomeIp(ip)) || ip.startsWith("44.") || ip.startsWith("34.")) &&
    ref.includes("facebook")
  ) {
    return true;
  }
  if (v.visitor_id?.startsWith("qa-probe-") || v.visitor_id?.startsWith("qa-manual-exit-")) return true;
  return false;
}

/**
 * `signup='Success'` display guard (OWNER 2026-09-02 — funnel-integrity).
 *
 * A Success flag on the SUMMARY row is only displayable when it is backed by a
 * REAL signal: either (a) the row carries a converted_user_id that still
 * resolves to a live account (the authenticated signup path — /api/signup →
 * linkVisitorConversion), or (b) the detail tables actually contain a
 * signup_success event for this visitor (the intake badge path —
 * tracking-intake.ts:310). A bare self-reported `signup_success` beacon that
 * never produced an event row (or was written by test/bot traffic that the
 * detail filters drop) must NEVER show Success — it degrades to the honest
 * fallback derived from the same event set the timeline would show (Abandoned /
 * Viewed / Not started), so the board can't display a Success whose expanded
 * timeline is empty.
 *
 * On the fast path we check (a) via the already-loaded resolved user and (b)
 * against the filtered event sets we already fetched for the legacy fallback
 * path, so this adds NO extra queries for the common cases.
 */
function isRealSignupSuccess(j: {
  signup: Journey["signup"];
  resolvedUserId: string | null;
  signupSuccessEvent: boolean;
}): boolean {
  if (j.signup !== "Success") return false;
  return !!j.resolvedUserId || j.signupSuccessEvent;
}

/**
 * Legacy fallback aggregator — the ORIGINAL live derivation from the detail
 * tables (funnel_events + page_views), kept byte-for-byte in behavior. Used ONLY
 * for visitor_ids that have no `visitors` row (rows that predate the summary
 * cache / skipped intake). Returns fully-finalized journeys (with in-window
 * events populated) sorted newest-first.
 */
async function buildFromDetail(pageRows: any[], eventRows: any[]): Promise<Journey[]> {
  // Group by visitor.
  const byVisitor = new Map<string, Journey>();
  const linkedUsers = new Map<string, string>(); // visitor_id -> email (backfilled)
  const visitorUserMap = new Map<string, string>(); // visitor_id -> user_id (backfilled)
  const seenEvents = new Map<string, Set<string>>(); // visitor_id -> event names
  const seenPaths = new Map<string, Set<string>>(); // visitor_id -> all paths (page + event)
  const paidMap = new Map<string, number>(); // user_id(->string) -> 1 if active

  const journeyFor = (vid: string): Journey => {
    if (!byVisitor.has(vid)) {
      byVisitor.set(vid, {
        visitor_id: vid,
        label: "",
        visitor_hash: null,
        source: null,
        landing_page: null,
        city: null,
        region: null,
        device_type: null,
        browser_label: null,
        radar: false,
        signup: "Not started",
        activated: false,
        paid: false,
        last_activity: null,
        steps: 0,
        badges: [],
        events: [],
      });
    }
    return byVisitor.get(vid)!;
  };

  const captureContext = (j: Journey, r: any) => {
    if (j.city === null && r.city) j.city = String(r.city);
    if (j.region === null && r.region) j.region = String(r.region);
    if (j.device_type === null && r.device_type) j.device_type = String(r.device_type);
    if (j.browser_label === null && r.browser_label) j.browser_label = String(r.browser_label);
  };
  const trackPath = (vid: string, path: string | null | undefined) => {
    if (!path) return;
    if (!seenPaths.has(vid)) seenPaths.set(vid, new Set());
    seenPaths.get(vid)!.add(path);
  };

  pageRows.forEach((r) => {
    const vid = r.visitor_id;
    const j = journeyFor(vid);
    if (j.landing_page === null && r.path && r.path !== "/") j.landing_page = r.path;
    if (r.source) j.source = j.source ?? r.source;
    captureContext(j, r);
    trackPath(vid, r.path);
    if (r.user_email) linkedUsers.set(vid, r.user_email);
    j.events.push({
      t: new Date(r.created_at).toISOString(),
      label: r.path === "/" ? "Homepage viewed" : pageLabel(r.path),
      kind: "page",
    });
  });

  eventRows.forEach((r) => {
    const vid = r.visitor_id;
    const j = journeyFor(vid);
    if (r.source) j.source = j.source ?? r.source;
    captureContext(j, r);
    trackPath(vid, r.path);
    if (r.user_email) linkedUsers.set(vid, r.user_email);
    if (r.user_id) visitorUserMap.set(vid, String(r.user_id));
    if (!seenEvents.has(vid)) seenEvents.set(vid, new Set());
    seenEvents.get(vid)!.add(r.event_name);
    const label =
      EVENT_LABELS[r.event_name] ?? r.event_name.replace(/_/g, " ").replace(/\b\w/g, (c: string) => c.toUpperCase());
    j.events.push({
      t: new Date(r.created_at).toISOString(),
      label,
      kind: "event",
    });
  });

  // Resolve paid status from the users table for any linked user in the window.
  const paidUserIds = [...new Set([...visitorUserMap.values()])].filter(Boolean);
  if (paidUserIds.length > 0) {
    const usersRows: any[] = await sql()`
      SELECT id, subscription_status FROM users WHERE id = ANY(${paidUserIds})`;
    for (const ur of usersRows) {
      paidMap.set(String(ur.id), ur.subscription_status === "active" ? 1 : 0);
    }
  }

  // Finalize each journey.
  const journeys: Journey[] = [];
  for (const [vid, j] of byVisitor) {
    j.events.sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0));
    if (j.events.length > 0) j.last_activity = j.events[j.events.length - 1].t;
    const events = seenEvents.get(vid) ?? new Set<string>();
    j.radar = events.has(RADAR_COMPLETE);
    j.engaged = events.has("page_engaged");
    j.signup = signupStatus(events);
    j.activated = ACTIVATION_EVENTS.some((e) => events.has(e));
    const linkedEmail = linkedUsers.get(vid);
    const isLinked = !!linkedEmail && linkedEmail.includes("@");
    if (isLinked) {
      j.label = buildLabel(linkedEmail, vid);
      j.visitor_hash = null;
    } else {
      j.label = buildAnonymousLabel({
        city: j.city,
        region: j.region,
        deviceType: j.device_type,
        landingPage: j.landing_page,
      });
      j.visitor_hash = visitorHash(vid);
    }
    const paths = seenPaths.get(vid) ?? new Set<string>();
    let sawPricing = false;
    let sawBrief = false;
    for (const p of paths) {
      if (!sawPricing && p.includes("/pricing")) sawPricing = true;
      if (!sawBrief && p.includes("/example-brief")) sawBrief = true;
      if (sawPricing && sawBrief) break;
    }
    j.badges = computeBadges(sawPricing, sawBrief);
    const uid = visitorUserMap.get(vid);
    j.paid = uid != null && uid.length > 0 && paidMap.get(uid) === 1;
    if (!j.source) j.source = null;
    j.steps = j.events.length;
    journeys.push(j);
  }
  // Newest activity first.
  journeys.sort((a, b) => (b.last_activity ?? "").localeCompare(a.last_activity ?? ""));
  return journeys;
}

/**
 * Lazy, idempotent ALTER guards for the geo/device context columns — same
 * self-heal pattern as the beacon endpoints. Ensures the legacy-fallback SELECTs
 * below can always reference city/region/device/browser even if no beacon has
 * fired since deploy.
 */
async function ensureContextColumns(): Promise<void> {
  await sql()`ALTER TABLE page_views ADD COLUMN IF NOT EXISTS city TEXT`;
  await sql()`ALTER TABLE page_views ADD COLUMN IF NOT EXISTS region TEXT`;
  await sql()`ALTER TABLE page_views ADD COLUMN IF NOT EXISTS device_type TEXT`;
  await sql()`ALTER TABLE page_views ADD COLUMN IF NOT EXISTS browser_label TEXT`;
  await sql()`ALTER TABLE funnel_events ADD COLUMN IF NOT EXISTS city TEXT`;
  await sql()`ALTER TABLE funnel_events ADD COLUMN IF NOT EXISTS region TEXT`;
  await sql()`ALTER TABLE funnel_events ADD COLUMN IF NOT EXISTS device_type TEXT`;
  await sql()`ALTER TABLE funnel_events ADD COLUMN IF NOT EXISTS browser_label TEXT`;
}

/**
 * Board-side lead-score assembly (owner 2026-09-06 — Conversion Opportunity).
 *
 * The lead-score heuristic (computeLeadScore in ~/lib/visitor-intel) already
 * powers the per-row Visitor Intelligence panel. Here we assemble the SAME
 * signals board-wide from the summary-cache flags (fast path) + a windowed
 * detail-rows prefetch (for the signals /visitors doesn't store: signup
 * started/abandoned, incumbent viewed, saved bid, briefs, autopsy events,
 * distinct bids viewed, email known). Returns the score + (for High / Very
 * High only) the rule-based conversion opportunity. NO changes to the
 * lead-score computation itself — this only feeds it the same signal values
 * the panel would, derived once per row instead of lazily per expansion.
 */
function buildRowLeadScore(o: {
  radar: boolean;
  signupStatus: string; // board signup status (after the Success guard)
  sawPricing: boolean;
  sawBrief: boolean;
  sessions: number;
  firstSeenIso: string | null;
  lastSeenIso: string | null;
  eventNames: string[];
  paths: string[];
  signedUp: boolean;
  emailKnown: boolean;
  /** Referrer of the visitor's first in-window page view (self-referral bot check). */
  firstReferrer?: string | null;
  /** Arrived from a paid ad click (medium "cpc"). */
  paidClick?: boolean;
}): {
  score: number;
  level: "Very High" | "High" | "Medium" | "Low";
  reasons: { points: number; reason: string }[];
  opportunity: ConversionOpportunity | null;
  automated: string | null;
} {
  const radarCompleted = o.eventNames.includes("radar_scan_complete");
  const sawPath = (needle: string) => o.paths.some((p) => p.includes(needle));
  const has = (needle: string) => o.eventNames.some((e) => e.includes(needle));
  const signupStarted = o.eventNames.some((e) => ["signup_start", "signup_submit"].includes(e));
  const incumbentViewed = has("incumbent");
  const savedBid = o.eventNames.includes("save_success") || o.eventNames.includes("radar_login_notify_save");
  const briefViewed = o.sawBrief || has("rfp_brief_result") || sawPath("/example-brief");
  const briefGenerated = o.eventNames.includes("rfp_brief_result");
  const pricingViewed = o.sawPricing || sawPath("/pricing");
  const autopsyAwardFound = o.eventNames.includes("autopsy_award_found");
  const autopsyReportViewed = o.eventNames.includes("autopsy_report_viewed");
  const autopsyRadarUsed =
    o.eventNames.includes("autopsy_radar_cta") ||
    (o.eventNames.includes("radar_scan_complete") &&
      ["autopsy_landing", "autopsy_contract_entered", "autopsy_award_found", "autopsy_generated", "autopsy_signup_wall", "autopsy_report_viewed"].some((e) => o.eventNames.includes(e)));
  const scored = computeLeadScore({
    returnedMultiDay: !!(o.firstSeenIso && o.lastSeenIso && o.firstSeenIso.slice(0, 10) !== o.lastSeenIso.slice(0, 10)),
    sessions: o.sessions || 0,
    radarStarted:
      !!o.radar ||
      radarCompleted ||
      o.eventNames.some(isActiveRadarEvent),
    radarCompleted,
    incumbentViewed,
    briefViewed,
    briefGenerated,
    pricingViewed,
    signupStarted: signupStarted && !o.signedUp,
    signedUp: o.signedUp,
    savedBid,
    distinctBidsViewed: bidIdsFromPaths(o.paths).length,
    steps: 0, // steps is NOT scored (owner 2026-09-06: engagement ≠ intent)
    autopsyAwardFound,
    autopsyReportViewed,
    autopsyRadarUsed,
    activeSpanSeconds: spanSeconds(o.firstSeenIso, o.lastSeenIso),
    pageViews: o.paths.length,
    firstReferrer: o.firstReferrer ?? null,
    paidClick: !!o.paidClick,
  });
  const highOrVeryHigh = scored.level === "High" || scored.level === "Very High";
  const opportunity: ConversionOpportunity | null = highOrVeryHigh
    ? buildConversionOpportunity({
        signedUp: o.signedUp,
        signupStarted,
        radarCompleted,
        pricingViewed,
        savedBid,
        incumbentViewed,
        briefViewed,
        autopsyAwardFound,
        autopsyReportViewed,
        emailKnown: o.emailKnown,
        reasons: scored.reasons,
      })
    : null;
  return { score: scored.score, level: scored.level, reasons: scored.reasons, opportunity, automated: scored.automated ?? null };
}

/**
 * READ-SIDE radar-leads enrichment (owner 2026-09-07 refined Overview — the
 * "where-in-funnel" marker). Loads only the highest stage reached per visitor
 * from radar_leads, joined to the visitors summary cache for the visitor_id.
 * Stage ONLY: email + unsubscribe_token are never selected. Bots/QA/admin
 * never appear (radar-leads funnel-stage events are written only for real
 * human capturers; the lead's own visitor_id join keeps this to real rows).
 * Fail-open → empty map → rows simply render without a lead-stage marker.
 */
async function loadRadarLeadStages(): Promise<Map<string, "captured" | "confirmed" | "alerted" | "clicked">> {
  const m = new Map<string, "captured" | "confirmed" | "alerted" | "clicked">();
  try {
    const rows: any[] = await sql()`
      SELECT rl.visitor_id,
             CASE
               WHEN rl.click_count > 0 THEN 'clicked'
               WHEN rl.last_alerted_at IS NOT NULL THEN 'alerted'
               WHEN rl.confirmed_at IS NOT NULL THEN 'confirmed'
               ELSE 'captured'
             END AS stage
      FROM radar_leads rl
      WHERE rl.visitor_id IS NOT NULL AND rl.visitor_id <> ''
        AND rl.unsubscribed_at IS NULL`;
    for (const r of rows) {
      const vid = String(r.visitor_id);
      const stage = String(r.stage);
      if (stage === "captured" || stage === "confirmed" || stage === "alerted" || stage === "clicked") {
        m.set(vid, stage);
      }
    }
  } catch (err) {
    console.error("[api/admin/journeys] radar-lead stage load failed (continuing):", err);
  }
  return m;
}

async function handler({ request }: { request: Request }) {
  const user = await getUserFromRequest(request);
  if (!user) return Response.json({ error: "Not authenticated" }, { status: 401 });
  if (!user.is_admin) return Response.json({ error: "Admin access required" }, { status: 403 });

  const url = new URL(request.url);
  const daysParam = parseInt(url.searchParams.get("days") || "30", 10);
  const rangeDays = Number.isFinite(daysParam) ? Math.min(365, Math.max(1, daysParam)) : 30;
  const now = new Date();
  const from = new Date(now.getTime() - rangeDays * 24 * 60 * 60 * 1000);
  const fromIso = from.toISOString();

  // Shared bot/QA exclusion fragment, inlined into WHERE clauses.
  const humanFilter = `AND NOT COALESCE((${BOT_EXCLUSION_SQL}), false)`;
  const qaFilter = `AND ${qaFunnelExclusionSQL("")}`;
  const adminFilter = `AND ${adminFunnelExclusionSQL("")}`;

  try {
    // Guard quietly: a first deploy with no tables returns an honest empty result.
    try {
      await sql()`SELECT 1 FROM visitors LIMIT 1`;
    } catch {
      return Response.json({ ...EMPTY, rangeDays, from: fromIso, to: now.toISOString() });
    }
    // Self-heal the visitors summary schema (adds saw_pricing/saw_brief on legacy
    // tables) before the fast SELECT below reads them.
    try {
      await ensureVisitorsTable();
    } catch {
      // fall through — the SELECT below will catch a genuinely missing table.
    }
    // The legacy fallback touches the detail tables: ensure they exist + their
    // geo/device columns are present (fail-open).
    try {
      await sql()`SELECT 1 FROM funnel_events LIMIT 1`;
      await sql()`SELECT 1 FROM page_views LIMIT 1`;
    } catch {
      // detail tables absent — bare visitors fast path still works.
    }
    try {
      await ensureContextColumns();
    } catch {
      // fall through — the fallback SELECT below will catch failures.
    }

    // ── FAST PATH: per-visitor row summaries straight from the `visitors` cache.
    const visitorRows: any[] = await sql()`
      SELECT visitor_id, first_ip, last_ip, first_path, first_seen_at, last_seen_at, city, region, country, device_type, browser_label, source,
             radar, signup, activated, steps, sessions, last_action, last_action_at,
             converted_user_id, saw_pricing, saw_brief
      FROM visitors
      WHERE last_seen_at >= ${fromIso}`;

    // Blocked browser signatures (owner 2026-10-30: the Redmi + Chrome 106 proxy
    // bot, and its Chrome 138 ad-click twin): the summary row has no user agent, so read the visitor ids from their
    // page views and leave them off the board and out of the funnel.
    const blockedUaVids = new Set<string>();
    try {
      const rows: any[] = await sql()`
        SELECT DISTINCT visitor_id FROM page_views
        WHERE created_at >= ${fromIso} AND visitor_id IS NOT NULL
          AND (${sql().unsafe(BLOCKED_USER_AGENT_SQL)} OR ${sql().unsafe(HIDDEN_AD_CLICK_SQL)})`;
      for (const r of rows) blockedUaVids.add(String(r.visitor_id));
    } catch (e) {
      console.error("[api/admin/journeys] blocked-user-agent lookup failed (continuing):", e);
    }

    // In-window, FILTERED event sets over the detail tables (bot/QA/admin
    // exclusions applied — same as the timeline legibility rule). Used for the
    // 'Success' display guard (an un-filtered detail signup_success must not
    // back a Success the timeline hides) and later to drive the orphan
    // (no-summary-row) fallback. Cache-first, so this is a no-op when the
    // summary covers the whole window.
    const signupEventNames = new Map<string, string[]>(); // visitor_id -> event names
    const successVids = new Set<string>(); // visitor_id -> has filtered signup_success
    try {
      const filteredEvents: any[] = await sql()`
        SELECT visitor_id, event_name FROM funnel_events
        WHERE visitor_id IS NOT NULL AND visitor_id <> ''
          AND created_at >= ${fromIso}
          AND event_name IN ('signup_success','signup_start','signup_submit','signup_abandon','signup_view','signup_view_with_score')
          ${sql().unsafe(humanFilter)} ${sql().unsafe(qaFilter)} ${sql().unsafe(adminFilter)}`;
      for (const fev of filteredEvents) {
        const vid = String(fev.visitor_id);
        const name = String(fev.event_name);
        if (!signupEventNames.has(vid)) signupEventNames.set(vid, []);
        signupEventNames.get(vid)!.push(name);
        if (name === "signup_success") successVids.add(vid);
      }
    } catch (fevErr) {
      // Fail-open: without the detail sets the Success guard only trusts a live
      // converted account; the orphan fallback below will also be skipped.
      console.error("[api/admin/journeys] filtered-signup-events prefetch failed (continuing):", fevErr);
    }

    // ── Conversion Opportunity prefetch (owner 2026-09-06): ONE windowed pass
    // over the detail tables (same bot/QA/admin exclusions as the timeline) to
    // gather the per-visitor signals the summary cache doesn't store (signup
    // started/abandoned, incumbent viewed, saved bid, briefs, autopsy funnel
    // events, bid paths, email present). Cache-first: only the board's current
    // in-window visitors are fetched, so orphan/legacy rows below can also use
    // these sets. Fail-open — when the detail tables are missing or the query
    // errors, rows still render (score from cache flags only, no opportunity
    // beyond the plain High/Very High level).
    const detailEvents = new Map<string, { names: Set<string>; paths: string[]; emailKnown: boolean }>();
    const detailPaths = new Map<string, string[]>();
    // First in-window page view per visitor: its referrer feeds the
    // self-referral (email link scanner) bot check.
    const firstPage = new Map<string, { at: number; referrer: string | null }>();
    // Visitors with a paid-ad click (medium "cpc", e.g. a Google Ads gclid) — owner 2026-10-04.
    // vid → the source on its paid row ("google"), so the label never depends
    // on the summary row's first-touch source being filled in.
    const paidVids = new Map<string, string>();
    try {
      const deRows: any[] = await sql()`
        SELECT visitor_id, event_name, path, user_email, NULL AS referrer, source, medium, created_at FROM funnel_events
        WHERE visitor_id IS NOT NULL AND visitor_id <> ''
          AND event_name IS NOT NULL
          AND created_at >= ${fromIso}
          ${sql().unsafe(humanFilter)} ${sql().unsafe(qaFilter)} ${sql().unsafe(adminFilter)}
        UNION ALL
        SELECT visitor_id, NULL AS event_name, path, user_email, referrer, source, medium, created_at FROM page_views
        WHERE visitor_id IS NOT NULL AND visitor_id <> ''
          AND path IS NOT NULL
          AND created_at >= ${fromIso}
          ${sql().unsafe(humanFilter)} ${sql().unsafe(qaFilter)} ${sql().unsafe(adminFilter)}`;
      for (const r of deRows) {
        const vid = String(r.visitor_id);
        if (String(r.medium ?? "").toLowerCase() === "cpc" && !paidVids.has(vid)) paidVids.set(vid, String(r.source ?? "").trim());
        const en = r.event_name ? String(r.event_name) : null;
        const path = r.path ? String(r.path) : null;
        const email = r.user_email ? String(r.user_email) : null;
        if (en) {
          let d = detailEvents.get(vid);
          if (!d) {
            d = { names: new Set(), paths: [], emailKnown: false };
            detailEvents.set(vid, d);
          }
          d.names.add(en);
          if (path) d.paths.push(path);
          if (email && email.includes("@")) d.emailKnown = true;
        } else {
          if (!detailPaths.has(vid)) detailPaths.set(vid, []);
          if (path) detailPaths.get(vid)!.push(path);
          const at = r.created_at ? new Date(r.created_at).getTime() : Number.POSITIVE_INFINITY;
          const prev = firstPage.get(vid);
          if (!prev || at < prev.at) firstPage.set(vid, { at, referrer: r.referrer ? String(r.referrer) : null });
        }
      }
    } catch (deErr) {
      console.error("[api/admin/journeys] conversion-opportunity prefetch failed (continuing):", deErr);
    }

    // Resolve linked users (for masked email labels + paid status) in one pass.
    const convertedIds = [...new Set(visitorRows.map((v) => v.converted_user_id).filter((x) => x != null && x !== ""))];
    const userMap = new Map<string, { email: string | null; active: boolean }>();
    if (convertedIds.length > 0) {
      const usersRows: any[] = await sql()`
        SELECT id, email, subscription_status FROM users WHERE id = ANY(${convertedIds})`;
      for (const ur of usersRows) {
        userMap.set(String(ur.id), {
          email: ur.email ?? null,
          active: ur.subscription_status === "active",
        });
      }
    }


    // Reconcile short anonymous summary rows with the exact same predicate used
    // by detailed journeys and Mission Control. A filtered-away timeline is not
    // proof on its own: query raw detail evidence, retain any paid/auth activity,
    // and fail open if the lookup fails. No geography, writes, or access blocks.
    const summaryBotDetails = new Map<string, SummaryBotDetailEvidence>();
    let summaryBotLookupSucceeded = false;
    try {
      const candidateIds = visitorRows.filter((v) =>
        v.visitor_id && !v.converted_user_id && !v.radar && !v.activated &&
        !v.saw_pricing && !v.saw_brief && v.signup === "Not started" &&
        Number(v.sessions) === 1 && Number(v.steps) >= 1 && Number(v.steps) <= 2 &&
        String(v.device_type ?? "").toLowerCase() === "desktop" &&
        ["", "direct"].includes(String(v.source ?? "").trim().toLowerCase())
      ).map((v) => String(v.visitor_id));
      if (candidateIds.length) {
        const rows: any[] = await sql()`
          SELECT visitor_id, BOOL_AND(filtered) AS all_filtered,
                 BOOL_OR(protected_activity) AS has_protected_activity
          FROM (
            SELECT visitor_id, COALESCE((${sql().unsafe(BOT_EXCLUSION_SQL)}), false) AS filtered,
                   (user_id IS NOT NULL OR COALESCE(user_email, '') <> '' OR LOWER(COALESCE(medium, '')) = 'cpc') AS protected_activity
            FROM page_views WHERE created_at >= ${fromIso} AND visitor_id = ANY(${candidateIds})
            UNION ALL
            SELECT visitor_id, COALESCE((${sql().unsafe(BOT_EXCLUSION_SQL)}), false) AS filtered,
                   (user_id IS NOT NULL OR COALESCE(user_email, '') <> '' OR LOWER(COALESCE(medium, '')) = 'cpc') AS protected_activity
            FROM funnel_events WHERE created_at >= ${fromIso} AND visitor_id = ANY(${candidateIds})
          ) raw_detail GROUP BY visitor_id`;
        for (const row of rows) summaryBotDetails.set(String(row.visitor_id), {
          allFiltered: row.all_filtered === true,
          hasProtectedActivity: row.has_protected_activity === true,
        });
      }
      summaryBotLookupSucceeded = true;
    } catch (err) {
      console.error("[api/admin/journeys] summary bot evidence unavailable (continuing):", err);
    }

    // Same-minute cluster inputs (email link scanners), filled per row below.
    const clusterInputs: ClusterCandidate[] = [];
    const journeys: Journey[] = [];
    for (const v of visitorRows) {
      const vid = v.visitor_id;
      const converted = v.converted_user_id ? userMap.get(String(v.converted_user_id)) : undefined;
      const linkedEmail = converted?.email ?? null;
      // READ-side exclusions (OWNER 2026-09-02): the same bot/QA/test guard the
      // timeline + legacy paths apply must apply here too, so explicitly
      // excluded IPs / qa-* probes can never render or count toward the funnel.
      // A converted row resolving to no live account (orphaned summary row whose
      // user was deleted) falls through to the anonymous label, exactly like a
      // never-converted row.
      if (isBotVisitorRow(v)) continue;
      if (vid && blockedUaVids.has(String(vid))) continue;
      const resolvedUserId = converted ? String(v.converted_user_id) : null;
      // READ-side exclusion: drop any converted row whose linked email is a
      // @test.contrax / admin account (belt-and-suspenders on top of write-time).
      if (isExcludedEmail(linkedEmail)) continue;
      const isLinked = !!linkedEmail && linkedEmail.includes("@");
      const landing = v.first_path && v.first_path !== "/" ? v.first_path : null;
      let label: string;
      let hash: string | null;
      if (isLinked) {
        label = buildLabel(linkedEmail, vid);
        hash = null;
      } else {
        label = buildAnonymousLabel({
          city: v.city,
          region: v.region,
          deviceType: v.device_type,
          landingPage: landing,
        });
        hash = visitorHash(vid);
      }
      let signup = (v.signup ?? "Not started") as Journey["signup"];
      // 'Success' display guard: never show a Success the timeline can't back
      // up. (a) a live converted account, or (b) an actual in-window
      // signup_success event (filtered) — from the legacy fallback sets below
      // when present; otherwise degrade to the honest status.
      if (signup === "Success") {
        if (!isRealSignupSuccess({ signup, resolvedUserId, signupSuccessEvent: successVids.has(vid) })) {
          signup = signupStatus(new Set(signupEventNames.get(vid) ?? []));
        }
      } else {
        // Recompute from events so stale abandonment badges cannot imply a form start.
        signup = signupStatus(new Set(signupEventNames.get(vid) ?? []));
      }
      // Conversion Opportunity (owner 2026-09-06): same signals the panel's
      // computeLeadScore would use, assembled from the summary cache + the
      // windowed detail prefetch (fail-open — never throws).
      const detailE = detailEvents.get(vid);
      const eventNames = detailE ? [...detailE.names] : [];
      const paths = [...(detailE?.paths ?? []), ...(detailPaths.get(vid) ?? [])];
      const signedUpFlag = signup === "Success" || !!converted; // live linked account counts (mirrors the panel)
      const emailKnown = isLinked || !!detailE?.emailKnown;
      const scored = buildRowLeadScore({
        radar: !!v.radar,
        signupStatus: signup,
        sawPricing: !!v.saw_pricing,
        sawBrief: !!v.saw_brief,
        sessions: Number(v.sessions) || 0,
        firstSeenIso: v.first_seen_at ? new Date(v.first_seen_at).toISOString() : null,
        lastSeenIso: v.last_seen_at ? new Date(v.last_seen_at).toISOString() : null,
        eventNames,
        paths,
        signedUp: signedUpFlag,
        emailKnown,
        firstReferrer: firstPage.get(vid)?.referrer ?? null,
        paidClick: paidVids.has(vid),
      });
      {
        const firstIso = v.first_seen_at ? new Date(v.first_seen_at).toISOString() : null;
        const lastIso = v.last_seen_at ? new Date(v.last_seen_at).toISOString() : null;
        clusterInputs.push({
          id: vid,
          firstSeenMs: firstIso ? Date.parse(firstIso) : null,
          visitSeconds: spanSeconds(firstIso, lastIso),
          landing: v.first_path ?? null,
          exempt: signedUpFlag || emailKnown || eventNames.includes("save_success") || eventNames.includes("radar_login_notify_save"),
        });
      }
      const summaryEvidence = summaryBotEvidence({
        source: v.source ?? null, device: v.device_type ?? null,
        sessions: Number(v.sessions) || 0, steps: Number(v.steps) || 0,
        firstIp: v.first_ip ?? null, lastIp: v.last_ip ?? null,
        buyerActivity: !!v.converted_user_id || signedUpFlag || emailKnown || paidVids.has(vid) ||
          !!v.radar || !!v.activated || !!v.saw_pricing || !!v.saw_brief ||
          v.signup !== "Not started" || signup !== "Not started" || scored.score > 0 ||
          eventNames.some((name) => name !== "page_engaged" && name !== "page_view"),
        lookupSucceeded: summaryBotLookupSucceeded,
        detail: summaryBotDetails.get(String(vid)),
      });
      journeys.push({
        visitor_id: vid,
        label,
        visitor_hash: hash,
        source: v.source ?? null,
        landing_page: landing,
        city: v.city ?? null,
        region: v.region ?? null,
        country: v.country ?? null,
        first_ip: v.first_ip ?? null,
        last_ip: v.last_ip ?? null,
        device_type: v.device_type ?? null,
        browser_label: v.browser_label ?? null,
        radar: !!v.radar,
        signup,
        activated: !!v.activated,
        paid: !!(converted && converted.active),
        last_activity: v.last_action_at
          ? new Date(v.last_action_at).toISOString()
          : v.last_seen_at
            ? new Date(v.last_seen_at).toISOString()
            : null,
        steps: Number(v.steps) || 0,
        badges: computeBadges(!!v.saw_pricing, !!v.saw_brief),
        events: [], // timeline is lazy — fetched per-expanded-row via /api/admin/journeys-timeline
        lead_score: summaryEvidence ? { score: 0, level: "Low", reasons: [], automated: summaryEvidence } :
          { score: scored.score, level: scored.level, reasons: scored.reasons, automated: scored.automated },
        ...(!summaryEvidence && scored.opportunity ? { conversion_opportunity: scored.opportunity } : {}),
      });
    }

    // ── LEGACY FALLBACK: visitor_ids active in-window with no `visitors` row.
    // Detect orphans via an indexed DISTINCT over the window (the ONLY aggregate
    // over the detail tables, and only to catch pre-cache rows); for those, run
    // the original live derivation. This is a no-op when the cache covers the
    // whole window.
    let orphanJourneys: Journey[] = [];
    try {
      const orphanRows: any[] = await sql()`
        SELECT DISTINCT vid FROM (
          SELECT visitor_id AS vid FROM funnel_events
            WHERE visitor_id IS NOT NULL AND visitor_id <> '' AND created_at >= ${fromIso}
            ${sql().unsafe(humanFilter)} ${sql().unsafe(qaFilter)} ${sql().unsafe(adminFilter)}
          UNION
          SELECT visitor_id AS vid FROM page_views
            WHERE visitor_id IS NOT NULL AND visitor_id <> '' AND created_at >= ${fromIso}
            ${sql().unsafe(humanFilter)} ${sql().unsafe(qaFilter)} ${sql().unsafe(adminFilter)}
        ) t
        WHERE t.vid NOT IN (SELECT visitor_id FROM visitors WHERE last_seen_at >= ${fromIso})`;
      const excludedVids = orphanRows.map((r) => String(r.vid)).filter((v) => v && v !== "");
      if (excludedVids.length > 0) {
        const oPage: any[] = await sql()`
          SELECT visitor_id, created_at, path, source, user_id, user_email, city, region, device_type, browser_label
          FROM page_views
          WHERE visitor_id = ANY(${excludedVids}) AND created_at >= ${fromIso}
            ${sql().unsafe(humanFilter)} ${sql().unsafe(qaFilter)} ${sql().unsafe(adminFilter)}
          ORDER BY created_at ASC`;
        const oEvent: any[] = await sql()`
          SELECT visitor_id, created_at, event_name, path, source, user_id, user_email, city, region, device_type, browser_label
          FROM funnel_events
          WHERE visitor_id = ANY(${excludedVids}) AND created_at >= ${fromIso}
            ${sql().unsafe(humanFilter)} ${sql().unsafe(qaFilter)} ${sql().unsafe(adminFilter)}
          ORDER BY created_at ASC`;
        const built = await buildFromDetail(oPage, oEvent);
        // Board rows carry no inline timeline (it's lazy) — keep the derived
        // steps/last_activity but drop the events array. Attach the board-side
        // lead score + conversion opportunity (owner 2026-09-06) from the same
        // windowed detail sets the fast path uses.
        orphanJourneys = built.map((j) => {
          const detailE = detailEvents.get(j.visitor_id);
          const eventNames = detailE ? [...detailE.names] : [];
          const paths = [...(detailE?.paths ?? []), ...(detailPaths.get(j.visitor_id) ?? [])];
          const signedUpFlag = j.signup === "Success";
          const emailKnown = !j.visitor_hash || !!detailE?.emailKnown; // has a real label (linked) or an email on a detail row
          const scored = buildRowLeadScore({
            radar: j.radar,
            signupStatus: j.signup,
            sawPricing: j.badges.some((b) => b.key === "pricing"),
            sawBrief: j.badges.some((b) => b.key === "brief"),
            sessions: 0,
            firstSeenIso: null,
            lastSeenIso: j.last_activity,
            eventNames,
            paths,
            signedUp: signedUpFlag,
            emailKnown,
            firstReferrer: firstPage.get(j.visitor_id)?.referrer ?? null,
            paidClick: paidVids.has(j.visitor_id),
          });
          return {
            ...j,
            events: [],
            lead_score: { score: scored.score, level: scored.level, reasons: scored.reasons, automated: scored.automated },
            ...(scored.opportunity ? { conversion_opportunity: scored.opportunity } : {}),
          };
        });
      }
    } catch (orphanErr) {
      console.error("[api/admin/journeys] legacy fallback failed (continuing with cache):", orphanErr);
    }

    // QA runs tagged by source (owner 2026-10-13: "qa_radar_gate" was showing).
    let all = [...journeys, ...orphanJourneys].filter((j) => !isQaSource(j.source));
    // "Google Ads" instead of a bare "google" for paid clicks (owner 2026-10-04).
    for (const j of all) {
      const paidSource = paidVids.get(j.visitor_id);
      if (paidSource !== undefined) {
        j.source_label = sourceLabel(paidSource || j.source || "google", "cpc");
        j.paid_click = true;
      }
    }
    // Same person, two browsers (owner 2026-10-13): an ad tap opens the ad app's
    // browser, then Safari/Chrome gives a second visitor id with no referrer.
    // Fold the direct row into its ad-click row (same address, same device type,
    // started within minutes) so one person is one row and one funnel count.
    {
      const firstMs = (j: Journey) => {
        const fp = firstPage.get(j.visitor_id);
        return fp && Number.isFinite(fp.at) ? fp.at : null;
      };
      const dupes = sameDeviceDuplicates(
        all.map((j) => ({
          id: j.visitor_id,
          firstSeenMs: firstMs(j),
          ip: j.first_ip ?? null,
          device: j.device_type,
          paidClick: !!j.paid_click,
          direct: (!j.source || j.source.toLowerCase() === "direct") && !firstPage.get(j.visitor_id)?.referrer,
        })),
      );
      if (dupes.size) {
        const byId = new Map(all.map((j) => [j.visitor_id, j]));
        const rank: Record<Journey["signup"], number> = { "Not started": 0, Viewed: 1, Started: 2, Abandoned: 3, Success: 4 };
        for (const [dupId, primaryId] of dupes) {
          const d = byId.get(dupId);
          const p = byId.get(primaryId);
          if (!d || !p) continue;
          p.radar = p.radar || d.radar;
          p.engaged = p.engaged || d.engaged;
          if (rank[d.signup] > rank[p.signup]) p.signup = d.signup;
          p.activated = p.activated || d.activated;
          p.paid = p.paid || d.paid;
          p.steps += d.steps;
          if ((d.last_activity ?? "") > (p.last_activity ?? "")) p.last_activity = d.last_activity;
          for (const b of d.badges) if (!p.badges.some((x) => x.key === b.key)) p.badges.push(b);
          p.same_device_browsers = (p.same_device_browsers ?? 1) + 1;
        }
        all = all.filter((j) => !dupes.has(j.visitor_id));
      }
    }
    // Orphan rows: first in-window page view stands in for first-seen.
    for (const j of orphanJourneys) {
      const fp = firstPage.get(j.visitor_id);
      const firstMs = fp && Number.isFinite(fp.at) ? fp.at : null;
      const lastMs = j.last_activity ? Date.parse(j.last_activity) : NaN;
      const names = [...(detailEvents.get(j.visitor_id)?.names ?? [])];
      clusterInputs.push({
        id: j.visitor_id,
        firstSeenMs: firstMs,
        visitSeconds: firstMs != null && Number.isFinite(lastMs) ? Math.max(0, (lastMs - firstMs) / 1000) : null,
        landing: j.landing_page,
        exempt: j.signup === "Success" || !j.visitor_hash || !!detailEvents.get(j.visitor_id)?.emailKnown || names.includes("save_success") || names.includes("radar_login_notify_save"),
      });
    }
    // Same-minute cluster rule (owner 2026-10-03): flag + zero the score.
    const clustered = sameMinuteClusters(clusterInputs);
    // Data-center town rule (owner 2026-10-03): a lone visit from Boardman, OR
    // (AWS us-west-2) is a server. Same exemptions as the cluster rule.
    const exemptIds = new Set(clusterInputs.filter((c) => c.exempt).map((c) => c.id));
    for (const j of all) {
      const evidence =
        clustered.get(j.visitor_id) ?? (exemptIds.has(j.visitor_id) ? null : dataCenterLocation(j.city, j.region));
      if (!evidence || j.lead_score?.automated) continue;
      j.lead_score = { score: 0, level: "Low", reasons: [], automated: evidence };
      delete j.conversion_opportunity;
    }
    // A paid ad click is never hidden as "likely automated" (owner 2026-10-05:
    // "i still dont see google ads"): the owner pays for each one and wants to
    // see it. Known crawler addresses are already dropped by the SQL filters.
    for (const j of all) {
      if (paidVids.has(j.visitor_id) && j.lead_score?.automated) {
        j.lead_score = { ...j.lead_score, automated: null };
      }
    }
    // Newest activity first.
    all.sort((a, b) => (b.last_activity ?? "").localeCompare(a.last_activity ?? ""));

    // ── Watched-visitor enrichment (owner spec 2026-09-05): one indexed query
    // for the whole board via the shared watched-map helper. A row is
    // `returned_since_view` when its newest activity happened AFTER the admin
    // last viewed it — this is the server-authoritative signal the UI banner
    // lists. Fail-open: without the table the board renders unflagged.
    let watchedMap = new Map<string, { added_at: string; last_viewed_at: string | null }>();
    try {
      watchedMap = await getWatchedMap(all.map((j) => j.visitor_id));
    } catch (watchedErr) {
      console.error("[api/admin/journeys] watched-map prefetch failed (continuing):", watchedErr);
    }
    for (const j of all) {
      const w = watchedMap.get(j.visitor_id);
      if (!w) continue;
      j.watched = true;
      j.watched_since = w.added_at;
      const lastAct = j.last_activity ?? "";
      j.returned_since_view = !w.last_viewed_at
        ? true // watched but never opened — any activity counts as returned
        : !lastAct || new Date(lastAct) > new Date(w.last_viewed_at);
    }

    // Watched visitors with activity since the admin last viewed them — the
    // top-of-board alert banner data (server-authoritative; the client never
    // derives this itself).
    const watchedReturned = all
      .filter((j) => j.watched && j.returned_since_view)
      .map((j) => ({
        visitor_id: j.visitor_id,
        label: j.label,
        visitor_hash: j.visitor_hash,
        last_activity: j.last_activity,
        watched_since: j.watched_since,
      }));

    // Unified funnel. Rows flagged as likely automated stay on the board (behind
    // "Show likely bots") but are not people, so they are not counted here
    // (owner 2026-10-13). Paid ad clicks are never flagged, so they always count.
    const people = all.filter((j) => !j.lead_score?.automated);
    const total = people.length;
    const radar = people.filter((j) => j.radar).length;
    const signup = people.filter((j) => j.signup === "Success").length;
    const activated = people.filter((j) => j.activated).length;
    const paid = people.filter((j) => j.paid).length;

    // Max: the same people, from their funnel events in the window. Fail-open.
    let maxFunnel: MaxFunnel = { askedMax: 0, triedProduct: radar, emailFromMax: 0 };
    try {
      const ids = people.map((j) => j.visitor_id);
      if (ids.length) {
        const rows = (await sql().query(
          `SELECT visitor_id,
                  BOOL_OR(event_name = 'max_ask') AS asked,
                  BOOL_OR(event_name IN ('max_email', 'max_remind')) AS emailed
           FROM funnel_events
           WHERE created_at >= $1 AND visitor_id = ANY($2) AND event_name IN ('max_ask', 'max_email', 'max_remind')
           GROUP BY visitor_id`,
          [fromIso, ids],
        )) as { visitor_id: string; asked: boolean; emailed: boolean }[];
        const asked = new Set(rows.filter((r) => r.asked).map((r) => r.visitor_id));
        maxFunnel = {
          askedMax: asked.size,
          triedProduct: people.filter((j) => j.radar || asked.has(j.visitor_id)).length,
          emailFromMax: rows.filter((r) => r.emailed).length,
        };
      }
    } catch (maxErr) {
      console.error("[api/admin/journeys] max funnel failed (continuing):", maxErr);
    }
    const funnel: FunnelStage[] = [
      { stage: "qualified", label: "Active Visitors", count: total, dropOffPct: null },
      { stage: "radar", label: "Radar completed", count: radar, dropOffPct: pct(radar, total) },
      { stage: "signup", label: "Signup completed", count: signup, dropOffPct: pct(signup, radar) },
      { stage: "activated", label: "Activated", count: activated, dropOffPct: pct(activated, signup) },
      { stage: "paid", label: "Paid", count: paid, dropOffPct: pct(paid, activated) },
    ];

    // ── Radar-leads stages (owner 2026-09-07): one pass over radar_leads for the
    // ANONYMOUS-lead channel "where-in-funnel" marker; page the Map so the JSON
    // serializes (a raw Map would come out as {}). Fail-open → {} → null per row.
    const radarLeadStagesMap = await loadRadarLeadStages();
    const radarLeadStages: Record<string, "captured" | "confirmed" | "alerted" | "clicked"> = {};
    for (const [vid, stage] of radarLeadStagesMap) radarLeadStages[vid] = stage;

    // The board includes raw IPs by owner direction. Treat the entire board read
    // as one audited access event rather than writing one audit row per visitor.
    await sql()`CREATE TABLE IF NOT EXISTS admin_network_access_audit (
      id BIGSERIAL PRIMARY KEY,
      admin_user_id INTEGER NOT NULL,
      admin_email TEXT NOT NULL,
      visitor_id TEXT NOT NULL,
      accessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
    await sql()`INSERT INTO admin_network_access_audit
      (admin_user_id, admin_email, visitor_id)
      VALUES (${user.id}, ${user.email}, ${"*journeys-board*"})`;

    const blocked = await blockedIps();
    return Response.json({
      rangeDays,
      from: fromIso,
      to: now.toISOString(),
      funnel,
      maxFunnel,
      radarLeadStages,
      journeys: all.map((j) => ({
        ...j,
        radar_lead_stage: radarLeadStagesMap.get(j.visitor_id) ?? null,
        // Site-wide IP block (owner 2026-10-26): the Block button's state.
        ip_blocked: !!((j.last_ip && blocked.has(j.last_ip)) || (j.first_ip && blocked.has(j.first_ip))),
      })),
      watched_returned: watchedReturned,
    }, { headers: { "Cache-Control": "private, no-store, max-age=0" } });
  } catch (err) {
    console.error("[api/admin/journeys] error:", err);
    return Response.json(EMPTY);
  }
}

export const Route = createFileRoute("/api/admin/journeys")({
  server: { handlers: { GET: handler } },
});

