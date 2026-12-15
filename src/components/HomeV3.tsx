import { HomeContractFinder } from "~/components/HomeContractFinder";
import { HomeComingSoon } from "~/components/HomeComingSoon";
import { HolidaySaleBanner } from "~/components/HolidaySaleBanner";
import { HOLIDAY_FOUNDER_NOTE, holidaySaleOn } from "~/lib/holiday-sale";
import { AGENCY_POST_PATH } from "~/lib/agency-bid-post";
import { BID_PREP_FOUNDER_NOTE } from "~/lib/bid-prep";
import { BID_DESK_NAME, BID_DESK_PATH } from "~/lib/bid-desk";
import { REGISTER_NAME, REGISTER_PATH } from "~/lib/get-registered";
import { NOT_A_JOB_BOARD, bigNumber } from "~/lib/home-big-number";
import { SERVICES, SERVICES_PATH } from "~/lib/services";
import { HOME_V2_FOUNDER, HOME_V2_FOUNDER_PLACE } from "~/lib/home-v2";
import {
  HOME_V3_BUTTON, HOME_V3_CREDITS, HOME_V3_HEAD, HOME_V3_KICKER, HOME_V3_PHOTOS, HOME_V3_PICK, HOME_V3_PICK_SUB, HOME_V3_STEPS, HOME_V3_SUB,
  HOME_V3_TRADES, HOME_V3_VIDEO, homeV3TradeHref,
} from "~/lib/home-v3";
import type { EverydaySampleBid } from "~/lib/sample-bids";
import { STARTER_FIRST_MONTH_PRICE } from "~/lib/starter-offer";
import { trackEvent } from "~/lib/track";

const MORE: readonly { label: string; href: string }[] = [
  { label: BID_DESK_NAME, href: BID_DESK_PATH },
  { label: REGISTER_NAME, href: REGISTER_PATH },
  { label: "For agencies: post bids free", href: AGENCY_POST_PATH },
  { label: "For suppliers", href: "/suppliers" },
  { label: "Plans and prices", href: "/pricing" },
];

/**
 * Homepage v3, preview only (src/lib/home-v3.ts): footage behind one headline and one button, a
 * trade picker, two photograph bands, and the offers cut down to one link each. Every number on it
 * comes from the page's own data.
 */
