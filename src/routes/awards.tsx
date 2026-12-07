import { createFileRoute } from "@tanstack/react-router";
import { agencyDisplay } from "~/lib/bid-job-summary";
import { createServerFn } from "@tanstack/react-start";
import { FederalAwardsSection } from "~/components/FederalAwardsSection";
import { getFederalAwards } from "~/lib/federal-awards";
import { useEffect, useState } from "react";
import { sql } from "~/db";
import { US_STATES } from "~/lib/states";
import { IncumbentCard } from "~/components/IncumbentCard";
import { WinnerPriceLine } from "~/components/WinnerPriceLine";
import { getFPDSIntel, type FPDSIntel } from "~/lib/fpds";
// WINNER-PRICE LINE (owner 2026-10-09): "last time this was bid — won by … for
// …". Entitlement is the Starter-and-up paid rule (hasPaidBidAccess, resolved in
// the loader below) — NOT the Radar Pro gate IncumbentCard keeps.
import type { WinnerPriceAward } from "~/lib/winner-price";
import { SaveToPipeline } from "~/components/SaveToPipeline";
import { getCurrentUser } from "~/lib/auth";
import { getSavedBidIds } from "~/lib/saved-matches";
import { trackEvent } from "~/lib/track";
import { LOW_CONTENT_SQL } from "~/lib/low-content";
// D15/Q8 AWARD-EXCLUSION SWEEP (owner-approved 2026-09-23): no award row may
// reach an opportunity surface — see AWARD_EXCLUSION_SQL in ~/lib/source-class.
import { AWARD_EXCLUSION_SQL } from "~/lib/source-class";
import { checkTrial, hasProfessionalAccess, type TrialStatus } from "~/lib/trial";
import { checkTrialCap, consumeTrial } from "~/lib/trial-usage";
// PLAN GATE (owner gating map, 2026-09-26): incumbent intelligence is a Radar
// Pro ($79/mo) feature, so the per-trial cap prompt is an ATTEMPT-only prompt
// (owner rule 8) — it opens when the user CLICKS to reveal while the cap is
// exhausted, never merely because the detail panel expanded.
import { ATTEMPT_EVENT_FOR_ACTION, GATE_ATTEMPT_LABEL, gatePrompt } from "~/lib/plan-gates";
import { PremiumUpgradeModal } from "~/components/PremiumUpgradeModal";
// Raw close-date render gate (owner ruling 2026-10-08): a zone-unverified
// source's stored instant is the published Eastern wall-clock read as UTC, so
// its date must be rendered in UTC or a US browser shows the day before.
import { publishedDateOnlyFor } from "~/lib/deadline-label";

// Milestone Grant — logged-out visitors accumulate a cross-tab counter of
// teased incumbent-intel card views (localStorage); when the counter reaches
// this threshold the CURRENT card offers a one-per-device email-for-data
// exchange instead of the signup CTA. See loadIntel below.
const MILESTONE_THRESHOLD = 3;

// ── Types ──────────────────────────────────────────────────────────────────────
interface Award {
  id: number; title: string; agency: string; solicitation_number: string | null;
  winning_company: string; award_amount: string; award_date: string;
  incumbent: string | null; category: string | null; location: string | null;
  naics_code: string | null; description: string | null; source_url: string | null;
}
interface SimilarBid {
  id: number; title: string; agency: string; due_date: string;
  estimated_value: string; category: string;
  /** Raw `bids.source` — read ONLY by the raw-date render gate
   *  (`publishedDateOnlyFor`). NULL/unknown ⇒ existing render, unchanged. */
  source: string | null;
}

// ── Server Functions ───────────────────────────────────────────────────────────

