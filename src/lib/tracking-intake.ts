import { hasQaCookie } from "~/lib/qa-traffic";
/**
 * Shared visitor-intake handler (Admin Tracker Enrichment, owner 2026-08-31).
 *
 * ONE canonical ingestion path for every visitor signal — page views, custom
 * funnel events (signup, pricing views, Radar activity, brief views, ...) — so
 * the repo converges on a single beacon target while still writing to the
 * EXISTING `funnel_events` + `page_views` tables (no new timeline/event table).
 *
 * Routes:
 *   - POST /api/track-visitor  → canonical endpoint; `kind` is read from the
 *     body ("event" | "page", or `type` as an alias).
 *   - POST /api/event          → thin forwarder calling handleIntake(req, "event")
 *   - POST /api/page-view      → thin forwarder calling handleIntake(req, "page")
 *
 * The forwarders keep every pre-existing safeguard AND response shape, so legacy
 * embeds/beacons that still POST to /api/event or /api/page-view keep working
 * (both URLs still return 200) and the repo's own client helpers converge on
 * /api/track-visitor.
 *
 * Preserved safety rail (identical to the previous two endpoints):
 *   - bot filter (isBot) — bots never reach a write and get `{ ok:true, bot:true }`
 *   - 1s write-time dedupe (event+visitor+path for events, path+visitor for pages)
 *   - first-touch attribution (contrax_attr cookie → query → referer)
 *   - geo/device via parseClientContext (never a raw IP or full UA)
 *   - idempotent DDL guards for all three tables + retry-once + 500-on-loss for
 *     detail-table writes (the 2026-08-13 missing-table incident is visible again)
 *   - defensive body parsing — only a missing mandatory field may skip/4xx-5xx
 *
 * NEW (this PR): a per-visitor SUMMARY cache row in the `visitors` table is
 * upserted at intake for fast admin display. funnel_events + page_views remain
 * the detailed history. The summary's radar/signup/activated mapping mirrors the
 * /admin/journeys live derivation exactly (same event names, same statuses) so
 * the admin display can't drift. Exclusions apply at write too: bot traffic is
 * filtered above, and @test.contrax / admin-email traffic never gets a
 * `visitors` row (read-time exclusions stay as the backstop).
 *
 * NOTE: keep this module free of node builtins (like page-view.ts / sync-bids.ts)
 * — it only uses global fetch + neon, so it stays compatible with the
 * client-bundle protection.
 */
import { sql } from "~/db";
import { resolveAttribution, type Attribution } from "~/lib/attribution";
import { parseClientContext } from "~/lib/client-context";
import { ADMIN_EMAILS } from "~/lib/admin";
import {
  extractAttemptTokenFromBody,
  resolveDedupeSecret,
  resolveOneShotDedupe,
  SIGNUP_ONE_SHOT_EVENTS,
} from "~/lib/signup-telemetry";

export type IntakeKind = "event" | "page";

/** Activation events — identical list to src/routes/api/admin/journeys.ts. */
export const ACTIVATION_EVENTS: readonly string[] = [
  "rfp_brief_result", // first successful AI Brief
  "save_success", // saved a bid
  "score_result", // match-score result shown
  "score_submit", // match-score submitted
  "alert_created", // bid alert created (recorded server-side at sync)
];

/** Signup-progress events — identical lists to journeys.ts. */
export const SIGNUP_VIEWED_EVENTS: readonly string[] = ["signup_view", "signup_view_with_score"];
export const SIGNUP_STARTED_EVENTS: readonly string[] = ["signup_start", "signup_submit"];

export const RADAR_COMPLETE_EVENT = "radar_scan_complete";

