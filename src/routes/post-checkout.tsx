/**
 * Post-checkout page — users land here after Stripe Checkout.
 *
 * Flow:
 *   1. `createCheckoutSession` sets success_url to
 *      /post-checkout?session_id=cs_xxx&plan=starter
 *   2. Stripe redirects the customer here after payment.
 *   3. This page resolves the checkout session via the Stripe API,
 *      creates/links the user account, sets the `contrax_session` cookie,
 *      and shows a branded transition before redirecting.
 *   4. If no session_id is present, shows a troubleshooting message.
 */

import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import type Stripe from "stripe";
import { setCookie } from "@tanstack/react-start/server";
import { useEffect, useState, useCallback } from "react";
import { hashPassword } from "~/lib/password";
import { checkoutBidToOpen, clearCheckoutBid, clearCheckoutStarted, checkoutListToOpen, clearCheckoutList } from "~/lib/checkout-resume";
import { REPORT_DELIVERY, REPORT_PRICE } from "~/lib/pipeline-report";
import { trackEvent } from "~/lib/track";
import { PASS_CONTINUE_BUTTON, PASS_CONTINUE_OFFER_BODY, PASS_CONTINUE_OFFER_HEAD } from "~/lib/starter-pass";

const SESSION_TTL_DAYS = 30;
const SESSION_COOKIE = "contrax_session";

// ── Plan Display Helpers ───────────────────────────────────────────────────────

const PLAN_LABELS: Record<string, string> = {
  starter: "Starter",
  professional: "Professional",
  agency: "Agency",
  savings_premium: "Savings Premium",
};

