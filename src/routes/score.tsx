import { createFileRoute, Link } from "@tanstack/react-router";
import { sendVisitorsToList } from "~/lib/gov-retired";
import { getRequestContext } from "~/lib/request-context";
import { createServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { getCurrentUser } from "~/lib/auth";
import { sql } from "~/db";
import { trackEvent } from "~/lib/track";
import { storePendingDraft } from "~/lib/pending-draft";
import { buildProfileContext } from "~/lib/profile-context";
import { getRelevantContext } from "~/lib/knowledge";
import { checkTrialCap, consumeTrial } from "~/lib/trial-usage";
// PLAN GATES (owner gating map, 2026-09-26): bid scoring is a Radar Pro ($79/mo)
// feature and the post-results "draft my Technical Approach" attempt belongs to
// Bid Scout ($99/mo). BOTH prompts fire AT THE ATTEMPT only — never on view.
import {
  ATTEMPT_EVENT_FOR_ACTION,
  GATE_ATTEMPT_LABEL,
  gateErrorCode,
  gateFromError,
  gatePrompt,
  type PlanGate,
} from "~/lib/plan-gates";
import { hasRadarProAccess, loadGateEntitlements } from "~/lib/plan-gates.server";
// ANONYMOUS FREE-SCORE LIMIT — DUAL DIMENSION (owner directive 2026-10-06):
// counted by network address AND browser id, blocked when EITHER runs out.
// See ~/lib/free-score-limit.server for the full rationale + fail-open rules.
import {
  FREE_SCORE_LIMIT,
  checkAnonymousFreeScore,
  consumeAnonymousFreeScore,
  freeScoreKeys,
  visitorIdFromCookieHeader,
} from "~/lib/free-score-limit.server";
import { PremiumUpgradeModal } from "~/components/PremiumUpgradeModal";
import type { BusinessProfile } from "~/components/CompanyProfile";
import { FeedbackWidget } from "~/components/FeedbackWidget";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Briefcase,
  CheckCircle2,
  DollarSign,
  FileText,
  Gauge,
  Info,
  ListChecks,
  Loader2,
  ShieldAlert,
  Sparkles,
  Target,
  Timer,
  TrendingUp,
  XCircle,
} from "lucide-react";

// ── Types ────────────────────────────────────────────────────────────────────
interface ScoreResult {
  overallFit: number; // 0-100
  certifications: string[]; // required certs, each "Name — you have this | you don't have this | required"
  pastPerformance: string; // what past performance is required + relevance assessment
  contractSize: string; // estimated value range, if discernible
  competitiveness: "Low" | "Medium" | "High";
  missingQualifications: string[]; // gaps between requirements and the business
  estimatedEffort: "Low" | "Medium" | "High";
  reasons: string[]; // 3-5 plain-English reasons for the score
  recommendation: "GO" | "CAUTIOUS" | "NO-GO";
}

interface ScoreInput {
  solicitation: string;
  businessInfo: string;
}
type ScoreSearch = {
  text?: string;
};
// ── SEO FAQ content (rendered below the tool + as FAQPage schema) ───────────
const scoreFaqs = [
  {
    q: "What is a solicitation score?",
    a: "A solicitation score is a 0–100 fit rating that estimates how winnable a government bid is for your business. Contrax reads the actual solicitation text — scope of work, requirements, certifications, and evaluation criteria — and scores it across 9 dimensions: overall fit, required certifications, past performance, contract size, competitiveness, missing qualifications, estimated effort, and the reasons behind the call. You get the score plus a GO, CAUTIOUS, or NO-GO recommendation in plain English.",
  },
  {
    q: "How accurate is the score?",
    a: "The analysis is grounded in the solicitation text you paste and, when you add it, your real business information — certifications, past performance, size, and experience. It is deliberately critical: it flags missing certifications, disqualifying requirements, and tough competition instead of inflating your odds. Treat it as an expert second opinion for prioritizing which bids deserve your proposal hours, not a guarantee of award — contract outcomes also depend on your full proposal and the agency's evaluation.",
  },
  {
    q: "Do I need to sign up?",
    a: "No — your first 3 scores are free with no account: paste a solicitation and get your score, no login or credit card required. Bid scoring itself is part of the Radar Pro plan ($79/month, the Professional tier), so once your free scores are used you upgrade to Radar Pro to keep scoring. A free account still covers opportunity search, set-aside filters, and 1 saved bid.",
  },
  {
    q: "What do GO, CAUTIOUS, and NO-GO mean?",
    a: "GO means the solicitation looks like a strong fit (a score of 65 or higher with no critical gaps) and is worth a real proposal effort. CAUTIOUS means there are fixable gaps or moderate competition (40–64) — dig deeper before committing hours. NO-GO means critical requirements are unmet or competition is stacked against you (below 40) — your time is better spent on other bids.",
  },
  {
    q: "Can I score state and local government bids too?",
    a: "Yes. The tool handles federal, state, county, city, and local solicitations — RFPs, RFQs, RFIs, and ITBs — as long as you paste the actual solicitation text. It also understands set-aside designations like 8(a), SDVOSB/VOSB, WOSB/EDWOSB, and HUBZone.",
  },
];

// ── Free-score credit limit (anonymous only) ────────────────────────────────
// Anonymous visitors get 3 free analyses — counted by NETWORK ADDRESS **and**
// BROWSER ID, blocked when EITHER runs out (owner directive 2026-10-06:
// "Switching VPN servers would no longer reset the count, and nothing changes
// for normal visitors"). The 4th attempt is blocked BEFORE any OpenAI spend
// with a signup CTA. Logged-in users (any tier) are never limited — the account
// is the unlock. Only SUCCESSFUL analyses consume a credit (OpenAI failures /
// request errors do not decrement). FREE_SCORE_LIMIT + the dual-dimension
// counting live in ~/lib/free-score-limit.server (one source of truth).
const FREE_LIMIT_REACHED_MESSAGE = "FREE_LIMIT_REACHED";
// Per-trial score cap sentinel (owner): an ACTIVE 14-day Professional-trial
// user gets 3 complete scores for the whole trial (see src/lib/trial-usage.ts).
// The client matches this exact message to render an upgrade prompt instead of
// a generic error. Auth'd trial users must NOT consume the anonymous credit
// path — the trial ledger is used instead.
const TRIAL_SCORE_LIMIT_REACHED_MESSAGE = "TRIAL_SCORE_LIMIT_REACHED";

