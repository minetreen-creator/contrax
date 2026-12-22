import { useEffect, useState } from "react";
import { PRIVATE_ALL_ACCESS_EXTRA_LINE, PRIVATE_MARKETS, PRIVATE_MARKETS_LINE, PRIVATE_PASS_CREDIT_LINE, PRIVATE_PASS_DAYS, PRIVATE_PASS_GETS, PRIVATE_PASS_TERMS, passRefOk, PRIVATE_PLANS, PRIVATE_TRADES, privatePlanTerms, privateYearlyPrice, type PrivatePlan } from "~/lib/private-list";
import { trackEvent } from "~/lib/track";

/**
 * The Private Projects List plans with their buy buttons (owner 2026-12-20: Single Market,
 * Multi-Market and All-Access). Each button opens Stripe directly; no account is needed.
 * The first two ask which markets, since that decides which list is sent, and both show the live
 * markets under the price so a buyer sees at once whether theirs is covered.
 */
export function PrivatePlans({ where }: { where: string }) {
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [one, setOne] = useState("");
  const [four, setFour] = useState<string[]>([]);
  // Owner 2026-12-20: the buyer's trade, so the projects that name it lead their list. Optional.
  const [trade, setTrade] = useState("");
  const toggle = (m: string) => {
    setError(null);
    setFour((now) => (now.includes(m) ? now.filter((x) => x !== m) : now.length >= 4 ? now : [...now, m]));
  };
  const pay = async (plan: PrivatePlan, yearly = false) => {
    const markets = plan.id === "one" ? (one ? [one] : []) : plan.id === "four" ? four : [];
    if (plan.id !== "all" && markets.length === 0) {
      setError(plan.id === "one" ? "Pick your market first." : "Pick one to four markets first.");
      return;
    }
    trackEvent("private_projects_pay_click", `${where}_${plan.id}${yearly ? "_year" : ""}`);
    setPending(plan.id);
    setError(null);
    try {
      const res = await fetch("/api/private-list/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: plan.id, markets, yearly, trade, ...(passRef ? { passRef } : {}) }),
      });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error || "Checkout is unavailable right now.");
      window.location.href = data.url;
    } catch (e) {
      setError((e as Error).message);
      setPending(null);
    }
  };
  // Owner 2026-12-21: the $19 7-day pass, for the buyer who wants to see the real list before a monthly plan.
  const [passMarket, setPassMarket] = useState("");
  // A pass buyer arriving from the link in their welcome email: the reference rides along so the $19 comes off month one.
  const [passRef, setPassRef] = useState<string | null>(null);
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get("pass");
    if (passRefOk(v)) setPassRef(v);
    // Owner 2026-12-22 ("yes for the button"): a city page's $19 button arrives with its market picked.
    const m = new URLSearchParams(window.location.search).get("market");
    if (m && (PRIVATE_MARKETS as readonly string[]).includes(m)) setPassMarket(m);
    // The browser jumps to #pass before the page has finished laying out, which leaves the box low on the screen; bring it up once.
    if (window.location.hash === "#pass") window.setTimeout(() => document.getElementById("pass")?.scrollIntoView({ block: "start" }), 300);
  }, []);
  const payPass = async () => {
    if (!passMarket) {
      setError("Pick the market for your pass first.");
      return;
    }
    trackEvent("private_projects_pay_click", `${where}_pass`);
    setPending("pass");
    setError(null);
    try {
      const res = await fetch("/api/private-list/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pass: true, markets: [passMarket], trade }),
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
      <div id="pass" className="mx-auto mb-8 max-w-3xl scroll-mt-24 rounded-3xl border-2 border-amber-400 bg-white p-6 text-[#0f1f38] shadow-md sm:p-7">
        <p className="text-sm font-extrabold uppercase tracking-wide text-amber-600">Not ready for a monthly plan? See the real list first.</p>
        <p className="mt-2 text-3xl font-extrabold tracking-tight text-[#0a1f44] sm:text-4xl">
          {PRIVATE_PASS_DAYS}-Day Pass: $19
          <span className="ml-2 text-base font-semibold text-slate-500">one time, no renewal</span>
        </p>
        <ul className="mt-4 grid gap-2 text-sm text-slate-700 sm:grid-cols-2 sm:text-base">
          {PRIVATE_PASS_GETS.map((g) => (
            <li key={g} className="flex gap-2">
              <span aria-hidden="true" className="font-bold text-amber-600">✓</span>
              <span>{g}</span>
            </li>
          ))}
        </ul>
        <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <label className="block text-sm font-semibold text-slate-700">
            Your market
            <select value={passMarket} onChange={(e) => { setPassMarket(e.target.value); setError(null); }} className="mt-1 block w-full rounded-xl border-2 border-slate-300 bg-white px-3 py-3 text-base text-[#0f1f38]">
              <option value="">Choose one</option>
              {PRIVATE_MARKETS.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </label>
          <button type="button" disabled={pending != null} onClick={() => void payPass()} className="rounded-xl bg-amber-400 px-6 py-4 text-center text-base font-extrabold text-slate-950 hover:bg-amber-300 disabled:opacity-60 sm:text-lg">
            {pending === "pass" ? "Opening secure checkout…" : "Get my list for $19 →"}
          </button>
        </div>
        <p className="mt-2 text-xs text-slate-500">{PRIVATE_PASS_TERMS} {PRIVATE_PASS_CREDIT_LINE}</p>
      </div>
      {passRef ? (
        <p role="status" className="mx-auto mb-6 max-w-3xl rounded-2xl border-2 border-emerald-500 bg-emerald-50 px-5 py-4 text-center text-base font-bold text-emerald-900">
          Your 7-Day Pass credit is ready: pick a monthly plan below and $19 comes off your first month.
        </p>
      ) : null}
      <label className="mx-auto mb-5 block max-w-md text-sm font-semibold text-amber-500">
        Your trade (optional): projects that name it come first on your list
        <select value={trade} onChange={(e) => setTrade(e.target.value)} className="mt-1 block w-full rounded-xl border-2 border-slate-300 bg-white px-3 py-3 text-base text-[#0f1f38]">
          <option value="">Any trade</option>
          {PRIVATE_TRADES.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </select>
      </label>
      <ul className="grid gap-5 lg:grid-cols-3">
        {PRIVATE_PLANS.map((plan) => {
          const main = plan.id === "four";
          return (
            <li key={plan.id} className={`flex flex-col rounded-3xl border-2 bg-white p-6 text-[#0f1f38] shadow-sm sm:p-7 ${main ? "border-amber-400 shadow-md" : "border-slate-200"}`}>
              <p className="text-sm font-extrabold uppercase tracking-wide text-amber-600">{plan.name}</p>
              <p className="mt-2 text-4xl font-extrabold tracking-tight text-[#0a1f44]">
                ${plan.cents / 100}
                <span className="ml-1 text-base font-semibold text-slate-500">a month</span>
              </p>
              <p className="mt-2 text-base font-semibold text-slate-700">{plan.covers}</p>
              {plan.id === "all" ? <p className="mt-2 text-sm text-slate-600">{PRIVATE_ALL_ACCESS_EXTRA_LINE}</p> : <p className="mt-2 text-sm text-slate-600">{PRIVATE_MARKETS_LINE}</p>}
              <ul className="mt-5 flex-1 space-y-2 text-sm text-slate-700 sm:text-base">
                {plan.gets.map((g) => (
                  <li key={g} className="flex gap-2">
                    <span aria-hidden="true" className="font-bold text-amber-600">✓</span>
                    <span>{g}</span>
                  </li>
                ))}
              </ul>
              {plan.id === "one" ? (
                <label className="mt-5 block text-sm font-semibold text-slate-700">
                  Your market
                  <select
                    value={one}
                    onChange={(e) => {
                      setOne(e.target.value);
                      setError(null);
                    }}
                    className="mt-1 block w-full rounded-xl border-2 border-slate-300 bg-white px-3 py-3 text-base text-[#0f1f38]"
                  >
                    <option value="">Choose one</option>
                    {PRIVATE_MARKETS.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </label>
              ) : null}
              {plan.id === "four" ? (
                <fieldset className="mt-5">
                  <legend className="text-sm font-semibold text-slate-700">Your markets ({four.length} of 4 picked)</legend>
                  <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2">
                    {PRIVATE_MARKETS.map((m) => {
                      const on = four.includes(m);
                      return (
                        <label key={m} className={`flex items-center gap-2 text-sm ${!on && four.length >= 4 ? "text-slate-400" : "text-slate-700"}`}>
                          <input type="checkbox" checked={on} disabled={!on && four.length >= 4} onChange={() => toggle(m)} className="h-4 w-4 shrink-0" />
                          <span>{m}</span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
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
              {/* Owner 2026-12-20 ("1,5"): the same plan paid yearly, two months free. */}
              <button type="button" disabled={pending != null} onClick={() => void pay(plan, true)} className="mt-3 block w-full text-center text-sm font-bold text-blue-700 underline disabled:opacity-60">
                Or pay yearly: {privateYearlyPrice(plan)}, two months free →
              </button>
            </li>
          );
        })}
      </ul>
      {error && <p role="alert" className="mt-4 text-center text-sm font-semibold text-red-600">{error}</p>}
      <p className="mt-4 text-center text-xs text-slate-500">Secure checkout by Stripe. No account needed. Month to month, with no annual contract, no demo and no sales call. Yearly plans get an email two weeks before they renew. Your first list arrives by email within one business day.</p>
    </div>
  );
}
