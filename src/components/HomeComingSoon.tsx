import { useEffect, useState } from "react";
import { getPlannedTotals } from "~/lib/planned-bids-read";
import { COMING_SOON_BUTTON, COMING_SOON_FRESH, COMING_SOON_HONEST, COMING_SOON_PATH, COMING_SOON_REST, COMING_SOON_TAG, COMING_SOON_WHAT } from "~/lib/planned-bids";
import { trackEvent } from "~/lib/track";

/**
 * The "Coming soon" card on the homepage, right under the hero (owner 2026-12-14). It shows how
 * many government contracts agencies have announced but not yet opened for bids, and opens
 * /coming-soon. The number is the page's own count, loaded after the page renders because the
 * homepage is shared-cached; with no count the card is not shown at all. Planned bids are never
 * part of the open-bid number in the hero.
 */
export function HomeComingSoon() {
  const [total, setTotal] = useState(0);
  useEffect(() => {
    let alive = true;
    getPlannedTotals()
      .then((t) => alive && setTotal(t.total))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    if (total > 0) trackEvent("coming_soon_shown", "home");
  }, [total]);
  if (total <= 0) return null;
  return (
    <section aria-labelledby="home-coming-soon" className="mx-auto max-w-7xl px-5 pb-10 sm:px-8">
      <a
        href={COMING_SOON_PATH}
        onClick={() => trackEvent("coming_soon_click", "home")}
        className="block rounded-[28px] border-2 border-amber-400 bg-white p-6 shadow-md transition hover:shadow-lg sm:p-8 lg:flex lg:items-center lg:justify-between lg:gap-10"
      >
        <div>
          <p className="flex flex-wrap items-center gap-3">
            <span className="inline-block rounded-full bg-amber-400 px-4 py-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-950 sm:text-sm">{COMING_SOON_TAG}</span>
            <span className="text-xs font-semibold uppercase tracking-wide text-[#3e5478]">{COMING_SOON_FRESH}</span>
          </p>
          <h2 id="home-coming-soon" className="mt-4 text-3xl font-extrabold leading-tight tracking-tight text-[#0a1f44] sm:text-4xl">
            <span className="text-4xl sm:text-5xl">{total.toLocaleString("en-US")}</span> {COMING_SOON_REST}
          </h2>
          <p className="mt-3 max-w-2xl text-base text-[#3e5478] sm:text-lg">{COMING_SOON_WHAT}</p>
          <p className="mt-2 max-w-2xl text-sm text-[#3e5478]">{COMING_SOON_HONEST}</p>
        </div>
        <span className="mt-6 inline-flex min-h-[52px] shrink-0 items-center justify-center rounded-full bg-[#0a1f44] px-7 py-3 text-center text-base font-extrabold uppercase tracking-wide text-white lg:mt-0">
          {COMING_SOON_BUTTON} →
        </span>
      </a>
    </section>
  );
}
