import { useState } from "react";
import { PRIVATE_METROS, PRIVATE_PLANS, privatePlanTerms, type PrivatePlan } from "~/lib/private-list";
import { trackEvent } from "~/lib/track";

/**
 * The three Private Projects List plans with their buy buttons (owner 2026-12-20: Metro, Region and
 * Region Plus). Each button opens Stripe directly; no account is needed. Metro asks for the metro
 * area first, since that decides which list is sent.
 */
export function PrivatePlans({ where }: { where: string }) {
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [metro, setMetro] = useState("");
  const pay = async (plan: PrivatePlan) => {
    if (plan.id === "metro" && !metro) {
      setError("Pick your metro area first.");
      return;
    }
    trackEvent("private_projects_pay_click", `${where}_${plan.id}`);
    setPending(plan.id);
    setError(null);
    try {
      const res = await fetch("/api/private-list/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: plan.id, metro: plan.id === "metro" ? metro : undefined }),
      });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error || "Checkout is unavailable right now.");
      window.location.href = data.url;
    } catch (e) {
      setError((e as Error).message);
      setPending(null);
    }
  };
  return (
    <div>
      <ul className="grid gap-5 lg:grid-cols-3">
        {PRIVATE_PLANS.map((plan) => {
          const main = plan.id === "region";
          return (
            <li key={plan.id} className={`flex flex-col rounded-3xl border-2 bg-white p-6 text-[#0f1f38] shadow-sm sm:p-7 ${main ? "border-amber-400 shadow-md" : "border-slate-200"}`}>
              <p className="text-sm font-extrabold uppercase tracking-wide text-amber-600">{plan.name}</p>
              <p className="mt-2 text-4xl font-extrabold tracking-tight text-[#0a1f44]">
                ${plan.cents / 100}
                <span className="ml-1 text-base font-semibold text-slate-500">a month</span>
              </p>
              <p className="mt-2 text-base font-semibold text-slate-700">{plan.covers}</p>
              <ul className="mt-5 flex-1 space-y-2 text-sm text-slate-700 sm:text-base">
                {plan.gets.map((g) => (
                  <li key={g} className="flex gap-2">
                    <span aria-hidden="true" className="font-bold text-amber-600">✓</span>
                    <span>{g}</span>
                  </li>
                ))}
              </ul>
              {plan.id === "metro" ? (
                <label className="mt-5 block text-sm font-semibold text-slate-700">
                  Your metro area
                  <select
                    value={metro}
                    onChange={(e) => {
                      setMetro(e.target.value);
                      setError(null);
                    }}
                    className="mt-1 block w-full rounded-xl border-2 border-slate-300 bg-white px-3 py-3 text-base text-[#0f1f38]"
                  >
                    <option value="">Choose one</option>
                    {PRIVATE_METROS.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </label>
              ) : null}
              <button
                type="button"
                disabled={pending != null}
                onClick={() => void pay(plan)}
                className={`mt-5 block w-full rounded-xl px-6 py-4 text-center text-base font-extrabold disabled:opacity-60 sm:text-lg ${main ? "bg-amber-400 text-slate-950 hover:bg-amber-300" : "bg-[#0a1f44] text-white hover:bg-[#12306a]"}`}
              >
                {pending === plan.id ? "Opening secure checkout…" : `Get ${plan.name} →`}
              </button>
              <p className="mt-2 text-center text-xs text-slate-500">{privatePlanTerms(plan)}</p>
            </li>
          );
        })}
      </ul>
      {error && <p role="alert" className="mt-4 text-center text-sm font-semibold text-red-600">{error}</p>}
      <p className="mt-4 text-center text-xs text-slate-500">Secure checkout by Stripe. No account needed. Your first list arrives by email within one business day.</p>
    </div>
  );
}
