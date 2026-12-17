import { useEffect, useRef, useState } from "react";
import { Fan, Flame, HardHat, House, SprayCan, Trees, Wrench, Zap, type LucideIcon } from "lucide-react";
import { HomeContractFinder } from "~/components/HomeContractFinder";
import { HomeComingSoon } from "~/components/HomeComingSoon";
import { HOLIDAY_FOUNDER_NOTE, HOLIDAY_SHORT, holidaySaleOn } from "~/lib/holiday-sale";
import { AGENCY_POST_PATH } from "~/lib/agency-bid-post";
import { BID_PREP_FOUNDER_NOTE } from "~/lib/bid-prep";
import { BID_DESK_NAME, BID_DESK_PATH } from "~/lib/bid-desk";
import { REGISTER_NAME, REGISTER_PATH } from "~/lib/get-registered";
import { NOT_A_JOB_BOARD, bigNumber } from "~/lib/home-big-number";
import { SERVICES, SERVICES_PATH } from "~/lib/services";
import { PRIVATE_LIST_PATH, PRIVATE_LIST_PRICE } from "~/lib/private-list";
import { PRIVATE_SAMPLE_COUNT } from "~/lib/private-list-sample";
import { HOME_V2_FOUNDER, HOME_V2_FOUNDER_PLACE, homeV2Featured } from "~/lib/home-v2";
import {
  HOME_V3_BUTTON, HOME_V3_CREDITS, HOME_V3_HEAD, HOME_V3_HEAD_2, HOME_V3_HEAD_NO_COUNT, HOME_V3_KICKER, HOME_V3_PHOTOS, HOME_V3_PICK,
  HOME_V3_PICK_SUB, HOME_V3_STEPS, HOME_V3_SUB, HOME_V3_TRADES, HOME_V3_VIDEO, HOME_V3_WORK_VIDEO, homeV3TradeHref, homeV3VideoSrc, type HomeV3Trade,
} from "~/lib/home-v3";
import type { EverydaySampleBid } from "~/lib/sample-bids";
import { STARTER_FIRST_MONTH_PRICE } from "~/lib/starter-offer";
import { trackEvent } from "~/lib/track";

/** One line icon per trade, from the icon set the rest of the site uses. */
const TRADE_ICON: Record<HomeV3Trade, LucideIcon> = {
  Construction: HardHat,
  Electrical: Zap,
  HVAC: Fan,
  Plumbing: Wrench,
  Roofing: House,
  Janitorial: SprayCan,
  Landscaping: Trees,
  Welding: Flame,
};

const MORE: readonly { label: string; href: string }[] = [
  { label: BID_DESK_NAME, href: BID_DESK_PATH },
  { label: REGISTER_NAME, href: REGISTER_PATH },
  { label: "For agencies: post bids free", href: AGENCY_POST_PATH },
  { label: "For suppliers", href: "/suppliers" },
  { label: "Plans and prices", href: "/pricing" },
];

/**
 * Homepage v3 (src/lib/home-v3.ts): footage behind one headline and one button, a
 * trade picker, two photograph bands, and the offers cut down to one link each. Every number on it
 * comes from the page's own data.
 */
