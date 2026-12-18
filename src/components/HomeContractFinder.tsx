import { useEffect, useRef, useState, type FormEvent } from "react";
import { displayTitle } from "~/lib/bid-title";
import { agencyDisplay } from "~/lib/bid-job-summary";
import { ArrowRight, CheckCircle2, LoaderCircle } from "lucide-react";
import type { EverydaySampleBid } from "~/lib/sample-bids";
import type { RadarMatch } from "~/routes/radar";
import { STATE_NAMES } from "~/lib/contract-map";
import { US_PLACES } from "~/lib/states";
import {
  saveRadarAnswers,
  saveRadarSeen,
  type RadarAnswers,
} from "~/lib/radar-session";
import { publishedDateOnlyFor } from "~/lib/deadline-label";
import { raceRadarScan } from "~/lib/radar-scan-runner";
import { getTrackingUser } from "~/lib/identity";
import { trackEvent } from "~/lib/track";
import { CheckoutTrust } from "~/components/CheckoutTrust";
import { redirectToCheckout } from "~/lib/checkout";
import { ADDRESS_TIP, ADDRESS_TIP_ES, isKnownTrade, looksLikeAddress, notATradeLine } from "~/lib/trade-input";
import { splitTradeAndPlace } from "~/lib/trade-place";
import {
  safeWebsiteUrl, WEBSITE_FIT_BAD_ADDRESS, WEBSITE_FIT_BUTTON, WEBSITE_FIT_LABEL, WEBSITE_FIT_NOTE, WEBSITE_FIT_NOTHING,
  WEBSITE_FIT_NOT_READ, WEBSITE_FIT_PLACEHOLDER, websiteFitMessage,
} from "~/lib/website-fit";
import { STARTER_FIRST_MONTH_PRICE } from "~/lib/starter-offer";
import { YearlyOption } from "~/components/YearlyOption";

const STATES = [...US_PLACES].sort((a, b) =>
  (STATE_NAMES[a] ?? a).localeCompare(STATE_NAMES[b] ?? b),
);
const FIELD =
  "w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 disabled:opacity-60";
type Result = {
  matches: RadarMatch[];
  total: number;
  blocked: boolean;
  signupHref: string;
  radarHref: string;
  answers: RadarAnswers;
  signedIn: boolean;
};

function deadline(bid: Pick<RadarMatch, "due_date" | "source">): string {
  if (!bid.due_date) return "Deadline not specified — check notice";
  const raw = publishedDateOnlyFor(bid.due_date, bid.source);
  if (raw) return `Deadline as published: ${raw}`;
  const date = new Date(bid.due_date);
  return Number.isNaN(date.getTime())
    ? "Check deadline in official notice"
    : `Due ${date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}`;
}

// Owner 2026-10-26: one-tap trades instead of a "describe your business" box,
// the same picks as the Radar first screen.
// Welding added 2026-11-02 (owner: a Waco welder searched it from Facebook).
// Owner 2026-11-02 (design critique, "do all but 4"): the trades the people
// who visit actually run. IT, security and trucking still work by typing.
export const QUICK_TRADES = ["Landscaping", "Janitorial", "HVAC", "Plumbing", "Roofing", "Electrical", "Welding", "Construction"];

/**
 * English/Español hero (owner 2026-10-29). Spanish-speaking contractors are a
 * big share of the Facebook groups we reach, Puerto Rico is covered, and Max
 * already answers in Spanish. The quick-trade buttons still search their
 * English term, which also matches Spanish titles (SPANISH_TRADE_TERMS).
 * Remembered per browser; first visit follows the browser's language.
 */
