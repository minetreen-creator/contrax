import { useEffect, useState } from "react";
import { getPlannedBids } from "~/lib/planned-bids-read";
import { PLANNED_HEADING, PLANNED_LIST_LIMIT, PLANNED_NOTE, PLANNED_UNLOCK_HREF, type PlannedBidsView } from "~/lib/planned-bids";
import { trackEvent } from "~/lib/track";

/**
 * "Planned bids, not yet posted" for a state (owner 2026-12-04, src/lib/planned-bids.ts). Loaded
 * after the page renders, because the state pages are shared-cached and this differs by visitor:
 * a member sees the list, anyone else sees how many there are and a lock. Nothing is shown for a
 * state with no planned bids.
 */
export function PlannedBids({ stateCode, stateName }: { stateCode: string; stateName: string }) {
  const [view, setView] = useState<PlannedBidsView | null>(null);
  useEffect(() => {
    let alive = true;
    getPlannedBids({ data: { state: stateCode } })
      .then((v) => alive && setView(v))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [stateCode]);
  useEffect(() => {
    if (view && view.count > 0) trackEvent("planned_bids_shown", `${stateCode}:${view.locked ? "locked" : "member"}`);
  }, [view, stateCode]);
  if (!view || view.count === 0) return null;
  const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  return (
    <section id="planned" className="mx-auto mt-10 max-w-3xl scroll-mt-24 px-4">
      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5">
        <p className="text-xs font-bold uppercase tracking-widest text-amber-800">Before they open</p>
        <h2 className="mt-1 text-xl font-bold text-slate-900">
          {view.count.toLocaleString("en-US")} {PLANNED_HEADING.toLowerCase()} in {stateName}
        </h2>
        <p className="mt-1 text-sm text-slate-700">{PLANNED_NOTE}</p>
        {view.locked ? (
          <p className="mt-3 text-sm text-slate-800">
            🔒 The jobs, the agencies, their value ranges and their dates are for Contrax Starter members.{" "}
            <a href={PLANNED_UNLOCK_HREF} onClick={() => trackEvent("planned_bids_unlock_click", stateCode)} className="font-semibold text-blue-700 underline">
              See what is coming →
            </a>
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {view.count > view.items.length ? (
              <li className="text-xs text-slate-600">Showing the newest {Math.min(view.items.length, PLANNED_LIST_LIMIT)} of {view.count.toLocaleString("en-US")}.</li>
            ) : null}
            {view.items.map((p) => (
              <li key={p.externalId} className="rounded-xl bg-white p-3 text-sm">
                <p className="font-semibold text-slate-900">{p.title}</p>
                <p className="text-slate-600">
                  {p.agency}
                  {p.place ? ` · ${p.place}` : ""}
                </p>
                {p.value || p.setAside || (p.timing && p.category) ? (
                  <p className="mt-1 text-slate-700">
                    {[p.value ? `Estimated value: ${p.value}` : "", p.setAside ? `Planned set-aside: ${p.setAside}` : "", p.timing && p.category ? p.category : ""].filter(Boolean).join(" · ")}
                  </p>
                ) : null}
                {p.description ? <p className="mt-1 text-slate-700">{p.description}</p> : null}
                <p className="mt-1 text-xs text-slate-500">
                  Planned, not open yet · {p.timing ? p.timing : `agency's listed date: ${day(p.listedDate)}`}
                  {p.sourceUrl ? (
                    <>
                      {" · "}
                      <a href={p.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">
                        {p.timing ? "the government's forecast tool" : "the agency's notice"}
                      </a>
                    </>
                  ) : null}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
