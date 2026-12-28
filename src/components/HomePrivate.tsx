import { HomeInsurance } from "~/components/HomeInsurance";
import { HomeMap } from "~/components/HomeMap";
import { useEffect, useRef, useState } from "react";
import { HOME_V2_FOUNDER, HOME_V2_FOUNDER_PLACE } from "~/lib/home-v2";
import { HOME_V3_PHOTOS, HOME_V3_VIDEO, HOME_V3_WORK_VIDEO, homeV3VideoSrc } from "~/lib/home-v3";
import {
  HOME_PRIVATE_BUTTON, HOME_PRIVATE_CREDITS, HOME_PRIVATE_HEAD, HOME_PRIVATE_KICKER, HOME_PRIVATE_STEPS, HOME_PRIVATE_SUB, HOME_VIDEO_BUTTON, HOME_PATHS, HOME_PATHS_HEAD, HOME_WHY, HOME_WHY_HEAD, HOME_WHY_MEASURED, HOME_PASS_BRIDGE, SUPPLIER_LINK_BUTTON, SUPPLIER_LINK_LINE } from "~/lib/home-private";
import { PRIVATE_LIST_PATH, PRIVATE_PLAN_FROM, PRICING_MARKETS_SUMMARY } from "~/lib/private-list";
import { SeaboardLine } from "~/components/SeaboardLine";
import {
  PRIVATE_COUNTS_AS_OF, PRIVATE_EARLY_COUNT, PRIVATE_NAMED_COUNT, PRIVATE_SAMPLE, PRIVATE_STARTING_COUNT, PRIVATE_TOTAL_COUNT, privateNumber, privateSampleSpread,
} from "~/lib/private-list-sample";
import { HOME_NAMED_LABEL, shownCounts, type LiveCounts, type SampleCard } from "~/lib/private-samples";
import { MarketPreview, useMarketPreview } from "~/components/MarketPreview";
import { TradeFinder, useTradeFinderOn } from "~/components/TradeFinder";
import { JobSample } from "~/components/JobSample";
import { sampleStage } from "~/lib/private-samples";
import { PassQuick } from "~/components/PassQuick";
import { CITY_HALL_LINE, CONTRACTOR_COMMENT } from "~/lib/market-pages";
import { freshnessLine } from "~/lib/market-preview";
import { trackEvent } from "~/lib/track";

const listHref = (source: string) => `${PRIVATE_LIST_PATH}?source=${source}`;
const BUTTON =
  "inline-flex min-h-[56px] shrink-0 items-center justify-center whitespace-nowrap rounded-full bg-amber-400 px-7 py-4 text-base font-extrabold uppercase tracking-wide text-slate-950 shadow-lg hover:bg-amber-300 sm:px-9";

/**
 * The homepage once Contrax stopped doing government bids (src/lib/home-private.ts). Same footage
 * behind the headline, same clip beside "How it works", same street photograph; every word and
 * number is about the Private Projects List. Projects are described, never named (no freebies).
 */
