import { useState } from "react";
import { NOT_A_JOB_BOARD } from "~/lib/home-big-number";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { PRIVATE_LIST_PATH } from "~/lib/private-list";
import { FREE_DOOR_CLOSED_NOTE } from "~/lib/signup-door";
import { createServerFn } from "@tanstack/react-start";
import { getCurrentUser } from "~/lib/auth";
import { checkTrial } from "~/routes/dashboard";
import { redirectToCheckout } from "~/lib/checkout";
import { PLAN_COPY, upgradeFeatures } from "~/lib/plan-features";
import { formatDollars, shortDate, tradePlace, type UpgradePitch } from "~/lib/upgrade-pitch";
import { STARTER_FIRST_MONTH_NOTE, STARTER_FIRST_MONTH_PRICE } from "~/lib/starter-offer";
import { CheckoutTrust } from "~/components/CheckoutTrust";
import { PRICE_AGAINST_OTHERS, bidTopTerms } from "~/lib/bid-top-offer";
import { BID_PREP_PRICE } from "~/lib/bid-prep";
import { trackEvent } from "~/lib/track";
import { HOLIDAY_SHORT, HOLIDAY_YEAR_PRICE, holidaySaleOn } from "~/lib/holiday-sale";
import { daysLeftLabel, type UpgradeBidContext } from "~/lib/upgrade-bid-context";

const getStatus = createServerFn({ method: "GET" }).handler(async () => {
  const u = await getCurrentUser();
  if (!u) return { status: null, pitch: null, signedIn: false };
  const { loadUpgradePitch } = await import("~/lib/upgrade-pitch.server");
  const [status, pitch] = await Promise.all([checkTrial(), loadUpgradePitch(u.id, u.created_at)]);
  return { status, pitch, signedIn: true };
});

// Owner 2026-12-06 ("2-5"): show the visitor the bid they were looking at. Public fields only.
const getBidContext = createServerFn({ method: "GET" })
  .validator((d: unknown) => ({ bid: /^\d{1,10}$/.test(String((d as any)?.bid ?? "")) ? String((d as any).bid) : "" }))
  .handler(async ({ data }): Promise<UpgradeBidContext | null> => {
    if (!data.bid) return null;
    try {
      const { sql } = await import("~/db");
      const { upgradeBidContext } = await import("~/lib/upgrade-bid-context");
      const rows = (await sql()`
        SELECT title, location, normalized_state AS state, due_date, (closed_at IS NOT NULL) AS closed, source
        FROM bids WHERE id = ${Number(data.bid)} LIMIT 1`) as any[];
      const row = rows[0];
      if (!row?.state) return null;
      const n = (await sql()`
        SELECT count(*)::int AS n FROM bids
        WHERE closed_at IS NULL AND due_date >= now() AND normalized_state = ${row.state}`) as any[];
      return upgradeBidContext(row, n[0]?.n ?? 0);
    } catch {
      return null;
    }
  });

// Owner 2026-10-26: 11 Radar visitors reached /upgrade and none bought. Signed-out
// visitors get the free trial first; each plan shows its top features, the rest folded.
const TOP_FEATURES = 4;