interface ScoreCredits {
  used: number;
  limit: number;
  limited: boolean;
  unlimited: boolean;
  /** True for a signed-in caller — the anonymous 3-credit counter never applies. */
  signedIn: boolean;
  /** Radar Pro entitlement (drives the ATTEMPT-only Pro prompt on /score). */
  radarPro: boolean;
  /** Bid Scout entitlement (drives the ATTEMPT-only prompt on the draft CTA). */
  bidScout: boolean;
}

/**
 * Client IP for the anonymous free-score limit (NETWORK-ADDRESS dimension).
 * Resolves the request-scoped AsyncLocalStorage context
 * (src/lib/request-context.server.ts) installed by vercel-entry.ts with the
 * real client IP (x-forwarded-for first value / cf-connecting-ip / x-real-ip,
 * sliced to 64 chars — the same derivation as /api/event). Outside the Vercel
 * launcher (local serve / smoke tests / client bundle) the context is empty →
 * null → that dimension is skipped (fail-open), never a crash.
 */
function getStashedClientIp(): string | null {
  if (typeof window === "undefined") {
    const ip = getRequestContext().ip;
    return ip && ip.length > 0 ? ip : null;
  }
  return null;
}

/**
 * Browser id for the anonymous free-score limit (BROWSER-ID dimension).
 *
 * Reads the SAME first-party `contrax_vid` cookie the funnel/tracking code
 * already mints (src/lib/visitor.ts) out of the request-scoped context's raw
 * Cookie header — no new fingerprint library, no new id, no new cookie. A
 * missing, empty or malformed cookie returns null, which drops that dimension
 * only: the network-address dimension still counts (fail-open, and a
 * cookie-less visitor is never denied because of the missing id).
 */
function getStashedVisitorId(): string | null {
  if (typeof window === "undefined") {
    return visitorIdFromCookieHeader(getRequestContext().cookie) || null;
  }
  return null;
}

