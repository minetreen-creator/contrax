import { trackEvent } from "~/lib/track";
import { redirectToCheckout } from "~/lib/checkout";
import {
  HOLIDAY_BUTTON, HOLIDAY_HEADLINE, HOLIDAY_TAG, HOLIDAY_TERMS, HOLIDAY_WAS, HOLIDAY_WHAT, holidaySaleOn,
} from "~/lib/holiday-sale";

/**
 * The holiday sale, stated once and plainly (owner 2026-12-13: "make it clear on the homepage"):
 * the yearly plan at $69 for the first year, what it renews at, and a button straight to the yearly
 * checkout. Renders nothing once the sale has ended, so no page needs editing on January 3.
 */
export function HolidaySaleBanner({ where, className = "" }: { where: string; className?: string }) {
  if (!holidaySaleOn()) return null;
  const go = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    trackEvent("holiday_sale_click", where);
    void redirectToCheckout("starter", { interval: "year" });
  };
  return (
    <section aria-label={HOLIDAY_TAG} className={`bg-[#0a1f44] text-white ${className}`}>
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-5 py-5 sm:px-8 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-amber-300">{HOLIDAY_TAG}</p>
          <p className="mt-1 text-2xl font-extrabold leading-tight sm:text-3xl">
            {HOLIDAY_HEADLINE} <span className="block text-base font-semibold text-amber-200 sm:inline sm:text-lg">{HOLIDAY_WAS}</span>
          </p>
          <p className="mt-1 max-w-3xl text-sm text-slate-200">{HOLIDAY_WHAT}</p>
          <p className="mt-1 text-xs text-slate-300">{HOLIDAY_TERMS}</p>
        </div>
        <a
          href="/upgrade?plan=starter&interval=year"
          onClick={go}
          className="inline-block shrink-0 rounded-xl bg-amber-400 px-6 py-3 text-center text-base font-bold text-slate-950 hover:bg-amber-300"
        >
          {HOLIDAY_BUTTON} →
        </a>
      </div>
    </section>
  );
}