export const Route = createFileRoute("/upgrade")({
  head: () => ({ meta: [{ name: "robots", content: "noindex, nofollow" }] }),
  // A canceled Stripe checkout returns here with the plan it was for (#441).
  validateSearch: (search: Record<string, unknown>) => ({
    checkout: search.checkout === "cancelled" ? ("cancelled" as const) : undefined,
    plan: ["starter", "professional", "agency"].includes(String(search.plan)) ? String(search.plan) : undefined,
    // Owner 2026-11-02: the bid a $5 click came from, so the page can link back to it.
    bid: /^\d{1,10}$/.test(String(search.bid ?? "")) ? String(search.bid) : undefined,
    // Owner 2026-11-29: the $90 year email opens this page with the yearly plan already chosen.
    interval: search.interval === "year" ? ("year" as const) : undefined,
    // Owner 2026-11-29 ("close it"): a closed free-signup link lands here and is told so.
    from: search.from === "free" ? ("free" as const) : undefined,
  }),
  loaderDeps: ({ search }) => ({ bid: search.bid }),
  loader: async ({ deps }) => {
    const [base, bidContext] = await Promise.all([getStatus(), deps.bid ? getBidContext({ data: { bid: deps.bid } }) : Promise.resolve(null)]);
    // Owner 2026-12-21 ("we need revenue"; found while tracing where buyers drop off): this page was still
    // selling "Contrax Government Bids" Starter at $12 to anyone who reached it from an old link, the
    // sign-in page or a closed signup. Government bids were dropped on 2026-12-20, so a visitor with no
    // account goes to the private list. A signed-in member on an earlier plan still sees their page.
    if (!base.signedIn) throw redirect({ href: PRIVATE_LIST_PATH, statusCode: 302 });
    return { ...base, bidContext };
  },
  component: Upgrade,
});

// Yearly mirrors ANNUAL_UNIT_AMOUNTS in src/lib/stripe.ts: 10 × monthly, except Starter, which stays $90 while the month is $12 (owner 2026-12-18; $19 from 2026-11-29).
const plans = [
  { id: "starter", name: "Starter", price: 12, yearly: 90 },
  { id: "professional", name: "Professional", price: 79, yearly: 790 },
  { id: "agency", name: "Agency", price: 199, yearly: 1990 },
] as const;

