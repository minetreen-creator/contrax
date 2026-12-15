import { HomeContractFinder } from "~/components/HomeContractFinder";
import { HomeComingSoon } from "~/components/HomeComingSoon";
import { HolidayLights, HolidaySaleBanner } from "~/components/HolidaySaleBanner";
import { HOLIDAY_FOUNDER_NOTE, holidaySaleOn } from "~/lib/holiday-sale";
import { AGENCY_POST_PATH } from "~/lib/agency-bid-post";
import { BID_PREP_FEDERAL_PRICE, BID_PREP_FOUNDER_NOTE, BID_PREP_PRICE } from "~/lib/bid-prep";
import { BID_DESK_NAME, BID_DESK_PATH, BID_DESK_PRICE } from "~/lib/bid-desk";
import { REGISTER_NAME, REGISTER_PATH, REGISTER_PRICE } from "~/lib/get-registered";
import { NOT_A_JOB_BOARD, bigNumber } from "~/lib/home-big-number";
import { SERVICES, SERVICES_PATH, servicePath } from "~/lib/services";
import { HOME_V2_BUTTON, HOME_V2_FOUNDER, HOME_V2_DESK_NOTE, HOME_V2_DESK_WHAT, HOME_V2_FOUNDER_PLACE, HOME_V2_REGISTER_FREE, HOME_V2_REGISTER_WHAT, HOME_V2_REST, HOME_V2_WHAT, HOME_V2_WHERE, HOME_V2_WHO, homeV2Featured } from "~/lib/home-v2";
import type { EverydaySampleBid } from "~/lib/sample-bids";
import { SUPPLIER_PRICE } from "~/lib/supplier-report";
import { STARTER_FIRST_MONTH_PRICE } from "~/lib/starter-offer";
import { trackEvent } from "~/lib/track";

const TILES: readonly { key: string; title: string; lines: readonly string[]; href: string }[] = [
  { key: "prep", title: "We prepare your bid for you", lines: [`${BID_PREP_PRICE} state and local`, `${BID_PREP_FEDERAL_PRICE} federal`], href: "/prep?source=home" },
  { key: "subs", title: "Subs Wanted board", lines: ["Primes looking for subs", "Free to read and post"], href: "/subs-wanted" },
  { key: "agencies", title: "For agencies", lines: ["Post your bids free", "Reach local contractors"], href: AGENCY_POST_PATH },
  { key: "suppliers", title: "For suppliers", lines: ["Weekly list of jobs opening in your state", `${SUPPLIER_PRICE} a month`], href: "/suppliers" },
];

/**
 * The simplified homepage body (owner 2026-12-10): light blue page, navy cards, amber for the one
 * button. The real trade-and-state search sits under the hero, and the button scrolls to it. Every number
 * and bid on it comes from the page's own data; nothing is invented.
 */