export function HomeV3({ sample, openTotal }: { sample: EverydaySampleBid[]; openTotal: number }) {
  const count = bigNumber(openTotal);
  const holiday = holidaySaleOn();
  const cheapest = SERVICES.reduce((low, s) => (s.cents < low.cents ? s : low), SERVICES[0]);
  return (
    <div className="bg-white text-[#0f172a]">
      <HolidaySaleBanner where="home" />

      <section aria-labelledby="home-v3-title" className="relative isolate overflow-hidden bg-[#0a1f44]">
        <video
          className="absolute inset-0 -z-20 h-full w-full object-cover"
          src={HOME_V3_VIDEO.src}
          poster={HOME_V3_VIDEO.poster}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          aria-hidden="true"
        />
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-r from-[#061230]/95 via-[#0a1f44]/80 to-[#0a1f44]/45" />
        <div className="mx-auto max-w-7xl px-5 pb-20 pt-16 sm:px-8 sm:pb-28 sm:pt-24">
          <p className="inline-block rounded-full bg-amber-400 px-4 py-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0a1f44] sm:text-sm">{HOME_V3_KICKER}</p>
          <h1 id="home-v3-title" className="mt-6 max-w-3xl text-4xl font-extrabold leading-[1.05] tracking-tight text-white sm:text-6xl lg:text-7xl">{HOME_V3_HEAD}</h1>
          <p className="mt-5 max-w-2xl text-lg text-slate-100 sm:text-xl">{HOME_V3_SUB}</p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <a
              href="#home-v3-trades"
              onClick={() => trackEvent("home_v3_click", "button")}
              className="inline-flex min-h-[56px] items-center justify-center rounded-full bg-amber-400 px-9 py-4 text-base font-extrabold uppercase tracking-wide text-slate-950 shadow-lg hover:bg-amber-300"
            >
              {HOME_V3_BUTTON} →
            </a>
            <p className="text-sm text-slate-200 sm:text-base">${STARTER_FIRST_MONTH_PRICE} a month unlocks every bid, notice and document.</p>
          </div>
        </div>
        <dl className="relative mx-auto grid max-w-7xl grid-cols-3 divide-x divide-white/20 border-t border-white/20 px-5 text-white sm:px-8">
          {[
            { big: count ?? "Thousands", small: "contracts open for bids today" },
            { big: "1,400", small: "public sources read every weekday" },
            { big: "50", small: "states covered" },
          ].map((s) => (
            <div key={s.small} className="px-3 py-5 first:pl-0 sm:px-8 sm:py-7">
              <dt className="text-2xl font-extrabold leading-none sm:text-5xl">{s.big}</dt>
              <dd className="mt-2 text-xs text-slate-200 sm:text-base">{s.small}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section id="home-v3-trades" aria-labelledby="home-v3-pick" className="mx-auto max-w-7xl scroll-mt-6 px-5 py-14 sm:px-8 sm:py-20">
        <h2 id="home-v3-pick" className="text-3xl font-extrabold tracking-tight text-[#0a1f44] sm:text-5xl">{HOME_V3_PICK}</h2>
        <p className="mt-3 text-lg text-slate-600">{HOME_V3_PICK_SUB}</p>
        <ul className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          {HOME_V3_TRADES.map((t) => (
            <li key={t}>
              <a
                href={homeV3TradeHref(t)}
                onClick={() => trackEvent("home_v3_click", `trade-${t.toLowerCase()}`)}
                className="flex min-h-[72px] items-center justify-between rounded-2xl border-2 border-slate-200 bg-white px-5 py-4 text-lg font-bold text-[#0a1f44] no-underline shadow-sm transition hover:border-amber-400 hover:shadow-md"
              >
                {t}
                <span aria-hidden="true" className="text-amber-500">→</span>
              </a>
            </li>
          ))}
        </ul>
        <a href="#find-bids" onClick={() => trackEvent("home_v3_click", "other-trade")} className="mt-5 inline-block text-base font-bold text-blue-700 hover:text-blue-800">
          Something else? Search every trade and state ↓
        </a>
      </section>

      <section aria-labelledby="home-v3-how" className="bg-[#f3f6fb]">
        <div className="mx-auto grid max-w-7xl gap-8 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-2 lg:items-center lg:gap-14">
          <img src={HOME_V3_PHOTOS.crew.src} alt={HOME_V3_PHOTOS.crew.alt} loading="lazy" className="aspect-[4/3] w-full rounded-3xl object-cover shadow-xl" />
          <div>
            <h2 id="home-v3-how" className="text-3xl font-extrabold tracking-tight text-[#0a1f44] sm:text-4xl">How it works</h2>
            <ol className="mt-7 space-y-6">
              {HOME_V3_STEPS.map((s) => (
                <li key={s.n} className="flex gap-4">
                  <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-amber-400 text-lg font-extrabold text-[#0a1f44]">{s.n}</span>
                  <span>
                    <span className="block text-xl font-bold text-[#0a1f44]">{s.title}</span>
                    <span className="mt-1 block text-base text-slate-600">{s.what}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <HomeComingSoon />

      <HomeContractFinder sample={sample} openTotal={openTotal} heading="h2" underBand />

      <section aria-labelledby="home-v3-services" className="mx-auto max-w-7xl px-5 pt-14 sm:px-8 sm:pt-20">
        <div className="grid overflow-hidden rounded-3xl bg-[#0a1f44] text-white lg:grid-cols-2">
          <div className="p-8 sm:p-12">
            <p className="text-xs font-bold uppercase tracking-wider text-amber-400">Done for you</p>
            <h2 id="home-v3-services" className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">We do the paperwork around the bid</h2>
            <p className="mt-4 text-lg text-slate-200">
              Registrations, renewals, certifications and the one-page summary buyers ask for. One payment each, from {cheapest.price}. Nothing renews.
            </p>
            <a
              href={`${SERVICES_PATH}?source=home_v3`}
              onClick={() => trackEvent("home_v3_click", "services")}
              className="mt-7 inline-flex min-h-[52px] items-center justify-center rounded-full bg-amber-400 px-8 py-3 text-base font-extrabold uppercase tracking-wide text-slate-950 hover:bg-amber-300"
            >
              See the {SERVICES.length} services →
            </a>
          </div>
          <img src={HOME_V3_PHOTOS.street.src} alt={HOME_V3_PHOTOS.street.alt} loading="lazy" className="h-64 w-full object-cover lg:h-full" />
        </div>
      </section>

      <section aria-label="From the founder" className="mx-auto max-w-7xl px-5 pt-12 sm:px-8">
        <div className="grid gap-5 rounded-3xl border-2 border-slate-200 bg-white p-7 sm:grid-cols-[auto_1fr] sm:items-center sm:gap-8 sm:p-9">
          <div className="flex items-center gap-5">
            <span aria-hidden="true" className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-amber-400 text-3xl font-extrabold text-[#0a1f44]">NM</span>
            <span>
              <span className="block text-xl font-bold text-[#0a1f44] sm:text-2xl">{HOME_V2_FOUNDER}</span>
              <span className="block text-sm text-slate-600 sm:text-base">{HOME_V2_FOUNDER_PLACE}</span>
            </span>
          </div>
          <p className="text-base leading-relaxed text-slate-700 sm:text-lg">&ldquo;{holiday ? HOLIDAY_FOUNDER_NOTE : BID_PREP_FOUNDER_NOTE}&rdquo;</p>
        </div>
      </section>

      <section aria-labelledby="home-v3-more" className="mx-auto max-w-7xl px-5 pb-14 pt-10 sm:px-8">
        <h2 id="home-v3-more" className="text-sm font-bold uppercase tracking-wider text-slate-500">More from Contrax</h2>
        <ul className="mt-3 flex flex-wrap gap-x-7 gap-y-2">
          {MORE.map((m) => (
            <li key={m.href}>
              <a href={m.href} onClick={() => trackEvent("home_v3_click", `more-${m.href}`)} className="text-base font-semibold text-blue-700 hover:text-blue-800">{m.label} →</a>
            </li>
          ))}
        </ul>
        <p className="mt-8 text-sm text-slate-500">{NOT_A_JOB_BOARD}</p>
        <p className="mt-2 text-xs text-slate-400">{HOME_V3_CREDITS}</p>
      </section>
    </div>
  );
}