/** Human-readable timeline labels for known funnel events (mirrors journeys.ts). */
export const EVENT_LABELS: Record<string, string> = {
  learn_page_view: "Learn page viewed",
  course_radar_clicked: "Course to Radar search clicked",
  course_started: "Course opened",
  course_completed: "Course completed / certificate recorded",
  course_lesson_complete: "Course lesson completed",
  course_engaged: "Started a course (answered or finished a lesson)",
  course_all_lessons_complete: "Finished every lesson in a course",
  course_worksheet_download: "Course worksheet downloaded",

  page_engaged: "Stayed and read (15+ seconds or scrolled halfway)",
  radar_live_bid_click: "Opened a live bid from their state on Radar",
  hero_cta_click: "Trial CTA clicked",
  hero_search: "Hero search submitted",
  homepage_radar_cta_clicked: "Homepage Radar CTA clicked",
  radar_scan_start: "Radar scan started",
  radar_scan_complete: "Radar scan completed",
  radar_auto_scan: "Radar scan run from a search link",
  radar_answers_restored: "Radar answers and results restored",
  radar_restored_signup_clicked: "Radar restored-results signup CTA clicked",
  radar_results_viewed: "Radar results viewed (anonymous)",
  radar_results_unlock_shown: "Radar locked-results card shown (anonymous)",
  radar_results_unlock_clicked: "Radar locked-results CTA clicked",
  // Owner 09-09 ≤3-match results CTA (additive; NOT in the frozen 9-stage
  // funnel map) — display labels only.
  radar_results_cta_shown: "Radar free-results signup CTA shown (anonymous)",
  radar_results_cta_clicked: "Radar free-results signup CTA clicked",
  // Funnel UX — post-signup → Radar first run (owner rework 2026-09-26, PR-A).
  // FIVE standalone display labels, the same isolation contract as the
  // grants_* / bid_scout_* / subcontracts_* families: NONE of them is a member of
  // any funnel-stage set (the frozen 9-stage admin map, the radar conversion
  // funnel, the radar leads funnel, the autopsy funnel, or ACTIVATION_EVENTS), so
  // seeing first-run guidance can never synthesize a signup/radar/activation/paid
  // stage. Asserted in src/lib/funnel-ux.test.ts.
  signup_landed_radar: "Signup landed on Radar",
  radar_first_run_shown: "Radar first-run guidance shown",
  radar_first_search_started: "Radar first search started (post-signup)",
  radar_best_match_highlighted: "Radar best match highlighted",
  save_opportunity_prompt_shown: "Tracking prompt shown after save",
  radar_save: "Saved radar match",
  radar_lead_captured: "Radar match-alert lead captured",
  radar_alert_offer_shown: "Radar match-alert offer shown",
  radar_email_unlock_shown: "Radar email unlock shown (anonymous)",
  radar_email_unlocked: "Radar matches unlocked with an email",
  radar_share_clicked: "Radar results shared",
  founding_offer_shown: "Founding-member offer shown",
  founding_offer_clicked: "Founding-member offer clicked",
  radar_alert_sent: "Radar match-alert sent",
  // Radar match-alert channel (owner 2026-09-06/07) — DISPLAY labels only; the
  // admin radar-leads funnel reads these two as stage events (mirrors how the
  // autopsy funnel reads AUTOPSY_EVENTS).
  email_confirmed: "Radar match-alert confirmed",
  opportunity_clicked: "Radar match-alert click",
  signup_view: "Signup viewed",
  signup_view_with_score: "Signup viewed (with score)",
  signup_start: "Signup started",
  signup_submit: "Signup submitted",
  signup_success: "Signup completed",
  signup_error: "Signup error",
  signup_google_click: "Signup: Continue with Google tapped",
  plan_checkout_started: "Plan buy button clicked",
  plan_checkout_redirected: "Sent to Stripe checkout",
  plan_checkout_signin_required: "Buy click sent to signup (not signed in)",
  plan_checkout_failed: "Checkout failed to start",
  plan_checkout_email_asked: "$12 checkout: asked for email",
  plan_checkout_email_given: "$12 checkout: email given",
  plan_checkout_email_closed: "$12 checkout: closed the email step",
  signup_cta_click: "Signup CTA clicked",
  save_success: "Bid saved",
  save_click: "Save clicked",
  save_limit_wall: "Save limit reached",
  save_signup_wall: "Save signup wall shown",
  score_cta_click: "Match-score CTA clicked",
  score_submit: "Match-score submitted",
  score_result: "Match-score result shown",
  rfp_brief_result: "AI Brief generated",
  rfp_brief_locked: "AI Brief locked (limit)",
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
  // Award Autopsy acquisition funnel (owner 2026-09-05) — stage labels.
  autopsy_landing: "Why-did-you-lose entry opened",
  autopsy_contract_entered: "Lost solicitation entered",
  autopsy_award_found: "Real award found",
  autopsy_generated: "Autopsy preview generated",
  autopsy_signup_wall: "Autopsy signup wall shown",
  autopsy_report_viewed: "Complete autopsy viewed",
  autopsy_radar_cta: "Radar cross-sell clicked",
  // Homepage Award Autopsy section (stage-0 entry + CTA click, 2026-09-05).
  // Display-only: NOT in AUTOPSY_EVENTS, so the admin autopsy-funnel stage
  // counts ignore it and the 9 owner-exact stages stay byte-identical.
  autopsy_home_cta: "Homepage autopsy section engaged",
  // Bid Scout assisted-service path (owner 2026-09-11, Phase B) — FOUR
  // standalone event names. Display labels only: NOT in QUALIFYING_EVENTS,
  // ACTIVATION_EVENTS, RADAR funnel sets, unified-funnel sets, or any stage
  // definition. A Bid Scout purchase never synthesizes radar_completed /
  // signup_completed / activated / paid. bid_scout_purchased is written
  // SERVER-SIDE ONLY by the webhook (never by the client).
  bid_scout_viewed: "Bid Scout page viewed",
  // Phase B.1: first focus/input into the intake form's company/capabilities
  // fields — ref-guarded client-side (once per page mount, never per
  // keystroke); 1s intake dedupe as the backstop.
  bid_scout_form_started: "Bid Scout intake form started",
  bid_scout_checkout_started: "Bid Scout checkout started",
  bid_scout_purchased: "Bid Scout purchased",
  // Subcontracting preview (owner decision 5, 2026-09-25) — FIVE display-only
  // names, registered here so the admin journey boards can label them. Same
  // isolation contract as the grants_* / bid_scout_* families: none of them is a
  // member of ANY funnel-stage set, so viewing a subcontracting notice can never
  // synthesize a radar/signup/activation/paid stage (asserted in
  // src/lib/subcontracts/subcontracts-analytics.test.ts).
  // `subcontracts_checkout_started` is registered but INERT: there is no
  // subcontracting checkout surface, so nothing fires it (see
  // src/lib/subcontracts/subcontracts-analytics.ts).
  // Contracts Ending Soon (owner 2026-10-13): standalone display labels, in no
  // funnel-stage set.
  recompetes_home_click: "Homepage Contracts Ending Soon clicked",
  recompetes_signup_click: "Contracts Ending Soon: create-account clicked",
  recompetes_upgrade_click: "Contracts Ending Soon: upgrade clicked",
  launchpad_home_click: "Homepage Contrax Launchpad clicked",
  launchpad_statement_emailed: "Launchpad: capability statement emailed",
  money_counter_state: "Homepage money counter: state picked",
  money_counter_click: "Homepage money counter: button clicked",
  win_calculator_pick: "What could you win?: trade and state picked",
  win_calculator_click: "What could you win?: button clicked",
  trial_recap_shown: "Dashboard: trial-ended recap shown",
  trial_recap_upgrade_click: "Dashboard: trial-ended recap upgrade clicked",
  subcontracts_page_viewed: "Subcontracts page viewed",
  subcontracts_notice_viewed: "Subcontracting notice viewed",
  subcontract_source_open: "Subcontracting notice source opened",
  subcontract_contact_click: "Subcontracting prime contact clicked",
  subcontracts_checkout_started: "Subcontracts checkout started (inert — no checkout exists)",
  // PLAN-GATE ATTEMPT EVENTS (owner gating map, 2026-09-26) — FIVE standalone
  // display labels, one per gated paid action. Each is fired at the moment its
  // upgrade prompt is shown, i.e. ONLY on an ATTEMPT of the gated action (rule
  // 8: never on page view), always with the label "gated". Same isolation
  // contract as the grants_* / bid_scout_* / subcontracts_* families: NOT a
  // member of ACTIVATION_EVENTS, the signup sets, RADAR_COMPLETE_EVENT, or any
  // other funnel-stage set — a gated attempt can never synthesize a
  // signup/activation/paid stage (asserted in src/lib/plan-gates.test.ts).
  ai_brief_attempted: "AI Brief attempt gated (Radar Pro)",
  score_attempted: "Bid-score attempt gated (Radar Pro)",
  incumbent_attempted: "Incumbent reveal attempt gated (Radar Pro)",
  draft_attempted: "Proposal draft attempt gated (Bid Scout)",
  export_attempted: "Pipeline export attempt gated (Bid Scout)",
};

