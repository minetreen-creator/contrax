import { trackEvent } from "~/lib/track";
import { redirectToCheckout } from "~/lib/checkout";
import {
  HOLIDAY_BUTTON, HOLIDAY_COMPARE, HOLIDAY_HEADLINE, HOLIDAY_TAG, HOLIDAY_TERMS, HOLIDAY_WAS, HOLIDAY_WHAT, holidaySaleOn,
} from "~/lib/holiday-sale";

/**
 * The holiday sale, stated once and plainly (owner 2026-12-13: "make it clear on the homepage"):
 * the yearly plan at $69 for the first year, what it renews at, and a button straight to the yearly
 * checkout. Renders nothing once the sale has ended, so no page needs editing on January 3.
 */
const LIGHT_COLORS = ["#ef4444", "#facc15", "#22c55e", "#38bdf8", "#f97316"];
const LIGHT_COUNT = 28;

/**
 * A string of Christmas lights along an edge of the banner (owner 2026-12-13). Decoration only:
 * hidden from screen readers, and the gentle twinkle stops for visitors who ask for reduced motion.
 * Narrow screens show fewer bulbs so they never crowd.
 */
export function HolidayLights({ flip = false }: { flip?: boolean }) {
  return (
    <div aria-hidden="true" className={`holiday-lights relative mx-auto flex max-w-7xl justify-between px-3 sm:px-6 ${flip ? "rotate-180" : ""}`}>
      <span className="absolute inset-x-0 top-0 h-px bg-slate-500" />
      {Array.from({ length: LIGHT_COUNT }, (_, i) => {
        const color = LIGHT_COLORS[i % LIGHT_COLORS.length];
        return (
          <span key={i} className={`flex flex-col items-center ${i % 2 ? "hidden sm:flex" : ""}`}>
            <span className="h-1.5 w-1 rounded-b-sm bg-slate-400" />
            <span
              className="holiday-bulb h-3.5 w-2.5 rounded-full"
              style={{ backgroundColor: color, boxShadow: `0 0 10px 2px ${color}`, animationDelay: `${(i % 5) * 0.35}s` }}
            />
          </span>
        );
      })}
    </div>
  );
}

const HOLIDAY_LIGHTS_CSS = `
@keyframes holiday-twinkle { 0%, 100% { opacity: 1; } 50% { opacity: 0.45; } }
.holiday-bulb { animation: holiday-twinkle 2.4s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) { .holiday-bulb { animation: none; } }
`;

export function HolidaySaleBanner({ where, className = "" }: { where: string; className?: string }) {
  if (!holidaySaleOn()) return null;
  const go = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    trackEvent("holiday_sale_click", where);
    void redirectToCheckout("starter", { interval: "year" });
  };
  return (
    <section aria-label={HOLIDAY_TAG} className={`overflow-hidden bg-[#0a1f44] text-white ${className}`}>
      <style dangerouslySetInnerHTML={{ __html: HOLIDAY_LIGHTS_CSS }} />
      <HolidayLights />
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-5 py-4 sm:px-8 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-amber-300">{HOLIDAY_TAG}</p>
          <p className="mt-1 text-2xl font-extrabold leading-tight sm:text-3xl">
            {HOLIDAY_HEADLINE} <span className="block text-base font-semibold text-amber-200 sm:inline sm:text-lg">{HOLIDAY_WAS}</span>
          </p>
          <p className="mt-1 text-sm font-semibold text-amber-200">{HOLIDAY_COMPARE}</p>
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
      <HolidayLights flip />
    </section>
  );
}
