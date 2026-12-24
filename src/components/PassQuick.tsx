import { useState } from "react";
import { PRIVATE_MARKETS, marketLabel, PRIVATE_PASS_DAYS, PRIVATE_PASS_TERMS } from "~/lib/private-list";
import { trackEvent } from "~/lib/track";

/** The button's words, here so a test can hold them. */
export const PASS_QUICK_BUTTON = `See your city for ${PRIVATE_PASS_DAYS} days: $19 →`;
export const PASS_QUICK_HEAD = "Pick your city and see its full list today";
export const PASS_QUICK_MONTHLY = "Or get this city's list every Monday: $49 a month, month to month →";

/**
 * Owner 2026-12-22 ("Yes"): the $19 pass on the pages visitors land on. Of 15 people who saw the
 * homepage or the list page that day, one opened pricing; the pass was two pages away. This is the
 * same checkout as the pass box on /pricing (one market, one payment, no renewal), with only the
 * market to pick.
 */
/**
 * Owner 2026-12-23 (the buying-path review; "you are CEO"): a city page passes its own market, so the
 * city is already chosen, and `monthly` adds a second button that opens the $49 monthly checkout for
 * that city without a trip through the pricing page. Picking a city and a checkout that fails are
 * both counted, so the board shows where a buyer stopped.
 */
export function PassQuick({ where, dark = false, market: given = "", monthly = false }: { where: string; dark?: boolean; market?: string; monthly?: boolean }) {
  const [market, setMarket] = useState((PRIVATE_MARKETS as readonly string[]).includes(given) ? given : "");
  const [pending, setPending] = useState<"" | "pass" | "month">("");
  const [error, setError] = useState<string | null>(null);
  const pay = async (kind: "pass" | "month" = "pass") => {
    if (!market) {
      setError("Pick your city first.");
      return;
    }
    trackEvent("private_projects_pay_click", kind === "pass" ? `${where}_pass` : `${where}_one`);
    setPending(kind);
    setError(null);
    try {
      const res = await fetch("/api/private-list/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(kind === "pass" ? { pass: true, markets: [market], trade: "" } : { plan: "one", markets: [market], yearly: false, trade: "" }),
      });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error || "Checkout is unavailable right now.");
      window.location.href = data.url;
    } catch (e) {
      trackEvent("private_projects_checkout_error", `${where}_${kind}`);
      setError((e as Error).message);
      setPending("");
    }
  };
  return (
    <div className={`rounded-2xl border-2 border-amber-400 p-4 sm:p-5 ${dark ? "bg-[#061230]/85 text-white" : "bg-white text-[#0f1f38] dark:bg-[#111c30] dark:text-slate-100"}`}>
      <p className="text-base font-extrabold sm:text-lg">{PASS_QUICK_HEAD}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <label className={`block text-sm font-semibold ${dark ? "text-slate-200" : "text-slate-700 dark:text-slate-300"}`}>
          Your city or state
          <select
            value={market}
            onChange={(e) => { setMarket(e.target.value); setError(null); if (e.target.value) trackEvent("private_projects_city_pick", where); }}
            className="mt-1 block w-full rounded-xl border-2 border-slate-300 bg-white px-3 py-3 text-base text-[#0f1f38]"
          >
            <option value="">Choose one…</option>
            {PRIVATE_MARKETS.map((m) => (
              <option key={m} value={m}>{marketLabel(m)}</option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={pending !== ""}
          onClick={() => void pay("pass")}
          className="rounded-xl bg-amber-400 px-6 py-3.5 text-center text-base font-extrabold text-slate-950 hover:bg-amber-300 disabled:opacity-60"
        >
          {pending === "pass" ? "Opening secure checkout…" : PASS_QUICK_BUTTON}
        </button>
      </div>
      {monthly ? (
        <button
          type="button"
          disabled={pending !== ""}
          onClick={() => void pay("month")}
          className={`mt-3 text-left text-sm font-extrabold underline disabled:opacity-60 ${dark ? "text-amber-300 hover:text-amber-200" : "text-[#0a1f44] hover:text-blue-700 dark:text-amber-300"}`}
        >
          {pending === "month" ? "Opening secure checkout…" : PASS_QUICK_MONTHLY}
        </button>
      ) : null}
      {error ? <p role="alert" className="mt-2 text-sm font-semibold text-red-500">{error}</p> : null}
      <p className={`mt-2 text-xs ${dark ? "text-slate-300" : "text-slate-500 dark:text-slate-400"}`}>{PRIVATE_PASS_TERMS} Secure checkout by Stripe. No account needed.</p>
    </div>
  );
}