function getClientIp(request: Request): string | null {
  // Vercel/proxy deployments put the real client IP in x-forwarded-for;
  // cf-connecting-ip / x-real-ip cover Cloudflare and nginx proxies.
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const ip =
    request.headers.get("cf-connecting-ip") ?? request.headers.get("x-real-ip");
  return ip ? ip.slice(0, 64) : null;
}

/**
 * Returns true when the user-agent looks like a bot/crawler/spider/scraper.
 * Case-insensitive substring match against a curated denylist — intentionally
 * conservative (false negatives cost a row; false positives cost a real event).
 * Shared by both intake kinds (previously copied in event.ts + page-view.ts).
 */
export function isBot(userAgent: string | null): boolean {
  if (!userAgent) return false; // empty UA could be curl/wget — still signal, so keep
  const ua = userAgent.toLowerCase();
  const botPatterns = [
    "bot", "crawler", "spider", "scraper", "headless",
    "chrome-lighthouse", "lighthouse",
    // Page-speed test agents stamp "PTST/<build>" (owner 2026-11-10: a
    // "Council Bluffs, IA" Moto G (4) on "Chrome 157" in the visitor trail).
    "ptst/",
    "ahrefs", "semrush", "mozdot", "rogerbot", "mj12bot", "dotbot",
    "baiduspider", "yandex", "sogou", "exabot", "facebot",
    "python-requests", "python-urllib", "go-http-client", "node-fetch",
    "axios", "okhttp", "wget", "curl",
    "petalbot", "barkrowler", "blexbot", "grapeshot",
    "twitterbot", "slack", "discord", "whatsapp",
    "ia_archiver", "checks.panopta", "uptime",
    "google-ping", "google-read-aloud",
    // GoogleOther — Google's non-SEO crawler (per Google guidance, must not be
    // used for SEO analytics). UA example: "...(compatible; GoogleOther)".
    "googleother",
  ];
  return botPatterns.some((pattern) => ua.includes(pattern));
}

/** DDL guard for the detailed funnel_events history (unchanged from event.ts). */
export async function ensureFunnelEventsTable(): Promise<void> {
  await sql()`CREATE TABLE IF NOT EXISTS funnel_events (
    id SERIAL PRIMARY KEY,
    event_name TEXT NOT NULL,
    label TEXT,
    path TEXT,
    user_agent TEXT,
    ip TEXT,
    referrer TEXT,
    source TEXT,
    medium TEXT,
    campaign TEXT,
    click_id TEXT,
    visitor_id TEXT,
    visit_id TEXT,
    user_id TEXT,
    user_email TEXT,
    city TEXT,
    region TEXT,
    device_type TEXT,
    browser_label TEXT,
    dedupe_key TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
  )`;
  await sql()`ALTER TABLE funnel_events ADD COLUMN IF NOT EXISTS source TEXT`;
  await sql()`ALTER TABLE funnel_events ADD COLUMN IF NOT EXISTS medium TEXT`;
  await sql()`ALTER TABLE funnel_events ADD COLUMN IF NOT EXISTS campaign TEXT`;
  await sql()`ALTER TABLE funnel_events ADD COLUMN IF NOT EXISTS click_id TEXT`;
  await sql()`ALTER TABLE funnel_events ADD COLUMN IF NOT EXISTS visitor_id TEXT`;
  await sql()`ALTER TABLE funnel_events ADD COLUMN IF NOT EXISTS visit_id TEXT`;
  await sql()`ALTER TABLE funnel_events ADD COLUMN IF NOT EXISTS user_id TEXT`;
  await sql()`ALTER TABLE funnel_events ADD COLUMN IF NOT EXISTS user_email TEXT`;
  await sql()`ALTER TABLE funnel_events ADD COLUMN IF NOT EXISTS city TEXT`;
  await sql()`ALTER TABLE funnel_events ADD COLUMN IF NOT EXISTS region TEXT`;
  await sql()`ALTER TABLE funnel_events ADD COLUMN IF NOT EXISTS device_type TEXT`;
  await sql()`ALTER TABLE funnel_events ADD COLUMN IF NOT EXISTS browser_label TEXT`;
  // Owner 09-12 (PR #374 extension): server-side idempotency for the signup
  // one-shot family. Additive + nullable — every other event keeps
  // dedupe_key NULL and a NULL never conflicts on a partial unique index, so
  // behavior is byte-identical for them. The one-time migration
  // (db/migrations/037) builds the SAME index CONCURRENTLY on prod; this
  // idempotent guard keeps fresh environments self-healing.
  await sql()`ALTER TABLE funnel_events ADD COLUMN IF NOT EXISTS dedupe_key TEXT`;
  // Owner REV 5 (09-12, PR #374): per-row dedupe outcome flag for the signup
  // one-shot family — 'applied' | 'fail_open_missing' | 'fail_open_forged' |
  // 'fail_open_expired'. NULL for every non-signup event (byte-identical).
  await sql()`ALTER TABLE funnel_events ADD COLUMN IF NOT EXISTS dedupe_status TEXT`;
  await sql()`CREATE UNIQUE INDEX IF NOT EXISTS idx_funnel_events_dedupe_key
    ON funnel_events (dedupe_key) WHERE dedupe_key IS NOT NULL`;
  await sql()`CREATE INDEX IF NOT EXISTS idx_funnel_events_created_at ON funnel_events (created_at)`;
  await sql()`CREATE INDEX IF NOT EXISTS idx_funnel_events_event_name ON funnel_events (event_name)`;
  await sql()`CREATE INDEX IF NOT EXISTS idx_funnel_events_source ON funnel_events (source)`;
  await sql()`CREATE INDEX IF NOT EXISTS idx_funnel_events_visitor_id ON funnel_events (visitor_id)`;
  // Identity backfill depends on fast visitor_id lookups — keep this index.
  await sql()`CREATE INDEX IF NOT EXISTS idx_funnel_events_vid ON funnel_events (visitor_id)`;
}

