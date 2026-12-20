import { CURRENT_SPONSOR, SPONSOR_HIDDEN_ON, SPONSOR_OPEN_LINE, SPONSOR_PATH, SPONSOR_SPOT_OFFERED } from "~/lib/sponsor";
import { trackEvent } from "~/lib/track";

/**
 * The sitewide sponsor line (see ~/lib/sponsor). Rendered once in the root layout, so it is at the
 * foot of every page. With a sponsor: its name, its line and a link marked "sponsored". Without
 * one: a quiet line saying the spot is open. Not shown on the sponsor page itself, nor on admin,
 * sign-in and checkout pages (SPONSOR_HIDDEN_ON), where nothing should pull a buyer away.
 */
export function SponsorSpot({ pathname }: { pathname: string }) {
  if (pathname.startsWith(SPONSOR_PATH) || SPONSOR_HIDDEN_ON.some((p) => pathname.startsWith(p))) return null;
  const s = CURRENT_SPONSOR;
  if (!s && !SPONSOR_SPOT_OFFERED) return null;
  return (
    <aside aria-label="Sponsor" className="border-t border-slate-200 bg-slate-50 px-4 py-3 text-center text-sm text-slate-700">
      {s ? (
        <p>
          <span className="mr-2 rounded bg-slate-200 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-slate-600">Sponsor</span>
          <a href={s.href} target="_blank" rel="sponsored noopener noreferrer" onClick={() => trackEvent("sponsor_click", "spot")} className="font-semibold text-slate-900 underline underline-offset-4 hover:text-blue-800">
            {s.name}
          </a>
          <span className="text-slate-600">: {s.line}</span>
        </p>
      ) : (
        <p>
          <a href={SPONSOR_PATH} onClick={() => trackEvent("sponsor_open_click", "spot")} className="font-semibold text-slate-800 underline underline-offset-4 hover:text-blue-800">
            {SPONSOR_OPEN_LINE} →
          </a>
        </p>
      )}
    </aside>
  );
}
