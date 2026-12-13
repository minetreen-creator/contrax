import { trackEvent } from "~/lib/track";
import { redirectToCheckout } from "~/lib/checkout";
import { yearlyAlsoLink } from "~/lib/unlock-plan-choice";
import { holidaySaleOn } from "~/lib/holiday-sale";

/**
 * A link to the yearly Starter checkout under a button that goes straight to the monthly one.
 * With `label` it is an outlined button with its own wording (owner 2026-11-29, "1,3": the yearly
 * buyer came in on one state and trade page, so that page offers the year for that trade and state).
 */
export function YearlyOption({ where, className = "", label, note }: { where: string; className?: string; label?: string; note?: string }) {
  const go = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    trackEvent("yearly_option_click", where);
    void redirectToCheckout("starter", { interval: "year" });
  };
  if (label) {
    return (
      <div className={className}>
        <a href="/pricing" onClick={go} className="inline-block rounded-xl border-2 border-amber-400 px-6 py-3 text-base font-bold text-amber-300 hover:bg-amber-400/10">
          {label} →
        </a>
        {note ? <p className="mt-2 text-xs text-slate-400">{note}</p> : null}
      </div>
    );
  }
  return (
    <p className={`text-sm text-slate-300 ${className}`}>
      <a href="/pricing" onClick={go} className="underline decoration-dotted hover:text-white">
        {yearlyAlsoLink(holidaySaleOn())} →
      </a>
    </p>
  );
}
