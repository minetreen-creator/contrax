import { useRef, useState } from "react";
import { PRIVATE_MARKETS, PRIVATE_TRADES, marketLabel, passButtonWithCount, PASS_CREDIT_TAIL, PASS_CREDIT_TAIL_ES, privateTrade, privateBuyerEmail, PRIVATE_EMAIL_LABEL, PRIVATE_EMAIL_NOTE, PRIVATE_EMAIL_MISSING, PRIVATE_PASS_DAYS, PRIVATE_PASS_TERMS } from "~/lib/private-list";
import { trackEvent } from "~/lib/track";
import { useMarketPreview } from "~/components/MarketPreview";

/** The button's words, here so a test can hold them. */
export const PASS_QUICK_BUTTON = `See your city for ${PRIVATE_PASS_DAYS} days: $19 (${PASS_CREDIT_TAIL}) →`;
export const PASS_QUICK_HEAD = "Pick your city and see its full list today";
export const PASS_QUICK_MONTHLY = "Or get this city's list every Monday: $49 a month, month to month →";
/** Owner 2026-12-25 ("1,2,3"): the buyer's trade, asked where they pay, so their first email opens with the projects that name it. Optional. */
export const PASS_QUICK_TRADE = "Your trade (optional). Projects that name it come first in your list.";
/** The same box in Spanish, for the /es pages. The list itself is in English, as the public records are; the page says so. */
export const PASS_QUICK_ES = {
  head: "Elija su ciudad y vea la lista completa hoy",
  city: "Su ciudad o estado",
  choose: "Elija una…",
  button: `Vea su ciudad por ${PRIVATE_PASS_DAYS} días: $19 (${PASS_CREDIT_TAIL_ES}) →`,
  monthly: "O reciba la lista de esta ciudad cada lunes: $49 al mes →",
  trade: "Su oficio (opcional). Los proyectos que lo mencionan aparecen primero en su lista.",
  anyTrade: "Cualquier oficio",
  trades: { electrical: "Electricidad", plumbing: "Plomería", hvac: "Aire acondicionado y mecánica", roofing: "Techos", concrete: "Concreto y albañilería", framing: "Estructura, tablaroca e interiores", painting: "Pintura y acabados", sitework: "Movimiento de tierra y pavimentación", supplier: "Proveedor o renta de equipo", cleaning: "Limpieza" } as Record<string, string>,
  pickFirst: "Primero elija su ciudad.",
  email: "¿A dónde enviamos su lista?",
  emailNote: "Su lista llega a esta dirección. Si sale antes de pagar, le enviamos un solo recordatorio y nada más.",
  emailMissing: "Escriba el correo electrónico al que debe llegar su lista.",
  opening: "Abriendo el pago seguro…",
  terms: `Un solo pago de $19 por un mercado. No se renueva y no se reembolsa. Su lista llega por correo electrónico a los pocos minutos de pagar, y lo nuevo de los siguientes ${PRIVATE_PASS_DAYS} días llega el lunes. Pago seguro con Stripe. No necesita cuenta.`,
} as const;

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
export function PassQuick({ where, dark = false, market: given = "", monthly = false, trade: givenTrade = "", lang }: { where: string; dark?: boolean; market?: string; monthly?: boolean; trade?: string; lang?: "es" }) {
  const es = lang === "es" ? PASS_QUICK_ES : null;
  const [trade, setTrade] = useState(privateTrade(givenTrade));
  const [email, setEmail] = useState("");
  const emailBox = useRef<HTMLInputElement>(null);
  const [market, setMarket] = useState((PRIVATE_MARKETS as readonly string[]).includes(given) ? given : "");
  const [pending, setPending] = useState<"" | "pass" | "month">("");
  const live = useMarketPreview();
  const total = live?.markets.find((m) => m.market === market)?.total ?? null;
  const [error, setError] = useState<string | null>(null);
  const pay = async (kind: "pass" | "month" = "pass") => {
    if (!market) {
      setError(es ? es.pickFirst : "Pick your city first.");
      return;
    }
    // The address is asked for here, before the payment page, so someone who leaves can get one reminder (PRIVATE_EMAIL_NOTE).
    if (!privateBuyerEmail(email)) {
      setError(es ? es.emailMissing : PRIVATE_EMAIL_MISSING);
      emailBox.current?.focus();
      return;
    }
    trackEvent("private_projects_pay_click", kind === "pass" ? `${where}_pass` : `${where}_one`);
    setPending(kind);
    setError(null);
    try {
      const res = await fetch("/api/private-list/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(kind === "pass" ? { pass: true, markets: [market], trade, email } : { plan: "one", markets: [market], yearly: false, trade, email }),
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
      <p className="text-base font-extrabold sm:text-lg">{es ? es.head : PASS_QUICK_HEAD}</p>
      <div className="mt-3">
        <label className={`block text-sm font-semibold ${dark ? "text-slate-200" : "text-slate-700 dark:text-slate-300"}`}>
          {es ? es.city : "Your city or state"}
          <select
            value={market}
            onChange={(e) => { setMarket(e.target.value); setError(null); if (e.target.value) trackEvent("private_projects_city_pick", where); }}
            className="mt-1 block w-full rounded-xl border-2 border-slate-300 bg-white px-3 py-3 text-base text-[#0f1f38]"
          >
            <option value="">{es ? es.choose : "Choose one…"}</option>
            {PRIVATE_MARKETS.map((m) => (
              <option key={m} value={m}>{marketLabel(m)}</option>
            ))}
          </select>
        </label>
      </div>
      <label className={`mt-3 block text-sm font-semibold ${dark ? "text-slate-200" : "text-slate-700 dark:text-slate-300"}`}>
        {es ? es.email : PRIVATE_EMAIL_LABEL}
        <input
          ref={emailBox}
          type="email"
          inputMode="email"
          autoComplete="email"
          value={email}
          onChange={(e) => { setEmail(e.target.value); setError(null); }}
          onBlur={() => { if (privateBuyerEmail(email)) trackEvent("private_projects_email_typed", where); }}
          placeholder="you@company.com"
          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base text-[#0f1f38]"
        />
        <span className={`mt-1 block text-xs font-normal ${dark ? "text-slate-300" : "text-slate-500 dark:text-slate-400"}`}>{es ? es.emailNote : PRIVATE_EMAIL_NOTE}</span>
      </label>
      <label className={`mt-3 block text-xs font-semibold ${dark ? "text-slate-300" : "text-slate-600 dark:text-slate-300"}`}>
        {es ? es.trade : PASS_QUICK_TRADE}
        <select
          value={trade}
          onChange={(e) => { setTrade(privateTrade(e.target.value)); if (e.target.value) trackEvent("private_projects_trade_pick", where); }}
          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#0f1f38] sm:max-w-xs"
        >
          <option value="">{es ? es.anyTrade : "Any trade"}</option>
          {PRIVATE_TRADES.map((t) => (
            <option key={t.id} value={t.id}>{es ? es.trades[t.id] ?? t.name : t.name}</option>
          ))}
        </select>
      </label>
      {/* The button comes last, under the fields it needs, and the error sits right under it (2026-12-26: with the button beside the city,
          a tap with no email showed its message far below, out of sight, and looked like nothing happened). */}
      <button
        type="button"
        disabled={pending !== ""}
        onClick={() => void pay("pass")}
        className="mt-4 block w-full rounded-xl bg-amber-400 px-6 py-3.5 text-center text-base font-extrabold text-slate-950 hover:bg-amber-300 disabled:opacity-60"
        >
        {pending === "pass" ? (es ? es.opening : "Opening secure checkout…") : es ? es.button : passButtonWithCount(market, total) ?? PASS_QUICK_BUTTON}
      </button>
      {error ? <p role="alert" className="mt-2 rounded-lg bg-red-600 px-3 py-2 text-sm font-bold text-white">{error}</p> : null}
      {monthly ? (
        <button
          type="button"
          disabled={pending !== ""}
          onClick={() => void pay("month")}
          className={`mt-3 text-left text-sm font-extrabold underline disabled:opacity-60 ${dark ? "text-amber-300 hover:text-amber-200" : "text-[#0a1f44] hover:text-blue-700 dark:text-amber-300"}`}
        >
          {pending === "month" ? (es ? es.opening : "Opening secure checkout…") : es ? es.monthly : PASS_QUICK_MONTHLY}
        </button>
      ) : null}
      <p className={`mt-2 text-xs ${dark ? "text-slate-300" : "text-slate-500 dark:text-slate-400"}`}>{es ? es.terms : `${PRIVATE_PASS_TERMS} Secure checkout by Stripe. No account needed.`}</p>
    </div>
  );
}