// ── Server function: honest AI win-probability analysis ─────────────────────
const scoreSolicitation = createServerFn({ method: "POST" })
  .validator((data: unknown) => {
    const d = (data ?? {}) as Partial<ScoreInput>;
    const solicitation = String(d.solicitation || "").trim();
    if (!solicitation) throw new Error("Please paste a solicitation first.");
    return {
      solicitation: solicitation.slice(0, 20000),
      businessInfo: String(d.businessInfo || "").trim().slice(0, 4000),
    };
  })
  .handler(async ({ data }): Promise<ScoreResult> => {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) throw new Error("OpenAI API key not configured");

    // Authenticated users (any tier) score without limit — the account is the
    // unlock. Fetch once up front; used for both the credit gate and the
    // business-profile context below.
    let user: Awaited<ReturnType<typeof getCurrentUser>> = null;
    try {
      user = await getCurrentUser();
    } catch { /* session/DB hiccup — treat as anonymous */ }

    // Anonymous free-score gate: block BEFORE any OpenAI spend once EITHER
    // dimension (network address OR browser id) has used its 3 free analyses.
    // Only successful analyses consume a credit; a missing dimension or an
    // unreadable counter allows (fail-open — see ~/lib/free-score-limit.server).
    const clientIp = getStashedClientIp();
    const visitorId = getStashedVisitorId();
    if (!user) {
      const gate = await checkAnonymousFreeScore(clientIp, visitorId);
      if (!gate.allowed) {
        // Distinguishable sentinel — the client matches this exact message and
        // renders the "create an account to keep scoring" panel instead of a
        // generic error. UNCHANGED by the dual-dimension fix.
        throw new Error(FREE_LIMIT_REACHED_MESSAGE);
      }
    }
    // ── HARD RADAR PRO GATE (owner decision 1, 2026-09-26) ───────────────────
    // Bid scoring is a Radar Pro ($79/mo) feature. A signed-in user without
    // Professional+ access gets the gate sentinel AT THE ATTEMPT — the client
    // opens the Radar Pro prompt and fires `score_attempted`/"gated". The
    // ANONYMOUS free-credit path above is untouched (owner: keep the anonymous
    // Radar gates exactly as they are).
    if (user && !(await hasRadarProAccess(user.id, user))) {
      throw new Error(gateErrorCode("score"));
    }
    // PER-TRIAL SCORE CAP (owner): an authenticated user inside an ACTIVE
    // Professional trial gets 3 complete scores for the whole trial (never the
    // anonymous credit path). If they've used all 3, throw the upgrade sentinel.
    if (user && !user.is_admin) {
      const trialScore = await checkTrialCap(user.id, "scores");
      if (trialScore.trialActive && !trialScore.allowed) {
        throw new Error(TRIAL_SCORE_LIMIT_REACHED_MESSAGE);
      }
    }

    // Fetch business profile if user is logged in
    let profileContext = "";
    if (user) {
      try {
        const profiles = await sql()`
          SELECT id, business_name, industry, locations, service_categories, naics_codes,
                 uei, cage_code, sam_expiration, duns, certifications,
                 years_in_business, employee_count, annual_revenue,
                 past_performance_summary, capability_statement, specialties, licenses,
                 typical_contract_value, is_agency, logo_url
          FROM business_profiles WHERE user_id = ${user.id} LIMIT 1`;
        if (profiles.length > 0) {
          profileContext = buildProfileContext(profiles[0] as unknown as BusinessProfile);
        }
      } catch { /* anonymous user or DB not ready — use textarea only */ }
    }

    const businessBlock = profileContext
      ? `===== BUSINESS PROFILE (from user's Contrax account) =====\n${profileContext}\n\n===== ADDITIONAL BUSINESS NOTES (for this bid) =====\n${data.businessInfo || "(None provided)"}`
      : `===== BUSINESS DESCRIPTION =====\n${data.businessInfo || "(Not provided — evaluate on the solicitation alone and note assumptions.)"}`;
    const knowledgeCtx = await getRelevantContext(data.solicitation.slice(0, 2500));

    const systemPrompt = `You are a seasoned government contracting analyst with 20 years of experience reviewing federal, state, and local solicitations (RFPs, RFQs, RFIs, ITBs) for small businesses. Your job is to give an honest, critical, evidence-based assessment of whether a business can win a specific solicitation — NOT to be encouraging. Small businesses lose government contracts far more often than they win them; a realistic analysis is the most valuable thing you can provide. Be blunt about gaps, missing certifications, competition, and effort. Never inflate scores. Return ONLY valid JSON.`;

    const userPrompt = `Analyze the solicitation and business description below, then return ONLY a valid JSON object with exactly these fields:

{
  "overallFit": number 0-100,
  "certifications": ["Name — status", ...],
  "pastPerformance": "string",
  "contractSize": "string",
  "competitiveness": "Low" | "Medium" | "High",
  "missingQualifications": ["string", ...],
  "estimatedEffort": "Low" | "Medium" | "High",
  "reasons": ["string", ...],
  "recommendation": "GO" | "CAUTIOUS" | "NO-GO"
}

Field rules:
1. overallFit — honest 0-100 score. Anchor around 35-55 for a typical small business. Only score above 75 when the business clearly meets nearly every requirement with strong evidence. Score below 30 when key requirements are unmet or competition is fierce. Be critical, not optimistic.
2. certifications — list EVERY certification, license, clearance, or socioeconomic designation the solicitation requires (e.g. HUBZone, 8(a), SDVOSB/VOSB, WOSB, EDWOSB, CMMC level, security clearance, state license). Format each entry EXACTLY as "Name — you have this" when the business info confirms it, "Name — you don't have this" when the business info contradicts or omits it, or "Name — required" when no business info was provided. Use an empty array when the solicitation requires none.
3. pastPerformance — what past performance the solicitation requires (e.g. "3 of 5 similar contracts in the last 3 years", references, CPARS ratings) and, if business info was provided, whether the business's experience plausibly satisfies it.
4. contractSize — estimated value range if discernible (e.g. "$250K–$500K, 1-year base with 4 option years"); if not stated, say so and give a rough expectation implied by the work type.
5. competitiveness — "Low" | "Medium" | "High" plus ONE-sentence reason (likely number of bidders, set-asides, incumbent advantage, agency buying patterns).
6. missingQualifications — specific gaps between the solicitation's requirements and the business as described (e.g. "No CMMC Level 2 certification", "No relevant past performance in the last 3 years", "No HUBZone certification"). If no business info was provided, base this on what the solicitation requires that a typical new entrant would struggle to meet. Empty array if none.
7. estimatedEffort — "Low" | "Medium" | "High" plus ONE-sentence reason (proposal page count, scope complexity, evaluation rigor, orals/demos required).
8. reasons — exactly 3-5 plain-English strings mixing genuine strengths AND concerns that explain the score. Be specific to THIS solicitation.
9. recommendation — "GO" only if overallFit >= 65 and no critical gaps; "CAUTIOUS" if 40-64 or some gaps are fixable; "NO-GO" if below 40 or a critical disqualifier exists.

Be critical and honest. Do not reward effort — only demonstrated fit.

===== SOLICITATION =====
${data.solicitation}

${businessBlock}${knowledgeCtx ? `

Use these excerpts from the user's knowledge base to ground your analysis (they may include prior capability statements, proposal templates, or compliance checklists):
${knowledgeCtx}` : ""}`;

    try {
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
          response_format: { type: "json_object" },
          max_tokens: 1200,
          temperature: 0.2,
        }),
      });
      if (!response.ok) {
        const errBody = await response.text();
        throw new Error(`OpenAI API error (${response.status}): ${errBody.substring(0, 200)}`);
      }
      const json = (await response.json()) as any;
      const content = json.choices?.[0]?.message?.content;
      if (!content) throw new Error("No content in OpenAI response");
      const parsed = JSON.parse(content);

      const clampScore = (n: unknown) =>
        Math.max(0, Math.min(100, Math.round(Number(n) || 0)));
      const pickEnum = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
        allowed.includes(String(v) as T) ? (String(v) as T) : fallback;

      const result: ScoreResult = {
        overallFit: clampScore(parsed.overallFit),
        certifications: Array.isArray(parsed.certifications)
          ? parsed.certifications.map(String).slice(0, 12)
          : [],
        pastPerformance: String(parsed.pastPerformance || "Not specified in the solicitation."),
        contractSize: String(parsed.contractSize || "Not stated in the solicitation."),
        competitiveness: pickEnum(parsed.competitiveness, ["Low", "Medium", "High"] as const, "Medium"),
        missingQualifications: Array.isArray(parsed.missingQualifications)
          ? parsed.missingQualifications.map(String).slice(0, 10)
          : [],
        estimatedEffort: pickEnum(parsed.estimatedEffort, ["Low", "Medium", "High"] as const, "Medium"),
        reasons: Array.isArray(parsed.reasons) ? parsed.reasons.map(String).slice(0, 5) : [],
        recommendation: pickEnum(parsed.recommendation, ["GO", "CAUTIOUS", "NO-GO"] as const, "CAUTIOUS"),
      };

      // Only a SUCCESSFUL analysis consumes a credit, in BOTH dimensions
      // (anonymous only). OpenAI failures / request errors burn nothing.
      if (!user) await consumeAnonymousFreeScore(clientIp, visitorId);
      // Trial users consume a per-trial score unit on SUCCESS (never the
      // anonymous credit path, and failed analyses never consume).
      if (user && !user.is_admin) await consumeTrial(user.id, "scores");

      return result;
    } catch (err) {
      throw new Error(
        `Couldn't score this solicitation: ${err instanceof Error ? err.message : "AI request failed"}`
      );
    }
  });

