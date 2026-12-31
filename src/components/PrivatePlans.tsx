import { useEffect, useState } from "react";
import { PRIVATE_ALL_ACCESS_EXTRA_LINE, PRIVATE_MARKETS, marketLabel, fourPickerLabel, PRIVATE_PASS_CREDIT_LINE, PRIVATE_PASS_DAYS, PRIVATE_PASS_GETS, PRIVATE_PASS_TERMS, PRIVATE_REPORT_GETS, PRIVATE_REPORT_NAME, PRIVATE_REPORT_TERMS, passRefOk, PRIVATE_PLANS, PRIVATE_TRADES, privatePlanTerms, privateYearlyPrice, type PrivatePlan } from "~/lib/private-list";
import { trackEvent } from "~/lib/track";
import { CHECKOUT_BACK_LINE } from "~/lib/checkout-return";
import { CITY_HALL_LINE, CONTRACTOR_COMMENT, MARKET_LOCKED, marketLockedFields, marketSlug, type MarketPageData } from "~/lib/market-pages";
import { getMarketPage } from "~/lib/market-pages-data";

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
  // Owner 2026-12-23 ("yes"): the 40 checkboxes made this card twice the height of the others, so they open on a tap.
  const [fourOpen, setFourOpen] = useState(false);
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
      if (plan.id === "four") setFourOpen(true);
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
  // Owner 2026-12-21: the $19 14-day pass, for the buyer who wants to see the real list before a monthly plan.
  const [passMarket, setPassMarket] = useState("");
  // A pass buyer arriving from the link in their welcome email: the reference rides along so the $19 comes off month one.
  const [passRef, setPassRef] = useState<string | null>(null);
  const [backedOut, setBackedOut] = useState(false);
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get("pass");
    if (passRefOk(v)) setPassRef(v);
    // Owner 2026-12-22 ("yes for the button"): a city page's $19 button arrives with its market picked.
    const m = new URLSearchParams(window.location.search).get("market");
    if (m && (PRIVATE_MARKETS as readonly string[]).includes(m)) setPassMarket(m);
    // Owner 2026-12-23 ("5"): someone who backed out of checkout comes back here, to the offer, with their city still picked.
    if (new URLSearchParams(window.location.search).get("order") === "cancelled") setBackedOut(true);
    // The browser jumps to #pass before the page has finished laying out, which leaves the box low on the screen; bring it up once.
    if (window.location.hash === "#pass") window.setTimeout(() => document.getElementById("pass")?.scrollIntoView({ block: "start" }), 300);
  }, []);
  // Owner 2026-12-22 ("Yes" to sample cards above the $19 button): once a market is picked, a few of its real
  // projects are shown the way the city pages show them: kind, size, cost, place and date, never an address or a name.
  const [passSample, setPassSample] = useState<MarketPageData>(null);
  useEffect(() => {
    if (!passMarket) { setPassSample(null); return; }
    let on = true;
    getMarketPage({ data: { slug: marketSlug(passMarket) } }).then((d) => { if (on) setPassSample(d && d.market === passMarket ? d : null); }).catch(() => { if (on) setPassSample(null); });
    return () => { on = false; };
  }, [passMarket]);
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
  // Owner 2026-12-22 ("2", "agreed"): the all-markets report, every market once for $149.
  const payReport = async () => {
    trackEvent("private_projects_pay_click", `${where}_report`);
    setPending("report");
    setError(null);
    try {
      const res = await fetch("/api/private-list/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ report: true, trade }),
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
      {backedOut ? (
        <p role="status" className="mx-auto mb-5 max-w-3xl rounded-2xl border-2 border-amber-400 bg-amber-50 px-5 py-4 text-center text-base font-bold text-[#0a1f44]">
          {CHECKOUT_BACK_LINE}{passMarket ? ` Your ${marketLabel(passMarket)} list is still one click away.` : ""}
        </p>
      ) : null}
      <div id="pass" className="mx-auto mb-8 max-w-3xl scroll-mt-24 rounded-3xl border-2 border-amber-400 bg-white p-6 text-[#0f1f38] shadow-md sm:p-7">
        <p className="text-sm font-extrabold uppercase tracking-wide text-amber-600">Not ready for a monthly plan? See the real list first.</p>
        <p className="mt-2 text-3xl font-extrabold tracking-tight text-[#0a1f44] sm:text-4xl">
          {PRIVATE_PASS_DAYS}-Day Pass: $19
          <span className="ml-2 text-base font-semibold text-slate-500">one time, no renewal, with a $19 credit toward a monthly plan</span>
        </p>
        <figure className="mt-4 border-l-4 border-amber-400 pl-4">
          <blockquote className="text-lg font-extrabold text-[#0a1f44]">“{CONTRACTOR_COMMENT.text}”</blockquote>
          <figcaption className="mt-1 text-xs text-slate-600">{CONTRACTOR_COMMENT.by}</figcaption>
        </figure>
        <ul className="mt-4 grid gap-2 text-sm text-slate-700 sm:grid-cols-2 sm:text-base">
          {PRIVATE_PASS_GETS.map((g) => (
            <li key={g} className="flex gap-2">
              <span aria-hidden="true" className="font-bold text-amber-600">✓</span>
              <span>{g}</span>
            </li>
          ))}
        </ul>
        {passSample && passSample.cards.length > 0 ? (
          <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-sm font-extrabold text-[#0a1f44]">
              {passSample.counts.total.toLocaleString("en-US")} projects are on the {passSample.market} list right now. Here are {passSample.cards.slice(0, 4).length} of them:
            </p>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {passSample.cards.slice(0, 4).map((c) => (
                <li key={`${c.what}-${c.when}`} className="rounded-xl border border-slate-200 bg-white p-3">
                  <p className="text-sm font-bold text-slate-900">{c.what}</p>
                  <p className="mt-1 text-xs text-slate-600">{c.where} · {c.when}</p>
                  <p className="mt-2 text-xs text-slate-500">{marketLockedFields(passSample.market)}: <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800">{MARKET_LOCKED}</span></p>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-slate-600">Your $19 list has every one of the {passSample.counts.total.toLocaleString("en-US")}, with those details filled in.</p>
          </div>
        ) : null}
        <p className="mt-5 text-base font-extrabold text-[#0a1f44] sm:text-lg">{CITY_HALL_LINE}</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <label className="block text-sm font-semibold text-slate-700">
            Your market
            <select value={passMarket} onChange={(e) => { setPassMarket(e.target.value); setError(null); }} className="mt-1 block w-full rounded-xl border-2 border-slate-300 bg-white px-3 py-3 text-base text-[#0f1f38]">
              <option value="">Choose one</option>
              {PRIVATE_MARKETS.map((m) => (
                <option key={m} value={m}>{marketLabel(m)}</option>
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
          If your 14-Day Pass credit is still valid and unused, pick a monthly plan below for $19 off your first month.
        </p>
      ) : null}
      <h2 className="mb-1 text-center text-2xl font-extrabold tracking-tight text-[#0a1f44] sm:text-3xl">Monthly plans: a new list every Monday</h2>
      <label className="mx-auto mb-5 block max-w-md text-center text-sm font-semibold text-slate-700">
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
              {/* Owner 2026-12-23 ("yes"): the full city list sat in both of the first two cards as well as in their pickers; the pickers show it. */}
              {plan.id === "all" ? <p className="mt-2 text-sm text-slate-600">{PRIVATE_ALL_ACCESS_EXTRA_LINE}</p> : null}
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
                      <option key={m} value={m}>{marketLabel(m)}</option>
                    ))}
                  </select>
                </label>
              ) : null}
              {plan.id === "four" ? (
                <details open={fourOpen} onToggle={(e) => setFourOpen((e.currentTarget as HTMLDetailsElement).open)} className="mt-5 rounded-xl border-2 border-slate-300 bg-white">
                  <summary className="cursor-pointer px-3 py-3 text-base font-semibold text-[#0f1f38]">{fourPickerLabel(four)}</summary>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-2 border-t border-slate-200 px-3 py-3">
                    {PRIVATE_MARKETS.map((m) => {
                      const on = four.includes(m);
                      return (
                        <label key={m} className={`flex items-center gap-2 text-sm ${!on && four.length >= 4 ? "text-slate-400" : "text-slate-700"}`}>
                          <input type="checkbox" checked={on} disabled={!on && four.length >= 4} onChange={() => toggle(m)} className="h-4 w-4 shrink-0" />
                          <span>{marketLabel(m)}</span>
                        </label>
                      );
                    })}
                  </div>
                </details>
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
      <div id="report" className="mx-auto mt-8 max-w-3xl scroll-mt-24 rounded-3xl border-2 border-[#0a1f44] bg-white p-6 text-[#0f1f38] shadow-md sm:p-7">
        <p className="text-sm font-extrabold uppercase tracking-wide text-[#0a1f44]">Work in more than one city? Take the whole list once.</p>
        <p className="mt-2 text-3xl font-extrabold tracking-tight text-[#0a1f44] sm:text-4xl">
          {PRIVATE_REPORT_NAME}: $149
          <span className="ml-2 text-base font-semibold text-slate-500">one time, no renewal</span>
        </p>
        <ul className="mt-4 grid gap-2 text-sm text-slate-700 sm:grid-cols-2 sm:text-base">
          {PRIVATE_REPORT_GETS.map((g) => (
            <li key={g} className="flex gap-2">
              <span aria-hidden="true" className="font-bold text-[#0a1f44]">✓</span>
              <span>{g}</span>
            </li>
          ))}
        </ul>
        <button type="button" disabled={pending != null} onClick={() => void payReport()} className="mt-5 block w-full rounded-xl bg-[#0a1f44] px-6 py-4 text-center text-base font-extrabold text-white hover:bg-[#12306a] disabled:opacity-60 sm:text-lg">
          {pending === "report" ? "Opening secure checkout…" : "Get every market for $149 →"}
        </button>
        <p className="mt-2 text-xs text-slate-500">{PRIVATE_REPORT_TERMS}</p>
      </div>
      {error && <p role="alert" className="mt-4 text-center text-sm font-semibold text-red-600">{error}</p>}
      <p className="mt-4 text-center text-xs text-slate-500">Secure checkout by Stripe. No account needed. Month to month, with no annual contract, no demo and no sales call. Yearly plans get an email two weeks before they renew. Your first list arrives by email within one business day.</p>
    </div>
  );
}