function getPlanLabel(plan: string | undefined | null): string {
  if (!plan) return "Contrax";
  return PLAN_LABELS[plan] ?? plan.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function isSavingsPlan(plan: string | undefined | null): boolean {
  return plan === "savings_premium";
}

function getRedirectTarget(plan: string | undefined | null): string {
  if (isSavingsPlan(plan)) return "/savings/dashboard";
  return "/dashboard?onboarding=true";
}

// ── Server Function: Resolve checkout session ──────────────────────────────────

interface ResolveResult {
  email: string;
  plan: string;
  /** The email already had an account before this checkout: the plan is on
   *  it, but the buyer must sign in the normal way (starter-offer.ts). */
  signInRequired?: boolean;
  /** The $5 pass's end date (ISO), so the confirmation can say when it ends. */
  passEndsAt?: string | null;
  /** A signed link that opens the monthly checkout for this pass buyer (owner 2026-11-22). */
  passContinueUrl?: string | null;
  /** Starter at $9 a month: the next charge date (ISO), so the confirmation can say it (owner 2026-11-22). */
  monthlyNextChargeAt?: string | null;
  /** A one-hour link to set a password, only for an account this checkout created (owner 2026-11-23). */
  setPasswordUrl?: string | null;
}

const resolveCheckoutSession = createServerFn({ method: "POST" })
  .validator((data: unknown) => {
    if (typeof data !== "object" || data === null) {
      throw new Error("Invalid request");
    }
    const { sessionId } = data as { sessionId: string };
    if (!sessionId || typeof sessionId !== "string") {
      throw new Error("Session ID is required");
    }
    return { sessionId };
  })
  .handler(async ({ data }): Promise<ResolveResult> => {
    const stripeKey = process.env.STRIPE_SECRET_KEY;
    if (!stripeKey) throw new Error("Stripe is not configured");

    // Dynamic import so Stripe stays out of the client bundle
    const StripeModule = await import("stripe");
    const Stripe = StripeModule.default;
    const stripe = new Stripe(stripeKey, {
      apiVersion: "2025-06-16.acacia" as Stripe.LatestApiVersion,
    }) as {
      checkout: {
        sessions: {
          retrieve(
            id: string,
          ): Promise<{
            status?: string | null;
            created: number;
            customer_details?: { email?: string | null } | null;
            metadata?: Record<string, string> | null;
          }>;
        };
      };
    };

    // Retrieve the Stripe Checkout Session
    const session = await stripe.checkout.sessions.retrieve(data.sessionId);

    // Only a finished checkout signs anyone in.
    if (session.status !== "complete") throw new Error("This checkout is not complete yet.");

    const email = session.customer_details?.email?.trim().toLowerCase();
    if (!email) throw new Error("No customer email found in checkout session");

    const planTier = session.metadata?.plan_tier ?? null;

    // Look up or create user (idempotent — webhook may have already fired)
    const dbModule = await import("~/db");
    const db = dbModule.sql();
    const { postCheckoutAccess } = await import("~/lib/starter-offer");

    const metaId = Number(session.metadata?.user_id);
    const metadataUserId = Number.isInteger(metaId) && metaId > 0 ? metaId : null;
    const existing = (await db`
      SELECT id, plan_tier, created_at FROM users WHERE email = ${email}
    `) as { id: number; plan_tier: string | null; created_at: Date | string }[];
    const byId = metadataUserId
      ? ((await db`SELECT id FROM users WHERE id = ${metadataUserId}`) as { id: number }[])
      : [];

    // Who may be signed in (starter-offer.ts): the account that started the
    // checkout, or an account this pay-first checkout created — never an older
    // account that merely shares the email typed on Stripe's page.
    const access = postCheckoutAccess({
      metadataUserId,
      sessionCreatedMs: session.created * 1000,
      account: existing[0] ? { id: existing[0].id, createdAtMs: new Date(existing[0].created_at).getTime() } : null,
      metadataAccount: byId[0] ?? null,
    });

    if (access.kind === "sign_in_required") {
      return { email, plan: planTier ?? "starter", signInRequired: true };
    }

    let userId: number;
    if (access.kind === "login") {
      userId = access.userId;
      // Update plan_tier if the webhook didn't set it yet
      const row = access.userId === existing[0]?.id ? existing[0] : null;
      if (planTier && row && !row.plan_tier) {
        await db`
          UPDATE users SET plan_tier = ${planTier}, subscription_status = 'active', trial_started_at = NULL
          WHERE id = ${userId}
        `;
      }
    } else {
      // Webhook hasn't fired yet — create user now
      const passwordHash = await hashPassword(
        crypto.randomUUID() + crypto.randomUUID(),
      );
      const inserted = (await db`
        INSERT INTO users (email, password_hash, subscription_status, plan_tier, trial_started_at)
        VALUES (${email}, ${passwordHash}, 'active', ${planTier}, NULL)
        ON CONFLICT (email) DO NOTHING
        RETURNING id
      `) as { id: number }[];
      // The webhook created it a moment ago (same checkout): use that row.
      const row = inserted[0] ?? ((await db`SELECT id FROM users WHERE email = ${email}`) as { id: number }[])[0];
      if (!row) throw new Error("Could not set up your account. Please contact support.");
      userId = row.id;
    }

    // Starter 30-day pass dates (idempotent; the webhook records the same).
    if (userId != null) {
      const { recordCheckoutPass } = await import("~/lib/starter-pass.server");
      await recordCheckoutPass(userId, session);
    }

    // Owner 2026-11-04: a guest who paid with one email and then signs up with
    // another in this browser keeps the pass (src/lib/pass-claim.ts).
    if (userId != null && metadataUserId == null && session.metadata?.starter_pass === "true") {
      try {
        const { createPassClaim } = await import("~/lib/pass-claim.server");
        const { PASS_CLAIM_COOKIE, PASS_CLAIM_TTL_SECONDS } = await import("~/lib/pass-claim");
        const claim = await createPassClaim(userId);
        setCookie(PASS_CLAIM_COOKIE, claim, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: PASS_CLAIM_TTL_SECONDS });
      } catch (e) {
        console.error("[post-checkout] pass claim not set:", (e as Error).message);
      }
    }

    // Create session token
    const token = crypto.randomUUID();
    const expiresAt = new Date(
      Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000,
    );

    await db`
      INSERT INTO sessions (user_id, token, expires_at)
      VALUES (${userId}, ${token}, ${expiresAt.toISOString()})
    `;

    // Set the session cookie
    setCookie(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_TTL_DAYS * 24 * 60 * 60,
    });

    // The $5 pass: its end date, shown on the confirmation (owner 2026-11-09).
    const passEndsAt = session.metadata?.starter_pass === "true" ? new Date(session.created * 1000 + 30 * 24 * 60 * 60 * 1000).toISOString() : null;
    // Owner 2026-11-22: a pass buyer can switch on Starter at $9 a month here; the signed link names this account.
    let passContinueUrl: string | null = null;
    if (passEndsAt && userId != null) {
      try {
        const { passRenewUrl } = await import("~/lib/starter-pass.server");
        passContinueUrl = passRenewUrl(Number(userId), new Date(passEndsAt));
      } catch (e) {
        console.error("[post-checkout] continue link unavailable:", (e as Error).message);
      }
    }
    let monthlyNextChargeAt: string | null = null;
    if (session.metadata?.starter_monthly === "true") {
      const { starterNextChargeAt } = await import("~/lib/starter-pass");
      monthlyNextChargeAt = starterNextChargeAt(session.created).toISOString();
    }
    // Owner 2026-11-23 ("add it"): the first monthly buyer paid, then went signup, login, forgot
    // password and reset before he could set a password. An account this checkout made (bought
    // signed out; an older account sharing the email was turned away above) gets the button here.
    // The emailed link still works; this one lasts an hour.
    let setPasswordUrl: string | null = null;
    if (metadataUserId == null) {
      try {
        const { issuePasswordResetToken } = await import("~/lib/password-reset-tokens");
        const resetToken = await issuePasswordResetToken(email, 60 * 60 * 1000);
        setPasswordUrl = `/reset-password?token=${encodeURIComponent(resetToken)}`;
      } catch (e) {
        console.error("[post-checkout] set-password link unavailable:", (e as Error).message);
      }
    }
    return {
      email,
      plan: planTier ?? "starter",
      passEndsAt,
      passContinueUrl,
      monthlyNextChargeAt,
      setPasswordUrl,
    };
  });

