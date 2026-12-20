import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";
import { PRIVATE_LIST_PATH, PRIVATE_LIST_PRICE, PRIVATE_LIST_TERMS } from "~/lib/private-list";
import {
  PRIVATE_COUNTS_AS_OF, PRIVATE_DC_COUNT, PRIVATE_MD_COUNT, PRIVATE_EARLY_COUNT, PRIVATE_NAMED_COUNT, PRIVATE_REGIONS, PRIVATE_SAMPLE, PRIVATE_STARTING_COUNT, PRIVATE_STARTING_SAMPLE, PRIVATE_TOTAL_COUNT, privateKind, privateNumber,
} from "~/lib/private-list-sample";
import { seoHead } from "~/lib/seo-landing";
import { trackEvent } from "~/lib/track";

/**
 * /private-projects — the Private Projects List: private building projects across Virginia found
 * early in county records and published reports, $99 a month (owner 2026-12-17: "maybe this is
 * something we can make a business model out of as well"; "lets make it $99"; "lets put this on the
 * homepage"; "let's make it sound like they need to pay for this").
 *
 * No freebies (owner 2026-12-17: "I don't think we should GIVE these away!"): each project is
 * described, not named, and the page offers no copy without payment. The button opens Stripe
 * directly; no account is needed. Nothing here is counted as a government bid. No number on this
 * page is invented and there is no made-up deadline or scarcity: the pitch is what the list is.
 */
export const Route = createFileRoute("/private-projects")({
  head: () =>
    seoHead({
      title: "Private Building Projects in Virginia, Maryland and DC, From the Plan to the Permit | Contrax",
      description:
        "Private building projects across Virginia, Maryland and Washington, DC from state, city and county records: plans filed before a builder is picked, and sites starting with the builder named. Every Monday, $99 a month.",
      canonical: `https://www.contrax.company${PRIVATE_LIST_PATH}`,
    }),
  component: PrivateProjectsPage,
});