export function HomePrivate({ live = [], counts = null }: { live?: SampleCard[]; counts?: LiveCounts | null }) {
  const shown = shownCounts(counts, { total: PRIVATE_TOTAL_COUNT, early: PRIVATE_EARLY_COUNT, starting: PRIVATE_STARTING_COUNT, named: PRIVATE_NAMED_COUNT });
  // The clip is chosen after load, by screen width, so a phone never downloads the large one.
  const [videoSrc, setVideoSrc] = useState("");
  const [workSrc, setWorkSrc] = useState("");
  const workRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    setVideoSrc(homeV3VideoSrc(window.innerWidth));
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
  const featured = PRIVATE_SAMPLE[0];
  // One from each region in turn, so a visitor outside Richmond sees their own area too.
  // Real stored projects from the other markets first, then Virginia to fill the six (owner 2026-12-20: "not all should be in VA").
  // Owner 2026-12-26 (a review he passed along: two of six cards were Virginia): five live cards from five regions, one from Virginia.
  const more: SampleCard[] = [...live.slice(0, 5), ...privateSampleSpread(6, 1)].slice(0, 6);
  const preview = useMarketPreview();
  const finderOn = useTradeFinderOn();
  const fresh = freshnessLine(preview);
  return (
    <div className="bg-white text-[#0f172a]">
      <section aria-labelledby="home-private-title" className="relative isolate overflow-hidden bg-[#0a1f44]">
        <video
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
        <div className="mx-auto grid max-w-7xl gap-10 px-5 pb-10 pt-8 sm:px-8 sm:pb-12 sm:pt-12 lg:grid-cols-[1.25fr_1fr] lg:items-center">
          <div>
            {/* Owner 2026-12-20 ("agreed"): on narrow phones the header shows only the logo mark, so the slogan leads the page there. */}
            <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.25em] text-white/80 min-[420px]:hidden">Contrax · First to the job</p>
            <p className="inline-block rounded-full bg-amber-400 px-4 py-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0a1f44] sm:text-sm">{HOME_PRIVATE_KICKER}</p>
            <h1 id="home-private-title" className="mt-6 font-extrabold tracking-tight text-white">
              <span className="block text-7xl leading-none text-amber-400 sm:text-8xl lg:text-9xl">{privateNumber(shown.total)}</span>
              <span className="mt-3 block text-3xl leading-tight sm:text-5xl">{HOME_PRIVATE_HEAD}</span>
            </h1>
            {/* Owner 2026-12-21 (a review he passed along): the early-stage hook sits in the hero, beside the count of plans filed before a builder is picked. */}
            <p className="mt-4 text-xl font-extrabold text-white sm:text-2xl">Hear about the job while it is still on paper.</p>
            <p className="mt-3 max-w-2xl text-lg font-bold text-amber-300 sm:text-xl">{CITY_HALL_LINE}</p>
            <p className="mt-3 max-w-2xl text-base text-slate-100 sm:text-lg">{HOME_PRIVATE_SUB}</p>
            {/* Owner 2026-12-23 ("can we make this look cleaner too?"): the six-line market list and a second headline that said the same thing as the line under it crowded the hero. The list is one line that opens on a tap. */}
            <details className="mt-3 max-w-2xl text-sm text-amber-300 sm:text-base">
              <summary className="cursor-pointer font-extrabold">{PRICING_MARKETS_SUMMARY}</summary>
              <p className="mt-2"><SeaboardLine /></p>
            </details>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <a href={listHref("home_private_hero")} onClick={() => trackEvent("home_private_click", "button")} className={BUTTON}>
                {HOME_PRIVATE_BUTTON} →
              </a>
              <p className="text-sm text-slate-200 sm:text-base">Read every day from public permit and planning records.</p>
            </div>
            <div className="mt-6 max-w-2xl"><PassQuick where="home_hero" dark /></div>
            <p className="mt-4 max-w-2xl text-sm text-slate-200 sm:text-base">
              {SUPPLIER_LINK_LINE}.{" "}
              <a href="/for-suppliers" onClick={() => trackEvent("home_private_click", "suppliers")} className="font-extrabold text-amber-400 underline">{SUPPLIER_LINK_BUTTON}</a>
            </p>
          </div>
          {featured ? (
            <a
              href={listHref("home_private_featured")}
              onClick={() => trackEvent("home_private_click", "featured")}
              className="block rounded-3xl border border-white/40 bg-[#061230]/85 p-6 text-white no-underline shadow-2xl ring-1 ring-black/30 backdrop-blur-md transition hover:border-amber-400 sm:p-8"
            >
              <p className="text-xs font-extrabold uppercase tracking-wider text-amber-400 sm:text-sm">Featured early-stage project · {featured.region}</p>
              <p className="mt-4 text-2xl font-extrabold leading-tight sm:text-3xl">{featured.what}</p>
              <p className="mt-2 text-base font-medium text-slate-200 sm:text-lg">{featured.where}</p>
              <div className="mt-6 flex items-end justify-between gap-4 border-t border-white/20 pt-5">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-300">Where it stands</p>
                  <p className="mt-1 text-base font-bold leading-snug sm:text-lg">{featured.stage}</p>
                </div>
                <span className="shrink-0 text-sm font-bold text-amber-400 sm:text-base">See the list →</span>
              </div>
            </a>
          ) : null}
        </div>
        <dl className="relative mx-auto grid max-w-7xl grid-cols-3 divide-x divide-white/20 border-t border-white/20 px-5 text-white sm:px-8">
          {[
            { big: privateNumber(shown.early), small: "plans filed before a builder is picked" },
            { big: privateNumber(shown.starting), small: "sites starting or permits filed" },
            { big: privateNumber(shown.named), small: shown.live ? HOME_NAMED_LABEL : "name who is running the job" },
          ].map((s) => (
            <div key={s.small} className="px-3 py-4 first:pl-0 sm:px-8 sm:py-5">
              <dt className="text-2xl font-extrabold leading-none sm:text-5xl">{s.big}</dt>
              <dd className="mt-2 text-xs text-slate-200 sm:text-base">{s.small}</dd>
            </div>
          ))}
        </dl>
        {fresh ? (
          <p className="mx-auto max-w-7xl px-5 pb-5 text-base font-extrabold text-amber-300 sm:px-8 sm:text-xl">🟢 {fresh}</p>
        ) : null}
      </section>

      {/* Owner 2026-12-22 ("You could put it on the homepage for more visibility"): the contractor's comment, once, right under the hero. */}
      <figure className="mx-auto max-w-7xl px-5 pt-8 sm:px-8 sm:pt-10">
        <div className="border-l-4 border-amber-400 pl-5">
          <blockquote className="text-2xl font-extrabold tracking-tight text-[#0a1f44] sm:text-4xl">“{CONTRACTOR_COMMENT.text}”</blockquote>
          <figcaption className="mt-2 text-sm text-slate-600">{CONTRACTOR_COMMENT.by}</figcaption>
        </div>
      </figure>

      {/* Owner 2026-12-28 ("yes"): the trade finder takes the market picker's place once he has approved it; until then only /?preview=finder shows it. */}
      {finderOn ? (
        <div className="mx-auto max-w-7xl px-5 pt-10 sm:px-8 sm:pt-14">
          <TradeFinder where="home" />
        </div>
      ) : preview ? (
        <div className="mx-auto max-w-7xl px-5 pt-10 sm:px-8 sm:pt-14">
          <MarketPreview data={preview} />
        </div>
      ) : null}

      {/* Owner 2026-12-28 ("get rid of the ad and replace it with the jobs map"; "not the insurance ad, the commercial video"): the
          project map has the commercial's place under the hero. The commercial is off the homepage; the insurance row stays where it was. */}
      <HomeMap button={<a href="/pricing#pass" onClick={() => trackEvent("home_private_click", "map_button")} className={BUTTON}>{HOME_VIDEO_BUTTON}</a>} />

      <section aria-labelledby="home-private-paths" className="mx-auto max-w-7xl px-5 pt-14 sm:px-8 sm:pt-20">
        <h2 id="home-private-paths" className="text-3xl font-extrabold tracking-tight text-[#0a1f44] sm:text-4xl">{HOME_PATHS_HEAD}</h2>
        <div className="mt-6 grid gap-5 md:grid-cols-3">
          {HOME_PATHS.map((p) => (
            <div key={p.key} className="flex flex-col rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <h3 className="text-xl font-extrabold text-[#0a1f44]">{p.title}</h3>
              <p className="mt-2 flex-1 text-base text-[#3e5478]">{p.text}</p>
              <a href={p.href} onClick={() => trackEvent("home_private_click", `path_${p.key}`)} className="mt-4 font-extrabold text-blue-700 underline">{p.link} →</a>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="home-private-sample" className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-20">
        <h2 id="home-private-sample" className="text-3xl font-extrabold tracking-tight text-[#0a1f44] sm:text-5xl">A look at this week&rsquo;s list</h2>
        <p className="mt-3 text-lg text-slate-600">Six of the {privateNumber(shown.total)}. Subscribers get every project, with where it is and who is behind it.</p>
        <ul className="mt-8 grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
          {more.map((p) => (
            <li key={`${p.what}-${p.where}`} className="rounded-2xl border-2 border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-extrabold uppercase tracking-wide text-amber-600">{p.region}</p>
                <span className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold ring-1 ${sampleStage(p.stage, p.plan).early ? "bg-violet-50 text-violet-800 ring-violet-200" : "bg-sky-50 text-sky-800 ring-sky-200"}`}>{sampleStage(p.stage, p.plan).label}</span>
              </div>
              <p className="mt-2 text-lg font-bold leading-snug text-[#0a1f44]">{p.what}</p>
              <p className="mt-1 text-sm font-medium text-slate-600">{p.where}</p>
              <p className="mt-3 border-t border-slate-200 pt-3 text-sm text-slate-700">{p.stage}</p>
              {p.named ? (
                <p className="mt-3 inline-block rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800 ring-1 ring-emerald-200">✓ {p.named}</p>
              ) : null}
            </li>
          ))}
        </ul>
        <a href={listHref("home_private_sample")} onClick={() => trackEvent("home_private_click", "sample")} className="mt-6 inline-block text-base font-bold text-blue-700 hover:text-blue-800">
          See more of the list →
        </a>
        {/* Owner 2026-12-26 (a review he passed along): the three-job sample sits here, below the look at the list, so the $19 box stands alone at the top and the sample catches the visitor who scrolled past it. */}
        <div className="mt-8 max-w-3xl"><JobSample where="home_sample" /></div>
      </section>

      <section aria-labelledby="home-private-how" className="bg-[#f3f6fb]">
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
            <h2 id="home-private-how" className="text-3xl font-extrabold tracking-tight text-[#0a1f44] sm:text-4xl">How it works</h2>
            <ol className="mt-7 space-y-6">
              {HOME_PRIVATE_STEPS.map((s) => (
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

      <section aria-labelledby="home-private-why" className="mx-auto max-w-7xl px-5 pt-14 sm:px-8 sm:pt-20">
        <h2 id="home-private-why" className="text-3xl font-extrabold tracking-tight text-[#0a1f44] sm:text-4xl">{HOME_WHY_HEAD}</h2>
        <div className="mt-6 grid gap-5 md:grid-cols-3">
          {HOME_WHY.map((w) => (
            <div key={w.title} className="rounded-3xl border border-slate-200 bg-[#f3f6fb] p-6">
              <h3 className="text-xl font-extrabold text-[#0a1f44]">{w.title}</h3>
              <p className="mt-2 text-base text-[#3e5478]">{w.text}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-[#3e5478]">{HOME_WHY_MEASURED}.</p>
      </section>

      <section aria-labelledby="home-private-offer" className="mx-auto max-w-7xl px-5 pt-14 sm:px-8 sm:pt-20">
        <div className="grid overflow-hidden rounded-3xl bg-[#0a1f44] text-white lg:grid-cols-2">
          <div className="p-8 sm:p-12">
            <p className="text-xs font-bold uppercase tracking-wider text-amber-400">The Private Projects List</p>
            <h2 id="home-private-offer" className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">Hear about the job while it is still on paper</h2>
            <p className="mt-4 text-lg text-slate-200">
              Each project comes with what it is, where it is, where it stands and the next date that matters. {shown.live ? "Counts are read from the list today." : `Counts are as of ${PRIVATE_COUNTS_AS_OF}.`}{" "}
              These come from public records and published reports, and plans can change.
            </p>
            <a href={listHref("home_private_offer")} onClick={() => trackEvent("home_private_click", "offer")} className={`mt-7 ${BUTTON}`}>
              {HOME_PRIVATE_BUTTON} →
            </a>
            <p className="mt-4 text-sm text-slate-300">
              {PRIVATE_PLAN_FROM}.{" "}
              <a href="/pricing?source=home_private" onClick={() => trackEvent("home_private_click", "plans")} className="font-bold text-white underline">See the three plans</a>
            </p>
            <p className="mt-2 text-sm text-slate-300">
              {HOME_PASS_BRIDGE}{" "}
              <a href="/pricing#pass" onClick={() => trackEvent("home_private_click", "pass_bridge")} className="font-bold text-amber-300 underline">Get the pass</a>
            </p>
          </div>
          {/* Decorative: with a description, page readers placed its words right above the founder's name like a heading (review, 2026-12-26). */}
          <img src={HOME_V3_PHOTOS.street.src} alt="" loading="lazy" className="h-64 w-full object-cover lg:h-full" />
        </div>
      </section>

      <section aria-label="From the founder" className="mx-auto max-w-7xl px-5 pb-14 pt-12 sm:px-8">
        <div className="flex items-center gap-5 rounded-3xl border-2 border-slate-200 bg-white p-7 sm:p-9">
          <span aria-hidden="true" className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-amber-400 text-3xl font-extrabold text-[#0a1f44]">NM</span>
          <span>
            <span className="block text-xl font-bold text-[#0a1f44] sm:text-2xl">{HOME_V2_FOUNDER}</span>
            <span className="block text-sm text-slate-600 sm:text-base">{HOME_V2_FOUNDER_PLACE}</span>
          </span>
        </div>
        <p className="mt-8 text-xs text-slate-400">{HOME_PRIVATE_CREDITS}</p>
      </section>
      {/* Owner 2026-12-20: the insurance partner link sits beside the private projects too. */}
      <HomeInsurance privateWork />
    </div>
  );
}