export function HomeV3({ sample, openTotal }: { sample: EverydaySampleBid[]; openTotal: number }) {
  const count = bigNumber(openTotal);
  const holiday = holidaySaleOn();
  const featured = homeV2Featured(sample);
  // The clip is chosen after load, by screen width, so a phone never downloads the large one.
  const [videoSrc, setVideoSrc] = useState("");
  const [workSrc, setWorkSrc] = useState("");
  const workRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    setVideoSrc(homeV3VideoSrc(window.innerWidth));
    // The second clip sits far down the page: it is fetched only when the visitor scrolls near it,
    // so the first screen does not pay for it (2026-12-16; about 0.7 MB on a phone).
    const el = workRef.current;
    const load = () => setWorkSrc(homeV3VideoSrc(window.innerWidth, HOME_V3_WORK_VIDEO));
    if (!el || typeof IntersectionObserver === "undefined") return load();
    const seen = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        load();
        seen.disconnect();
      }
    }, { rootMargin: "400px 0px" });
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  const cheapest = SERVICES.reduce((low, s) => (s.cents < low.cents ? s : low), SERVICES[0]);
  return (
    <div className="bg-white text-[#0f172a]">
      {holiday ? (
        <a
          href="/pricing?source=home_v3_sale"
          onClick={() => trackEvent("home_v3_click", "sale-strip")}
          className="block bg-amber-400 px-4 py-2 text-center text-sm font-bold text-[#0a1f44] no-underline hover:bg-amber-300"
        >
          {HOLIDAY_SHORT} <span className="underline">See the offer</span>
        </a>
      ) : null}

      <section aria-labelledby="home-v3-title" className="relative isolate overflow-hidden bg-[#0a1f44]">
        <video
          // Phones show the whole frame as a band above the headline (owner 2026-12-15: "do it");
          // wider screens put it behind the headline.
          className="block aspect-video w-full object-cover sm:absolute sm:inset-0 sm:-z-20 sm:aspect-auto sm:h-full"
          src={videoSrc || undefined}
          poster={HOME_V3_VIDEO.poster}
          autoPlay
          muted
          loop
          playsInline
          preload="none"
          aria-hidden="true"
        />
        <div aria-hidden="true" className="absolute inset-0 -z-10 hidden bg-gradient-to-r from-[#061230]/90 via-[#0a1f44]/55 to-[#0a1f44]/10 sm:block" />
        <div className="mx-auto grid max-w-7xl gap-10 px-5 pb-10 pt-8 sm:px-8 sm:pb-12 sm:pt-12 lg:grid-cols-[1.25fr_1fr] lg:items-center [@media(min-width:1024px)_and_(max-height:860px)]:pb-6 [@media(min-width:1024px)_and_(max-height:860px)]:pt-6">
          <div>
            <p className="inline-block rounded-full bg-amber-400 px-4 py-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0a1f44] sm:text-sm">{HOME_V3_KICKER}</p>
            <h1 id="home-v3-title" className="mt-6 font-extrabold tracking-tight text-white [@media(min-width:1024px)_and_(max-height:860px)]:mt-4">
              {count ? <span className="block text-7xl leading-none text-amber-400 sm:text-8xl lg:text-9xl [@media(min-width:1024px)_and_(max-height:860px)]:text-8xl">{count}</span> : null}
              <span className="mt-3 block text-3xl leading-tight sm:text-5xl">{count ? HOME_V3_HEAD : HOME_V3_HEAD_NO_COUNT}</span>
              <span className="mt-3 block text-xl font-bold leading-snug text-slate-200 sm:text-2xl">{HOME_V3_HEAD_2}</span>
            </h1>
            <p className="mt-5 max-w-2xl text-base text-slate-100 sm:text-lg">{HOME_V3_SUB}</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center [@media(min-width:1024px)_and_(max-height:860px)]:mt-6">
              <a
                href="#home-v3-trades"
                onClick={() => trackEvent("home_v3_click", "button")}
                className="inline-flex min-h-[56px] shrink-0 items-center justify-center whitespace-nowrap rounded-full bg-amber-400 px-7 py-4 text-base font-extrabold uppercase tracking-wide text-slate-950 shadow-lg hover:bg-amber-300 sm:px-9"
              >
                {HOME_V3_BUTTON} →
              </a>
              <p className="text-sm text-slate-200 sm:text-base">${STARTER_FIRST_MONTH_PRICE} a month unlocks every bid, notice and document.</p>
            </div>
          </div>
          {featured ? (
            <a
              href={`/bid/${featured.id}?source=home_v3`}
              onClick={() => trackEvent("home_v3_click", "featured")}
              className="block rounded-3xl border border-white/40 bg-[#061230]/85 p-6 text-white no-underline shadow-2xl ring-1 ring-black/30 backdrop-blur-md transition hover:border-amber-400 sm:p-8"
            >
              <p className="text-xs font-extrabold uppercase tracking-wider text-amber-400 sm:text-sm">Open right now{featured.trade ? ` · ${featured.trade}` : ""}</p>
              <p className="mt-4 text-2xl font-extrabold uppercase leading-tight sm:text-3xl">{featured.title}</p>
              {featured.place ? <p className="mt-2 text-base font-medium text-slate-200 sm:text-lg">{featured.place}</p> : null}
              <div className="mt-6 flex items-end justify-between gap-4 border-t border-white/20 pt-5">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-300">Bids due</p>
                  <p className="mt-1 text-3xl font-extrabold leading-none sm:text-4xl">{featured.due || "See notice"}</p>
                </div>
                <span className="text-sm font-bold text-amber-400 sm:text-base">See this bid →</span>
              </div>
            </a>
          ) : null}
        </div>
        <dl className="relative mx-auto grid max-w-7xl grid-cols-3 divide-x divide-white/20 border-t border-white/20 px-5 text-white sm:px-8">
          {[
            { big: "1,400", small: "public sources read every weekday" },
            { big: "50", small: "states covered" },
            { big: "6 AM", small: "new bids in your inbox" },
          ].map((s) => (
            <div key={s.small} className="px-3 py-4 first:pl-0 sm:px-8 sm:py-5 [@media(min-width:1024px)_and_(max-height:860px)]:py-3">
              <dt className="text-2xl font-extrabold leading-none sm:text-5xl [@media(min-width:1024px)_and_(max-height:860px)]:text-4xl">{s.big}</dt>
              <dd className="mt-2 text-xs text-slate-200 sm:text-base">{s.small}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section id="home-v3-trades" aria-labelledby="home-v3-pick" className="mx-auto max-w-7xl scroll-mt-6 px-5 py-14 sm:px-8 sm:py-20">
        <h2 id="home-v3-pick" className="text-3xl font-extrabold tracking-tight text-[#0a1f44] sm:text-5xl">{HOME_V3_PICK}</h2>
        <p className="mt-3 text-lg text-slate-600">{HOME_V3_PICK_SUB}</p>
        <ul className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          {HOME_V3_TRADES.map((t) => {
            const Icon = TRADE_ICON[t];
            return (
            <li key={t}>
              <a
                href={homeV3TradeHref(t)}
                onClick={() => trackEvent("home_v3_click", `trade-${t.toLowerCase()}`)}
                className="group flex min-h-[84px] items-center gap-3 rounded-2xl border-2 border-slate-200 bg-white px-4 py-4 text-base font-bold text-[#0a1f44] no-underline shadow-sm transition hover:border-amber-400 hover:shadow-md sm:gap-4 sm:px-5 sm:text-lg"
              >
                <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#0a1f44] text-amber-400 transition group-hover:bg-amber-400 group-hover:text-[#0a1f44]">
                  <Icon className="h-6 w-6" strokeWidth={2.2} />
                </span>
                <span className="min-w-0 flex-1">{t}</span>
                <span aria-hidden="true" className="hidden text-amber-500 sm:inline">→</span>
              </a>
            </li>
            );
          })}
        </ul>
        <a href="#find-bids" onClick={() => trackEvent("home_v3_click", "other-trade")} className="mt-5 inline-block text-base font-bold text-blue-700 hover:text-blue-800">
          Something else? Search every trade and state ↓
        </a>
      </section>

      <section aria-labelledby="home-v3-how" className="bg-[#f3f6fb]">
        <div className="mx-auto grid max-w-7xl gap-8 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-2 lg:items-center lg:gap-14">
          <video
            ref={workRef}
            className="aspect-[4/3] w-full rounded-3xl bg-[#0a1f44] object-cover shadow-xl"
            src={workSrc || undefined}
            poster={HOME_V3_WORK_VIDEO.poster}
            autoPlay
            muted
            loop
            playsInline
            preload="none"
            aria-label={HOME_V3_WORK_VIDEO.label}
          />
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

      {/* Private Projects List (owner 2026-12-17: "lets put this on the homepage"). The count is the list's own. */}
      <section aria-labelledby="home-v3-private" className="mx-auto max-w-7xl px-5 pt-14 sm:px-8 sm:pt-20">
        <div className="rounded-3xl border-2 border-amber-400 bg-white p-8 sm:p-12">
          <p className="text-xs font-bold uppercase tracking-wider text-amber-600">New · Private work in Virginia</p>
          <h2 id="home-v3-private" className="mt-2 text-3xl font-extrabold tracking-tight text-[#0a1f44] sm:text-4xl">
            {PRIVATE_SAMPLE_COUNT} private building projects, before the contractors are picked
          </h2>
          <p className="mt-4 max-w-3xl text-lg text-slate-700">
            Not government and not out for bid. Rezonings, site plans and tenant build-outs across Virginia, with who is behind each one
            and who to call. A new list every Monday, {PRIVATE_LIST_PRICE}.
          </p>
          <a
            href={`${PRIVATE_LIST_PATH}?source=home_v3`}
            onClick={() => trackEvent("home_v3_click", "private_projects")}
            className="mt-7 inline-flex min-h-[52px] items-center justify-center rounded-full bg-amber-400 px-8 py-3 text-base font-extrabold uppercase tracking-wide text-slate-950 hover:bg-amber-300"
          >
            See this week's projects →
          </a>
        </div>
      </section>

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