function PrivateProjectsPage() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<"" | "started" | "cancelled">("");
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setState(q.get("started") === "1" ? "started" : q.get("order") === "cancelled" ? "cancelled" : "");
    trackEvent("private_projects_view");
  }, []);
  const pay = async (where: string) => {
    trackEvent("private_projects_pay_click", where);
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/private-list/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan: "region" }) });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error || "Checkout is unavailable right now.");
      window.location.href = data.url;
    } catch (e) {
      setError((e as Error).message);
      setPending(false);
    }
  };
  const button = (where: string) => (
    <div>
      {/* Price stated on its own line, large, so it reads as the price and not fine print. */}
      <p className="mt-5 text-center text-3xl font-extrabold text-[#0f1f38] dark:text-white">
        {PRIVATE_LIST_PRICE}
        <span className="ml-2 align-middle text-sm font-semibold text-slate-500 dark:text-slate-400">
          new list every Monday
        </span>
      </p>
      <button
        type="button"
        disabled={pending}
        onClick={() => void pay(where)}
        className="mt-3 block w-full rounded-xl bg-amber-400 px-6 py-4 text-center text-lg font-extrabold text-slate-950 hover:bg-amber-300 disabled:opacity-60"
      >
        {pending ? "Opening secure checkout…" : `Get the full list · ${PRIVATE_LIST_PRICE} →`}
      </button>
      <p className="mt-2 text-center text-xs text-slate-500 dark:text-slate-400">
        Secure checkout by Stripe. No account needed. {PRIVATE_LIST_TERMS}
      </p>
      <p className="mt-2 text-center text-sm font-semibold">
        <a href="/pricing?source=private_projects" className="text-blue-700 underline dark:text-blue-300">One metro area for $49, or the names and phone numbers for $199: see all three plans</a>
      </p>
      {error && <p role="alert" className="mt-2 text-center text-sm font-semibold text-red-600">{error}</p>}
    </div>
  );
  return (
    <main className="min-h-screen bg-[#f5f7fa] text-[#0f1f38] dark:bg-[#0b1424] dark:text-[#e7edf7]">
      <SiteHeader />
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        {state === "started" && (
          <p role="status" className="mb-6 rounded-xl border border-emerald-300 bg-emerald-50 px-5 py-4 text-sm font-semibold text-emerald-900">
            You are in. Your first list arrives by email within one business day, then every Monday. Check your inbox for a welcome note.
          </p>
        )}
        {state === "cancelled" && (
          <p role="status" className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900">
            Checkout was canceled. No payment was made.
          </p>
        )}
        <p className="text-xs font-bold uppercase tracking-widest text-amber-600">Private work · Virginia, Maryland and DC</p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">
          {privateNumber(PRIVATE_TOTAL_COUNT)} private building projects across Virginia, Maryland and Washington, DC, from the plan to the permit.
        </h1>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-[#111c30]">
            <p className="text-3xl font-extrabold">{privateNumber(PRIVATE_EARLY_COUNT)}</p>
            <p className="mt-1 font-semibold">before the builder is picked</p>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Rezonings, site plans and announcements. For general contractors who want on the bid list.</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-[#111c30]">
            <p className="text-3xl font-extrabold">{privateNumber(PRIVATE_STARTING_COUNT)}</p>
            <p className="mt-1 font-semibold">sites starting and permits filed</p>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              State site filings and commercial permits, {privateNumber(PRIVATE_DC_COUNT)} of them in Washington, DC and {privateNumber(PRIVATE_MD_COUNT)} in Maryland (Montgomery County, Baltimore County and Baltimore City). {privateNumber(PRIVATE_NAMED_COUNT)} name who is running the job, with the phone number on the filing. For subcontractors.
            </p>
          </div>
        </div>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Counted {PRIVATE_COUNTS_AS_OF}. Read from state, city and county records every morning.</p>
        <p className="mt-4 text-lg text-slate-700 dark:text-slate-300">
          By the time a job has a sign in the ground, the builder and most of the subs are already chosen. The list catches jobs at
          two earlier points: when the plan is filed, and when the site is about to start.
        </p>
        <p className="mt-3 text-lg font-semibold text-slate-900 dark:text-slate-100">
          The contractor who calls first gets on the bid list. The one who waits for the permit is asking for leftovers.
        </p>
        {button("top")}

        <div className="mt-10 rounded-2xl border-2 border-amber-400 bg-white p-6 dark:bg-[#111c30]">
          <h2 className="text-xl font-bold">What you are missing without the full list</h2>
          <ul className="mt-3 space-y-2 text-slate-700 dark:text-slate-300">
            <li>✓ <span className="font-semibold">Who is behind each project</span>: the owner, the developer or the tenant moving in</li>
            <li>✓ <span className="font-semibold">The exact address and size</span>, so you can price it</li>
            <li>✓ <span className="font-semibold">Where it stands</span> and the next date that matters</li>
            <li>✓ <span className="font-semibold">Whether a builder is already named</span>, so subs know exactly who to call</li>
          </ul>
          <p className="mt-4 text-slate-700 dark:text-slate-300">
            Below is this week's list with the names taken out. One job from it pays for years of the list.
          </p>
        </div>

        <section>
          <h2 className="mt-10 text-xl font-bold">
            Sites starting now: Northern Virginia <span className="font-normal text-slate-500 dark:text-slate-400">· {PRIVATE_STARTING_SAMPLE.length} of {privateNumber(PRIVATE_STARTING_COUNT)}</span>
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            From the state's construction site filings. On the full list each one comes with who filed and the phone number on the filing.
          </p>
          <ul className="mt-4 space-y-3">
            {PRIVATE_STARTING_SAMPLE.map((p, i) => (
              <li key={i} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-[#111c30]">
                <p className="font-semibold text-slate-900 dark:text-slate-100">{p.what}</p>
                <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">{p.where}</p>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{p.stage}</p>
                <p className="mt-2 text-xs font-semibold text-amber-700 dark:text-amber-400">🔒 Who filed, their phone number and the exact address: full list only</p>
              </li>
            ))}
          </ul>
        </section>

        {PRIVATE_REGIONS.map((region) => {
          const rows = PRIVATE_SAMPLE.filter((p) => p.region === region);
          return (
            <section key={region}>
              <h2 className="mt-10 text-xl font-bold">
                {region} <span className="font-normal text-slate-500 dark:text-slate-400">· {rows.length}</span>
              </h2>
              <ul className="mt-4 space-y-3">
                {rows.map((p, i) => (
                  <li key={i} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-[#111c30]">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">{p.what}</p>
                    {privateKind(p.what) && (
                      <p className="mt-1 inline-block rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-700 dark:text-slate-100">
                        {privateKind(p.what)}
                      </p>
                    )}
                    <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">{p.where}</p>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{p.stage}</p>
                    <p className="mt-2 text-xs font-semibold text-amber-700 dark:text-amber-400">🔒 Who is behind it and the exact address: full list only</p>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}

        <div className="mt-10 rounded-2xl border-2 border-amber-400 bg-white p-6 dark:bg-[#111c30]">
          <h2 className="text-xl font-bold">Every Monday, before your competitors see it</h2>
          <p className="mt-3 text-slate-700 dark:text-slate-300">
            All {privateNumber(PRIVATE_TOTAL_COUNT)} projects with their addresses, and the names and phone numbers wherever the record gives them, by email, with a new list every Monday.
            Tell us your trade and where you work and the closest matches go at the top of yours.
          </p>
          {button("bottom")}
        </div>

        <p className="mt-8 text-sm text-slate-500 dark:text-slate-400">
          What this is not: a guarantee of work. Plans change, get delayed or get cancelled, and some of these owners may already be
          talking to a builder. We report what the record shows and say so when we are not sure.
        </p>
      </div>
    </main>
  );
}