export function HomeV2({ sample, openTotal }: { sample: EverydaySampleBid[]; openTotal: number }) {
  const count = bigNumber(openTotal);
  const featured = homeV2Featured(sample);
  const holiday = holidaySaleOn();
  return (
    <div className="bg-gradient-to-b from-[#c4e0fc] to-[#e2f0ff] text-[#0f172a]">
      <HolidaySaleBanner where="home" />
      <section aria-labelledby="home-v2-title" className="mx-auto grid max-w-7xl gap-10 px-5 pb-12 pt-10 sm:px-8 lg:grid-cols-[1.15fr_1fr] lg:items-center lg:pt-14">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#3e5478] sm:text-sm">{HOME_V2_WHO}</p>
          <p className="mt-1 text-sm text-[#3e5478]">{HOME_V2_WHERE}</p>
          <h1 id="home-v2-title" className="mt-6 font-extrabold tracking-tight text-[#0f172a]">
            {count ? <span className="block text-7xl leading-none text-[#0a1f44] sm:text-8xl lg:text-9xl">{count}</span> : null}
            <span className="mt-3 block text-3xl leading-tight sm:text-5xl">
              {HOME_V2_REST[0]} <span className="lg:block">{HOME_V2_REST[1]}</span>
            </span>
          </h1>
          <p className="mt-4 max-w-xl text-base text-[#3e5478] sm:text-lg">{HOME_V2_WHAT}</p>
          <a
            href="#find-bids"
            onClick={() => trackEvent("home_v2_click", "button")}
            className="mt-7 inline-flex min-h-[56px] w-full items-center justify-center rounded-full bg-amber-400 px-8 py-4 text-center text-base font-extrabold uppercase tracking-wide text-slate-950 shadow-md transition hover:bg-amber-300 sm:w-auto sm:text-lg"
          >
            {HOME_V2_BUTTON}
          </a>
          <p className="mt-3 text-sm text-[#3e5478] sm:text-base">${STARTER_FIRST_MONTH_PRICE} a month unlocks every bid, notice and document.</p>
        </div>
        {featured ? (
          <a
            href={`/bid/${featured.id}?source=home_v2`}
            onClick={() => trackEvent("home_v2_click", "featured")}
            className="block overflow-hidden rounded-[28px] bg-gradient-to-br from-[#080e22] to-[#0c346e] pb-7 pt-8 text-white shadow-xl transition hover:shadow-2xl"
          >
            <p className="inline-block bg-amber-400 py-2.5 pl-7 pr-10 text-sm font-extrabold uppercase tracking-wide text-slate-950 [clip-path:polygon(0_0,calc(100%-22px)_0,100%_50%,calc(100%-22px)_100%,0_100%)] sm:text-base">
              Open right now{featured.trade ? ` · ${featured.trade}` : ""}
            </p>
            <p className="mt-7 px-7 text-3xl font-extrabold uppercase leading-tight sm:text-4xl">{featured.title}</p>
            {featured.place ? <p className="mt-2 px-7 text-lg font-medium text-amber-400">{featured.place}</p> : null}
            <div className="mx-7 mt-8 grid grid-cols-2 divide-x divide-white/30 rounded-2xl border border-[#78a0d7] bg-[#1e3a68]">
              <div className="px-5 py-4">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-200">Bids due</p>
                <p className="mt-1 text-4xl font-extrabold leading-none sm:text-5xl">{featured.due || "See notice"}</p>
              </div>
              <div className="px-5 py-4">
                <p className="text-3xl font-extrabold leading-none text-amber-400 sm:text-4xl">1 of {count ?? "many"}</p>
                <p className="mt-2 text-xs text-slate-200 sm:text-sm">government contracts open today</p>
              </div>
            </div>
          </a>
        ) : null}
      </section>

      {/* Owner 2026-12-14: "the coming soon card should be right underneath the hero about current bids". */}
      <HomeComingSoon />

      <HomeContractFinder sample={sample} openTotal={openTotal} heading="h2" underBand />

      {/* Owner 2026-12-13 ("put that $99 card on homepage"): the first step for a contractor who is not registered yet. */}
      <section aria-label={REGISTER_NAME} className="mx-auto max-w-7xl px-5 pt-12 sm:px-8">
        <a
          href={`${REGISTER_PATH}?source=home`}
          onClick={() => trackEvent("home_v2_click", "get-registered")}
          className="grid gap-5 rounded-3xl border-2 border-amber-400 bg-[#0a1f44] p-7 text-white no-underline transition hover:bg-[#12306a] sm:grid-cols-[1fr_auto] sm:items-center sm:gap-8 sm:p-9"
        >
          <span>
            <span className="block text-xs font-bold uppercase tracking-wider text-amber-400">Not registered to bid yet?</span>
            <span className="mt-1 block text-2xl font-extrabold sm:text-3xl">{REGISTER_NAME}</span>
            <span className="mt-2 block text-base text-slate-200 sm:text-lg">{HOME_V2_REGISTER_WHAT}</span>
            <span className="mt-2 block text-sm text-slate-400">{HOME_V2_REGISTER_FREE}</span>
          </span>
          <span className="inline-block rounded-xl bg-amber-400 px-6 py-3 text-center text-lg font-bold text-[#0a1f44]">{REGISTER_PRICE} one time →</span>
        </a>
      </section>

      {/* Owner 2026-12-13 ("and make a card on the homepage"): the done-for-you service. */}
      <section aria-label={BID_DESK_NAME} className="mx-auto max-w-7xl px-5 pt-6 sm:px-8">
        <a
          href={`${BID_DESK_PATH}?source=home`}
          onClick={() => trackEvent("home_v2_click", "bid-desk")}
          className="grid gap-5 rounded-3xl border-2 border-amber-400 bg-[#0a1f44] p-7 text-white no-underline transition hover:bg-[#12306a] sm:grid-cols-[1fr_auto] sm:items-center sm:gap-8 sm:p-9"
        >
          <span>
            <span className="block text-xs font-bold uppercase tracking-wider text-amber-400">Want the work without the searching?</span>
            <span className="mt-1 block text-2xl font-extrabold sm:text-3xl">{BID_DESK_NAME}</span>
            <span className="mt-2 block text-base text-slate-200 sm:text-lg">{HOME_V2_DESK_WHAT}</span>
            <span className="mt-2 block text-sm text-slate-400">{HOME_V2_DESK_NOTE}</span>
          </span>
          <span className="inline-block rounded-xl bg-amber-400 px-6 py-3 text-center text-lg font-bold text-[#0a1f44]">{BID_DESK_PRICE} a month →</span>
        </a>
      </section>

      {/* Owner 2026-12-15 ("yes"): the done-for-you services, each with its price, on the homepage. */}
      <section aria-label="Done-for-you services" className="mx-auto max-w-7xl px-5 pt-12 sm:px-8">
        <div className="rounded-3xl border-2 border-amber-400 bg-white p-7 sm:p-9">
          <p className="text-xs font-bold uppercase tracking-wider text-amber-600">Done for you</p>
          <h2 className="mt-1 text-2xl font-extrabold text-[#0a1f44] sm:text-3xl">We do the paperwork around the bid</h2>
          <p className="mt-2 text-base text-slate-700 sm:text-lg">Renewals, certifications and the one-pager buyers ask for. One payment each. Nothing renews.</p>
          <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {SERVICES.map((s) => (
              <li key={s.slug}>
                <a
                  href={`${servicePath(s)}?source=home`}
                  onClick={() => trackEvent("home_v2_click", `service-${s.slug}`)}
                  className="flex h-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 no-underline hover:border-amber-400"
                >
                  <span className="text-base font-semibold text-[#0a1f44]">{s.name}</span>
                  <span className="shrink-0 rounded-lg bg-amber-400 px-3 py-1 text-sm font-bold text-[#0a1f44]">{s.price}</span>
                </a>
              </li>
            ))}
          </ul>
          <a href={`${SERVICES_PATH}?source=home`} onClick={() => trackEvent("home_v2_click", "services")} className="mt-5 inline-block text-base font-bold text-blue-700 hover:text-blue-800">
            See what each one includes →
          </a>
        </div>
      </section>

      <section aria-label="From the founder" className="mx-auto max-w-7xl px-5 pt-12 sm:px-8">
        {/* Owner 2026-12-14: his holiday message takes the founder card through the sale's end date. */}
        {holiday ? <div className="overflow-hidden rounded-t-3xl bg-[#0a1f44] pt-2"><HolidayLights /></div> : null}
        <div className={`grid gap-5 bg-[#0a1f44] p-7 text-white sm:grid-cols-[auto_1fr] sm:items-center sm:gap-8 sm:p-9 ${holiday ? "rounded-b-3xl" : "rounded-3xl"}`}>
          <div className="flex items-center gap-5">
            <span aria-hidden="true" className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-amber-400 text-3xl font-extrabold text-[#0a1f44]">NM</span>
            <span>
              <span className="block text-xl font-bold sm:text-2xl">{HOME_V2_FOUNDER}</span>
              <span className="block text-sm text-slate-300 sm:text-base">{HOME_V2_FOUNDER_PLACE}</span>
            </span>
          </div>
          <p className="text-base leading-relaxed text-slate-100 sm:text-lg">&ldquo;{holiday ? HOLIDAY_FOUNDER_NOTE : BID_PREP_FOUNDER_NOTE}&rdquo;</p>
        </div>
      </section>

      <section aria-labelledby="home-v2-more" className="mx-auto max-w-7xl px-5 pb-14 pt-10 sm:px-8">
        <h2 id="home-v2-more" className="text-sm font-bold uppercase tracking-wider text-[#3e5478]">More from Contrax</h2>
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {TILES.map((t) => (
            <li key={t.key}>
              <a
                href={t.href}
                onClick={() => trackEvent("home_v2_click", t.key)}
                className="block h-full rounded-2xl bg-[#0a1f44] p-6 text-white transition hover:bg-[#12306a]"
              >
                <span aria-hidden="true" className="block h-1.5 w-12 rounded bg-amber-400" />
                <span className="mt-4 block text-lg font-bold">{t.title}</span>
                {t.lines.map((l) => (
                  <span key={l} className="mt-1 block text-sm text-slate-300">{l}</span>
                ))}
              </a>
            </li>
          ))}
        </ul>
        <p className="mt-8 text-sm text-[#3e5478]">{NOT_A_JOB_BOARD}</p>
      </section>
    </div>
  );
}