/** DDL guard for the detailed page_views history (unchanged from page-view.ts). */
/** "16509" → "AS16509"; anything that is not a plain number is dropped. PURE. */
export function networkNumber(header: string | null | undefined): string | null {
  const m = /^\s*(?:AS)?(\d{1,10})\s*$/i.exec(String(header ?? ""));
  return m ? `AS${m[1]}` : null;
}

export async function ensurePageViewsTable(): Promise<void> {
  await sql()`CREATE TABLE IF NOT EXISTS page_views (
    id SERIAL PRIMARY KEY,
    path TEXT NOT NULL,
    user_agent TEXT,
    ip TEXT,
    referrer TEXT,
    source TEXT,
    medium TEXT,
    campaign TEXT,
    click_id TEXT,
    visitor_id TEXT,
    visit_id TEXT,
    user_id TEXT,
    user_email TEXT,
    city TEXT,
    region TEXT,
    device_type TEXT,
    browser_label TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
  )`;
  await sql()`ALTER TABLE page_views ADD COLUMN IF NOT EXISTS source TEXT`;
  await sql()`ALTER TABLE page_views ADD COLUMN IF NOT EXISTS medium TEXT`;
  await sql()`ALTER TABLE page_views ADD COLUMN IF NOT EXISTS campaign TEXT`;
  await sql()`ALTER TABLE page_views ADD COLUMN IF NOT EXISTS click_id TEXT`;
  await sql()`ALTER TABLE page_views ADD COLUMN IF NOT EXISTS visitor_id TEXT`;
  await sql()`ALTER TABLE page_views ADD COLUMN IF NOT EXISTS visit_id TEXT`;
  await sql()`ALTER TABLE page_views ADD COLUMN IF NOT EXISTS user_id TEXT`;
  await sql()`ALTER TABLE page_views ADD COLUMN IF NOT EXISTS user_email TEXT`;
  await sql()`ALTER TABLE page_views ADD COLUMN IF NOT EXISTS city TEXT`;
  await sql()`ALTER TABLE page_views ADD COLUMN IF NOT EXISTS region TEXT`;
  await sql()`ALTER TABLE page_views ADD COLUMN IF NOT EXISTS device_type TEXT`;
  await sql()`ALTER TABLE page_views ADD COLUMN IF NOT EXISTS browser_label TEXT`;
  await sql()`ALTER TABLE page_views ADD COLUMN IF NOT EXISTS lat REAL`;
  await sql()`ALTER TABLE page_views ADD COLUMN IF NOT EXISTS lon REAL`;
  // Owner 2026-12-16 ("lets track them"): the network number behind the address (Vercel's own header),
  // so a crawler that changes address every visit can still be traced to whoever rents the machines.
  await sql()`ALTER TABLE page_views ADD COLUMN IF NOT EXISTS asn TEXT`;
  await sql()`CREATE INDEX IF NOT EXISTS idx_page_views_created_at ON page_views (created_at)`;
  await sql()`CREATE INDEX IF NOT EXISTS idx_page_views_source ON page_views (source)`;
}

/**
 * DDL guard for the per-visitor SUMMARY cache table. Idempotent — safe to call
 * on every intake. Mirrors the .sql migration (db/migrations/021_visitors.sql).
 */
export async function ensureVisitorsTable(): Promise<void> {
  await sql()`CREATE TABLE IF NOT EXISTS visitors (
    visitor_id TEXT PRIMARY KEY,
    first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    first_path TEXT,
    last_path TEXT,
    first_ip TEXT,
    last_ip TEXT,
    city TEXT,
    region TEXT,
    device_type TEXT,
    browser_label TEXT,
    source TEXT,
    radar BOOLEAN NOT NULL DEFAULT FALSE,
    signup TEXT NOT NULL DEFAULT 'Not started',
    activated BOOLEAN NOT NULL DEFAULT FALSE,
    steps INTEGER NOT NULL DEFAULT 0,
    sessions INTEGER NOT NULL DEFAULT 0,
    last_visit_id TEXT,
    last_action TEXT,
    last_action_at TIMESTAMPTZ,
    converted_user_id TEXT,
    converted_at TIMESTAMPTZ,
    saw_pricing BOOLEAN NOT NULL DEFAULT FALSE,
    saw_brief BOOLEAN NOT NULL DEFAULT FALSE
  )`;
  await sql()`ALTER TABLE visitors ADD COLUMN IF NOT EXISTS saw_pricing BOOLEAN NOT NULL DEFAULT FALSE`;
  await sql()`ALTER TABLE visitors ADD COLUMN IF NOT EXISTS saw_brief BOOLEAN NOT NULL DEFAULT FALSE`;
  await sql()`ALTER TABLE visitors ADD COLUMN IF NOT EXISTS country TEXT`;
  await sql()`CREATE INDEX IF NOT EXISTS idx_visitors_last_seen_at ON visitors (last_seen_at)`;
}