export type HeroLang = "en" | "es";
export const HERO_LANG_KEY = "contrax_lang";
export const HERO_COPY = {
  en: {
    titleCount: (n: string) => `${n} Government Contracts.`,
    titleCountTail: "Find Your Next Opportunity.",
    eyebrow: "Free search · pick your trade and state",
    // The hidden title under the homepage band (owner 2026-11-30: it repeated the eyebrow word for word).
    searchTitle: "Search open government bids by trade and state",
    titleFallback: "Your next government customer",
    titleFallbackTail: "starts here.",
    sub: "City, county, school and state bids in all 50 states, plus federal, matched to your trade.",
    checks: ["Real government bids", "No card to search"],
    veteran: "Built with veteran-owned businesses in mind. Open to every small business.",
    local: "Explore city & county bids →",
    xray: "Who's winning near you? Look up a competitor →",
    cardTitle: "What does your business do?",
    tradePlaceholder: "Other trade",
    everyState: "Every state",
    cta: "Find my matches",
    busy: "Searching live opportunities…",
    needTrade: "Enter the service or six-digit NAICS code you want to search.",
    trades: {} as Record<string, string>,
  },
  es: {
    titleCount: (n: string) => `${n} contratos del gobierno.`,
    titleCountTail: "Encuentre su próxima oportunidad.",
    eyebrow: "Búsqueda gratis · elija su oficio y estado",
    searchTitle: "Busque licitaciones del gobierno abiertas por oficio y estado",
    titleFallback: "Su próximo cliente del gobierno",
    titleFallbackTail: "empieza aquí.",
    sub: "Licitaciones municipales, de condados, de escuelas y estatales en los 50 estados y Puerto Rico, además de las federales, según su oficio.",
    checks: ["Licitaciones reales del gobierno", "Sin tarjeta para buscar"],
    veteran: "Pensado para negocios de veteranos. Abierto a todo pequeño negocio.",
    local: "Ver licitaciones de ciudades y condados →",
    xray: "¿Quién gana contratos cerca de usted? Busque un competidor →",
    cardTitle: "¿A qué se dedica su negocio?",
    tradePlaceholder: "Otro oficio",
    everyState: "Todos los estados",
    cta: "Ver mis oportunidades",
    busy: "Buscando licitaciones…",
    needTrade: "Escriba el servicio o el código NAICS de seis dígitos que quiere buscar.",
    trades: {
      Janitorial: "Limpieza",
      Landscaping: "Jardinería",
      Construction: "Construcción",
      HVAC: "Aire acondicionado",
      Plumbing: "Plomería",
      Roofing: "Techos",
      Electrical: "Electricidad",
      Welding: "Soldadura",
    } as Record<string, string>,
  },
} as const;

/** "Due Nov 12" from a stored due date, or null. */
function dueLabel(due: string | null): string | null {
  if (!due) return null;
  const d = new Date(due);
  if (Number.isNaN(d.getTime())) return null;
  return `Due ${d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" })}`;
}

/**
 * `underBand` (owner 2026-11-27, "Yes"): on the homepage the search sits directly under the big-number
 * band, which already says the count and shows three real bids. The title is kept for screen readers
 * only and the examples are left out, so nothing is said twice.
 */
