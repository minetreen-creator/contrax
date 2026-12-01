import { useEffect, useState } from "react";
import { agoLabel } from "~/lib/live-console";
import { trailRate, type TrailRange, type TrailStep, type TrailStepKey } from "~/lib/money-trail";

/**
 * Mission Control's money trail (owner 2026-12-01: "I need a more interactive admin dashboard").
 * Five steps from reading a bid to paying. Tap a step to see who is behind the number; tap a row to
 * open the page it happened on. Today or the last 7 days. Refreshes every minute.
 */
export function MoneyTrail() {
  const [range, setRange] = useState<TrailRange>("today");
  const [steps, setSteps] = useState<TrailStep[] | null>(null);
  const [open, setOpen] = useState<TrailStepKey | null>(null);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let live = true;
    const load = () =>
      fetch(`/api/admin/money-trail?range=${range}`, { credentials: "include" })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((d: { steps: TrailStep[] }) => {
          if (!live) return;
          setSteps(d.steps);
          setFailed(false);
          setNow(Date.now());
        })
        .catch(() => live && setFailed(true));
    load();
    const t = setInterval(load, 60_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [range]);

  const shown = steps?.find((s) => s.key === open) ?? null;
  return (
    <div className="mc-panel mt-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="mc-title !mb-0">Money trail: tap a step to see who</h2>
        <div className="flex gap-1 text-xs" role="group" aria-label="Period">
          {(["today", "7d"] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              aria-pressed={range === r}
              className={`rounded-md px-2.5 py-1 font-semibold ${range === r ? "bg-teal-400 text-slate-950" : "bg-slate-800 text-slate-300 hover:bg-slate-700"}`}
            >
              {r === "today" ? "Today" : "Last 7 days"}
            </button>
          ))}
        </div>
      </div>
      {failed && !steps ? (
        <p className="text-sm text-slate-400">The money trail could not load. It will try again in a minute.</p>
      ) : !steps ? (
        <p className="text-sm text-slate-400">Loading…</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {steps.map((s, i) => {
              const rate = trailRate(i === 0 ? null : steps[i - 1]!.count, s.count);
              const on = open === s.key;
              return (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setOpen(on ? null : s.key)}
                  aria-expanded={on}
                  title={s.hint}
                  className={`rounded-xl border px-3 py-2.5 text-left transition ${on ? "border-teal-400 bg-teal-400/10" : "border-slate-700 bg-slate-900 hover:border-slate-500"}`}
                >
                  <span className="block text-xs text-slate-400">{s.label}</span>
                  <span className={`block text-2xl font-bold tabular-nums ${s.key === "paid" && s.count > 0 ? "text-emerald-400" : "text-white"}`}>{s.count.toLocaleString("en-US")}</span>
                  <span className="block text-[11px] text-slate-500">{rate ? `${rate} of the step before` : s.hint}</span>
                </button>
              );
            })}
          </div>
          {shown && (
            <div className="mt-3 rounded-xl border border-slate-700 bg-slate-950/60 p-3">
              <p className="text-sm font-semibold text-slate-200">
                {shown.label}: {shown.count.toLocaleString("en-US")} {range === "today" ? "today" : "in the last 7 days"}
                {shown.count > shown.rows.length ? ` (newest ${shown.rows.length} shown)` : ""}
              </p>
              {shown.rows.length ? (
                <ul className="mt-2 max-h-72 divide-y divide-slate-800 overflow-y-auto text-sm">
                  {shown.rows.map((r, i) => (
                    <li key={`${r.at}-${i}`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 py-1.5">
                      <span className="min-w-0 flex-1 truncate text-slate-200">
                        <span className="text-slate-400">{r.place ?? "Unknown place"} · </span>
                        {r.href ? (
                          <a href={r.href} target="_blank" rel="noreferrer" className="text-teal-300 underline decoration-dotted hover:text-teal-200">{r.what}</a>
                        ) : (
                          r.what
                        )}
                      </span>
                      <span className="shrink-0 text-xs text-slate-400">{r.source} · {agoLabel(r.at, now)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-slate-400">Nobody yet {range === "today" ? "today" : "this week"}.</p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
