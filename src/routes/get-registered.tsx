import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";
import {
  REGISTER_DELIVERY, REGISTER_FREE_NOTE, REGISTER_INCLUDES, REGISTER_NAME, REGISTER_NOT_GOV_NOTE, REGISTER_NO_PROMISE, REGISTER_PATH,
  REGISTER_PRICE, REGISTER_QUESTIONS, REGISTER_SESSION_RE, REGISTER_YOU_SUBMIT_NOTE,
} from "~/lib/get-registered";
import { seoHead } from "~/lib/seo-landing";
import { trackEvent } from "~/lib/track";

/**
 * /get-registered — Get Registered to Bid (owner 2026-12-13, src/lib/get-registered.ts): the sales
 * page, and where Stripe returns a buyer (?session=cs_…). The return view shows nothing private.
 */
export const Route = createFileRoute("/get-registered")({
  validateSearch: (s: Record<string, unknown>): { session?: string; order?: string } => ({
    ...(typeof s.session === "string" && REGISTER_SESSION_RE.test(s.session) ? { session: s.session } : {}),
    ...(s.order === "cancelled" ? { order: "cancelled" } : {}),
  }),
  head: () =>
    seoHead({
      title: "Get Registered to Bid on Government Contracts: Done for You, $99 | Contrax",
      description:
        "Not registered to bid yet? We write out your state vendor registration and your SAM.gov registration, check your certifications and write your capability statement. $99, one time. Registering is free; we do the legwork.",
      canonical: `https://www.contrax.company${REGISTER_PATH}`,
    }),
  component: GetRegisteredPage,
});

function BuyButton({ place }: { place: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function buy() {
    setBusy(true);
    setError("");
    trackEvent("get_registered_checkout", place);
    try {
      const res = await fetch("/api/get-registered/checkout", { method: "POST" });
      const j = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (res.ok && j.url) { window.location.href = j.url; return; }
      setError(j.error || "Checkout is unavailable right now. Please try again.");
    } catch {
      setError("Checkout is unavailable right now. Please try again.");
    }
    setBusy(false);
  }
  return (
    <div>
      <button type="button" onClick={buy} disabled={busy} className="rounded-xl bg-amber-400 px-6 py-3 text-base font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-60">
        {busy ? "Opening checkout…" : `Get registered for ${REGISTER_PRICE} →`}
      </button>
      <p className="mt-2 text-sm text-slate-600">One payment. Nothing renews. Delivered within {REGISTER_DELIVERY} of your answers.</p>
      {error && <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{error}</p>}
    </div>
  );
}

function GetRegisteredPage() {
  const { session, order } = Route.useSearch();
  useEffect(() => {
    trackEvent("get_registered_view", session ? "paid" : order === "cancelled" ? "cancelled" : "sales");
  }, [session, order]);

  if (session) {
    return (
      <main className="min-h-screen bg-slate-50 text-slate-900">
        <SiteHeader />
        <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-700">Payment received</p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight">Thank you. Check your email.</h1>
          <p className="mt-4 text-slate-700">
            We just emailed you seven short questions. Reply with your answers and your package arrives within {REGISTER_DELIVERY}.
            If the email is not there in a few minutes, look in spam, or write to{" "}
            <a href="mailto:contrax.companyllc@gmail.com" className="text-blue-700">contrax.companyllc@gmail.com</a> and answer these:
          </p>
          <ol className="mt-4 list-decimal space-y-1 pl-6 text-slate-700">
            {REGISTER_QUESTIONS.map((q) => <li key={q}>{q}</li>)}
          </ol>
          <p className="mt-6 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">{REGISTER_YOU_SUBMIT_NOTE}</p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <SiteHeader />
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <p className="text-xs font-bold uppercase tracking-widest text-amber-600">For contractors who have never bid public work</p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">{REGISTER_NAME}</h1>
        <p className="mt-3 max-w-2xl text-lg text-slate-700">
          Before you can bid on a city, county, school, state or federal job, your business has to be registered with the people who
          buy. Most contractors stall right here. Tell us about your company and we prepare all of it: you copy in the answers and
          press submit.
        </p>
        {order === "cancelled" && (
          <p className="mt-4 rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm text-slate-700">No payment was taken. This is still here when you want it.</p>
        )}
        <div className="mt-6">
          <BuyButton place="top" />
        </div>

        <p className="mt-6 rounded-xl border-2 border-slate-300 bg-white p-4 text-sm text-slate-800">
          <strong>Read this first.</strong> {REGISTER_FREE_NOTE} {REGISTER_NOT_GOV_NOTE}
        </p>

        <h2 className="mt-10 text-xl font-bold">What you get</h2>
        <ul className="mt-4 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white shadow-sm">
          {REGISTER_INCLUDES.map((f) => (
            <li key={f.name} className="px-4 py-3">
              <p className="font-semibold text-slate-900">{f.name}</p>
              <p className="text-sm text-slate-600">{f.what}</p>
            </li>
          ))}
        </ul>

        <h2 className="mt-10 text-xl font-bold">How it works</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-6 text-slate-700">
          <li>You pay {REGISTER_PRICE}, one time.</li>
          <li>We email you seven short questions about your company. You reply.</li>
          <li>Within {REGISTER_DELIVERY} you get your package by email.</li>
          <li>You copy the answers into the government sites and submit. {REGISTER_YOU_SUBMIT_NOTE}</li>
        </ol>

        <h2 className="mt-10 text-xl font-bold">What we ask you</h2>
        <ul className="mt-3 list-disc space-y-1 pl-6 text-slate-700">
          {REGISTER_QUESTIONS.map((q) => <li key={q}>{q}</li>)}
        </ul>

        <h2 className="mt-10 text-xl font-bold">What it is not</h2>
        <p className="mt-3 text-slate-700">{REGISTER_NO_PROMISE} {REGISTER_NOT_GOV_NOTE}</p>

        <div className="mt-8 rounded-2xl border-2 border-amber-400 bg-white p-6 shadow-sm">
          <p className="text-lg font-bold">{REGISTER_NAME}: {REGISTER_PRICE}, one time</p>
          <div className="mt-4">
            <BuyButton place="bottom" />
          </div>
        </div>

        <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold">
          <a href="/radar" className="text-blue-700 hover:text-blue-800">Search open government bids by trade and state →</a>
          <a href="/bid-pack" className="text-blue-700 hover:text-blue-800">Bid paperwork templates, $19 →</a>
        </div>
      </div>
    </main>
  );
}