export function HomeContractFinder({ sample, openTotal = 0, heading = "h1", underBand = false }: { sample: EverydaySampleBid[]; openTotal?: number; heading?: "h1" | "h2"; underBand?: boolean }) {
  // The homepage now opens with a choice between two ways to work (owner 2026-11-14), which
  // carries the page's h1; there this search is the second section and its title an h2.
  const Title = heading;
  const [lang, setLang] = useState<HeroLang>("en");
  useEffect(() => {
    try {
      const saved = localStorage.getItem(HERO_LANG_KEY);
      if (saved === "es" || saved === "en") return setLang(saved);
    } catch {
      /* storage blocked */
    }
    if (typeof navigator !== "undefined" && /^es\b/i.test(navigator.language || "")) setLang("es");
  }, []);
  const chooseLang = (next: HeroLang) => {
    setLang(next);
    trackEvent("home_language", next);
    try {
      localStorage.setItem(HERO_LANG_KEY, next);
    } catch {
      /* storage blocked */
    }
  };
  const c = HERO_COPY[lang];
  const [trade, setTrade] = useState("");
  const [state, setState] = useState("");
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const [site, setSite] = useState("");
  const [siteBusy, setSiteBusy] = useState(false);
  const [siteNote, setSiteNote] = useState<{ text: string; ok: boolean }>({ text: "", ok: false });

  /** Read the visitor's own front page once and fill the trade and state boxes from it. */
  async function readSite() {
    if (siteBusy) return;
    if (!safeWebsiteUrl(site)) {
      setSiteNote({ text: WEBSITE_FIT_BAD_ADDRESS, ok: false });
      return;
    }
    setSiteBusy(true);
    setSiteNote({ text: "", ok: false });
    trackEvent("home_website_fit", "start");
    try {
      const r = await fetch("/api/website-fit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: site }) });
      const j = (await r.json().catch(() => ({}))) as { trade?: string; state?: string; error?: string };
      if (j.error === "bad_address") {
        setSiteNote({ text: WEBSITE_FIT_BAD_ADDRESS, ok: false });
      } else if (!r.ok || j.error) {
        setSiteNote({ text: WEBSITE_FIT_NOT_READ, ok: false });
        trackEvent("home_website_fit", "not_read");
      } else {
        const fit = { trade: String(j.trade ?? ""), state: String(j.state ?? "") };
        if (fit.trade) setTrade(fit.trade);
        if (fit.state) setState(fit.state);
        const text = websiteFitMessage(fit, fit.state ? (STATE_NAMES[fit.state] ?? fit.state) : null);
        setSiteNote(text ? { text, ok: !!fit.trade } : { text: WEBSITE_FIT_NOTHING, ok: false });
        setError("");
        trackEvent("home_website_fit", fit.trade ? (fit.state ? "trade_and_state" : "trade_only") : fit.state ? "state_only" : "nothing");
      }
    } catch {
      setSiteNote({ text: WEBSITE_FIT_NOT_READ, ok: false });
    } finally {
      setSiteBusy(false);
    }
  }

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running.current) return;
    // Owner 2026-11-21: a place typed with the trade ("Jacksonville concrete") moves to the state box.
    const typed = splitTradeAndPlace(trade, state);
    const answers: RadarAnswers = {
      trade: typed.trade,
      state: typed.state,
      cert: "sb",
      sizePref: "any",
    };
    if (!answers.trade) {
      setError(c.needTrade);
      return;
    }
    // Owner 2026-11-03: an address typed into the trade box got "0 matches".
    if (looksLikeAddress(answers.trade)) {
      trackEvent("home_address_in_trade", answers.trade.slice(0, 40));
      setError(lang === "es" ? ADDRESS_TIP_ES : ADDRESS_TIP);
      return;
    }
    if (typed.place) {
      setTrade(typed.trade);
      setState(typed.state);
      trackEvent("home_place_in_trade", `${typed.place}|${typed.trade}`.slice(0, 80));
    }
    running.current = true;
    setBusy(true);
    setError("");
    setResult(null);
    trackEvent("homepage_radar_cta_clicked", "first_contract");
    trackEvent("radar_scan_start", answers.cert);
    try {
      // Keep the existing scoring, server gates and signed handoff. Load only on use.
      const scan = raceRadarScan(async () => {
        const radar = await import("~/routes/radar");
        return {
          response: await radar.runRadarScan({ data: answers }),
          signupHref: radar.radarSignupHref(answers, { free: true, cta: true }),
        };
      });
      const { response, signupHref } = await scan.promise.finally(
        scan.clearTimer,
      );
      const signedIn = !!getTrackingUser();
      const radarHref = `/radar?${new URLSearchParams({ trade: answers.trade, state: answers.state, cert: answers.cert, size: answers.sizePref })}`;
      const matches = response.matches.slice(0, 3);
      const total =
        "totalMatched" in response
          ? response.totalMatched
          : response.matches.length;
      if (!response.paidRequired) {
        saveRadarAnswers(answers);
        saveRadarSeen({
          savedAt: new Date().toISOString(),
          answers,
          certLabel: response.certLabel,
          total: total,
          seenCount: matches.length,
          matches,
          sections: {
            local: response.sections.local.filter((m) =>
              matches.some((v) => v.id === m.id),
            ),
            nationwide: response.sections.nationwide.filter((m) =>
              matches.some((v) => v.id === m.id),
            ),
            related: [],
          },
        });
        trackEvent("radar_scan_complete", answers.cert);
        trackEvent(
          signedIn
            ? matches.length
              ? "radar_scan_signed_in_matches"
              : "radar_scan_signed_in_zero"
            : matches.length
              ? "radar_scan_anonymous_matches"
              : "radar_scan_anonymous_zero",
          answers.cert,
        );
      }
      setResult({
        matches,
        total: total,
        blocked: response.paidRequired,
        signupHref,
        radarHref,
        answers,
        signedIn,
      });
      requestAnimationFrame(() => resultsRef.current?.focus());
    } catch {
      setError(
        "We couldn’t load live opportunities. Please try again or open Contract Radar.",
      );
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return (
    <section
      id="find-bids"
      aria-labelledby="first-contract-title"
      // Owner 2026-11-17 (homepage review): under the two cards this is the second section, so it
      // gets a dividing line, a small label and a smaller title instead of reading as a second hero.
      className={`relative overflow-hidden bg-[#07162e] text-white ${heading === "h2" ? "border-t border-white/10" : ""}`}
    >
      <div className="relative mx-auto grid max-w-7xl items-center gap-5 px-4 pb-10 pt-4 sm:gap-6 sm:px-8 sm:pb-12 sm:pt-8 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:pb-16">
        <div>
          <div className="mb-3 inline-flex rounded-full border border-white/20 bg-white/5 p-1 text-xs font-bold sm:mb-4" role="group" aria-label="Language / Idioma">
            {(["en", "es"] as const).map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={lang === l}
                onClick={() => chooseLang(l)}
                className={`min-h-9 rounded-full px-3 py-1.5 transition ${lang === l ? "bg-white text-slate-900" : "text-blue-100 hover:text-white"}`}
              >
                {l === "en" ? "English" : "Español"}
              </button>
            ))}
          </div>
          {heading === "h2" ? <p aria-hidden={underBand ? true : undefined} className="mb-2 text-xs font-bold uppercase tracking-wider text-amber-400">{c.eyebrow}</p> : null}
          <Title
            id="first-contract-title"
            className={underBand ? "sr-only" : `max-w-2xl font-extrabold leading-[1.12] tracking-tight [text-wrap:balance] ${heading === "h2" ? "text-2xl sm:text-3xl lg:text-4xl" : "text-[1.75rem] sm:text-5xl lg:text-6xl"}`}
          >
            {/* Under the homepage band the count is already the page's headline, so this hidden title
                names the search instead of repeating the number (it showed up when the page was copied). */}
            {underBand
              ? c.searchTitle
              : openTotal > 0
                ? `${c.titleCount(openTotal.toLocaleString("en-US"))} ${c.titleCountTail}`
                : `${c.titleFallback} ${c.titleFallbackTail}`}
          </Title>
          {/* Owner 2026-11-17 (homepage review): the trade buttons come first. Below the wide layout the
              supporting lines are left out, so nobody scrolls past text to reach the search; the
              veteran line is a badge, not a paragraph. */}
          <p className="mt-4 hidden max-w-xl text-lg leading-relaxed text-slate-300 lg:block">
            {c.sub}
          </p>
          <p className="mt-3 hidden rounded-full border border-white/20 px-3 py-1 text-xs font-semibold text-slate-200 sm:inline-flex">
            {c.veteran}
          </p>
          <a
            href="/local-bids"
            className="mt-4 hidden text-sm font-semibold text-blue-200 underline underline-offset-4 hover:text-white lg:block"
          >
            {c.local}
          </a>
          {/* Competitor X-Ray (owner 2026-11-08: "a secondary tab or homepage bar"). */}
          <a
            href="/competitor-xray"
            className="mt-2 hidden text-sm font-semibold text-amber-300 underline underline-offset-4 hover:text-white lg:block"
          >
            {c.xray}
          </a>
        </div>
        <div className="rounded-2xl bg-white p-4 text-slate-950 shadow-xl shadow-black/30 sm:rounded-3xl sm:p-8">
          <h2 className="text-xl font-bold tracking-tight sm:text-2xl">
            {c.cardTitle}
          </h2>
          <form
            onSubmit={search}
            className="mt-3 space-y-3 sm:mt-5 sm:space-y-4"
            aria-label="Find my first contract"
            aria-busy={busy}
          >
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap" role="group" aria-label="Popular trades">
              {QUICK_TRADES.map((t) => (
                <button
                  key={t}
                  type="button"
                  disabled={busy}
                  aria-pressed={trade === t}
                  onClick={() => { setTrade(t); setError(""); }}
                  className={`min-h-11 rounded-xl border px-3 py-2 text-sm font-semibold transition sm:rounded-full ${
                    trade === t ? "border-amber-500 bg-amber-500 text-slate-950" : "border-slate-300 bg-white text-slate-700 hover:border-amber-400"
                  }`}
                >
                  {c.trades[t] ?? t}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:gap-4">
              <div>
                <label htmlFor="home-trade" className="sr-only">
                  Trade or NAICS code
                </label>
                <input
                  id="home-trade"
                  required
                  maxLength={120}
                  disabled={busy}
                  value={trade}
                  onChange={(e) => setTrade(e.target.value)}
                  placeholder={c.tradePlaceholder}
                  className={FIELD}
                />
              </div>
              <div>
                <label htmlFor="home-state" className="sr-only">
                  Your state
                </label>
                <select
                  id="home-state"
                  value={state}
                  disabled={busy}
                  onChange={(e) => setState(e.target.value)}
                  className={FIELD}
                >
                  <option value="">{c.everyState}</option>
                  {STATES.map((code) => (
                    <option key={code} value={code}>
                      {STATE_NAMES[code] ?? code}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {/* Owner 2026-12-14 ("yes"): paste your website and we fill the two boxes (src/lib/website-fit.ts). */}
            <div className="rounded-xl border border-slate-200 bg-white/70 p-3">
              <label htmlFor="home-website" className="block text-xs font-semibold text-slate-700">
                {WEBSITE_FIT_LABEL}
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  id="home-website"
                  inputMode="url"
                  autoCapitalize="none"
                  autoCorrect="off"
                  maxLength={200}
                  disabled={busy || siteBusy}
                  value={site}
                  onChange={(e) => setSite(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void readSite();
                    }
                  }}
                  placeholder={WEBSITE_FIT_PLACEHOLDER}
                  className={FIELD}
                />
                <button
                  type="button"
                  disabled={busy || siteBusy || !site.trim()}
                  onClick={() => void readSite()}
                  className="shrink-0 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-800 hover:border-amber-400 disabled:opacity-50"
                >
                  {siteBusy ? "Reading…" : WEBSITE_FIT_BUTTON}
                </button>
              </div>
              <p role="status" className={`mt-1.5 text-xs ${siteNote.ok ? "font-semibold text-emerald-700" : "text-slate-600"}`}>
                {siteNote.text || WEBSITE_FIT_NOTE}
              </p>
            </div>
            <button
              disabled={busy}
              className="flex min-h-14 w-full items-center justify-center gap-3 rounded-xl bg-amber-500 px-5 py-4 text-base font-bold text-slate-950 transition hover:bg-amber-400 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-500 disabled:cursor-wait disabled:opacity-70"
            >
              {busy ? (
                <>
                  <LoaderCircle
                    aria-hidden="true"
                    className="h-5 w-5 motion-safe:animate-spin"
                  />
                  {c.busy}
                </>
              ) : (
                <>
                  {c.cta}
                  <ArrowRight aria-hidden="true" className="h-5 w-5" />
                </>
              )}
            </button>
            <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs font-medium text-slate-600" aria-label="Good to know">
              {c.checks.map((text) => (
                <li key={text} className="inline-flex items-center gap-1.5">
                  <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5 text-emerald-600" />
                  {text}
                </li>
              ))}
            </ul>
            {error && (error === ADDRESS_TIP || error === ADDRESS_TIP_ES) ? (
              <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">
                {error}
              </p>
            ) : error ? (
              <p role="alert" className="text-sm text-red-700">
                {error}{" "}
                <a href="/radar" className="font-semibold underline">
                  Open Radar →
                </a>
              </p>
            ) : null}
          </form>
        </div>
      </div>
      <div
        ref={resultsRef}
        tabIndex={-1}
        className="relative mx-auto max-w-7xl px-5 pb-16 outline-none sm:px-8"
        aria-live="polite"
        aria-atomic="false"
      >
        {result ? (
          <>
            <p className="text-xs font-bold uppercase tracking-widest text-blue-300">
              Your opportunity shortlist
            </p>
            <h2 className="mt-2 text-2xl font-bold">
              {result.answers.trade} ·{" "}
              {result.answers.state
                ? STATE_NAMES[result.answers.state]
                : "Every state"}
            </h2>
            {result.blocked ? (
              <div className="mt-5 rounded-2xl border border-blue-400/30 bg-white/5 p-6">
                <h3 className="text-xl font-bold">
                  You’ve used your free search preview.
                </h3>
                <p className="mt-2 text-slate-300">
                  {result.signedIn
                    ? "Continue in Radar to review your search access and saved opportunities."
                    : "Starter keeps the search going: $12 a month, or $90 a year."}
                </p>
                <a
                  href={result.signedIn ? result.radarHref : result.signupHref}
                  className="mt-4 inline-block rounded-xl bg-amber-500 px-5 py-3 font-bold text-slate-950 hover:bg-amber-400"
                >
                  {result.signedIn
                    ? "Continue in Radar"
                    : "See Starter"}{" "}
                  →
                </a>
              </div>
            ) : result.matches.length ? (
              <>
                <p className="mt-2 text-sm text-slate-300">
                  {result.total > result.matches.length
                    ? `${result.total} open bids found. Here ${result.matches.length === 1 ? "is your best one" : `are your best ${result.matches.length}`}.`
                    : `${result.total} open ${result.total === 1 ? "bid" : "bids"} found.`}
                </p>
                <div className="mt-6 grid items-start gap-5 lg:grid-cols-3">
                  {result.matches.map((match, index) => (
                    <article
                      key={match.id}
                      className="min-w-0 rounded-2xl border border-blue-300/20 bg-[#102342] p-6"
                    >
                      <p className="text-xs font-bold uppercase tracking-widest text-blue-300">
                        {index === 0
                          ? "Start your review here"
                          : `Opportunity ${index + 1}`}
                      </p>
                      <h3 className="mt-3 text-lg font-bold leading-snug">
                        <a
                          href={`/bid/${match.id}`}
                          className="hover:underline"
                        >
                          {match.title}
                        </a>
                      </h3>
                      <p className="mt-2 text-sm text-slate-300">
                        {[match.agency, match.location]
                          .filter(Boolean)
                          .join(" · ") ||
                          "Location not specified — check notice"}
                      </p>
                      <p className="mt-3 text-sm font-semibold text-blue-200">
                        {deadline(match)}
                      </p>
                      <h4 className="mt-5 text-sm font-bold">Why it matches</h4>
                      <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-slate-300">
                        {(match.reasons.length
                          ? match.reasons
                          : ["Review this opportunity against your services."]
                        ).map((reason, i) => (
                          <li key={i}>{reason}</li>
                        ))}
                      </ul>
                      {/* Owner 2026-11-02 (design critique): no "not specified"
                          line repeated as something to verify. */}
                      {[...match.qualifications, ...match.requirements].length > 0 && (
                        <>
                          <h4 className="mt-5 text-sm font-bold">What to check</h4>
                          <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-slate-300">
                            {[...new Set([...match.qualifications, ...match.requirements])]
                              .slice(0, 3)
                              .map((requirement, i) => (
                                <li key={i}>{requirement}</li>
                              ))}
                          </ul>
                        </>
                      )}
                      <p className="mt-2 text-xs text-slate-400">
                        Your licensing, certification and capacity have not been
                        verified.
                      </p>
                      <h4 className="mt-5 text-sm font-bold">Your next step</h4>
                      <p className="mt-2 text-sm text-slate-300">
                        {match.next_action ||
                          "Read the official notice and confirm requirements before preparing a bid."}
                      </p>
                      <a
                        href={`/bid/${match.id}`}
                        className="mt-5 inline-flex font-semibold text-blue-200 underline underline-offset-4"
                      >
                        Review opportunity →
                      </a>
                    </article>
                  ))}
                </div>
                {/* Owner 2026-11-02 (design critique): right after "1 of 25" is
                    the moment of most interest; it names the $9 pass first and
                    keeps the free account as a quiet second choice. */}
                {!result.signedIn && result.total > result.matches.length ? (
                  <div className="mt-7 rounded-2xl border border-amber-300/50 bg-amber-400/10 p-6">
                    <h3 className="text-xl font-bold">
                      {result.total - result.matches.length} more {result.answers.trade ? `${result.answers.trade.slice(0, 40)} ` : ""}bids
                      {result.answers.state ? ` in ${STATE_NAMES[result.answers.state] ?? result.answers.state}` : ""} are waiting.
                    </h3>
                    <p className="mt-2 text-sm text-slate-200">
                      Open every official notice, and get each new bid in your trade at 6 AM. $12 a month.
                    </p>
                    <a
                      href="/upgrade?plan=starter"
                      onClick={(e) => {
                        // Pay first, account after (CEO 2026-10-22): straight to Stripe.
                        e.preventDefault();
                        trackEvent("home_results_pass_click", String(result.total));
                        void redirectToCheckout("starter");
                      }}
                      className="mt-4 inline-block rounded-xl bg-amber-400 px-6 py-4 text-center text-base font-bold text-slate-950 hover:bg-amber-300"
                    >
                      See all {result.total} for ${STARTER_FIRST_MONTH_PRICE} a month →
                    </a>
                    <YearlyOption where="home_results" className="mt-3" />
                    <CheckoutTrust tone="dark" className="mt-2" />
                  </div>
                ) : (
                <div className="mt-7 flex flex-wrap items-center justify-between gap-5 rounded-2xl border border-blue-400/30 bg-blue-500/10 p-6">
                  <div>
                    <h3 className="text-xl font-bold">
                      Keep your next opportunity within reach.
                    </h3>
                    <p className="mt-2 text-sm text-slate-300">
                      {result.signedIn
                        ? "Continue in Radar to save and track opportunities."
                        : "Starter saves your matches and emails you each new one at 6 AM."}
                    </p>
                  </div>
                  <a
                    href={
                      result.signedIn ? result.radarHref : result.signupHref
                    }
                    onClick={() =>
                      trackEvent(
                        "radar_save_signup_clicked",
                        "homepage_shortlist",
                      )
                    }
                    className="rounded-xl bg-amber-500 px-5 py-4 text-center font-bold text-slate-950 hover:bg-amber-400"
                  >
                    {result.signedIn
                      ? "Continue to my matches"
                      : "Save my matches with Starter"}{" "}
                    →
                  </a>
                </div>
                )}
              </>
            ) : (
              <div className="mt-5 rounded-2xl border border-white/20 bg-white/5 p-6">
                <h3 className="text-xl font-bold">
                  No direct matches found in this search.
                </h3>
                <p className="mt-2 text-slate-300">
                  {isKnownTrade(result.answers.trade)
                    ? "Try a different service or a wider area. We won’t fill your shortlist with unrelated jobs."
                    : notATradeLine(result.answers.trade)}{" "}
                  Searches with no results don’t use your free preview.
                </p>
                <a
                  href={result.radarHref}
                  className="mt-4 inline-block font-semibold text-blue-200 underline"
                >
                  Explore search options in Radar →
                </a>
              </div>
            )}
          </>
        ) : !busy && !underBand && sample.length > 0 ? (
          <div className="border-t border-white/15 pt-7">
            <p className="text-xs font-bold uppercase tracking-widest text-slate-400">
              Open right now · a few real examples
            </p>
            <div className="mt-4 grid gap-4 md:grid-cols-3">
              {sample.slice(0, 3).map((bid) => (
                <a
                  key={bid.id}
                  href={`/bid/${bid.id}`}
                  className="rounded-xl border border-white/15 bg-white/5 p-4 transition hover:bg-white/10"
                >
                  {bid.trade ? (
                    <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-blue-300">{bid.trade}</span>
                  ) : null}
                  <span className="line-clamp-2 text-sm font-semibold">
                    {displayTitle(bid.title)}
                  </span>
                  <span className="mt-2 block text-xs text-slate-400">
                    {[agencyDisplay(bid.agency), bid.location, dueLabel(bid.due_date)].filter(Boolean).join(" · ")}
                  </span>
                </a>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