// ── Route ─────────────────────────────────────────────────────────────────────

export const Route = createFileRoute("/post-checkout")({
  head: () => ({ meta: [{ name: "robots", content: "noindex, nofollow" }] }),
  validateSearch: (search: Record<string, unknown>) => ({
    session_id:
      typeof search.session_id === "string" ? search.session_id : undefined,
    plan: typeof search.plan === "string" ? search.plan : undefined,
  }),
  component: PostCheckoutPage,
});

// ── Animated Loading Dots ──────────────────────────────────────────────────────

function LoadingDots({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex items-center gap-1.5">
        <span
          className="h-2.5 w-2.5 rounded-full bg-blue-500 animate-bounce"
          style={{ animationDelay: "0ms" }}
        />
        <span
          className="h-2.5 w-2.5 rounded-full bg-blue-500 animate-bounce"
          style={{ animationDelay: "150ms" }}
        />
        <span
          className="h-2.5 w-2.5 rounded-full bg-blue-500 animate-bounce"
          style={{ animationDelay: "300ms" }}
        />
      </div>
      <p className="text-sm font-medium text-slate-600">{label}</p>
    </div>
  );
}

// ── Success Checkmark ──────────────────────────────────────────────────────────

function SuccessIcon() {
  return (
    <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-green-100 ring-4 ring-green-50">
      <svg
        className="h-8 w-8 text-green-600"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={2.5}
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M5 13l4 4L19 7"
        />
      </svg>
    </div>
  );
}

// ── Page Component ─────────────────────────────────────────────────────────────

/** How long a $5 pass buyer stays on this page before moving on; "Continue" skips the wait. */
// Owner 2026-11-22: longer, so the $9-a-month offer can be read before the page moves on.
const PASS_REDIRECT_MS = 25_000;

/**
 * The prepared report, offered to someone who has just paid (owner 2026-11-16: "$5 offers dont go
 * far"; "Why not" to putting the prepared report here). One link to the real sample, where the order
 * form is. Price and delivery are the report's own constants.
 */
