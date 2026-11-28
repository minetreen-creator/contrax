import { trackEvent } from "~/lib/track";
import { redirectToCheckout } from "~/lib/checkout";
import { YEARLY_ALSO_LINK } from "~/lib/unlock-plan-choice";

/** A quiet link to the yearly Starter checkout under a button that goes straight to the monthly one. */
export function YearlyOption({ where, className = "" }: { where: string; className?: string }) {
  return (
    <p className={`text-sm text-slate-300 ${className}`}>
      <a
        href="/pricing"
        onClick={(e) => {
          e.preventDefault();
          trackEvent("yearly_option_click", where);
          void redirectToCheckout("starter", { interval: "year" });
        }}
        className="underline decoration-dotted hover:text-white"
      >
        {YEARLY_ALSO_LINK} →
      </a>
    </p>
  );
}