/** @test.contrax / admin-email write-time exclusion for the summary row. */
function isTestOrAdminEmail(userEmail: string | null): boolean {
  if (!userEmail) return false;
  const lower = userEmail.trim().toLowerCase();
  if (lower.endsWith("@test.contrax")) return true;
  return ADMIN_EMAILS.has(lower);
}

interface VisitorUpsertInput {
  visitorId: string;
  path: string | null;
  ip: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
  deviceType: string | null;
  browserLabel: string | null;
  source: string | null;
  eventName: string | null; // null for page views
  visitId: string | null;
  lastAction: string | null;
}

/**
 * Upsert the per-visitor summary row AFTER a detail row was successfully
 * written. The radar/signup/activated/steps/sessions semantics mirror exactly
 * what /admin/journeys derives live from the event set, so the admin display
 * can't drift:
 *
 *   - radar     = ever saw radar_scan_complete
 *   - activated = ever saw one of ACTIVATION_EVENTS
 *   - signup    = Success > Abandoned (started w/o success) > Viewed > Not started,
 *                 with a priority merge so order-of-events can't produce a value
 *                 the live derivation would not
 *   - steps     = count of detail rows actually written (timeline step count)
 *   - sessions  = distinct visit_ids (tracked cheaply via last_visit_id — real
 *                 sessions never reuse an id, so comparing to the last seen id
 *                 is equivalent to a distinct count in practice)
 *   - first_*   = kept on first sight (COALESCE), last_* = latest
 */
async function upsertVisitor(v: VisitorUpsertInput): Promise<void> {
  const {
    visitorId, path, ip, city, region, country, deviceType, browserLabel, source,
    eventName, visitId, lastAction,
  } = v;

  // Contribution of THIS event to the summary flags.
  const radarContrib = eventName === RADAR_COMPLETE_EVENT;
  const activatedContrib = eventName ? ACTIVATION_EVENTS.includes(eventName) : false;
  // Path-derived behavioral-intent badges (kept on the summary cache so the
  // /admin/journeys fast read-path can render badges without touching the
  // detail tables). Mirrors the live computeBadges() path checks exactly.
  // Only real page paths become first/last path. The signup exit and abandon
  // beacons carry JSON in `path` (owner 2026-10-15: a Houston visitor's
  // "Last path" read {"from":"home"}).
  const pagePath = path && path.startsWith("/") ? path : null;
  const sawPricingContrib = !!path && path.includes("/pricing");
  const sawBriefContrib = !!path && path.includes("/example-brief");
  let signupContrib: string | null = null;
  if (eventName === "signup_success") signupContrib = "Success";
  // signup_abandon (PR #292 semantics: Success > Abandoned > Viewed > Not
  // started) also maps to Abandoned alongside started-but-no-success.
  else if (eventName && (SIGNUP_STARTED_EVENTS.includes(eventName) || eventName === "signup_abandon"))
    signupContrib = "Abandoned";
  else if (eventName && SIGNUP_VIEWED_EVENTS.includes(eventName)) signupContrib = "Viewed";

  await sql()`INSERT INTO visitors (
      visitor_id, first_seen_at, last_seen_at, first_path, last_path,
      first_ip, last_ip, city, region, device_type, browser_label, source,
      radar, signup, activated, steps, sessions, last_visit_id, last_action, last_action_at,
      saw_pricing, saw_brief, country
    ) VALUES (
      ${visitorId}, NOW(), NOW(), ${pagePath}, ${pagePath},
      ${ip}, ${ip}, ${city}, ${region}, ${deviceType}, ${browserLabel}, ${source},
      ${radarContrib}, ${signupContrib ?? "Not started"}, ${activatedContrib}, 1,
      ${visitId ? 1 : 0}, ${visitId}, ${lastAction}, NOW(),
      ${sawPricingContrib}, ${sawBriefContrib}, ${country}
    )
    ON CONFLICT (visitor_id) DO UPDATE SET
      last_seen_at = NOW(),
      last_path = COALESCE(EXCLUDED.last_path, visitors.last_path),
      last_ip = COALESCE(EXCLUDED.last_ip, visitors.last_ip),
      first_ip = COALESCE(visitors.first_ip, EXCLUDED.first_ip),
      first_path = COALESCE(visitors.first_path, EXCLUDED.first_path),
      city = COALESCE(EXCLUDED.city, visitors.city),
      region = COALESCE(EXCLUDED.region, visitors.region),
      country = COALESCE(EXCLUDED.country, visitors.country),
      device_type = COALESCE(EXCLUDED.device_type, visitors.device_type),
      browser_label = COALESCE(EXCLUDED.browser_label, visitors.browser_label),
      radar = (visitors.radar OR EXCLUDED.radar),
      activated = (visitors.activated OR EXCLUDED.activated),
      signup = CASE
        WHEN EXCLUDED.signup = 'Success' OR visitors.signup = 'Success' THEN 'Success'
        WHEN EXCLUDED.signup = 'Abandoned' OR visitors.signup = 'Abandoned' THEN 'Abandoned'
        WHEN EXCLUDED.signup = 'Viewed' OR visitors.signup = 'Viewed' THEN 'Viewed'
        ELSE 'Not started'
      END,
      steps = visitors.steps + 1,
      sessions = CASE
        WHEN EXCLUDED.last_visit_id IS NULL THEN visitors.sessions
        WHEN visitors.last_visit_id IS NULL THEN visitors.sessions + 1
        WHEN visitors.last_visit_id = EXCLUDED.last_visit_id THEN visitors.sessions
        ELSE visitors.sessions + 1
      END,
      last_visit_id = COALESCE(EXCLUDED.last_visit_id, visitors.last_visit_id),
      last_action = EXCLUDED.last_action,
      last_action_at = EXCLUDED.last_action_at,
      saw_pricing = (visitors.saw_pricing OR EXCLUDED.saw_pricing),
      saw_brief = (visitors.saw_brief OR EXCLUDED.saw_brief)`;
}