// Convert a Postgres date/timestamptz (returned by the neon driver as a JS
// Date) or an ISO/date string to a plain "YYYY-MM-DD". NEVER rely on
// String(dateValue).slice(0, 10): String() on a Date yields a non-ISO weekday
// form ("Tue Aug 19 2026 ..."), and feeding that fragment into new Date()
// parses to a fixed year 2001 (a V8 quirk). That is how the fixed "Aug 19,
// 2001" got onto every award card regardless of the real date.
export function toISODate(value: unknown): string {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

const HEALTHCARE_KEYWORDS = [
  "health", "medical", "nurse", "nursing", "physician", "clinician", "clinical",
  "hospital", "tricare", "medicare", "medicaid", "pharma", "pharmacy", "dental",
  "behavioral", "mental health", "substance abuse", "telehealth",
  "telemedicine", "emr", "ehr", "hipaa",
];

// SAM.gov locations are normalized as "City, ST" (and some records contain just
// the state code). Match the extracted state code against every US state + DC.
const STATE_LOCATION_REGEX = new RegExp(
  `(?:^|,\\s*)(${US_STATES.join("|")})(?:$|\\s|,)`,
  "i",
);

const getAwardsData = createServerFn({ method: "GET" })
  .validator((d: unknown) => d as { search?: string })
  .handler(async ({ data }: { data: { search?: string } }): Promise<{ awards: Award[] }> => {
  // The sync job stores procurement opportunities in `bids`.  Do not use the
  // legacy `awarded_contracts` table here: it is unrelated to synced data and
  // is not present in every production database.
  // naics_code is migration-created (007/012) and present in src/db/schema.sql —
  // the old per-render `ALTER TABLE bids ADD COLUMN IF NOT EXISTS naics_code`
  // DDL (a DB write on every awards render) is removed.
  const search = data.search?.trim() ?? "";
  // Keep the URL-driven filter in the server query so SSR never serializes
  // unrelated opportunities into the initial HTML payload.
  const rows = search.toLowerCase() === "healthcare"
    ? await sql()`
        SELECT id, title, agency, description, location, category, due_date,
               estimated_value, source_url, created_at, naics_code
        FROM bids
        WHERE (
          title ILIKE '%health%' OR description ILIKE '%health%' OR
          title ILIKE '%medical%' OR description ILIKE '%medical%' OR
          title ILIKE '%nurse%' OR description ILIKE '%nurse%' OR
          title ILIKE '%nursing%' OR description ILIKE '%nursing%' OR
          title ILIKE '%physician%' OR description ILIKE '%physician%' OR
          title ILIKE '%clinician%' OR description ILIKE '%clinician%' OR
          title ILIKE '%clinical%' OR description ILIKE '%clinical%' OR
          title ILIKE '%hospital%' OR description ILIKE '%hospital%' OR
          title ILIKE '%tricare%' OR description ILIKE '%tricare%' OR
          title ILIKE '%medicare%' OR description ILIKE '%medicare%' OR
          title ILIKE '%medicaid%' OR description ILIKE '%medicaid%' OR
          title ILIKE '%pharma%' OR description ILIKE '%pharma%' OR
          title ILIKE '%pharmacy%' OR description ILIKE '%pharmacy%' OR
          title ILIKE '%dental%' OR description ILIKE '%dental%' OR
          title ILIKE '%behavioral%' OR description ILIKE '%behavioral%' OR
          title ILIKE '%mental health%' OR description ILIKE '%mental health%' OR
          title ILIKE '%substance abuse%' OR description ILIKE '%substance abuse%' OR

          title ILIKE '%telehealth%' OR description ILIKE '%telehealth%' OR
          title ILIKE '%telemedicine%' OR description ILIKE '%telemedicine%' OR
          title ILIKE '%emr%' OR description ILIKE '%emr%' OR
          title ILIKE '%ehr%' OR description ILIKE '%ehr%' OR
          title ILIKE '%hipaa%' OR description ILIKE '%hipaa%'
        )
        AND due_date > NOW()
        AND ${sql().unsafe(LOW_CONTENT_SQL)}
        AND ${sql().unsafe(AWARD_EXCLUSION_SQL)}
        ORDER BY created_at DESC NULLS LAST, due_date ASC NULLS LAST
        LIMIT 100
      `
    : search
      ? await sql()`
          SELECT id, title, agency, description, location, category, due_date,
                 estimated_value, source_url, created_at, naics_code
          FROM bids
          WHERE (title ILIKE ${"%" + search + "%"} OR description ILIKE ${"%" + search + "%"})
            AND due_date > NOW()
            AND ${sql().unsafe(LOW_CONTENT_SQL)}
            AND ${sql().unsafe(AWARD_EXCLUSION_SQL)}
          ORDER BY created_at DESC NULLS LAST, due_date ASC NULLS LAST
          LIMIT 100
        `
      : await sql()`
          SELECT id, title, agency, description, location, category, due_date,
                 estimated_value, source_url, created_at, naics_code
          FROM bids
          WHERE ${sql().unsafe(LOW_CONTENT_SQL)} AND due_date > NOW()
            AND ${sql().unsafe(AWARD_EXCLUSION_SQL)}
          ORDER BY created_at DESC NULLS LAST, due_date ASC NULLS LAST
          LIMIT 100
        `;
  const awards: Award[] = (rows as any[]).map((r) => ({
    id: Number(r.id),
    title: r.title || "Untitled opportunity",
    agency: r.agency || "Unknown agency",
    solicitation_number: null,
    // Synced records are opportunities, not completed awards. Keep the shared
    // award card shape while making that distinction explicit to users.
    // Owner 2026-11-08: these are open bids, never shown as awards. Real awards are the
    // federal section above the list (FederalAwardsSection).
    winning_company: "Open bid",
    award_amount: r.estimated_value || "Value not posted",
    award_date: r.created_at || r.due_date ? (toISODate(r.created_at || r.due_date) || "") : "",
    incumbent: null,
    category: r.category || null,
    location: r.location || null,
    naics_code: r.naics_code || null,
    description: r.description || null,
    source_url: r.source_url || null,
  }));

  return { awards };
});

/**
 * Similar open bids for ONE card, loaded when the card is opened (owner 2026-11-10: "do the awards
 * lazy load"). The page used to run this for all 100 listings before it could render (15-19 s).
 */
const getSimilarBids = createServerFn({ method: "GET" })
  .validator((d: unknown) => {
    const o = (d ?? {}) as { id?: unknown; category?: unknown; location?: unknown };
    return { id: Number(o.id) || 0, category: String(o.category ?? "").slice(0, 80), location: String(o.location ?? "").slice(0, 120) };
  })
  .handler(async ({ data }): Promise<SimilarBid[]> => {
    if (!data.category) return [];
    const cat = data.category;
    const parts = data.location ? data.location.split(",")[0].trim() : "";
    const bidRows = parts
      ? await sql()`SELECT id, title, agency, due_date, estimated_value, category, source FROM bids WHERE id <> ${data.id} AND ${sql().unsafe(LOW_CONTENT_SQL)} AND due_date > NOW() AND ${sql().unsafe(AWARD_EXCLUSION_SQL)} AND (category ILIKE ${"%" + cat + "%"} OR location ILIKE ${"%" + parts + "%"}) ORDER BY due_date ASC NULLS LAST LIMIT 5`
      : await sql()`SELECT id, title, agency, due_date, estimated_value, category, source FROM bids WHERE id <> ${data.id} AND ${sql().unsafe(LOW_CONTENT_SQL)} AND due_date > NOW() AND ${sql().unsafe(AWARD_EXCLUSION_SQL)} AND category ILIKE ${"%" + cat + "%"} ORDER BY due_date ASC NULLS LAST LIMIT 5`;
    return (bidRows as any[]).map((b) => ({
      id: Number(b.id), title: b.title, agency: b.agency,
      due_date: b.due_date ? (toISODate(b.due_date) || "Not specified") : "Not specified",
      estimated_value: b.estimated_value || "Not specified", category: b.category || "",
      source: b.source ? String(b.source) : null,
    }));
  });

/** What one card's lazy intel load returns. */
export interface IncumbentIntelResult {
  /** FPDS/USAspending incumbent intel (null = the source answered "no record"). */
  intel: FPDSIntel | null;
  /** A stored SAM.gov Award Notice for this bid, when one exists. */
  award: WinnerPriceAward | null;
}

const getIncumbentIntel = createServerFn({ method: "GET" })
  .validator((d: unknown) => {
    const v = (d as any) ?? {};
    const bidId = Math.trunc(Number(v.bidId));
    return {
      naicsCode: String(v.naicsCode ?? ""),
      agency: String(v.agency ?? ""),
      title: String(v.title ?? ""),
      bidId: Number.isFinite(bidId) && bidId > 0 ? bidId : 0,
    };
  })
  .handler(async ({ data }): Promise<IncumbentIntelResult> => {
  const intel = await getFPDSIntel(data.naicsCode, data.agency, data.title);
  // STORED AWARD (owner 2026-10-09): when the daily "did I win?" job has already
  // stored a SAM.gov Award Notice for this bid (bid_award_checks), that record is
  // the exact published winner + amount + date for this solicitation — so the
  // winner-price line prefers it over the incumbent heuristic. READ-ONLY: the
  // daily job (src/jobs/check-awards.ts) is untouched and keeps its own schedule.
  // Fail-soft: a missing table or any error leaves award null and the line falls
  // back to the FPDS intel, exactly as before this change.
  let award: WinnerPriceAward | null = null;
  if (data.bidId > 0) {
    try {
      const rows = (await sql()`
        SELECT awardee_name, amount, award_date FROM bid_award_checks WHERE bid_id = ${data.bidId} LIMIT 1
      `) as any[];
      const r = rows[0];
      const name = String(r?.awardee_name ?? "").trim();
      if (name) {
        const amount = Number(r.amount);
        award = {
          awardeeName: name,
          amount: Number.isFinite(amount) && amount > 0 ? amount : null,
          // Neon hands back a DATE as a JS Date; toISODate renders a real
          // YYYY-MM-DD (never "Thu Oct 15 …").
          awardDate: r.award_date ? toISODate(r.award_date) || null : null,
        };
      }
    } catch (e) {
      console.error("[awards] stored-award lookup failed (winner-price line uses FPDS intel):", (e as Error).message);
    }
  }
  return { intel, award };
});

// PER-TRIAL INCUMBENT CAP (owner): during an ACTIVE Professional trial the user
// may reveal incumbent intelligence on up to 3 opportunities (see
// src/lib/trial-usage.ts). These server fns let the client check the remaining
// looks and consume one on each successful reveal. Paid Professional/Agency
// users and admins are unaffected (no trial cap applies outside the trial).
const getTrialIncumbentStatus = createServerFn({ method: "GET" }).handler(async (): Promise<{ active: boolean; remaining: number }> => {
  const user = await getCurrentUser();
  if (!user) return { active: false, remaining: 3 };
  const cap = await checkTrialCap(user.id, "incumbent");
  return { active: cap.trialActive, remaining: cap.remaining };
});
const consumeTrialIncumbent = createServerFn({ method: "POST" }).handler(async (): Promise<void> => {
  const user = await getCurrentUser();
  if (!user) return;
  await consumeTrial(user.id, "incumbent");
});

// WINNER-PRICE ENTITLEMENT (owner 2026-10-09): the Starter-and-up paid rule,
// resolved ONCE on the server by the SAME helper the paid head start
// (src/lib/head-start.ts) and the calendar feed use — admins/demo, active
// full-access grants, Starter-or-above not expired, and active Bid Scout
// subscribers pass; everyone else gets the teaser. One rule, one copy (no plan
// names or prices are re-derived here). FAIL-CLOSED: a lookup error means "not
// paid" — a paying member briefly sees the teaser, never a free viewer seeing
// paid data.
//
// SCOPE MATTERS (build): this lookup lives in a createServerFn HANDLER body on
// purpose. `~/lib/head-start.server` is a *.server.* module and the
// import-protection plugin denies it in the client environment; the route
// LOADER body is client-bundled (router.tsx -> routeTree.gen.ts ->
// routes/awards.tsx), so importing it from the loader fails the build even as a
// dynamic `await import(...)`. Server-fn handler bodies are stripped from the
// client bundle, which is why the dynamic import is safe here — the same shape
// radar.tsx uses for its own head-start lookup.
const getPaidBidAccess = createServerFn({ method: "GET" }).handler(async (): Promise<boolean> => {
  try {
    const { getCurrentUser: loadUser } = await import("~/lib/auth");
    const { hasPaidBidAccess } = await import("~/lib/head-start.server");
    const user = await loadUser();
    return user ? await hasPaidBidAccess(user) : false;
  } catch (e) {
    console.error("[awards] paid-access lookup failed (treated as not paid):", (e as Error).message);
    return false;
  }
});

// ── Route ──────────────────────────────────────────────────────────────────────
export const Route = createFileRoute("/awards")({
  validateSearch: (search: Record<string, unknown>) => ({
    search: typeof search.search === "string" ? search.search : undefined,
    state: typeof search.state === "string" ? search.state : undefined,
  }),
  // The URL search drives both lists on the server (it used to be read from a
  // router context that never carried it, so ?search= was ignored server-side).
  loaderDeps: ({ search }) => ({ q: search.search ?? "", state: search.state ?? "" }),
  loader: async ({ deps }) => {
    // Resolve the current user + their saved bid ids so SSR renders the correct
    // logged-in/logged-out button state (and the saved state) in the HTML.
    const currentUser = await getCurrentUser();
    // The federal awards section loads alongside, not after (owner 2026-11-10: /awards was slow).
    const [data, savedBidIds, paidAccess, federal] = await Promise.all([
      getAwardsData({ data: { search: deps.q } }),
      currentUser
        ? getSavedBidIds({ data: { userId: currentUser.id } })
        : Promise.resolve([] as number[]),
      // WINNER-PRICE ENTITLEMENT (owner 2026-10-09): the Starter-and-up paid
      // rule, resolved ONCE on the server by `getPaidBidAccess` above (see the
      // scope note there: a *.server.* import may only be reached from a
      // server-fn handler, never from this client-bundled loader body).
      // FAIL-CLOSED: a lookup error means "not paid" — a paying member briefly
      // sees the teaser, never a free viewer seeing paid data.
      getPaidBidAccess(),
      getFederalAwards({ data: { q: deps.q, state: deps.state } }),
    ]);
    return { ...data, currentUser, savedBidIds, paidAccess, federal };
  },
  component: AwardsPage,
  head: () => ({
    meta: [
      { title: "Federal Contract Awards: Who Won and for How Much | Contrax" },
      {
        name: "description",
        content:
          "Who won federal contracts and for how much: median award value, typical price range, top agencies and top winners by trade and state, from USAspending.gov. Plus open bids with incumbent intel.",
      },
      { name: "robots", content: "index, follow" },
      // Open Graph
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://www.contrax.company/awards" },
      { property: "og:title", content: "Federal Contract Awards: Who Won and for How Much | Contrax" },
      {
        property: "og:description",
        content:
          "Who won federal contracts and for how much: median award value, typical price range, top agencies and top winners by trade and state, from USAspending.gov. Plus open bids with incumbent intel.",
      },
      { property: "og:image", content: "https://www.contrax.company/logo-square.png" },
      { property: "og:image:type", content: "image/png" },
      { property: "og:image:alt", content: "Federal Contract Awards: Who Won and for How Much | Contrax" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:site_name", content: "Contrax Government Bids" },
      // Twitter Card
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Federal Contract Awards: Who Won and for How Much | Contrax" },
      {
        name: "twitter:description",
        content:
          "Who won federal contracts and for how much: median award value, typical price range, top agencies and top winners by trade and state, from USAspending.gov. Plus open bids with incumbent intel.",
      },
      { name: "twitter:image", content: "https://www.contrax.company/logo-square.png" },
      { name: "twitter:image:alt", content: "Federal Contract Awards: Who Won and for How Much | Contrax" },
    ],
    links: [{ rel: "canonical", href: "https://www.contrax.company/awards" }],
  }),
});

// ── Helpers ────────────────────────────────────────────────────────────────────
function fmtDate(d: string | null | undefined) {
  if (!d) return "Not specified";
  const date = new Date(d);
  return Number.isNaN(date.getTime()) ? "Not specified" : date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

// ── Component ──────────────────────────────────────────────────────────────────
function AwardsPage() {
  const { awards, currentUser, savedBidIds, paidAccess, federal } = Route.useLoaderData();
  // Similar bids load when a card opens (owner 2026-11-10 lazy load). undefined = not asked yet.
  const [similarBids, setSimilarBids] = useState<Record<number, SimilarBid[] | "loading">>({});
  const routeSearch = Route.useSearch();
  const [search, setSearch] = useState("");
  const inputSearch = search || routeSearch.search || "";
  const [agencyFilter, setAgencyFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [stateFilter, setStateFilter] = useState("");

  const [expandedId, setExpandedId] = useState<number | null>(null);
  useEffect(() => {
    if (expandedId == null || similarBids[expandedId] !== undefined) return;
    const award = awards.find((a) => a.id === expandedId);
    if (!award) return;
    setSimilarBids((m) => ({ ...m, [award.id]: "loading" }));
    getSimilarBids({ data: { id: award.id, category: award.category ?? "", location: award.location ?? "" } })
      .then((rows) => setSimilarBids((m) => ({ ...m, [award.id]: rows })))
      .catch(() => setSimilarBids((m) => ({ ...m, [award.id]: [] })));
  }, [expandedId]);
  // One entry per expanded card: the lazy FPDS/USAspending intel plus any stored
  // SAM.gov Award Notice for that bid (see getIncumbentIntel). Undefined = not
  // loaded yet.
  const [intel, setIntel] = useState<Record<number, IncumbentIntelResult | undefined>>({});
  const [loadingIntel, setLoadingIntel] = useState<number | null>(null);
  // Logged-in user's trial status — drives whether a logged-in non-Professional
  // user sees the Incumbent Intelligence paywall (a logged-in free/Starter user
  // is gated exactly like a logged-out visitor now). Admins/demo/pro users pass.
  const [trial, setTrial] = useState<TrialStatus | null>(null);
  useEffect(() => { checkTrial().then(setTrial).catch(() => {}); }, []);
  // Per-trial incumbent looks remaining (only meaningful while trial.active).
  // null = still loading / not a trial user. When the trial cap (3) is
  // exhausted, a further reveal ATTEMPT is answered by the attempt-only Radar
  // Pro prompt (owner rule 8) and the panel shows a passive cap status.
  const [trialIncumbentLeft, setTrialIncumbentLeft] = useState<number | null>(null);
  const [trialIncumbentBlockedId, setTrialIncumbentBlockedId] = useState<number | null>(null);
  // ATTEMPT-ONLY trial-cap prompt (owner rule 8): opened by the blocked reveal
  // CLICK in loadIntel — a mere expansion of the detail panel never opens it.
  const [incumbentGateOpen, setIncumbentGateOpen] = useState(false);
  useEffect(() => {
    if (!trial?.active) { setTrialIncumbentLeft(null); return; }
    getTrialIncumbentStatus().then((s) => setTrialIncumbentLeft(s.remaining)).catch(() => {});
  }, [trial]);
  // Session-scoped "first one's free" grant: the FIRST intel card a logged-out
  // visitor expands in a tab-session shows full data (no wall). sessionStorage
  // persists across client-side nav and refresh within the tab; a new tab grants
  // again. Guarded for browser-only access (loadIntel is a client event handler).
  const [freeRevealAwardId, setFreeRevealAwardId] = useState<number | null>(null);
  const FREE_INTEL_GRANT_KEY = "contrax_free_intel_granted";
  function freeIntelGranted(): boolean {
    if (typeof window === "undefined") return false;
    try { return window.sessionStorage.getItem(FREE_INTEL_GRANT_KEY) === "1"; } catch { return false; }
  }
  function grantFreeIntel(): void {
    if (typeof window === "undefined") return;
    try { window.sessionStorage.setItem(FREE_INTEL_GRANT_KEY, "1"); } catch { /* ignore */ }
  }
  // Milestone Grant (one per device): a cross-tab counter of teased-card views
  // (localStorage — deliberate: the first-free grant is per-tab sessionStorage,
  // so a per-tab milestone counter would be meaningless). At the threshold, the
  // current card shows the email-capture offer; the grant is marked used in the
  // SAME synchronous block so concurrent tabs can never double-grant.
  const [milestoneOfferAwardId, setMilestoneOfferAwardId] = useState<number | null>(null);
  const [milestoneRevealAwardId, setMilestoneRevealAwardId] = useState<number | null>(null);
  const MILESTONE_COUNT_KEY = "contrax_milestone_count";
  const MILESTONE_GRANTED_KEY = "contrax_milestone_granted";
  function readMilestoneCount(): number {
    if (typeof window === "undefined") return 0;
    try {
      const raw = window.localStorage.getItem(MILESTONE_COUNT_KEY);
      const n = raw ? parseInt(raw, 10) : 0;
      return Number.isFinite(n) && n > 0 ? n : 0;
    } catch { return 0; }
  }
  function writeMilestoneCount(n: number): void {
    if (typeof window === "undefined") return;
    try { window.localStorage.setItem(MILESTONE_COUNT_KEY, String(n)); } catch { /* ignore */ }
  }
  function milestoneGranted(): boolean {
    if (typeof window === "undefined") return false;
    try { return window.localStorage.getItem(MILESTONE_GRANTED_KEY) === "1"; } catch { return false; }
  }
  function grantMilestone(): void {
    if (typeof window === "undefined") return;
    try { window.localStorage.setItem(MILESTONE_GRANTED_KEY, "1"); } catch { /* ignore */ }
  }
  function handleMilestoneGranted(awardId: number): void {
    setMilestoneRevealAwardId(awardId);
    trackEvent("milestone_grant_submit", String(awardId), "/awards");
    trackEvent("milestone_card_reveal", String(awardId), "/awards");
  }
  // Deep-link scroll: homepage hero "Get Incumbent Intel" → /awards#feed should
  // land visitors on the award feed, not the page top. The browser handles the
  // initial load natively (the list is SSR-rendered); this also covers SPA
  // navigations where the hash target must be scrolled to explicitly.
  useEffect(() => {
    if (typeof window !== "undefined" && window.location.hash === "#feed") {
      document.getElementById("feed")?.scrollIntoView({ behavior: "instant", block: "start" });
    }
  }, []);
  async function loadIntel(award: Award) {
    if (loadingIntel === award.id) return;
    if (intel[award.id] !== undefined) { setExpandedId(award.id); return; }
    // PER-TRIAL INCUMBENT CAP: a logged-in user inside an ACTIVE Professional
    // trial may reveal incumbent intel on up to 3 opportunities. Once
    // exhausted, a further reveal ATTEMPT opens the attempt-only Radar Pro
    // prompt (the card is NOT shown as full data — nothing is fabricated).
    if (trial?.active && trialIncumbentLeft === 0) {
      // ATTEMPT-ONLY PROMPT (owner rule 8): THIS CLICK is the attempt, so the
      // Radar Pro prompt opens here and only here, with the standalone
      // `incumbent_attempted`/"gated" event recorded at the same moment. The
      // panel keeps a passive cap status below — no upgrade affordance renders
      // just because the panel expanded.
      setTrialIncumbentBlockedId(award.id);
      setExpandedId(award.id);
      trackEvent("incumbent_trial_cap_view", String(award.id), "/awards");
      trackEvent(ATTEMPT_EVENT_FOR_ACTION.incumbent, GATE_ATTEMPT_LABEL, "/awards");
      setIncumbentGateOpen(true);
      return;
    }
    setLoadingIntel(award.id); setExpandedId(award.id);
    const result = await getIncumbentIntel({ data: { naicsCode: award.naics_code, agency: award.agency, title: award.title, bidId: award.id } });
    setIntel((prev) => ({ ...prev, [award.id]: result })); setLoadingIntel(null);
    // Consume one trial incumbent look only on a successful reveal by a trial
    // user. Data-less cards (no FPDS history) never consume (mirrors the
    // check+write-in-same-block pattern below so in-flight fetches can't
    // double-consume; consume is idempotent server-side per instance).
    if (trial?.active && currentUser && result.intel !== null && trialIncumbentLeft != null && trialIncumbentLeft > 0) {
      await consumeTrialIncumbent();
      setTrialIncumbentLeft((prev) => (prev != null ? prev - 1 : prev));
    }
    // Logged-out users: the first expanded card WITH REAL DATA is granted free
    // (full data, no wall). Data-less cards (no FPDS history) never consume the
    // grant and fire no events. Every later data card shows the tease wall —
    // record the wall view then. Grant check+write are in the same synchronous
    // block after the await, so in-flight fetches cannot double-grant.
    if (!currentUser && result.intel !== null) {
      if (!freeIntelGranted()) {
        grantFreeIntel();
        setFreeRevealAwardId(award.id);
        trackEvent("incumbent_first_free_view", String(award.id), "/awards");
      } else if (freeRevealAwardId !== award.id) {
        trackEvent("incumbent_gate_view", String(award.id), "/awards");
        // Milestone Grant: count every teased-card view in a cross-tab counter
        // (localStorage). At the threshold (and if the one-per-device grant is
        // unused), mark the grant used + offer the email exchange on THIS card —
        // check+write+event in the same synchronous block, so in-flight fetches
        // across tabs cannot double-grant. A refresh reverts this card to the
        // normal teaser (state resets) but the grant stays used forever.
        if (!milestoneGranted()) {
          const next = readMilestoneCount() + 1;
          writeMilestoneCount(next);
          if (next >= MILESTONE_THRESHOLD) {
            grantMilestone();
            setMilestoneOfferAwardId(award.id);
            trackEvent("milestone_grant_view", String(award.id), "/awards");
          }
        }
      }
    }
  }

  const agencies = [...new Set(awards.map((a) => a.agency))].sort();
  const categories = [...new Set(awards.filter((a) => a.category).map((a) => a.category!))].sort();

  // When searching for "healthcare", expand to the full set of healthcare keywords
  const filtered = awards.filter((a) => {
    if (search) {
      if (search.toLowerCase() === "healthcare") {
        const haystack = [
          a.title, a.winning_company, a.description, a.category,
        ].filter(Boolean).join(" ").toLowerCase();
        if (!HEALTHCARE_KEYWORDS.some((kw) => haystack.includes(kw))) return false;
      } else {
        const q = search.toLowerCase();
        if (!a.title.toLowerCase().includes(q) && !a.winning_company.toLowerCase().includes(q) && !(a.description || "").toLowerCase().includes(q)) return false;
      }
    }
    if (agencyFilter && a.agency !== agencyFilter) return false;
    if (categoryFilter && a.category !== categoryFilter) return false;
    if (stateFilter) {
      // SAM.gov locations are normalized as "City, ST" (and some records
      // contain just the state code). Match the extracted state code only.
      const match = (a.location || "").match(STATE_LOCATION_REGEX);
      if (!match || match[1].toUpperCase() !== stateFilter) return false;
    }
    return true;
  });

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-5xl px-4 py-4 flex items-center justify-between">
          <a href="/" className="inline-flex items-center gap-2">
            <img src="/logo-horizontal.png" alt="Contrax" className="h-6 w-auto" />
          </a>
          <div className="flex items-center gap-3">
            <a href="/dashboard" className="text-sm font-medium text-slate-500 hover:text-slate-700">Dashboard</a>
            {!currentUser && (
              <a
                href="/signup?plan=professional&next=/awards"
                onClick={() => trackEvent("awards_signup_click", "header", "/awards")}
                className="rounded-xl bg-amber-400 px-4 py-2 text-sm font-semibold text-slate-900 whitespace-nowrap transition-colors hover:bg-amber-300"
              >
                See Who Won This
              </a>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8">
        {/* Real federal awards first (owner 2026-11-08) */}
        <FederalAwardsSection data={federal} />

        {/* Open bids, labeled as open bids */}
        <div className="mb-8">
          <h2 className="text-2xl font-bold text-slate-900">Open bids: see who held similar work</h2>
          <p className="mt-2 text-slate-500">These are open now, not awarded yet. Open one to see the incumbent and past prices for similar federal work.</p>
          {!currentUser && (
            <a
              href="/signup?plan=professional&next=/awards"
              onClick={() => trackEvent("awards_signup_click", "hero", "/awards")}
              className="mt-5 inline-flex items-center rounded-xl bg-amber-400 px-6 py-3 text-sm font-semibold text-slate-900 shadow-lg shadow-amber-500/25 transition-all hover:bg-amber-300 hover:shadow-xl active:scale-[0.98]"
            >
              Get Incumbent Intel
            </a>
          )}
        </div>

        {/* Filters */}
        <div className="mb-6 flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <label htmlFor="award-search" className="sr-only">Search open bids</label>
            <input
              id="award-search"
              type="text"
              placeholder="Search open bids by title or keyword..."
              value={inputSearch}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white"
            />
          </div>
          <select
            value={agencyFilter}
            onChange={(e) => setAgencyFilter(e.target.value)}
            className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm text-slate-900 bg-white focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          >
            <option value="">All Agencies</option>
            {agencies.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
          <select
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value)}
            aria-label="Filter by state"
            className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm text-slate-900 bg-white focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          >
            <option value="">All Regions</option>
            {US_STATES.map((st) => <option key={st} value={st}>{st}</option>)}
          </select>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm text-slate-900 bg-white focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          >
            <option value="">All Categories</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>

        {/* Empty State */}
        {filtered.length === 0 && (
          <div className="text-center py-16 rounded-2xl border border-slate-200 bg-white">
            <svg className="mx-auto h-12 w-12 text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" /></svg>
            {awards.length === 0 ? (
              <>
                <h3 className="mt-4 text-lg font-semibold text-slate-700">No awards synced yet</h3>
                <p className="mt-1 text-sm text-slate-500">Check back after the next daily update.</p>
                <a
                  href="/dashboard"
                  className="mt-6 inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-amber-600"
                >
                  Go to dashboard
                </a>
              </>
            ) : (
              <>
                <h3 className="mt-4 text-lg font-semibold text-slate-700">No awards match your filters</h3>
                <p className="mt-1 text-sm text-slate-500">Try adjusting your search or clearing filters.</p>
                <button
                  type="button"
                  onClick={() => { setSearch(""); setAgencyFilter(""); setStateFilter(""); setCategoryFilter(""); }}
                  className="mt-6 inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-amber-600"
                >
                  Clear all filters
                </button>
              </>
            )}
          </div>
        )}

        {/* Awards List — id="feed" is the deep-link target for the homepage
            hero CTA ("Get Incumbent Intel" → /awards#feed) so visitors land
            directly on the award cards, not the page top. */}
        <div id="feed" className="space-y-4">
          {filtered.slice(0, 20).map((award) => {
            const isExpanded = expandedId === award.id;
            const similar = similarBids[award.id];
            const bids = Array.isArray(similar) ? similar : [];
            const isIncumbent = award.incumbent && award.incumbent === award.winning_company;

            return (
              <div key={award.id} className={`rounded-2xl border bg-white shadow-sm transition-all ${isExpanded ? "border-blue-300 ring-2 ring-blue-100" : "border-slate-200 hover:border-slate-300"}`}>
                {/* Row — Desktop table / Mobile card */}
                <button
                  type="button"
                  onClick={() => setExpandedId(isExpanded ? null : award.id)}
                  className="w-full text-left p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-6"
                >
                  {/* Mobile: stacked layout */}
                  <div className="sm:hidden flex-1 min-w-0">
                    <h3 className="font-semibold text-slate-900 text-sm leading-snug">{award.title}</h3>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      <span className="font-medium text-slate-700">{award.agency}</span>
                      <span>·</span>
                      <span className="font-semibold text-green-700">{award.award_amount}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                      <span>{award.winning_company}</span>
                      <span>·</span>
                      <span>{fmtDate(award.award_date)}</span>
                      {award.category && <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">{award.category}</span>}
                    </div>
                  </div>

                  {/* Desktop: table columns */}
                  <div className="hidden sm:flex sm:flex-1 sm:items-center sm:gap-4 min-w-0">
                    <div className="flex-1 min-w-0">
                      <h3 className="font-semibold text-slate-900 truncate text-sm">{award.title}</h3>
                    </div>
                    <span className="w-16 shrink-0 text-sm font-medium text-slate-600">{award.agency}</span>
                    <span className="w-36 shrink-0 text-sm text-slate-600 truncate">{award.winning_company}</span>
                    <span className="w-24 shrink-0 text-sm font-semibold text-green-700 text-right">{award.award_amount}</span>
                    <span className="w-24 shrink-0 text-sm text-slate-500 text-right">{fmtDate(award.award_date)}</span>
                    <span className="w-16 shrink-0 text-xs font-mono text-slate-500 text-right">{award.naics_code || "—"}</span>
                  </div>

                  <svg className={`hidden sm:block h-5 w-5 shrink-0 text-slate-400 transition-transform ${isExpanded ? "rotate-180" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" /></svg>
                </button>

                {/* Desktop column headers (only show once at top) */}
                {filtered[0]?.id === award.id && (
                  <div className="hidden sm:flex px-5 pb-2 text-xs font-medium uppercase tracking-wide text-slate-400 gap-4">
                    <span className="flex-1">Title</span>
                    <span className="w-16 shrink-0">Agency</span>
                    <span className="w-36 shrink-0">Status</span>
                    <span className="w-24 shrink-0 text-right">Est. value</span>
                    <span className="w-24 shrink-0 text-right">Posted</span>
                    <span className="w-16 shrink-0 text-right">NAICS</span>
                    <span className="w-5 shrink-0" />
                  </div>
                )}

                <div className="border-t border-slate-100 px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3">
                  <button type="button" onClick={(e) => { e.stopPropagation(); loadIntel(award); }} className="text-sm font-semibold text-indigo-700 hover:text-indigo-900">🔍 {loadingIntel === award.id ? "Loading incumbent intelligence…" : intel[award.id] ? "Hide Incumbent Intelligence" : "View Incumbent Intelligence"}</button>
                  <SaveToPipeline bidId={award.id} user={currentUser} initiallySaved={savedBidIds.includes(award.id)} savedCount={savedBidIds.length} compact returnPath="/awards" />
                </div>

                {/* Expanded Detail Panel */}
                {isExpanded && (
                  <div className="border-t border-slate-100 px-4 sm:px-5 py-5 space-y-5">
                    {intel[award.id]?.intel === null && !intel[award.id]?.award && <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-500">No matching award history found for this agency and opportunity title.</p>}
                    {trialIncumbentBlockedId === award.id && (
                      <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-center">
                        <p className="text-sm font-semibold text-slate-800">You&rsquo;ve used your 3 trial incumbent looks</p>
                        <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
                          Your 7-day Professional trial includes incumbent intelligence on 3 opportunities, and
                          you&rsquo;ve used all 3. No further incumbent looks are included.
                        </p>
                      </div>
                    )}
                    {intel[award.id]?.intel && trialIncumbentBlockedId !== award.id && <IncumbentCard intel={intel[award.id]!.intel!} winner={award.winning_company} user={currentUser} bidId={award.id} title={award.title} agency={award.agency}
                      freeReveal={!currentUser && (freeRevealAwardId === award.id || milestoneRevealAwardId === award.id)}
                      milestoneOffer={!currentUser && milestoneOfferAwardId === award.id}
                      proAccess={hasProfessionalAccess(trial, currentUser)}
                      onMilestoneGranted={() => handleMilestoneGranted(award.id)} />}
                    {/* WINNER-PRICE LINE (owner 2026-10-09): "last time this was
                        bid — won by … for … (FY…)", built from the intel this
                        card just lazy-loaded (plus a stored SAM.gov award when
                        one exists). STARTER-and-up unlocks it: `paidAccess` is
                        the server-resolved hasPaidBidAccess verdict, so the
                        pricing rule has one copy. It is independent of the
                        IncumbentCard above, whose Radar Pro gate is unchanged.
                        `revealed` = this card is already showing this viewer the
                        incumbent under an existing owner-directed free grant, so
                        the line is not sold against data already on screen. */}
                    {trialIncumbentBlockedId !== award.id && (
                      <WinnerPriceLine
                        intel={intel[award.id]?.intel ?? null}
                        award={intel[award.id]?.award ?? null}
                        paidAccess={!!paidAccess}
                        revealed={!currentUser && (freeRevealAwardId === award.id || milestoneRevealAwardId === award.id)}
                      />
                    )}
                    {/* Key Info Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      <div className="rounded-xl border border-blue-100 bg-gradient-to-br from-blue-50 to-white p-4">
                        <p className="text-xs font-semibold uppercase tracking-wide text-blue-600">Award Amount</p>
                        <p className="mt-1 text-2xl font-bold text-slate-900">{award.award_amount}</p>
                      </div>
                      <div className="rounded-xl border border-slate-100 bg-white p-4">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Winning Company</p>
                        <p className="mt-1 text-lg font-semibold text-slate-900">{award.winning_company}</p>
                        <p className="text-xs text-slate-500">{fmtDate(award.award_date)}</p>
                      </div>
                      <div className="rounded-xl border border-slate-100 bg-white p-4">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Solicitation</p>
                        <p className="mt-1 text-sm font-mono font-medium text-slate-700">{award.solicitation_number || "N/A"}</p>
                        {award.source_url && (
                          <a href={award.source_url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-500">
                            View source <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" /></svg>
                          </a>
                        )}
                      </div>
                    </div>

                    {/* Incumbent History */}
                    <div className="rounded-xl border border-amber-100 bg-gradient-to-br from-amber-50 to-white p-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">Incumbent History</p>
                      {award.incumbent ? (
                        <div className="mt-2">
                          <p className="text-sm text-slate-700">
                            Previous incumbent: <span className="font-semibold">{award.incumbent}</span>
                          </p>
                          <p className="mt-1 text-sm">
                            {isIncumbent ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-700">
                                <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                                Incumbent retained the contract
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-3 py-1 text-xs font-semibold text-red-700">
                                <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" /></svg>
                                New entrant — unseated {award.incumbent}
                              </span>
                            )}
                          </p>
                        </div>
                      ) : (
                        <p className="mt-2 text-sm text-slate-500">No incumbent data available — this may be a new requirement or first-time award.</p>
                      )}
                    </div>

                    {/* Context Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                      {award.category && <div className="rounded-lg border border-slate-100 bg-white p-3"><p className="font-medium text-slate-400 text-xs uppercase">Category</p><p className="text-slate-800 font-medium">{award.category}</p></div>}
                      {award.location && <div className="rounded-lg border border-slate-100 bg-white p-3"><p className="font-medium text-slate-400 text-xs uppercase">Location</p><p className="text-slate-800 font-medium">{award.location}</p></div>}
                      {award.naics_code && <div className="rounded-lg border border-slate-100 bg-white p-3"><p className="font-medium text-slate-400 text-xs uppercase">NAICS Code</p><p className="text-slate-800 font-mono font-medium">{award.naics_code}</p></div>}
                      <div className="rounded-lg border border-slate-100 bg-white p-3"><p className="font-medium text-slate-400 text-xs uppercase">Agency</p><p className="text-slate-800 font-medium">{award.agency}</p></div>
                    </div>

                    {/* Description */}
                    {award.description && (
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-2">Description</p>
                        <p className="text-sm text-slate-700 leading-relaxed">{award.description}</p>
                      </div>
                    )}

                    {/* Similar Future Opportunities */}
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-3">Similar Future Opportunities</p>
                      {similar === undefined || similar === "loading" ? (
                        <p className="text-sm text-slate-400">Loading similar open bids…</p>
                      ) : bids.length > 0 ? (
                        <div className="space-y-2">
                          {bids.map((bid) => (
                            <a
                              key={bid.id}
                              href={`/dashboard#bid-${bid.id}`}
                              className="flex items-center justify-between rounded-lg border border-slate-200 bg-white p-3 hover:border-blue-300 hover:shadow-sm transition-all"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium text-slate-800 truncate">{bid.title}</p>
                                <p className="text-xs text-slate-500">{agencyDisplay(bid.agency) ?? bid.agency} · Due {publishedDateOnlyFor(bid.due_date, bid.source) ?? fmtDate(bid.due_date)}</p>
                              </div>
                              <div className="ml-3 shrink-0 text-right">
                                <span className="text-sm font-semibold text-green-700">{bid.estimated_value}</span>
                                <span className="ml-2 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">{bid.category}</span>
                              </div>
                            </a>
                          ))}
                        </div>
                      ) : (
                        <p className="text-sm text-slate-400 italic">No similar active bids found in our database. Check back as we add more opportunities.</p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </main>
      {/* ATTEMPT-ONLY trial-cap prompt (owner rule 8) — `incumbentGateOpen` is
          set ONLY by the blocked reveal click in loadIntel, so nothing here can
          render on a page view or a panel expansion. */}
      <PremiumUpgradeModal
        open={incumbentGateOpen}
        onClose={() => setIncumbentGateOpen(false)}
        title={gatePrompt("radar_pro").title}
        message="Your 7-day Professional trial includes incumbent intelligence on 3 opportunities, and you've used all 3. Upgrade to Radar Pro (Professional, $79/mo) for unlimited incumbent intel & past pricing."
        ctaLabel={gatePrompt("radar_pro").ctaLabel}
        priceNote={gatePrompt("radar_pro").priceNote}
        checkoutPlan="professional"
      />
    </div>
  );
}