function ReportOffer() {
  return (
    <a
      href="/sample-report?source=post-checkout"
      onClick={() => trackEvent("post_checkout_click", "sample_report")}
      className="mt-3 block rounded-lg border border-slate-900 bg-white px-3 py-3 text-left text-sm text-slate-700 hover:bg-slate-50"
    >
      <span className="block font-bold text-slate-900">Want it prepared for you? Pipeline Snapshot · {REPORT_PRICE} once</span>
      We build one report for your state and line of work: the federal contracts ending, who holds them and the open bids that fit.
      Emailed within {REPORT_DELIVERY}. <span className="font-semibold text-blue-700">Read a real sample →</span>
    </a>
  );
}

function PostCheckoutPage() {
  const { session_id, plan } = Route.useSearch();
  const navigate = useNavigate();
  const [status, setStatus] = useState<"loading" | "success" | "signin" | "error">(
    "loading",
  );
  const [errorMessage, setErrorMessage] = useState("");
  const [resolvedPlan, setResolvedPlan] = useState<string | undefined>(plan);
  const [resolvedEmail, setResolvedEmail] = useState<string>("");
  const [passEndsAt, setPassEndsAt] = useState<string | null>(null);
  const [passContinueUrl, setPassContinueUrl] = useState<string | null>(null);
  const [monthlyNextChargeAt, setMonthlyNextChargeAt] = useState<string | null>(null);
  const [setPasswordUrl, setSetPasswordUrl] = useState<string | null>(null);

  // Derive display info from plan
  const planLabel = getPlanLabel(resolvedPlan);
  const savingsProduct = isSavingsPlan(resolvedPlan);
  const redirectTarget = getRedirectTarget(resolvedPlan);

  const handleContinue = useCallback(() => {
    navigate({ to: redirectTarget });
  }, [navigate, redirectTarget]);

  useEffect(() => {
    if (!session_id) {
      setStatus("error");
      setErrorMessage(
        "No checkout session found. If you just completed payment, please check your email for a confirmation link, or contact support.",
      );
      return;
    }

    let cancelled = false;
    let redirectTimer: ReturnType<typeof setTimeout>;

    async function resolve() {
      try {
        const result = await resolveCheckoutSession({
          data: { sessionId: session_id! },
        });
        if (cancelled) return;
        setResolvedPlan(result.plan);
        setResolvedEmail(result.email);
        const passEnd = "passEndsAt" in result ? ((result as { passEndsAt?: string | null }).passEndsAt ?? null) : null;
        setPassEndsAt(passEnd);
        setPassContinueUrl("passContinueUrl" in result ? ((result as { passContinueUrl?: string | null }).passContinueUrl ?? null) : null);
        const monthlyNext = "monthlyNextChargeAt" in result ? ((result as { monthlyNextChargeAt?: string | null }).monthlyNextChargeAt ?? null) : null;
        setMonthlyNextChargeAt(monthlyNext);
        setSetPasswordUrl("setPasswordUrl" in result ? ((result as { setPasswordUrl?: string | null }).setPasswordUrl ?? null) : null);
        // Paid: stop offering to resume this checkout (owner 2026-11-08).
        clearCheckoutStarted();
        // Started from a bid's "Open this bid: $5"? Land back on that bid, unlocked (owner 2026-11-08).
        const bidToOpen = result.signInRequired ? null : checkoutBidToOpen();
        if (result.signInRequired) {
          setStatus("signin");
          return;
        }
        setStatus("success");

        // Auto-redirect after 1.5s
        redirectTimer = setTimeout(() => {
          if (bidToOpen) {
            clearCheckoutBid();
            navigate({ to: "/bid/$bidId", params: { bidId: String(bidToOpen) }, search: { source: "checkout" } as never });
            return;
          }
          // Came from a state or trade list? Go back to it, unlocked (owner 2026-12-03).
          const listToOpen = checkoutListToOpen();
          if (listToOpen) {
            clearCheckoutList();
            window.location.assign(`${listToOpen}?source=checkout`);
            return;
          }
          navigate({ to: getRedirectTarget(result.plan) });
          // A pass buyer gets time to read the pass note and the report offer below (owner 2026-11-16).
        }, passEnd || monthlyNext ? PASS_REDIRECT_MS : 1500);
      } catch (err) {
        if (cancelled) return;
        setStatus("error");
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Failed to set up your account. Please try again or contact support.",
        );
      }
    }

    resolve();

    return () => {
      cancelled = true;
      if (redirectTimer) clearTimeout(redirectTimer);
    };
  }, [session_id, navigate]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-blue-50 flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="text-center mb-8">
          <a
            href="/"
            className="inline-flex items-center gap-2.5"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 shadow-md shadow-slate-900/20">
              <svg
                className="h-5 w-5 text-amber-400"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
            </span>
            <span className="text-xl font-bold tracking-tight text-slate-900">
              Contrax
            </span>
          </a>
        </div>

        {/* Card */}
        <div className="rounded-2xl border border-gray-200/80 bg-white p-8 shadow-xl shadow-gray-200/50">
          {/* Loading State */}
          {status === "loading" && (
            <div className="text-center">
              <div className="mb-6">
                <LoadingDots label="Setting up your account…" />
              </div>
              <h1 className="text-2xl font-bold text-slate-900">
                Welcome to Contrax
              </h1>
              <p className="mt-2 text-sm text-gray-500">
                Your payment is confirmed — we&rsquo;re preparing your{" "}
                {planLabel} dashboard.
              </p>
              {/* Progress bar */}
              <div className="mt-6 mx-auto h-1.5 w-48 overflow-hidden rounded-full bg-gray-100">
                <div className="h-full animate-progress rounded-full bg-gradient-to-r from-blue-500 to-blue-600" />
              </div>
            </div>
          )}

          {/* Success State */}
          {status === "success" && (
            <div className="text-center">
              <div className="mb-5">
                <SuccessIcon />
              </div>
              <h1 className="text-2xl font-bold text-slate-900">
                Welcome to Contrax{savingsProduct ? " Savings" : ""}!
              </h1>
              <p className="mt-2 text-sm text-gray-500">
                You&rsquo;re all set with{" "}
                <span className="font-semibold text-slate-700">
                  {planLabel}
                </span>
                {!savingsProduct && " — let's get your profile set up so we can find the right contracts for you."}
                {savingsProduct && " — start scanning your bills and finding savings."}
              </p>
              {passEndsAt && (
                <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
                  You paid $9 one time. Your pass runs until{" "}
                  <span className="font-semibold">
                    {new Date(passEndsAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/New_York" })}
                  </span>
                  . <span className="font-semibold">Nothing renews</span>: on that day it simply ends, and you&apos;re never charged again unless you
                  choose to keep going. We emailed you this too.
                </p>
              )}
              {monthlyNextChargeAt && (
                <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
                  You paid $19 today. Starter renews at <span className="font-semibold">$19 each month</span> until you cancel; the next charge is on{" "}
                  <span className="font-semibold">
                    {new Date(monthlyNextChargeAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/New_York" })}
                  </span>
                  . We email you a reminder three days before each charge, and you can cancel in{" "}
                  <a href="/settings" className="font-semibold underline">Settings</a>. We emailed you this too.
                </p>
              )}
              {passEndsAt && passContinueUrl && (
                <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-3 text-left text-sm text-slate-800">
                  <p className="font-semibold">{PASS_CONTINUE_OFFER_HEAD}</p>
                  <p className="mt-1">{PASS_CONTINUE_OFFER_BODY}</p>
                  <a
                    href={passContinueUrl}
                    onClick={() => trackEvent("pass_continue_click", "post_checkout")}
                    className="mt-2 block rounded-lg bg-amber-500 px-4 py-2.5 text-center font-semibold text-white hover:bg-amber-600"
                  >
                    {PASS_CONTINUE_BUTTON}
                  </a>
                  <p className="mt-1.5 text-xs text-slate-500">Or do nothing: your pass ends on its own and you are never charged. This offer is in your email too.</p>
                </div>
              )}
              {resolvedEmail && (
                <p className="mt-3 rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-900">
                  Your {planLabel} {passEndsAt ? "pass" : "plan"} is on <span className="font-semibold">{resolvedEmail}</span>. Sign in with that email
                  next time; we emailed it a link to set your password.
                </p>
              )}
              {setPasswordUrl && (
                <a
                  href={setPasswordUrl}
                  onClick={() => trackEvent("post_checkout_set_password_click", resolvedPlan ?? "")}
                  className="mt-3 block w-full rounded-xl bg-slate-900 px-6 py-3 text-center text-sm font-semibold text-white transition-colors hover:bg-slate-800"
                >
                  Set your password now →
                </a>
              )}
              {/* Owner 2026-11-24 ("add it"): 107 visitors were shown the app banner and 1 installed. The
                  app's alerts are for members, so it is offered here, to the person who just paid. */}
              {!savingsProduct && (
                <a
                  href="/app?source=post_checkout"
                  onClick={() => trackEvent("post_checkout_click", "app")}
                  className="mt-3 block rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-blue-700 hover:border-blue-300"
                >
                  📱 Get new matching bids on your phone →
                </a>
              )}
              {!savingsProduct && <ReportOffer />}
              {!savingsProduct && (
                <a
                  href="/app?source=post-checkout"
                  className="mt-3 block rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900 hover:bg-amber-100"
                >
                  📱 Get new bids on your phone: install the Contrax app and turn on alerts →
                </a>
              )}
              <p className="mt-4 text-xs text-gray-400">
                Redirecting you automatically…
              </p>
              <button
                type="button"
                onClick={handleContinue}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-6 py-3 text-sm font-semibold text-white shadow-sm transition-all hover:bg-slate-800 hover:shadow-md active:scale-[0.98]"
              >
                {savingsProduct ? "Go to Savings Dashboard" : "Continue to Dashboard"}
                <svg
                  className="h-4 w-4"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M13 7l5 5m0 0l-5 5m5-5H6"
                  />
                </svg>
              </button>
            </div>
          )}

          {/* Paid with an email that already has an account: sign in normally */}
          {status === "signin" && (
            <div className="text-center">
              <div className="mb-5">
                <SuccessIcon />
              </div>
              <h1 className="text-2xl font-bold text-slate-900">Payment received</h1>
              <p className="mt-2 text-sm text-gray-500">
                {planLabel} is now on the Contrax account for{" "}
                <span className="font-semibold text-slate-700">{resolvedEmail}</span>. That email already had an
                account, so please sign in to it to continue.
              </p>
              <div className="mt-6 space-y-3">
                <a
                  href="/login"
                  className="block w-full rounded-xl bg-slate-900 px-6 py-3 text-sm font-semibold text-white hover:bg-slate-800 transition-colors"
                >
                  Sign in
                </a>
                <a href="/forgot-password" className="block text-sm font-medium text-blue-600 hover:text-blue-500">
                  Forgot your password?
                </a>
              </div>
            </div>
          )}

          {/* Error State */}
          {status === "error" && (
            <div className="text-center">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-100">
                <svg
                  className="h-6 w-6 text-red-600"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </div>
              <h1 className="text-xl font-bold text-slate-900">
                Something went wrong
              </h1>
              <p className="mt-2 text-sm text-gray-500">{errorMessage}</p>
              <div className="mt-6 space-y-3">
                <a
                  href="/login"
                  className="block w-full rounded-xl bg-slate-900 px-6 py-3 text-sm font-semibold text-white hover:bg-slate-800 transition-colors"
                >
                  Go to login
                </a>
                <a
                  href="/signup"
                  className="block w-full rounded-xl border border-gray-300 bg-white px-6 py-3 text-sm font-semibold text-gray-700 hover:bg-gray-50 transition-colors"
                >
                  Create account manually
                </a>
                <p className="text-xs text-gray-400">
                  Need help? Email us at{" "}
                  <a
                    href="mailto:contrax.companyllc@gmail.com"
                    className="text-blue-600 hover:text-blue-500"
                  >
                    contrax.companyllc@gmail.com
                  </a>
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <p className="mt-6 text-center text-xs text-gray-400">
          &copy; {new Date().getFullYear()} Contrax LLC. All rights reserved.
        </p>
      </div>
    </div>
  );
}
