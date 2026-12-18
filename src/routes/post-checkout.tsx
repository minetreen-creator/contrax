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
import { useEffect, useState, useCallback } from "react";
import { checkoutBidToOpen, clearCheckoutBid, clearCheckoutStarted, checkoutListToOpen, clearCheckoutList } from "~/lib/checkout-resume";
import { REPORT_DELIVERY, REPORT_PRICE } from "~/lib/pipeline-report";
import { trackEvent } from "~/lib/track";
import { PASS_CONTINUE_BUTTON, PASS_CONTINUE_OFFER_BODY, PASS_CONTINUE_OFFER_HEAD } from "~/lib/starter-pass";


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

// ── After payment: /api/post-checkout does the work (src/lib/post-checkout.server.ts) ──────────

type ResolveResult = import("~/lib/post-checkout.server").ResolveResult;

/**
 * Owner 2026-12-09: asks the API route to finish the checkout. A plain HTTP request, so the session
 * cookie arrives on an ordinary response (the browser-called server function this replaces left ten
 * of twelve buyers on the login or signup page).
 */
async function resolveCheckoutSession({ data }: { data: { sessionId: string } }): Promise<ResolveResult> {
  const res = await fetch("/api/post-checkout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ sessionId: data.sessionId }),
  });
  const body = (await res.json().catch(() => null)) as (ResolveResult & { error?: string }) | null;
  if (!res.ok || !body || body.error) throw new Error(body?.error || "We could not finish setting up your account.");
  return body;
}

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
          trackEvent("post_checkout_status", "signin");
          setStatus("signin");
          return;
        }
        trackEvent("post_checkout_status", "success");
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
        // Owner 2026-12-09: which message a paying buyer was shown, so a failure here is never silent again.
        trackEvent("post_checkout_status", `error:${err instanceof Error ? err.message.slice(0, 60) : "unknown"}`);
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
                  You paid $12 today. Starter renews at <span className="font-semibold">$12 each month</span> until you cancel; the next charge is on{" "}
                  <span className="font-semibold">
                    {new Date(monthlyNextChargeAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/New_York" })}
                  </span>
                  . We email you a reminder three days before each charge, and you can cancel in{" "}
                  <a href="/settings" className="font-semibold underline">Settings</a>. We emailed you this too.
                </p>
              )}
              {/* Owner 2026-12-15: the capability statement offered on the page a buyer lands on after paying. */}
              {!savingsProduct && (
                <a
                  href="/services/capability-statement?source=post_checkout"
                  onClick={() => trackEvent("service_offer_click", "capability-statement:post_checkout")}
                  className="mt-3 block rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-left text-sm text-slate-800 no-underline hover:border-amber-400"
                >
                  <span className="block font-semibold">Buyers will ask for your capability statement</span>
                  <span className="mt-1 block">It is the one-page company summary purchasing officers and primes want before they take a call. We write yours for $99, one time.</span>
                  <span className="mt-1 block font-semibold text-blue-700">See what you get →</span>
                </a>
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
              {/* Owner 2026-12-09: a buyer who reaches this page from Stripe has paid. The page says so,
                  and sends them to set a password, never to pay again or make a second account. */}
              <h1 className="text-xl font-bold text-slate-900">
                {session_id ? "Your payment went through" : "Something went wrong"}
              </h1>
              <p className="mt-2 text-sm text-gray-500">
                {session_id
                  ? "We could not sign you in automatically. Your account uses the email you paid with. Set a password and you are in. You do not need to pay again."
                  : errorMessage}
              </p>
              <div className="mt-6 space-y-3">
                <a
                  href={session_id ? "/forgot-password" : "/login"}
                  onClick={() => trackEvent("post_checkout_error_click", session_id ? "set_password" : "login")}
                  className="block w-full rounded-xl bg-slate-900 px-6 py-3 text-sm font-semibold text-white hover:bg-slate-800 transition-colors"
                >
                  {session_id ? "Set my password" : "Go to login"}
                </a>
                <a
                  href={session_id ? "/login" : "/signup"}
                  className="block w-full rounded-xl border border-gray-300 bg-white px-6 py-3 text-sm font-semibold text-gray-700 hover:bg-gray-50 transition-colors"
                >
                  {session_id ? "I already have a password: sign in" : "Create account manually"}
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
