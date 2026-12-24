import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { checkoutKind, checkoutMarket, thanksCopy } from "~/lib/checkout-return";
import { getMarketPage } from "~/lib/market-pages-data";
import { marketSlug } from "~/lib/market-pages";
import { trackEvent } from "~/lib/track";
import { FACEBOOK_PAGE, FOLLOW_LABEL, FOLLOW_LINE } from "~/lib/home-private";
import { reportPurchaseConversion } from "~/lib/google-ads";

/**
 * The "you're in" screen a buyer lands on after paying (owner 2026-12-23, "4"): their city by name,
 * how many projects are on its list, when it arrives and what to do first, on the night-sky look he
 * liked on Mission Control. It shows nothing private: the list itself goes by email.
 */
export const Route = createFileRoute("/thanks")({
  validateSearch: (s: Record<string, unknown>) => ({ kind: checkoutKind(s.kind), market: checkoutMarket(s.market) ?? undefined }),
  loaderDeps: ({ search }) => ({ kind: search.kind, market: search.market ?? null }),
  loader: async ({ deps }) => {
    let count: number | null = null;
    if (deps.market) {
      try {
        const page = await getMarketPage({ data: { slug: marketSlug(deps.market) } });
        count = page?.counts.total ?? null;
      } catch {
        count = null;
      }
    }
    return { kind: deps.kind, market: deps.market, count };
  },
  head: () => ({ meta: [{ title: "You're in | Contrax" }, { name: "robots", content: "noindex" }] }),
  component: ThanksPage,
});

const SKY =
  "radial-gradient(38% 38% at 34% 30%, rgba(147,197,253,0.95), rgba(59,130,246,0.55) 55%, transparent 100%) no-repeat right -210px top -260px / 620px 620px, " +
  "radial-gradient(circle closest-side, #1d4ed8 0%, #1e3a8a 45%, #172554 72%, #0a0f2c 97%, rgba(125,211,252,0.9) 98.5%, rgba(56,189,248,0.25) 99.4%, transparent 100%) no-repeat right -210px top -260px / 620px 620px, " +
  "radial-gradient(1100px 520px at 8% -6%, rgba(56,189,248,0.30), transparent 60%), " +
  "radial-gradient(900px 600px at 60% 40%, rgba(168,85,247,0.24), transparent 62%), " +
  "radial-gradient(900px 700px at 20% 100%, rgba(45,212,191,0.18), transparent 62%), " +
  "linear-gradient(180deg, #030514 0%, #060a22 45%, #03040f 100%)";
const STARS =
  "radial-gradient(2px 2px at 24px 38px, #fff, transparent 72%), radial-gradient(2.4px 2.4px at 151px 62px, #fff, transparent 72%), " +
  "radial-gradient(2px 2px at 92px 141px, #bae6fd, transparent 72%), radial-gradient(2.2px 2.2px at 258px 118px, #fff, transparent 72%), " +
  "radial-gradient(2px 2px at 203px 214px, #ddd6fe, transparent 72%), radial-gradient(2.6px 2.6px at 279px 271px, #a5f3fc, transparent 72%), " +
  "radial-gradient(2px 2px at 47px 251px, #fff, transparent 72%), radial-gradient(2.2px 2.2px at 232px 22px, #fde68a, transparent 72%)";

function ThanksPage() {
  const { kind, market, count } = Route.useLoaderData();
  const copy = thanksCopy(kind, market, count);
  useEffect(() => {
    trackEvent("private_projects_thanks_view", kind);
    // The ads tag loads just after the page does, so give it a moment before reporting the sale.
    const t = window.setTimeout(() => reportPurchaseConversion(kind), 1500);
    return () => window.clearTimeout(t);
  }, [kind]);
  return (
    <div className="relative min-h-screen overflow-hidden text-white" style={{ background: SKY }}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ backgroundImage: STARS, backgroundSize: "320px 320px" }} />
      <main className="relative mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-5 py-16 sm:px-8">
        <a href="/" className="mb-10 inline-block">
          <img src="/logo-horizontal-white.png" alt="Contrax" className="h-8 w-auto" />
        </a>
        <div className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-emerald-300 bg-emerald-400/15 text-3xl text-emerald-300 shadow-[0_0_40px_rgba(52,211,153,0.5)]" aria-hidden="true">✓</div>
        <h1 className="mt-6 text-4xl font-extrabold tracking-tight sm:text-6xl" style={{ textShadow: "0 0 30px rgba(125,211,252,0.45)" }}>{copy.head}</h1>
        <p className="mt-4 text-xl font-bold text-amber-300 sm:text-2xl">{copy.sub}</p>
        <ol className="mt-10 space-y-3">
          {copy.steps.map((s, i) => (
            <li key={s} className="flex gap-4 rounded-2xl border border-sky-300/25 bg-[#0a1030]/50 p-4 sm:p-5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-400 text-base font-extrabold text-slate-950">{i + 1}</span>
              <span className="text-base text-slate-100 sm:text-lg">{s}</span>
            </li>
          ))}
        </ol>
        <p className="mt-8 text-sm text-slate-300">
          Nothing in your inbox after a few minutes? Check spam, then write to{" "}
          <a href="mailto:contrax.companyllc@gmail.com" className="font-bold text-sky-300 underline">contrax.companyllc@gmail.com</a>.
        </p>
        <p className="mt-6 text-sm text-slate-300">
          {FOLLOW_LINE}.{" "}
          <a href={FACEBOOK_PAGE} target="_blank" rel="noopener noreferrer" onClick={() => trackEvent("follow_facebook_click", "thanks")} className="font-bold text-sky-300 underline">{FOLLOW_LABEL} →</a>
        </p>
        <p className="mt-10 text-xs font-extrabold uppercase tracking-[0.3em] text-sky-300">Contrax · First to the job</p>
      </main>
    </div>
  );
}
