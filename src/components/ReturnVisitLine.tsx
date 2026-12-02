import { useEffect, useState } from "react";
import { redirectToCheckout } from "~/lib/checkout";
import { nextReturnVisits, parseReturnVisits, RETURN_VISIT_HEAD, RETURN_VISIT_SHOW_AT, returnVisitKey, returnVisitLine } from "~/lib/return-visit";
import { STARTER_FIRST_MONTH_PRICE } from "~/lib/starter-offer";
import { MONTHLY_NO_REFUND } from "~/lib/unlock-plan-choice";
import { trackEvent } from "~/lib/track";

/**
 * Shown at the top of a bid list from a visitor's third visit to it (src/lib/return-visit.ts).
 * Nothing is shown, and nothing breaks, when the browser keeps no storage.
 */
export function ReturnVisitLine({ label }: { label: string }) {
  const [visits, setVisits] = useState(0);
  useEffect(() => {
    try {
      const key = returnVisitKey(window.location.pathname);
      const next = nextReturnVisits(parseReturnVisits(localStorage.getItem(key)), Date.now());
      localStorage.setItem(key, JSON.stringify(next));
      setVisits(next.n);
      if (next.n >= RETURN_VISIT_SHOW_AT) trackEvent("return_visit_offer_shown", `${label}|${next.n}`);
    } catch {
      /* storage blocked: the page stays as it is */
    }
  }, [label]);
  if (visits < RETURN_VISIT_SHOW_AT) return null;
  return (
    <div className="mb-5 rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 sm:flex sm:items-center sm:justify-between sm:gap-4">
      <div>
        <p className="text-base font-bold text-slate-900">
          {RETURN_VISIT_HEAD} This is visit {visits} to these bids.
        </p>
        <p className="mt-1 text-sm text-slate-700">{returnVisitLine(STARTER_FIRST_MONTH_PRICE)}</p>
        <p className="mt-1 text-xs text-slate-500">Contracts for businesses to bid on, not a job board. {MONTHLY_NO_REFUND}</p>
      </div>
      <a
        href="/upgrade?plan=starter&source=return_visit"
        onClick={(e) => {
          e.preventDefault();
          trackEvent("return_visit_offer_click", `${label}|${visits}`);
          void redirectToCheckout("starter");
        }}
        className="mt-3 inline-flex min-h-[48px] w-full shrink-0 items-center justify-center rounded-xl bg-amber-400 px-5 py-3 text-base font-bold text-slate-950 hover:bg-amber-300 sm:mt-0 sm:w-auto"
      >
        Open them for ${STARTER_FIRST_MONTH_PRICE} a month →
      </a>
    </div>
  );
}