function Upgrade() {
  const { status, pitch, signedIn, bidContext } = Route.useLoaderData();
  const { checkout, plan, bid, interval: startInterval, from } = Route.useSearch();
  const showBid = Boolean(bidContext) && !signedIn && checkout !== "cancelled";
  const [pendingPlan, setPendingPlan] = useState<string | null>(null);
  const [interval, setInterval] = useState<"month" | "year">(startInterval ?? "month");
  const sale = holidaySaleOn();
  const endsLabel =
    status?.active && status.endsAt
      ? new Date(status.endsAt).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        })
      : null;

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-16">
      <div className="mx-auto max-w-6xl">
        <a href={bid ? `/bid/${bid}` : signedIn ? "/dashboard" : "/radar"} className="text-sm text-slate-500">
          {bid ? "← Back to the bid" : signedIn ? "← Dashboard" : "← Back to Radar"}
        </a>
        {bid && plan === "starter" && !showBid && (
          <p className="mx-auto mt-6 max-w-2xl rounded-xl border border-amber-200 bg-amber-50 px-5 py-3 text-center text-sm text-amber-900">
            Starter opens the official notice for the bid you were looking at, and every other one. $12 a month.
          </p>
        )}
        {from === "free" && !signedIn && (
          <p role="status" className="mx-auto mt-6 max-w-2xl rounded-xl border border-slate-300 bg-white px-5 py-3 text-center text-sm font-semibold text-slate-800">
            {FREE_DOOR_CLOSED_NOTE}
          </p>
        )}
        <h1 className="mt-8 text-center text-3xl font-bold text-slate-900">
          {signedIn ? "Keep going with Contrax" : showBid ? "Get what you need to bid on this contract" : "Get every new bid in your trade"}
        </h1>
        {showBid && bidContext && (
          <div className="mx-auto mt-6 max-w-xl rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm">
            <p className="text-xs font-bold uppercase tracking-wide text-amber-700">The bid you were looking at</p>
            <p className="mt-1 text-lg font-bold text-slate-900">{bidContext.title}</p>
            <p className="mt-1 text-sm text-slate-700">
              {bidContext.place} · Bids due {bidContext.closes} ({daysLeftLabel(bidContext.daysLeft)})
            </p>
            <p className="mt-3 text-sm text-slate-700">
              Starter opens the official notice and its documents for this bid, with a step-by-step guide to submitting it
              {bidContext.moreInState > 0 ? `, plus ${bidContext.moreInState.toLocaleString("en-US")} more open in ${bidContext.stateName} right now.` : "."}
            </p>
            {/* Owner 2026-12-06 ("1 through 3"): the done-for-you offer beside the price, only where the bid page sells it. */}
            {bidContext.prepOk && bid && (
              <a
                href={`/bid/${bid}#bid-prep`}
                onClick={() => trackEvent("upgrade_bid_prep_click", String(bid))}
                className="mt-3 block rounded-lg border border-emerald-600 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-100"
              >
                Want it done for you? We prepare this bid's paperwork, {BID_PREP_PRICE} one time →
              </a>
            )}
          </div>
        )}
        <p className="mt-3 text-center text-slate-600">
          {!signedIn && plan === "starter" && checkout !== "cancelled"
            ? "Starter is $12 a month."
            : !signedIn
            ? sale ? "Starter is $12 a month. Holiday sale: $69 for the first year, then $90 a year." : "Starter is $12 a month, or $90 a year."
            : plan && checkout !== "cancelled" ? "Continue with your selected plan, or explore Contrax first." : status?.active
            ? `Your trial ends in ${status.daysLeft} day${status.daysLeft === 1 ? "" : "s"}${
                endsLabel ? ` (${endsLabel})` : ""
              }. Choose a plan to keep going.`
            : "Choose a plan to keep going."}
        </p>
        <p className="mt-2 text-center text-sm text-slate-500">{NOT_A_JOB_BOARD}</p>
        {checkout === "cancelled" && (
          <p role="status" className="mx-auto mt-6 max-w-3xl rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-center text-sm text-amber-900">
            Checkout was canceled. No payment was made. You can choose a plan below whenever you’re ready.
          </p>
        )}
        {/* Not for a signed-out $5 visitor (owner 2026-11-10): "subscribing starts paid billing" contradicted
            the one-time $9 card right below it. */}
        {plan && checkout !== "cancelled" && signedIn && (
          <div className="mt-5 text-center">
            <p className="text-sm text-slate-600">Subscribing starts paid billing now. You can also continue without subscribing.</p>
            <a href="/radar?first_run=1" className="mt-3 inline-block font-semibold text-blue-700 underline">
              {status?.active ? "Explore my free trial first →" : "Continue without subscribing →"}
            </a>
          </div>
        )}
        {/* Pay without making an account first (owner 2026-11-10, "2"): someone who tapped $5 gets one
            button to Stripe, which asks for the email; /post-checkout creates the account after payment. */}
        {/* Owner 2026-12-17 ("someone ... reached pricing page and left"): three visitors that morning landed on
            plain /upgrade, where this box was hidden and no pay button showed on a phone's first screen. It
            now shows for every signed-out visitor who has not picked a different plan. */}
        {!signedIn && (!plan || plan === "starter") && checkout !== "cancelled" && (
          <div className="mx-auto mt-6 max-w-xl rounded-2xl border-2 border-amber-400 bg-white p-6 text-center shadow-sm">
            <p className="text-lg font-bold text-slate-900">$12 a month. No account needed first.</p>
            <p className="mt-1 text-sm font-semibold text-slate-800">{bidTopTerms(STARTER_FIRST_MONTH_PRICE)} {PRICE_AGAINST_OTHERS}</p>
            <p className="mt-1 text-sm text-slate-600">Stripe asks for your email, and your Contrax account is set up the moment you pay.</p>
            <button
              type="button"
              disabled={pendingPlan !== null}
              onClick={async () => {
                setPendingPlan("starter");
                try { await redirectToCheckout("starter", { interval: "month" }); }
                finally { setPendingPlan(null); }
              }}
              className="mt-4 w-full rounded-xl bg-amber-400 px-6 py-3 text-base font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-60"
            >
              {pendingPlan === "starter" ? "Opening secure checkout…" : "Pay $12 and start now →"}
            </button>
            <CheckoutTrust className="mt-2" />
            <p className="mt-3 text-xs text-slate-500">
              Already have an account? <a href={`/login?redirect=${encodeURIComponent(`/upgrade?plan=starter${bid ? `&bid=${bid}` : ""}`)}`} className="underline">Sign in</a>
            </p>
          </div>
        )}
        {!signedIn && !((!plan || plan === "starter") && checkout !== "cancelled") && (
          <p className="mx-auto mt-6 max-w-xl text-center text-xs text-slate-500">
            Already have an account? <a href="/login?redirect=%2Fupgrade" className="underline">Sign in</a>
          </p>
        )}
        {!signedIn && <h2 className="mt-12 text-center text-lg font-semibold text-slate-700">Or choose a plan now</h2>}
        {pitch && <YourMatches pitch={pitch} />}
        <div className="mt-8 flex justify-center">
          <div role="radiogroup" aria-label="Billing period" className="inline-flex rounded-full border border-slate-200 bg-white p-1 text-sm font-semibold shadow-sm">
            {(["month", "year"] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={interval === v}
                onClick={() => setInterval(v)}
                className={`rounded-full px-4 py-1.5 transition ${
                  interval === v ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {v === "month" ? "Monthly" : "Yearly · costs less"}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-8 grid gap-6 md:grid-cols-3">
          {plans.map((p) => {
            const isCurrent = status?.planTier === p.id;
            const wasSelected = plan === p.id;
            return (
              <div
                key={p.id}
                className={`relative rounded-2xl border bg-white p-7 shadow-sm ${
                  isCurrent
                    ? "border-amber-400 ring-2 ring-amber-400/30"
                    : "border-slate-200"
                }`}
              >
                {isCurrent && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-amber-500 px-3 py-0.5 text-xs font-semibold text-white shadow-sm">
                    Your plan
                  </div>
                )}
                {wasSelected && <div className="mb-3 text-sm font-semibold text-amber-700">{checkout === "cancelled" ? "Your previous selection" : "Your selected plan"}</div>}
                <h2 className="text-xl font-bold text-slate-900">{p.name}</h2>
                <p className="mt-1 text-sm text-slate-600">{PLAN_COPY[p.id].description}</p>
                {interval === "month" ? (
                  <>
                    <p className="mt-4 text-4xl font-extrabold text-slate-900">
                      ${p.price}
                      <span className="text-sm font-normal text-slate-500">/mo</span>
                    </p>
                    {p.id === "starter" && <p className="mt-1 text-sm font-semibold text-emerald-700">{STARTER_FIRST_MONTH_NOTE}</p>}
                  </>
                ) : (
                  <>
                    <p className="mt-4 text-4xl font-extrabold text-slate-900">
                      ${(sale && p.id === "starter" ? HOLIDAY_YEAR_PRICE : p.yearly).toLocaleString("en-US")}
                      <span className="text-sm font-normal text-slate-500">{sale && p.id === "starter" ? " first year" : "/yr"}</span>
                    </p>
                    {sale && p.id === "starter" ? <p className="mt-1 text-sm font-semibold text-amber-700">{HOLIDAY_SHORT} Then ${p.yearly} a year.</p> : null}
                    {/* The saving is only stated where paying yearly really costs less (Starter: $90 against $144). */}
                    {p.yearly < p.price * 12 ? (
                      <p className="mt-1 text-sm text-emerald-700">
                        ${(p.price * 12).toLocaleString("en-US")} if paid monthly. You save ${(p.price * 12 - (sale && p.id === "starter" ? HOLIDAY_YEAR_PRICE : p.yearly)).toLocaleString("en-US")}{sale && p.id === "starter" ? " the first year" : ""}.
                      </p>
                    ) : (
                      <p className="mt-1 text-sm text-slate-600">Paying monthly costs less: ${p.price} a month.</p>
                    )}
                    <p className="mt-1 text-xs text-slate-500">Renews each year until you cancel. Yearly plans are not refunded.</p>
                  </>
                )}
                {/* What the plan includes (owner 2026-10-19): the same list as /pricing. */}
                <FeatureList features={upgradeFeatures(PLAN_COPY[p.id].features)} />
                <button
                  disabled={pendingPlan !== null}
                  onClick={async () => {
                    setPendingPlan(p.id);
                    try { await redirectToCheckout(p.id, { interval }); }
                    finally { setPendingPlan(null); }
                  }}
                  className={`mt-8 w-full rounded-xl px-4 py-3 font-semibold transition hover:opacity-90 ${
                    p.id === "starter" || isCurrent ? "bg-amber-400 text-slate-950 hover:bg-amber-300" : "bg-slate-900 text-white hover:bg-slate-800"
                  }`}
                >
                  {pendingPlan === p.id
                    ? "Opening secure checkout…"
                    : p.id === "starter" && interval === "month"
                      ? `Start Starter for $${STARTER_FIRST_MONTH_PRICE} a month`
                      : `Subscribe to ${p.name}`}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function FeatureList({ features }: { features: string[] }) {
  const item = (f: string) => (
    <li key={f} className="flex gap-2">
      <span aria-hidden="true" className="text-emerald-600">✓</span>
      <span>{f}</span>
    </li>
  );
  const rest = features.slice(TOP_FEATURES);
  return (
    <>
      <ul className="mt-5 space-y-2 text-sm text-slate-700">{features.slice(0, TOP_FEATURES).map(item)}</ul>
      {rest.length > 0 && (
        <details className="mt-2 text-sm text-slate-700">
          <summary className="cursor-pointer font-semibold text-blue-700">+{rest.length} more</summary>
          <ul className="mt-2 space-y-2">{rest.map(item)}</ul>
        </details>
      )}
    </>
  );
}

/**
 * Owner 2026-10-19 (items 1, 2 and 5): what this account actually matched,
 * instead of a feature list. Real rows only; each part hides without data.
 */
function YourMatches({ pitch }: { pitch: UpgradePitch }) {
  const where = tradePlace(pitch);
  if (pitch.newMatches === 0 && !pitch.typicalAward) return null;
  return (
    <section className="mx-auto mt-8 max-w-3xl rounded-2xl border border-amber-300 bg-amber-50 p-6">
      {pitch.newMatches > 0 && (
        <>
          <h2 className="text-lg font-bold text-slate-900">
            Since you joined on {shortDate(pitch.since)}, {pitch.newMatches} new{" "}
            {pitch.newMatches === 1 ? "bid" : "bids"} matched {where}.
          </h2>
          <ul className="mt-3 space-y-2">
            {pitch.examples.map((b) => (
              <li key={b.id}>
                <a href={`/bid/${b.id}`} className="block rounded-lg border border-amber-200 bg-white px-3 py-2 hover:border-amber-400">
                  <span className="block truncate text-sm font-semibold text-slate-900">{b.title}</span>
                  <span className="block text-xs text-slate-500">
                    {b.agency || "Government buyer"}
                    {b.dueDate ? ` · due ${shortDate(b.dueDate)}` : ""}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
      {pitch.headStart.count > 0 && (
        <p className="mt-4 text-sm font-semibold text-slate-800">
          🔒 {pitch.headStart.count} of {pitch.headStart.count === 1 ? "them is" : "them are"} brand new. Paid plans open the
          official posting today.
        </p>
      )}
      {pitch.typicalAward && (
        <p className="mt-3 text-sm text-slate-700">
          Recent federal contracts for {pitch.typicalAward.scope === "state" ? where : pitch.tradeLabel || "your trade"}{" "}
          were awarded at a median of <strong>{formatDollars(pitch.typicalAward.median)}</strong> ({pitch.typicalAward.count}{" "}
          awards, USAspending.gov). Starter is $12 a month.
        </p>
      )}
    </section>
  );
}
