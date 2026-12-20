import { CURRENT_SPONSOR, SPONSOR_PATH, SPONSOR_PRICE, SPONSOR_SPOT_OFFERED, SPONSOR_WHO } from "~/lib/sponsor";
import { trackEvent } from "~/lib/track";

/**
 * The sponsor spot, shown where subcontractors read about a big private build (owner 2026-12-04,
 * "we can sell the sponsor spot"). It is the same single sitewide spot as the line at the foot of
 * every page (~/lib/sponsor): with a sponsor it names them, and while the spot is open it offers it.
 * It promises placement, never a number of visitors.
 */
export function MegaSponsorSlot({ where }: { where: string }) {
  const s = CURRENT_SPONSOR;
  if (!s && !SPONSOR_SPOT_OFFERED) return null;
  if (s) {
    return (
      <aside aria-label="Sponsor" className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
        <span className="mr-2 rounded bg-slate-200 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-slate-600">Sponsor</span>
        <a href={s.href} target="_blank" rel="sponsored noopener noreferrer" onClick={() => trackEvent("sponsor_click", where)} className="font-semibold text-slate-900 underline underline-offset-4">
          {s.name}
        </a>
        <span className="text-slate-600">: {s.line}</span>
      </aside>
    );
  }
  return (
    <aside aria-label="Sponsor" className="rounded-2xl border border-dashed border-amber-400 bg-amber-50 p-4 text-sm text-slate-800">
      <p className="font-bold">Sell to contractors? Put your business here.</p>
      <p className="mt-1">
        One sponsor, named on every megaproject page and at the foot of every page of Contrax. {SPONSOR_PRICE} a month. {SPONSOR_WHO}
      </p>
      <a href={SPONSOR_PATH} onClick={() => trackEvent("sponsor_open_click", where)} className="mt-2 inline-block font-semibold text-blue-700 underline underline-offset-4">
        See what the sponsor gets →
      </a>
    </aside>
  );
}
