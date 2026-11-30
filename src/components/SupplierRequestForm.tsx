import { WINNERS_SUPPLIER_LINE } from "~/lib/state-winners";
import { trackEvent } from "~/lib/track";
import { SUPPLIER_AUDIENCE, SUPPLIER_FORM_POINTS, SUPPLIER_PLAN_HREF, SUPPLIER_PLAN_NAME, SUPPLIER_PRICE } from "~/lib/supplier-report";

/**
 * The supplier offer card (see ~/lib/supplier-report). Used on /suppliers, at the top of the
 * homepage and on federal award pages.
 *
 * Owner 2026-11-29: this was a form that asked for a first report at no charge. He ended that
 * offer, so it is now one button to the paid plan. The file keeps its name so its three
 * callers did not have to change.
 */
export function SupplierRequestForm({ where, listHref = "/federal-construction-by-state#list" }: { where: string; listHref?: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm">
      <p className="text-lg font-bold">Get the report for your state: {SUPPLIER_PRICE} a month</p>
      <p className="mt-1 text-sm text-slate-600">
        Every new job, every federal winner with its website, office address and named contact, and the contracts about to end.
      </p>
      <a
        href={SUPPLIER_PLAN_HREF}
        onClick={() => trackEvent("supplier_plan_click", where)}
        className="mt-5 block w-full rounded-xl bg-amber-500 px-6 py-3 text-center font-bold text-slate-950 hover:bg-amber-400"
      >
        Start the {SUPPLIER_PLAN_NAME}: {SUPPLIER_PRICE} a month →
      </a>
      <p className="mt-2 text-center text-xs font-semibold text-slate-600">{SUPPLIER_AUDIENCE}</p>
      <ul className="mt-3 space-y-1.5 text-left text-xs text-slate-600">
        {SUPPLIER_FORM_POINTS.map(([label, text]) => (
          <li key={label} className="flex gap-2">
            <span aria-hidden className="text-emerald-600">✓</span>
            <span>
              <b className="text-slate-800">{label}:</b> {text}
            </span>
          </li>
        ))}
      </ul>
      {/* The $29 list is the second offer: last and quiet, so it does not compete with the plan. */}
      <p className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-400">
        {WINNERS_SUPPLIER_LINE}{" "}
        <a href={listHref} className="underline hover:text-slate-600">Get the list →</a>
      </p>
    </div>
  );
}
