import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";
import {
  BID_DESK_BILLING, BID_DESK_FIRST_LIST, BID_DESK_FOLLOW_UP_LIMIT, BID_DESK_INCLUDES, BID_DESK_LIMITS, BID_DESK_NAME, BID_DESK_PATH, BID_DESK_PRICE,
} from "~/lib/bid-desk";
import { seoHead } from "~/lib/seo-landing";
import { trackEvent } from "~/lib/track";

/**
 * /bid-desk — Contrax Bid Desk (owner 2026-12-13, src/lib/bid-desk.ts): the offer, the short order
 * form and where Stripe returns a new client (?started=1).
 */
export const Route = createFileRoute("/bid-desk")({
  validateSearch: (s: Record<string, unknown>): { started?: string; order?: string } => ({
    ...(s.started === "1" || s.started === 1 ? { started: "1" } : {}),
    ...(s.order === "cancelled" ? { order: "cancelled" } : {}),
  }),
  head: () =>
    seoHead({
      title: "Contrax Bid Desk: Government Bids Found, Checked and Prepared for You | Contrax",
      description:
        "We find the public jobs in your trade near you, check each one for set-asides and size, and prepare the paperwork for one bid a month. $249 a month. You set your price and submit.",
      canonical: `https://www.contrax.company${BID_DESK_PATH}`,
    }),
  component: BidDeskPage,
});

const field = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900";

function OrderForm() {
  const [form, setForm] = useState({ company: "", email: "", trade: "", area: "", website: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    trackEvent("bid_desk_checkout", "form");
    try {
      const res = await fetch("/api/bid-desk/checkout", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(form) });
      const j = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (res.ok && j.url) { window.location.href = j.url; return; }
      setError(j.error || "Checkout is unavailable right now. Please try again.");
    } catch {
      setError("Checkout is unavailable right now. Please try again.");
    }
    setBusy(false);
  }
  return (
    <form id="start" onSubmit={submit} className="rounded-2xl border-2 border-amber-400 bg-white p-6 shadow-sm">
      <p className="text-lg font-bold">Start the {BID_DESK_NAME}: {BID_DESK_PRICE} a month</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-semibold text-slate-700">Company name
          <input required value={form.company} onChange={set("company")} className={field} autoComplete="organization" />
        </label>
        <label className="block text-sm font-semibold text-slate-700">Email for your lists
          <input required type="email" value={form.email} onChange={set("email")} className={field} autoComplete="email" />
        </label>
        <label className="block text-sm font-semibold text-slate-700">Your trade
          <input required value={form.trade} onChange={set("trade")} className={field} placeholder="Roofing, HVAC, paving, cleaning…" />
        </label>
        <label className="block text-sm font-semibold text-slate-700">Where you work
          <input required value={form.area} onChange={set("area")} className={field} placeholder="Chester, VA, within 50 miles" />
        </label>
        <input tabIndex={-1} aria-hidden="true" value={form.website} onChange={set("website")} className="hidden" autoComplete="off" />
      </div>
      <button type="submit" disabled={busy} className="mt-5 rounded-xl bg-amber-400 px-6 py-3 text-base font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-60">
        {busy ? "Opening checkout…" : `Continue to payment: ${BID_DESK_PRICE} a month →`}
      </button>
      <p className="mt-2 text-sm text-slate-600">{BID_DESK_BILLING} Your first list arrives within {BID_DESK_FIRST_LIST}.</p>
      {error && <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{error}</p>}
    </form>
  );
}

function BidDeskPage() {
  const { started, order } = Route.useSearch();
  useEffect(() => {
    trackEvent("bid_desk_view", started ? "started" : order === "cancelled" ? "cancelled" : "sales");
  }, [started, order]);

  if (started) {
    return (
      <main className="min-h-screen bg-slate-50 text-slate-900">
        <SiteHeader />
        <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-700">You're set up</p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight">Welcome to the {BID_DESK_NAME}.</h1>
          <p className="mt-4 text-slate-700">
            Your first list arrives by email within {BID_DESK_FIRST_LIST}, and a new one every Monday after that. We also sent you a
            welcome email with three short questions that make your lists sharper. If it is not there in a few minutes, look in spam
            or write to <a href="mailto:contrax.companyllc@gmail.com" className="text-blue-700">contrax.companyllc@gmail.com</a>.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <SiteHeader />
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <p className="text-xs font-bold uppercase tracking-widest text-amber-600">For contractors who want public work without the searching</p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">{BID_DESK_NAME}</h1>
        <p className="mt-3 max-w-2xl text-lg text-slate-700">
          Cities, counties, schools and the state all post their jobs in different places, and many of them turn out to be reserved for
          someone else or too big to bond. We read them all for you. Every Monday you get the ones you can bid, and when you pick one we
          prepare the paperwork.
        </p>
        {order === "cancelled" && (
          <p className="mt-4 rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm text-slate-700">No payment was taken. This is still here when you want it.</p>
        )}
        <a href="#start" onClick={() => trackEvent("bid_desk_checkout", "top")} className="mt-6 inline-block rounded-xl bg-amber-400 px-6 py-3 text-base font-bold text-slate-950 no-underline hover:bg-amber-300">
          Start for {BID_DESK_PRICE} a month →
        </a>

        <h2 className="mt-10 text-xl font-bold">What you get</h2>
        <ul className="mt-4 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white shadow-sm">
          {BID_DESK_INCLUDES.map((f) => (
            <li key={f.name} className="px-4 py-3">
              <p className="font-semibold text-slate-900">{f.name}</p>
              <p className="text-sm text-slate-600">{f.what}</p>
            </li>
          ))}
        </ul>

        <h2 className="mt-10 text-xl font-bold">How it works</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-6 text-slate-700">
          <li>Tell us your trade and how far you travel, and pay {BID_DESK_PRICE} for the first month.</li>
          <li>Within {BID_DESK_FIRST_LIST} you get your first list by email. A new one arrives every Monday.</li>
          <li>See a job you want? Reply with it. We prepare the bid paperwork; you set your price and submit.</li>
        </ol>

        <h2 className="mt-10 text-xl font-bold">What it is not</h2>
        <p className="mt-3 text-slate-700">{BID_DESK_LIMITS} Contrax is a private company, not a government agency.</p>
        <p className="mt-2 text-sm text-slate-600">On follow-up: {BID_DESK_FOLLOW_UP_LIMIT}</p>

        <div className="mt-8">
          <OrderForm />
        </div>

        <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold">
          <a href="/get-registered" className="text-blue-700 hover:text-blue-800">Not registered to bid yet? We prepare it, $99 →</a>
          <a href="/pricing" className="text-blue-700 hover:text-blue-800">Just want the bid list? $19 a month →</a>
        </div>
      </div>
    </main>
  );
}