/**
 * Shared intake handler — the single place every beacon (old + new) eventually
 * lands. `kindOverride` pins the kind (used by the legacy forwarders); when it
 * is undefined the kind is read from the body's `kind`/`type` field.
 */
let botIdWarningLogged = false;

export async function handleIntake(request: Request, kindOverride?: IntakeKind, skipBotId = false, botState: { verifiedHuman: boolean } = { verifiedHuman: false }): Promise<Response> {
  // Declared outside the try so failure logs can include context even when
  // parsing or the DB write itself throws.
  let kind: IntakeKind = kindOverride ?? "event";
  let event = "";
  let label: string | null = null;
  let path: string | null = null;
  let referrer: string | null = null;
  let visitorId: string | null = null;
  let visitId: string | null = null;
  let userId: string | null = null;
  let userEmail: string | null = null;
  // REV 5: raw attempt token from the request body (hoisted — set inside the
  // parse try below where `body` is in scope; stays null on JSON failure).
  let attemptTokenRaw: string | null = null;
  try {
    if (hasQaCookie(request.headers.get("cookie"))) return Response.json({ ok: true, qa: true });

    // Skip known bots/crawlers — don't pollute funnel event / page counts.
    const userAgent = (request.headers.get("user-agent") ?? "").slice(0, 512) || null;
    if (isBot(userAgent)) {
      return Response.json({ ok: true, bot: true });
    }

    // Vercel BotID checks browser challenges on tracking beacons. A failed or
    // unavailable check remains unclassified: never silently drop a real visit.
    if (!skipBotId && process.env.VERCEL === "1") {
      try {
        const { checkBotId } = await import("botid/server");
        const result = await checkBotId({
          advancedOptions: { headers: Object.fromEntries(request.headers), checkLevel: "basic" },
        });
        botState.verifiedHuman = result.isBot === false;
        if (result.isBot) {
          return Response.json({ ok: true, bot: true });
        }
      } catch (error) {
        if (!botIdWarningLogged) {
          botIdWarningLogged = true;
          console.error("[track-visitor] BotID unavailable; tracking remains unclassified:", error);
        }
      }
    }

    // Parse the body defensively — a malformed payload must not 500.
    try {
      const body = (await request.json()) as {
        kind?: unknown;
        type?: unknown;
        event?: unknown;
        label?: unknown;
        path?: unknown;
        referrer?: unknown;
        visitor_id?: unknown;
        visit_id?: unknown;
        user_id?: unknown;
        user_email?: unknown;
        attempt_token?: unknown;
      };
      if (!kindOverride) {
        const k = typeof body.kind === "string" ? body.kind : typeof body.type === "string" ? body.type : "";
        if (k === "event" || k === "page") kind = k;
      }
      if (typeof body.event === "string" && body.event.trim().length > 0) {
        event = body.event.trim().slice(0, 64);
      }
      if (typeof body.label === "string" && body.label.length > 0) {
        label = body.label.slice(0, 128);
      }
      if (typeof body.path === "string" && body.path.length > 0) {
        path = body.path.slice(0, 2048);
      }
      if (typeof body.referrer === "string" && body.referrer.length > 0) {
        referrer = body.referrer.slice(0, 2048);
      }
      // Persistent visitor + session ids are OPTIONAL: a missing/malformed
      // value must never fail the insert. Sanitize to 64 chars.
      if (typeof body.visitor_id === "string" && body.visitor_id.trim().length > 0) {
        visitorId = body.visitor_id.trim().slice(0, 64);
      }
      if (typeof body.visit_id === "string" && body.visit_id.trim().length > 0) {
        visitId = body.visit_id.trim().slice(0, 64);
      }
      // Logged-in identity is OPTIONAL: anonymous visitors send nothing, and a
      // missing/malformed value must never fail the insert.
      if (typeof body.user_id === "string" && body.user_id.trim().length > 0) {
        userId = body.user_id.trim().slice(0, 64);
      }
      if (typeof body.user_email === "string" && body.user_email.trim().length > 0) {
        userEmail = body.user_email.trim().slice(0, 254);
      }
      // NOTE (owner REV 5): the one-shot family's attempt basis is the
      // SERVER-ISSUED signed attempt token that the CLIENT attaches to the
      // request body (field `attempt_token`; stored tab-scoped in
      // sessionStorage — NEVER a cookie). It is read from the body here.
      attemptTokenRaw = extractAttemptTokenFromBody(body as Record<string, unknown>);
    } catch {
      // No/invalid JSON — nothing to record (events skip, pages record "/").
    }

    // REV 5 transport: the raw attempt token rides the request BODY (the
    // /api/event + /api/track-visitor beacon bodies and the /api/signup POST
    // all carry `attempt_token`). Absent/empty → null (fail_open_missing).

    // Events REQUIRE a usable event name; pages default to "/".
    if (kind === "event" && !event) {
      return Response.json({ ok: true, skipped: true });
    }
    const pagePath = kind === "page" ? (path ?? "/") : (path ?? null);

    const ip = getClientIp(request);

    // Referrer signal — matches the previous per-endpoint behavior exactly:
    // page views prefer the BODY referrer (document.referrer) and fall back to
    // the Referer header (whose own value is the current page); funnel events
    // use the Referer header directly (they don't send a body referrer).
    const headerReferrer = (request.headers.get("referer") ?? "").slice(0, 2048) || null;
    const storedReferrer = kind === "page" ? (referrer ?? headerReferrer) : headerReferrer;

    // Geo + device context on the beacon (city/region/device/browser only —
    // never a raw IP or full UA). Fail-open: absent/invalid headers → nulls.
    const ctx = parseClientContext(request);

    // First-touch acquisition attribution, resolved in precedence order:
    // cookie (contrax_attr) → request query params → referer.
    const attr: Attribution = resolveAttribution({
      cookie: request.headers.get("cookie"),
      search: new URL(request.url).search,
      referer: storedReferrer,
    });

    const lastAction =
      kind === "event"
        ? (EVENT_LABELS[event] ?? event.replace(/_/g, " ").replace(/\b\w/g, (c: string) => c.toUpperCase()))
        : (pagePath ?? null);

    // Server-side idempotency (owner REV 5, 09-12): derived ONLY for the
    // signup one-shot family. The server runs FOUR checks on the request's
    // attempt token (classifySignupAttemptToken inside resolveOneShotDedupe):
    // (1) signature HMAC-SHA256 with RADAR_HANDOFF_SECRET → forged; (2) expiry
    // exp > now → expired; (3) event scope — any non-SIGNUP_ONE_SHOT_EVENTS
    // event carrying a token is IGNORED below (dedupe_status stays NULL);
    // (4) visitor/session BINDING — the token's signed visitorId/visitId must
    // equal the request's resolved visitor/visit (body visitor_id/visit_id →
    // mismatch → forged). Missing token → fail_open_missing. Every fail-open
    // path still RECORDS the event with dedupe_key NULL and the
    // funnel_events.dedupe_status flag set; non-signup events keep both NULL
    // (the partial unique index only covers non-null keys — byte-identical
    // behavior). The 64 ms double-fire of the SAME tab session (same bound
    // token + event) therefore derives the SAME key and is suppressed
    // atomically by ON CONFLICT DO NOTHING below; a NEW token (new tab / new
    // attempt after completion) → fresh key → the new attempt always records.
    let dedupeKey: string | null = null;
    let dedupeStatus: string | null = null;
    if (kind === "event" && SIGNUP_ONE_SHOT_EVENTS.has(event)) {
      const outcome = await resolveOneShotDedupe({
        secret: resolveDedupeSecret(),
        rawToken: attemptTokenRaw,
        nowMs: Date.now(),
        visitorId,
        visitId,
        eventName: event,
      });
      dedupeKey = outcome.key;
      dedupeStatus = outcome.status;
    }

    if (kind === "event") {
      const insert = () =>
        sql()`INSERT INTO funnel_events (event_name, label, path, user_agent, ip, referrer, source, medium, campaign, click_id, visitor_id, visit_id, user_id, user_email, city, region, device_type, browser_label, dedupe_key, dedupe_status)
          VALUES (${event}, ${label}, ${pagePath}, ${userAgent}, ${ip}, ${storedReferrer}, ${attr.source}, ${attr.medium}, ${attr.campaign}, ${attr.click_id}, ${visitorId}, ${visitId}, ${userId}, ${userEmail}, ${ctx.city}, ${ctx.region}, ${ctx.device_type}, ${ctx.browser_label}, ${dedupeKey}, ${dedupeStatus})
          ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING`;

      try {
        await ensureFunnelEventsTable();
        // Dedupe identical events within ~1s (same event + visitor + path) at
        // write time. Time-windowed collapse, NOT a permanent constraint.
        if (visitorId) {
          const dup = await sql()`
            SELECT 1 FROM funnel_events
            WHERE event_name = ${event}
              AND visitor_id = ${visitorId}
              AND COALESCE(path, '') = ${pagePath ?? ""}
              AND created_at >= NOW() - INTERVAL '1 second'
            LIMIT 1`;
          if (dup.length > 0) {
            return Response.json({ ok: true, deduped: true });
          }
        }
        await insert();
      } catch {
        // First-ever creation can race with a concurrent request; recreate and
        // retry once before giving up.
        try {
          await ensureFunnelEventsTable();
          await insert();
        } catch (dbErr) {
          // DDL guard + INSERT failed after the retry — this row was NOT
          // recorded. Surface a 500 so the loss is detectable (curl / QA /
          // admin log), instead of the silent 200 that hid the 2026-08-13
          // missing-table incident. The client's fire-and-forget trackEvent()
          // ignores the response, so this can't break tracking.
          console.error("[track-visitor] funnel_events write failed after retry:", dbErr, { event, label });
          return Response.json({ ok: false }, { status: 500 });
        }
      }
    } else {
      const insert = () =>
        sql()`INSERT INTO page_views (path, user_agent, ip, referrer, source, medium, campaign, click_id, visitor_id, visit_id, user_id, user_email, city, region, device_type, browser_label, lat, lon, asn)
          VALUES (${pagePath}, ${userAgent}, ${ip}, ${storedReferrer}, ${attr.source}, ${attr.medium}, ${attr.campaign}, ${attr.click_id}, ${visitorId}, ${visitId}, ${userId}, ${userEmail}, ${ctx.city}, ${ctx.region}, ${ctx.device_type}, ${ctx.browser_label}, ${ctx.lat}, ${ctx.lon}, ${networkNumber(request.headers.get("x-vercel-ip-as-number"))})`;

      try {
        await ensurePageViewsTable();
        // Dedupe identical page views within ~1s (same path + visitor).
        if (visitorId) {
          const dup = await sql()`
            SELECT 1 FROM page_views
            WHERE path = ${pagePath}
              AND visitor_id = ${visitorId}
              AND created_at >= NOW() - INTERVAL '1 second'
            LIMIT 1`;
          if (dup.length > 0) {
            return Response.json({ ok: true, deduped: true });
          }
        }
        await insert();
      } catch {
        await ensurePageViewsTable();
        await insert();
      }
    }

    // ── Per-visitor summary cache (best-effort, must NEVER fail the request) ──
    // Exclusions apply at write too: no visitors row for bot (filtered above),
    // @test.contrax, or admin-email traffic. Deduped beacons return early above,
    // so a summary row is only upserted when a real detail row was written —
    // steps/sessions therefore mirror the board's timeline counts exactly.
    if (visitorId && !isTestOrAdminEmail(userEmail)) {
      try {
        await ensureVisitorsTable();
        await upsertVisitor({
          visitorId,
          path: pagePath,
          ip,
          city: ctx.city,
          region: ctx.region,
          country: ctx.country,
          deviceType: ctx.device_type,
          browserLabel: ctx.browser_label,
          source: attr.source,
          eventName: kind === "event" ? event : null,
          visitId,
          lastAction,
        });
      } catch (summaryErr) {
        // The summary row is an accelerator — a failure here must not surface
        // as an error or drop the already-written detail row.
        console.error("[track-visitor] visitors summary upsert failed (non-fatal):", summaryErr);
      }
    }

    // Scraper alarm (owner 2026-11-05): a burst of one-page bid visits from many
    // addresses pushes the owner once an hour and saves a snapshot. Never throws.
    if (kind === "page" && pagePath && pagePath.startsWith("/bid/")) {
      const { checkScraperBurst } = await import("~/lib/scraper-alarm.server");
      await checkScraperBurst();
    }
    // Slow tripwire (owner 2026-12-14): one-page visitors on any page across six hours. Alerts only.
    if (kind === "page") {
      const { checkSlowScrape } = await import("~/lib/scraper-alarm.server");
      await checkSlowScrape();
    }

    // Mission Control live alert (issue #788): one iPhone push per real visit.
    // Runs after the page view is stored and the bot/QA filters above; the
    // alert itself dedupes per (visitor_id, visit_id) and never throws.
    if (kind === "page" && visitorId && visitId && pagePath) {
      const { alertEligible } = await import("~/lib/live-push");
      if (alertEligible({ ip, path: pagePath, city: ctx.city, region: ctx.region, internal: isTestOrAdminEmail(userEmail), verifiedHuman: botState.verifiedHuman })) {
        const { alertNewVisit, alertHotLead } = await import("~/lib/live-push.server");
        await alertNewVisit({ visitorId, visitId, path: pagePath, city: ctx.city, region: ctx.region, device: ctx.device_type });
        // Owner 2026-10-27: a second push when the visit reaches a buy page.
        const { hotPushPage } = await import("~/lib/live-push");
        if (hotPushPage(pagePath)) {
          await alertHotLead({ visitorId, visitId, path: pagePath, city: ctx.city, region: ctx.region, device: ctx.device_type, source: attr.source });
        }
        // Owner 2026-11-15: a signed-in account back on a buy page without a plan.
        const { repeatUpgradePage } = await import("~/lib/live-push");
        if (userId && repeatUpgradePage(pagePath)) {
          const { alertRepeatUpgrade } = await import("~/lib/live-push.server");
          await alertRepeatUpgrade({ userId, visitId, city: ctx.city, region: ctx.region });
        }
      }
    }

    return Response.json({ ok: true });
  } catch (err) {
    // Unexpected failure — events keep the strict visible 500 (never crashes
    // the request; the client ignores it); page views swallow it, as before.
    console.error(`[track-visitor] tracking failed (kind=${kind}):`, err, { event, label, path });
    if (kind === "event") {
      return Response.json({ ok: false }, { status: 500 });
    }
    return Response.json({ ok: true, skipped: true });
  }
}