// ── Server function: current free-score credit balance ──────────────────────
// Lets the client show an honest "You've used X of 3 free scores" counter and
// render the exhausted panel without waiting for a blocked attempt.
const getScoreCredits = createServerFn({ method: "GET" }).handler(
  async (): Promise<ScoreCredits> => {
    let user: Awaited<ReturnType<typeof getCurrentUser>> = null;
    try {
      user = await getCurrentUser();
    } catch { /* treat as anonymous */ }
    if (user) {
      // Signed-in callers: the anonymous 3-credit counter never applies, so it
      // stays hidden (signedIn=true). Scoring itself is a Radar Pro feature —
      // the entitlement flags let the page open the Radar Pro / Bid Scout
      // prompt AT THE ATTEMPT (owner rule 8), never on page view.
      const entitlements = await loadGateEntitlements(user.id, user);
      return {
        used: 0,
        limit: FREE_SCORE_LIMIT,
        limited: false,
        unlimited: false,
        signedIn: true,
        radarPro: entitlements.radarPro,
        bidScout: entitlements.bidScout,
      };
    }
    const ip = getStashedClientIp();
    const visitorId = getStashedVisitorId();
    if (!freeScoreKeys(ip, visitorId).length) {
      // No dimension available (non-Vercel runtime, no cookie) — show no limit
      // and hide the counter. Fail-open, exactly as before.
      return {
        used: 0,
        limit: FREE_SCORE_LIMIT,
        limited: false,
        unlimited: false,
        signedIn: false,
        radarPro: false,
        bidScout: false,
      };
    }
    // Honest counter across BOTH dimensions: `used` is the most-advanced
    // counter (the one that will block first) and `limited` mirrors the exact
    // rule the attempt path enforces, so the panel and the block agree.
    const gate = await checkAnonymousFreeScore(ip, visitorId);
    return {
      used: gate.used,
      limit: gate.limit,
      limited: !gate.allowed,
      unlimited: false,
      signedIn: false,
      radarPro: false,
      bidScout: false,
    };
  }
);

// ── Helpers ──────────────────────────────────────────────────────────────────
function scoreColor(score: number): string {
  const hue = Math.round((Math.max(0, Math.min(100, score)) / 100) * 120); // 0 red → 120 green
  return `hsl(${hue}, 72%, 42%)`;
}
function scoreLabel(score: number): string {
  if (score >= 75) return "Strong fit";
  if (score >= 55) return "Decent fit";
  if (score >= 40) return "Weak fit";
  return "Long shot";
}
function certStatus(cert: string): "matched" | "missing" | "unknown" {
  const s = cert.toLowerCase();
  if (s.includes("you have") || s.includes("matched") || s.includes("listed") || s.includes("✓"))
    return "matched";
  if (
    s.includes("you don't") ||
    s.includes("not") ||
    s.includes("missing") ||
    s.includes("lacks") ||
    s.includes("✗")
  )
    return "missing";
  return "unknown";
}
function recStyle(rec: string) {
  if (rec === "GO") return { badge: "bg-green-100 text-green-800 border-green-200", label: "GO — worth pursuing" };
  if (rec === "NO-GO") return { badge: "bg-red-100 text-red-800 border-red-200", label: "NO-GO — don't bid" };
  return { badge: "bg-amber-100 text-amber-800 border-amber-200", label: "CAUTIOUS — dig deeper first" };
}
function scoreTone(score: number) {
  if (score >= 65) return { text: "text-green-700", bg: "bg-green-50" };
  if (score >= 40) return { text: "text-amber-700", bg: "bg-amber-50" };
  return { text: "text-red-700", bg: "bg-red-50" };
}

function ScoreGauge({ score }: { score: number }) {
  const r = 84;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, score));
  const offset = c * (1 - clamped / 100);
  const color = scoreColor(clamped);
  return (
    <div className="relative mx-auto h-52 w-52">
      <svg viewBox="0 0 200 200" className="h-full w-full -rotate-90">
        <circle cx="100" cy="100" r={r} fill="none" stroke="#e2e8f0" strokeWidth="14" />
        <circle
          cx="100"
          cy="100"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="14"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 1s ease, stroke 1s ease" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-5xl font-extrabold tracking-tight text-slate-900">{clamped}</span>
        <span className="mt-1 text-sm font-medium text-slate-400">out of 100</span>
      </div>
    </div>
  );
}

// ── Route ────────────────────────────────────────────────────────────────────
export const Route = createFileRoute("/score")({
  // Government bids were dropped 2026-12-20: a visitor with no account goes to the private list (see gov-retired.ts).
  beforeLoad: () => sendVisitorsToList(),
  validateSearch: (search: Record<string, unknown>): ScoreSearch => ({
    text: typeof search.text === "string" && search.text.trim().length > 0 ? search.text : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Free Government Contract Scoring Tool — Contrax" },
      {
        name: "description",
        content:
          "Free government contract bid scoring. Paste any RFP, RFQ, or RFI and get an honest AI win-probability score with a GO, CAUTIOUS, or NO-GO call. 3 free scores — no signup to try.",
      },
      { name: "robots", content: "index, follow" },
      // Open Graph
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://www.contrax.company/score" },
      { property: "og:title", content: "Free Government Contract Scoring Tool — Contrax" },
      {
        property: "og:description",
        content:
          "Check if you can win that government contract — free. Paste any RFP, RFQ, or RFI and get an honest AI win-probability analysis across 9 dimensions: fit score, certifications, past performance, competition, and a GO/CAUTIOUS/NO-GO recommendation. 3 free scores — no signup to try.",
      },
      { property: "og:image", content: "https://www.contrax.company/logo-square.png" },
      { property: "og:image:type", content: "image/png" },
      { property: "og:image:alt", content: "Contrax — Free AI government contract scoring tool. Paste a solicitation and get a GO/CAUTIOUS/NO-GO bid score." },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:site_name", content: "Contrax Government Bids" },
      // Twitter Card
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Free Government Contract Scoring Tool — Contrax" },
      {
        name: "twitter:description",
        content:
          "Check if you can win that government contract — free. Paste any RFP, RFQ, or RFI and get an honest AI win-probability score and a GO/CAUTIOUS/NO-GO call. 3 free scores — no signup to try.",
      },
      { name: "twitter:image", content: "https://www.contrax.company/logo-square.png" },
      { name: "twitter:image:alt", content: "Contrax — Free AI government contract scoring tool. Paste a solicitation and get a GO/CAUTIOUS/NO-GO bid score." },
    ],
    links: [{ rel: "canonical", href: "https://www.contrax.company/score" }],
  }),
  component: ScorePage,
});

