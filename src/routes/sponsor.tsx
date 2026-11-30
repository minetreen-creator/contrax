import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { SiteHeader } from "~/components/SiteHeader";
import { trackEvent } from "~/lib/track";
import { CURRENT_SPONSOR, SPONSOR_HONEST_NOTE, SPONSOR_INCLUDES, SPONSOR_NEXT_STEP, SPONSOR_PRICE, SPONSOR_TAKEN_NOTE, SPONSOR_WHO } from "~/lib/sponsor";

/**
 * /sponsor — the sitewide sponsor spot (owner 2026-11-30; rules and wording in ~/lib/sponsor).
 * One business at a time, $99 a month, paid by card on Stripe. The page promises placement only.
 */
const TITLE = "Sponsor Contrax: one spot, on every page | Contrax";
const DESCRIPTION = `One business at a time is named at the foot of the pages of Contrax, the government bid site for contractors. ${SPONSOR_PRICE} a month, cancel anytime.`;

export const Route = createFileRoute("/sponsor")({
  validateSearch: (s: Record<string, unknown>): { paid?: "1" | "cancelled" } => (String(s.paid) === "1" ? { paid: "1" } : s.paid === "cancelled" ? { paid: "cancelled" } : {}),
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
    ],
    links: [{ rel: "canonical", href: "https://www.contrax.company/sponsor" }],
  }),
  component: SponsorPage,
});

function SponsorPage() {
  const { paid } = Route.useSearch();
  const [business, setBusiness] = useState("");
  const [site, setSite] = useState("");
  const [email, setEmail] = useState("");
  const [fax, setFax] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const field = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900";
  return (
    <>
      <SiteHeader />
      <main className="bg-white text-slate-900">
        <section className="mx-auto max-w-3xl px-4 py-12 sm:py-16">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-600">Sponsor Contrax</p>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">One sponsor, on every page: {SPONSOR_PRICE} a month</h1>
          <p className="mt-4 text-base text-slate-700">
            Contrax is where contractors look for government contracts to bid on. One business at a time is named at the foot of its pages.
          </p>
          <p className="mt-2 text-sm text-slate-600">{SPONSOR_WHO}</p>
          <ul className="mt-6 space-y-2 text-base text-slate-800">
            {SPONSOR_INCLUDES.map((line) => (
              <li key={line} className="flex gap-2"><span aria-hidden className="text-emerald-600">✓</span><span>{line}</span></li>
            ))}
          </ul>
          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-center text-sm text-slate-700">
            <span className="mr-2 rounded bg-slate-200 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-slate-600">Sponsor</span>
            <span className="font-semibold text-slate-900 underline underline-offset-4">Your Business Name</span>
            <span className="text-slate-600">: your one line goes here.</span>
            <p className="mt-2 text-xs text-slate-500">This is how the spot looks on the page.</p>
          </div>
          <p className="mt-4 text-sm text-slate-600">{SPONSOR_HONEST_NOTE}</p>

          {paid === "1" ? (
            <div role="status" className="mt-8 rounded-2xl border border-emerald-200 bg-emerald-50 p-6">
              <p className="text-lg font-bold">Thank you. The spot is yours.</p>
              <p className="mt-2 text-sm text-slate-700">{SPONSOR_NEXT_STEP}</p>
            </div>
          ) : CURRENT_SPONSOR ? (
            <p className="mt-8 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-slate-800">{SPONSOR_TAKEN_NOTE}</p>
          ) : (
            <form
              className="mt-8 rounded-2xl border border-slate-200 p-6 shadow-sm"
              onSubmit={async (e) => {
                e.preventDefault();
                setError("");
                setBusy(true);
                trackEvent("sponsor_checkout_start", "page");
                try {
                  const res = await fetch("/api/sponsor/checkout", {
                    method: "POST",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({ business, site, email, fax }),
                  });
                  const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
                  if (!res.ok || !body.url) throw new Error(body.error || "Something went wrong. Please try again.");
                  window.location.href = body.url;
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
                  setBusy(false);
                }
              }}
            >
              {paid === "cancelled" && <p role="status" className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Checkout was canceled. No payment was made.</p>}
              <p className="text-lg font-bold">Take the spot</p>
              <label className="mt-4 block text-sm font-semibold">
                Business name
                <input required maxLength={120} value={business} onChange={(e) => setBusiness(e.target.value)} className={field} />
              </label>
              <label className="mt-3 block text-sm font-semibold">
                Website
                <input required maxLength={200} inputMode="url" placeholder="yourbusiness.com" value={site} onChange={(e) => setSite(e.target.value)} className={field} />
              </label>
              <label className="mt-3 block text-sm font-semibold">
                Work email
                <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
              </label>
              <label aria-hidden className="hidden">
                Fax
                <input tabIndex={-1} autoComplete="off" value={fax} onChange={(e) => setFax(e.target.value)} />
              </label>
              {error && <p role="alert" className="mt-3 text-sm font-semibold text-red-700">{error}</p>}
              <button type="submit" disabled={busy} className="mt-5 w-full rounded-xl bg-amber-500 px-6 py-3 font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-60">
                {busy ? "Opening secure checkout…" : `Sponsor Contrax: ${SPONSOR_PRICE} a month →`}
              </button>
              <p className="mt-2 text-center text-xs text-slate-500">Secure checkout by Stripe. {SPONSOR_PRICE} today and each month until you cancel.</p>
              <p className="mt-2 text-center text-xs text-slate-500">{SPONSOR_NEXT_STEP}</p>
            </form>
          )}
        </section>
      </main>
    </>
  );
}
