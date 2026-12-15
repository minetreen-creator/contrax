import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";
import {
  SERVICES_PATH, SERVICE_FINAL_SALE_NOTE, SERVICE_NOT_GOV_NOTE, SERVICE_NO_PRIVATE_NOTE, SERVICE_SESSION_RE, serviceBySlug, servicePath,
  type Service,
} from "~/lib/services";
import { seoHead } from "~/lib/seo-landing";
import { trackEvent } from "~/lib/track";

/**
 * /services/{slug} — one done-for-you service (owner 2026-12-15, src/lib/services.ts): the sales
 * page, and where Stripe returns a buyer (?session=cs_…). The return view shows nothing private.
 */
export const Route = createFileRoute("/services_/$service")({
  validateSearch: (s: Record<string, unknown>): { session?: string; order?: string } => ({
    ...(typeof s.session === "string" && SERVICE_SESSION_RE.test(s.session) ? { session: s.session } : {}),
    ...(s.order === "cancelled" ? { order: "cancelled" } : {}),
  }),
  head: ({ params }) => {
    const s = serviceBySlug(params.service);
    if (!s) {
      const head = seoHead({ title: "Service not found | Contrax", description: "See the done-for-you services Contrax offers government contractors.", canonical: `https://www.contrax.company${SERVICES_PATH}` });
      head.meta = head.meta.map((m) => ("name" in m && m.name === "robots" ? { name: "robots", content: "noindex, follow" } : m));
      return head;
    }
    return seoHead({
      title: `${s.name}: Done for You, ${s.price} | Contrax`,
      description: `${s.short}. ${s.price}, one time, delivered by email within ${s.delivery}. ${s.readFirst.split(". ")[0]}.`,
      canonical: `https://www.contrax.company${servicePath(s)}`,
    });
  },
  component: ServicePage,
});

function BuyButton({ service, place }: { service: Service; place: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function buy() {
    setBusy(true);
    setError("");
    trackEvent("service_checkout", `${service.slug}:${place}`);
    try {
      const res = await fetch("/api/services/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ service: service.slug }),
      });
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
        {busy ? "Opening checkout…" : `Order for ${service.price} →`}
      </button>
      <p className="mt-2 text-sm text-slate-600">{SERVICE_FINAL_SALE_NOTE} Delivered within {service.delivery} of your answers.</p>
      {error && <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{error}</p>}
    </div>
  );
}

function ServicePage() {
  const { service: slug } = Route.useParams();
  const { session, order } = Route.useSearch();
  const s = serviceBySlug(slug);
  useEffect(() => {
    if (s) trackEvent("service_view", `${s.slug}:${session ? "paid" : order === "cancelled" ? "cancelled" : "sales"}`);
  }, [s, session, order]);

  if (!s) {
    return (
      <main className="min-h-screen bg-slate-50 text-slate-900">
        <SiteHeader />
        <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
          <h1 className="text-3xl font-extrabold tracking-tight">We don&rsquo;t offer that service</h1>
          <a href={SERVICES_PATH} className="mt-4 inline-block font-semibold text-blue-700 hover:text-blue-800">See every done-for-you service →</a>
        </div>
      </main>
    );
  }

  if (session) {
    return (
      <main className="min-h-screen bg-slate-50 text-slate-900">
        <SiteHeader />
        <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-700">Payment received</p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight">Thank you. Check your email.</h1>
          <p className="mt-4 text-slate-700">
            We just emailed you a few short questions. Reply with your answers and your order arrives within {s.delivery}. If the
            email is not there in a few minutes, look in spam, or write to{" "}
            <a href="mailto:contrax.companyllc@gmail.com" className="text-blue-700">contrax.companyllc@gmail.com</a> and answer these:
          </p>
          <ol className="mt-4 list-decimal space-y-1 pl-6 text-slate-700">
            {s.questions.map((q) => <li key={q}>{q}</li>)}
          </ol>
          <p className="mt-6 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">{SERVICE_NO_PRIVATE_NOTE}</p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <SiteHeader />
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <p className="text-xs font-bold uppercase tracking-widest text-amber-600">{s.forWho}</p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">{s.name}</h1>
        <p className="mt-3 max-w-2xl text-lg text-slate-700">{s.intro}</p>
        {order === "cancelled" && (
          <p className="mt-4 rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm text-slate-700">No payment was taken. This is still here when you want it.</p>
        )}
        <div className="mt-6">
          <BuyButton service={s} place="top" />
        </div>

        <p className="mt-6 rounded-xl border-2 border-slate-300 bg-white p-4 text-sm text-slate-800">
          <strong>Read this first.</strong> {s.readFirst} {SERVICE_NOT_GOV_NOTE}
        </p>

        <h2 className="mt-10 text-xl font-bold">What you get</h2>
        <ul className="mt-4 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white shadow-sm">
          {s.includes.map((f) => (
            <li key={f.name} className="px-4 py-3">
              <p className="font-semibold text-slate-900">{f.name}</p>
              <p className="text-sm text-slate-600">{f.what}</p>
            </li>
          ))}
        </ul>

        <h2 className="mt-10 text-xl font-bold">How it works</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-6 text-slate-700">
          <li>You pay {s.price}, one time.</li>
          <li>We email you a few short questions. You reply.</li>
          <li>Within {s.delivery} you get your order by email.</li>
          <li>{SERVICE_NO_PRIVATE_NOTE}</li>
        </ol>

        <h2 className="mt-10 text-xl font-bold">What we ask you</h2>
        <ul className="mt-3 list-disc space-y-1 pl-6 text-slate-700">
          {s.questions.map((q) => <li key={q}>{q}</li>)}
        </ul>

        <h2 className="mt-10 text-xl font-bold">What it is not</h2>
        <p className="mt-3 text-slate-700">{s.noPromise} {SERVICE_NOT_GOV_NOTE}</p>

        <div className="mt-8 rounded-2xl border-2 border-amber-400 bg-white p-6 shadow-sm">
          <p className="text-lg font-bold">{s.name}: {s.price}, one time</p>
          <div className="mt-4">
            <BuyButton service={s} place="bottom" />
          </div>
        </div>

        <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold">
          <a href={SERVICES_PATH} className="text-blue-700 hover:text-blue-800">Every done-for-you service →</a>
          <a href="/radar" className="text-blue-700 hover:text-blue-800">Search open government bids by trade and state →</a>
        </div>
      </div>
    </main>
  );
}