function ScorePage() {
  const { text } = Route.useSearch();
  const [solicitation, setSolicitation] = useState(text || "");
  const [businessInfo, setBusinessInfo] = useState("");
  const [result, setResult] = useState<ScoreResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [validationError, setValidationError] = useState("");
  const [credits, setCredits] = useState<ScoreCredits | null>(null);
  const [limitReached, setLimitReached] = useState(false);
  const [trialScoreReached, setTrialScoreReached] = useState(false);
  // The gate whose prompt is currently open. Set ONLY when the user attempts a
  // gated paid action (owner rule 8 — never on page view).
  const [activeGate, setActiveGate] = useState<PlanGate | null>(null);

  // Fetch the anonymous free-score balance: shows the honest counter and, for a
  // returning visitor whose IP already exhausted the limit, renders the signup
  // panel immediately instead of waiting for a blocked attempt. Logged-in users
  // get an unlimited flag and the counter stays hidden. Never blocks the tool.
  const refreshCredits = async () => {
    try {
      const c = await getScoreCredits();
      setCredits(c);
      setLimitReached(c.limited);
    } catch {
      /* hide counter on failure — the server stays authoritative */
    }
  };

  useEffect(() => {
    void refreshCredits();
  }, []);

  const trimmed = solicitation.trim();
  const tooShort = trimmed.length > 0 && trimmed.length < 300;

  const handleScore = async () => {
    setError("");
    setLimitReached(false);
    if (!trimmed) {
      setValidationError("Paste a solicitation first — the tool needs the actual text to analyze.");
      return;
    }
    trackEvent("score_submit");
    setValidationError("");
    setLoading(true);
    try {
      const res = await scoreSolicitation({ data: { solicitation: trimmed, businessInfo: businessInfo.trim() } });
      setResult(res);
      setLimitReached(false);
      void refreshCredits();
      trackEvent("score_result", res.recommendation);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      setResult(null);
      const message = e instanceof Error ? e.message : "";
      if (message === FREE_LIMIT_REACHED_MESSAGE) {
        // Server-enforced cap hit (also covers the ?text= auto-run edge case).
        // Render the signup panel instead of a generic error.
        setLimitReached(true);
        setError("");
        void refreshCredits();
      } else if (gateFromError(message)) {
        // ATTEMPT-ONLY PROMPT (owner rule 8): the caller just ATTEMPTED the
        // gated paid action (scoring → Radar Pro), so this is the one moment the
        // prompt is allowed to fire. The standalone event records the gated
        // attempt (label "gated").
        trackEvent(ATTEMPT_EVENT_FOR_ACTION.score, GATE_ATTEMPT_LABEL, "/score");
        setActiveGate(gateFromError(message));
        setError("");
      } else if (message === TRIAL_SCORE_LIMIT_REACHED_MESSAGE) {
        // Per-trial score cap (3) hit for an ACTIVE Professional-trial user —
        // render the Radar Pro prompt instead of a generic error. Same
        // attempt-only rule: the prompt answers THIS attempt, and it is logged
        // as a gated attempt.
        trackEvent(ATTEMPT_EVENT_FOR_ACTION.score, GATE_ATTEMPT_LABEL, "/score");
        setTrialScoreReached(true);
        setError("");
      } else {
        setLimitReached(false);
        setError(
          message ||
            "Something went wrong while scoring. Please try again in a moment."
        );
      }
    } finally {
      setLoading(false);
    }
  };

  // One-shot auto-run: when arriving with a `?text=` search param (homepage hero flow),
  // start the analysis immediately so the visitor gets a score in a single action.
  // The ref guard fires exactly once (React StrictMode double-mounts effects in dev) and
  // blocks any later re-run from manual button clicks or text edits.
  const autoRunRef = useRef(false);

  useEffect(() => {
    if (autoRunRef.current) return;
    if (!text) return;
    autoRunRef.current = true;
    void handleScore();
  }, [text]);

  const reset = () => {
    setResult(null);
    setError("");
    setValidationError("");
  };

  /**
   * ATTEMPT-ONLY drafting CTA (owner decision 2 + rule 8). Proposal drafting is
   * a Bid Scout ($99/mo) feature, so clicking this CTA IS the attempt: a user
   * without Bid Scout gets the Bid Scout prompt HERE and nowhere else, plus the
   * standalone `draft_attempted`/"gated" event. A Bid Scout customer (or an
   * internal account) goes straight to their draft.
   */
  const attemptDraft = () => {
    trackEvent(ATTEMPT_EVENT_FOR_ACTION.draft, "attempt", "/score");
    // Carry the pasted solicitation to the draft flow (sessionStorage — the URL
    // must never carry the full text).
    storePendingDraft(solicitation);
    if (credits?.bidScout) {
      trackEvent(ATTEMPT_EVENT_FOR_ACTION.draft, "allowed", "/score");
      window.location.assign("/draft/pending");
      return;
    }
    trackEvent(ATTEMPT_EVENT_FOR_ACTION.draft, GATE_ATTEMPT_LABEL, "/score");
    setActiveGate("bid_scout");
  };

  const activePrompt = activeGate ? gatePrompt(activeGate) : null;

  const rec = result ? recStyle(result.recommendation) : null;
  const tone = result ? scoreTone(result.overallFit) : null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "WebApplication",
            name: "Free Government Contract Scoring Tool — Contrax",
            url: "https://www.contrax.company/score",
            description:
              "Free AI government contract scoring tool. Paste any solicitation (RFP, RFQ, RFI) and get a win-probability score across 9 dimensions with a GO, CAUTIOUS, or NO-GO recommendation. 3 free scores — no signup to try.",
            applicationCategory: "BusinessApplication",
            operatingSystem: "Any",
            offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
            publisher: { "@type": "Organization", name: "Contrax", legalName: "Contrax LLC", url: "https://www.contrax.company" },
          }),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: scoreFaqs.map((f) => ({
              "@type": "Question",
              name: f.q,
              acceptedAnswer: { "@type": "Answer", text: f.a },
            })),
          }),
        }}
      />
      <main className="mx-auto max-w-4xl px-4 py-10 lg:py-14">
        {/* ── Header / SEO hero ──────────────────────────────────────── */}
        <div className="text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-[13px] font-medium text-slate-600 shadow-sm">
            <Target className="h-3.5 w-3.5 text-blue-600" />
            Free AI bid analysis — no login needed
          </div>
          <h1 className="mx-auto mt-5 max-w-3xl text-4xl font-extrabold tracking-tight text-slate-900 lg:text-5xl">
            Check If You Can Win That Government Contract —{" "}
            <span className="bg-gradient-to-r from-blue-600 to-indigo-600 bg-clip-text text-transparent">
              Free
            </span>
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-[16px] leading-relaxed text-slate-600">
            Paste any federal, state, or local solicitation — RFP, RFQ, RFI, or ITB — and get an
            honest AI win-probability analysis across 9 dimensions: fit score, required
            certifications, past performance, contract size, competition, effort, and the gaps
            standing between you and the award — ending in a clear{" "}
            <span className="font-semibold text-green-700">GO</span>,{" "}
            <span className="font-semibold text-amber-700">CAUTIOUS</span>, or{" "}
            <span className="font-semibold text-red-700">NO-GO</span> call.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[13.5px] font-medium text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-green-600" />
              Free
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-green-600" />
              No signup
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-green-600" />
              Instant results
            </span>
          </div>
        </div>

        {/* ── Input card / free-limit panel ──────────────────────────── */}
        {trialScoreReached ? (
          <div className="mt-10 rounded-2xl border border-blue-200 bg-blue-50 p-6 text-center shadow-sm lg:p-10">
            <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              You&rsquo;ve used your 3 trial scores
            </h2>
            <p className="mx-auto mt-2 max-w-md text-[15px] leading-relaxed text-slate-600">
              Your 7-day Professional trial includes 3 complete bid scores. Upgrade to Radar Pro
              (Professional, $79/mo) to keep scoring every opportunity you're tracking.
            </p>
            <a
              href="/upgrade"
              onClick={() => trackEvent("score_cta_click", "trial_limit")}
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-7 py-3.5 text-sm font-semibold text-white shadow-lg shadow-blue-600/25 transition-all hover:bg-blue-700 hover:shadow-xl active:scale-[0.98]"
            >
              Upgrade to Radar Pro →
            </a>
          </div>
        ) : limitReached ? (
          <div className="mt-10 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center shadow-sm lg:p-10">
            <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              You&rsquo;ve used your 3 free scores
            </h2>
            <p className="mx-auto mt-2 max-w-md text-[15px] leading-relaxed text-slate-600">
              Starter lets you search opportunities, filter by set-aside and save
              bids. Bid scoring runs on the Radar Pro plan ($79/month) — upgrade any time to
              score the bids you're chasing.
            </p>
            <a
              href="/signup?plan=professional"
              onClick={() => trackEvent("score_cta_click", "free_limit")}
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-amber-500 px-7 py-3.5 text-sm font-semibold text-white shadow-lg shadow-amber-500/25 transition-all hover:bg-amber-400 hover:shadow-xl active:scale-[0.98]"
            >
              Create your account →
            </a>
          </div>
        ) : (
        <div className="mt-10 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:p-8">
          <p className="mb-4 text-xs text-slate-400">
            Bid data is sent to OpenAI for processing. Data is not used for model training. <a href="/privacy#6-ai-data-handling" className="underline underline-offset-2 hover:text-slate-600">Learn more →</a>
          </p>
          <label htmlFor="solicitation" className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <FileText className="h-4 w-4 text-blue-600" />
            Solicitation text
          </label>
          <textarea
            id="solicitation"
            value={solicitation}
            onChange={(e) => {
              setSolicitation(e.target.value);
              if (validationError) setValidationError("");
            }}
            rows={10}
            disabled={loading}
            placeholder={
              "Paste the solicitation here…\n\nExample:\n\"The City of Austin seeks a qualified contractor to provide IT managed services for 400 endpoints over a 3-year period (est. $2.5M). Offerors must hold a HUBZone certification, have 5 years of similar experience, and provide 3 references of comparable scope. Proposals are evaluated 40% technical, 30% past performance, 30% price…\""
            }
            className="mt-2 w-full resize-y rounded-xl border border-slate-300 bg-white px-4 py-3 text-[15px] leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100 disabled:opacity-60"
          />
          <p className="mt-2 text-[13px] text-slate-500">
            The more you paste — scope of work, requirements, certifications, evaluation criteria — the more accurate the score.
          </p>
          {validationError && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13.5px] text-red-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              {validationError}
            </div>
          )}
          {tooShort && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[13.5px] text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                This looks very short for a solicitation — the analysis will be less reliable. Paste the full text if you have it. You can still score what you've pasted.
              </span>
            </div>
          )}

          <label htmlFor="businessInfo" className="mt-6 flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Briefcase className="h-4 w-4 text-blue-600" />
            Describe your business <span className="font-normal text-slate-400">(optional)</span>
          </label>
          <textarea
            id="businessInfo"
            value={businessInfo}
            onChange={(e) => setBusinessInfo(e.target.value)}
            rows={4}
            disabled={loading}
            placeholder={
              "e.g. 12-person IT services firm, HUBZone certified, 5 years of federal experience with 3 similar contracts, UEI registered in SAM.gov…"
            }
            className="mt-2 w-full resize-y rounded-xl border border-slate-300 bg-white px-4 py-3 text-[15px] leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100 disabled:opacity-60"
          />
          <p className="mt-2 text-[13px] text-slate-500">
            Add this so the analysis can check certifications, past performance, and size against your actual business. If you&rsquo;re logged in, your saved Contrax profile is used automatically.
          </p>

          <button
            onClick={handleScore}
            disabled={loading}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-6 py-3.5 text-[15px] font-semibold text-white shadow-sm transition-colors hover:bg-slate-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
          >
            {loading ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                Analyzing your chances…
              </>
            ) : (
              <>
                <Sparkles className="h-5 w-5" />
                Score My Chances 🎯
              </>
            )}
          </button>

          {credits && !credits.unlimited && !credits.signedIn && !limitReached && (
            <p className="mt-3 text-[13px] font-medium text-slate-500">
              You&rsquo;ve used {credits.used} of {credits.limit} free scores
            </p>
          )}

          {error && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-[13.5px] text-red-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>
        )}

        {/* ── Loading state ──────────────────────────────────────────── */}
        {loading && (
          <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm">
            <div className="mx-auto h-12 w-12 rounded-full border-4 border-slate-200 border-t-blue-600 animate-spin" />
            <p className="mt-4 font-semibold text-slate-800">Reading the fine print…</p>
            <p className="mt-1 text-sm text-slate-500">
              Checking certifications, past performance, and competition. Usually takes 15–30 seconds.
            </p>
          </div>
        )}

        {/* ── Results ────────────────────────────────────────────────── */}
        {result && !loading && (
          <div className="mt-8 space-y-6">
            {/* Score hero card */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:p-8">
              <div className="flex flex-col items-center gap-8 lg:flex-row lg:gap-12">
                <ScoreGauge score={result.overallFit} />
                <div className="flex-1 text-center lg:text-left">
                  <p className="text-sm font-semibold uppercase tracking-wide text-slate-400">
                    Overall fit
                  </p>
                  <h2 className={`mt-1 text-3xl font-extrabold tracking-tight ${tone?.text}`}>
                    {scoreLabel(result.overallFit)}
                  </h2>
                  <p className="mt-2 text-[15px] leading-relaxed text-slate-600">
                    This is our honest read of how well this solicitation fits your business — not
                    a guarantee. Contract awards depend on your full proposal, competition, and the
                    agency's evaluation.
                  </p>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2 lg:justify-start">
                    <span className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold ${rec?.badge}`}>
                      <Gauge className="h-4 w-4" />
                      {rec?.label}
                    </span>
                    <span className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold ${tone?.bg} border-slate-200 text-slate-700`}>
                      <TrendingUp className="h-4 w-4" />
                      {result.competitiveness} competition
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-sm font-semibold text-slate-700">
                      <Timer className="h-4 w-4" />
                      {result.estimatedEffort} effort
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Next steps — ACTIONS ONLY (owner rule 8) */}
            <div className="rounded-2xl border border-blue-200 bg-blue-50 p-6 text-center shadow-sm lg:p-8">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-white px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-700">
                <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" /></svg>
                Drafting Intelligence
              </span>
              <p className="mt-2 text-[13px] leading-relaxed text-slate-600">
                Every claim hyperlinks to its FAR clause — review mode shows you why.
              </p>
              <h3 className="mt-3 text-xl font-bold text-slate-900">
                {result.recommendation === "GO"
                  ? "This one's worth pursuing — don't lose it."
                  : result.recommendation === "CAUTIOUS"
                    ? "Worth digging deeper — don't lose this bid."
                    : "Tough call — but the next bid is out there."}
              </h3>
              <div className="mt-5 flex flex-col items-center gap-3">
                <button
                  type="button"
                  onClick={attemptDraft}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-7 py-3.5 text-sm font-semibold text-white shadow-lg shadow-amber-500/25 transition-all hover:bg-amber-400 hover:shadow-xl active:scale-[0.98]"
                >
                  <FileText className="h-4 w-4" />
                  Draft my Technical Approach for this bid
                </button>
                <p className="text-[13px] font-medium text-slate-500">
                  Proposal drafting comes with every paid plan. Starter is $12 a month.
                </p>
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-[13px] text-slate-500">
                <a
                  href="/awards"
                  onClick={() => trackEvent("score_cta_click", "awards")}
                  className="underline-offset-2 transition-colors hover:text-slate-700 hover:underline"
                >
                  Find me a GO instead →
                </a>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <button
                  type="button"
                  onClick={reset}
                  className="underline-offset-2 transition-colors hover:text-slate-700 hover:underline"
                >
                  Score another bid →
                </button>
              </div>
            </div>

            {/* Detail sections */}
            <div className="grid gap-6 md:grid-cols-2">
              {/* Certifications */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <h3 className="flex items-center gap-2 text-[15px] font-bold text-slate-900">
                  <Award className="h-5 w-5 text-blue-600" />
                  Certifications &amp; licenses
                </h3>
                {result.certifications.length === 0 ? (
                  <p className="mt-3 text-[14.5px] text-slate-600">
                    No certifications or licenses are required for this solicitation.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-2.5">
                    {result.certifications.map((cert, i) => {
                      const status = certStatus(cert);
                      return (
                        <li key={i} className="flex items-start gap-2 text-[14.5px] text-slate-700">
                          {status === "matched" && (
                            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-green-600" />
                          )}
                          {status === "missing" && (
                            <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                          )}
                          {status === "unknown" && (
                            <Info className="mt-0.5 h-5 w-5 shrink-0 text-slate-400" />
                          )}
                          <span>{cert}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {!businessInfo.trim() && result.certifications.length > 0 && (
                  <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-[13px] text-slate-500">
                    Tip: add your business info above to see whether you already hold these.
                  </p>
                )}
              </div>

              {/* Missing qualifications */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <h3 className="flex items-center gap-2 text-[15px] font-bold text-slate-900">
                  <ShieldAlert className="h-5 w-5 text-red-500" />
                  Missing qualifications
                </h3>
                {result.missingQualifications.length === 0 ? (
                  <p className="mt-3 text-[14.5px] text-slate-600">
                    No major gaps found — you appear to meet the stated requirements.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-2.5">
                    {result.missingQualifications.map((gap, i) => (
                      <li key={i} className="flex items-start gap-2 text-[14.5px] text-slate-700">
                        <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" />
                        <span>{gap}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Past performance */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <h3 className="flex items-center gap-2 text-[15px] font-bold text-slate-900">
                  <Briefcase className="h-5 w-5 text-blue-600" />
                  Past performance
                </h3>
                <p className="mt-3 text-[14.5px] leading-relaxed text-slate-600">{result.pastPerformance}</p>
              </div>

              {/* Contract size */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <h3 className="flex items-center gap-2 text-[15px] font-bold text-slate-900">
                  <DollarSign className="h-5 w-5 text-blue-600" />
                  Contract size
                </h3>
                <p className="mt-3 text-[14.5px] leading-relaxed text-slate-600">{result.contractSize}</p>
              </div>
            </div>

            {/* Reasons */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:p-8">
              <h3 className="flex items-center gap-2 text-[15px] font-bold text-slate-900">
                <ListChecks className="h-5 w-5 text-blue-600" />
                Why this score
              </h3>
              {result.reasons.length === 0 ? (
                <p className="mt-4 text-[15px] text-slate-600">
                  The analysis didn't return individual reasons — review the sections above for the
                  full breakdown.
                </p>
              ) : (
                <ul className="mt-4 space-y-3">
                  {result.reasons.map((reason, i) => (
                    <li key={i} className="flex items-start gap-3 text-[15px] leading-relaxed text-slate-700">
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600" />
                      {reason}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* CTA */}
            <div className={`rounded-2xl border p-6 text-center shadow-sm lg:p-8 ${tone?.bg}`}>
              <h3 className="text-xl font-bold text-slate-900">
                Want the full picture — and help winning this one?
              </h3>
              <p className="mx-auto mt-2 max-w-xl text-[15px] leading-relaxed text-slate-600">
                Sign up to save this bid, get deadline alerts, compliance checks, and pricing
                recommendations — all powered by the same engine. Proposal drafting and pipeline
                export come with every paid plan.
              </p>
              <div className="mt-5 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <Link
                  to="/signup"
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-6 py-3 text-[15px] font-semibold text-white shadow-sm transition-colors hover:bg-slate-800 active:scale-[0.99]"
                >
                  Sign up to track this bid
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <button
                  onClick={reset}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-6 py-3 text-[15px] font-semibold text-slate-700 transition-colors hover:bg-slate-50 active:scale-[0.99]"
                >
                  Score another solicitation
                </button>
              </div>
            </div>
            <FeedbackWidget context="score" solicitationRef="" aiOutputSummary={`Solicitation scored at ${result.overallFit}/100`} />
          </div>
        )}

        {/* ── How it works (always crawlable) ────────────────────────── */}
        <section className="mt-16 lg:mt-20">
          <div className="text-center">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              How the government bid scoring tool works
            </h2>
            <p className="mx-auto mt-3 max-w-2xl text-[15px] leading-relaxed text-slate-600">
              No forms, no downloads, no sales call. Paste the bid and get a straight answer in
              under a minute.
            </p>
          </div>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50">
                <FileText className="h-5 w-5 text-blue-600" />
              </div>
              <h3 className="mt-4 text-[15px] font-bold text-slate-900">1. Paste the solicitation</h3>
              <p className="mt-2 text-[14px] leading-relaxed text-slate-600">
                Copy the scope of work, requirements, certifications, and evaluation criteria from
                the RFP, RFQ, or RFI — or arrive pre-filled from a search via the{" "}
                <code className="rounded bg-slate-100 px-1 py-0.5 text-[12.5px] text-slate-700">?text=</code>{" "}
                link.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50">
                <Sparkles className="h-5 w-5 text-blue-600" />
              </div>
              <h3 className="mt-4 text-[15px] font-bold text-slate-900">2. AI scores 9 dimensions</h3>
              <p className="mt-2 text-[14px] leading-relaxed text-slate-600">
                An analyst-grade model checks fit score, required certifications, past performance,
                contract size, competition, effort, and the gaps — grounded in your business info
                when you add it.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50">
                <Gauge className="h-5 w-5 text-blue-600" />
              </div>
              <h3 className="mt-4 text-[15px] font-bold text-slate-900">3. Get your GO / CAUTIOUS / NO-GO call</h3>
              <p className="mt-2 text-[14px] leading-relaxed text-slate-600">
                See exactly why the score is what it is, what you're missing, and whether this bid
                deserves your proposal hours — before you burn a week writing one.
              </p>
            </div>
          </div>
        </section>

        {/* ── FAQ ────────────────────────────────────────────────────── */}
        <section className="mt-16 lg:mt-20">
          <h2 className="text-center text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Frequently asked questions
          </h2>
          <div className="mx-auto mt-8 max-w-3xl space-y-5">
            {scoreFaqs.map((faq) => (
              <div key={faq.q} className="rounded-xl border border-gray-200 bg-white p-5">
                <h3 className="font-semibold text-slate-900">{faq.q}</h3>
                <div className="mt-2 text-sm leading-relaxed text-gray-600">{faq.a}</div>
              </div>
            ))}
          </div>
        </section>

        {/* ── Bottom CTA ─────────────────────────────────────────────── */}
        <section className="mt-16 overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 px-6 py-14 text-center sm:py-16">
          <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Score every bid. Then win it.
          </h2>
          <p className="mx-auto mt-3 max-w-2xl text-[15px] leading-relaxed text-blue-100/80">
            The free score is just the first step. Contrax tracks the solicitations you care about,
            drafts compliant proposals, checks FAR/DFARS requirements, and sends deadline alerts —
            built for 8(a), SDVOSB, WOSB, and HUBZone-certified small businesses.
          </p>
          <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              to="/signup"
              className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-7 py-3.5 text-[15px] font-semibold text-white shadow-lg shadow-amber-500/25 transition-all hover:bg-amber-400 hover:shadow-xl active:scale-[0.98]"
            >
              See Starter
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/pricing"
              className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-7 py-3.5 text-[15px] font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/20"
            >
              See pricing
            </Link>
          </div>
        </section>
      {/* ATTEMPT-ONLY gate prompt (owner rule 8) — `activeGate` is set ONLY by a
          gated attempt (a scoring attempt → Radar Pro, or the drafting CTA →
          Bid Scout). Nothing here can render on page view. */}
      {activePrompt && (
        <PremiumUpgradeModal
          open
          onClose={() => setActiveGate(null)}
          title={activePrompt.title}
          message={activePrompt.body}
          ctaLabel={activePrompt.ctaLabel}
          priceNote={activePrompt.priceNote}
          {...(activePrompt.checkout
            ? { checkoutPlan: activePrompt.checkoutPlan }
            : { ctaHref: activePrompt.href })}
        />
      )}
      </main>
    </div>
  );
}