// ── Batched intake (owner 2026-10-02 — Vercel CPU) ──────────────────────────

/** Max items one batched beacon may carry (mirrors the client's MAX_BATCH). */
export const MAX_INTAKE_BATCH = 20;

/**
 * POST /api/track-visitor with `{ batch: [...] }` (src/lib/track-queue.ts):
 * one function invocation for up to MAX_INTAKE_BATCH payloads instead of one
 * each. Every item runs through the SAME handleIntake as a single beacon — a
 * per-item synthetic request carries the original headers (cookies, UA, geo,
 * IP) with the item's own page as Referer — so dedupe, attribution, summary
 * upserts and bot filtering are unchanged. The BotID check runs once, on the
 * first item; a bot verdict drops the whole batch. Items run in order so the
 * stored timestamps keep the visitor's sequence.
 */
export async function handleIntakeBatch(request: Request, items: unknown[]): Promise<Response> {
  const list = items.slice(0, MAX_INTAKE_BATCH).filter(
    (i): i is Record<string, unknown> => !!i && typeof i === "object" && !Array.isArray(i),
  );
  const botState = { verifiedHuman: false };
  let recorded = 0;
  for (let i = 0; i < list.length; i++) {
    const { href, ...item } = list[i];
    const headers = new Headers(request.headers);
    headers.delete("content-length");
    if (typeof href === "string" && /^https?:\/\//.test(href)) headers.set("referer", href.slice(0, 2048));
    const itemRequest = new Request(request.url, { method: "POST", headers, body: JSON.stringify(item) });
    const res = await handleIntake(itemRequest, undefined, i > 0, botState);
    if (i === 0) {
      const verdict = (await res.clone().json().catch(() => null)) as { bot?: boolean } | null;
      if (verdict?.bot) return Response.json({ ok: true, bot: true });
    }
    recorded++;
  }
  return Response.json({ ok: true, batch: recorded });
}
