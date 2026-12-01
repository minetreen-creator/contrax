import { Fragment, useEffect, useState } from "react";
import { clickedText, type EmailBatch } from "~/lib/email-results";

const dayLabel = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

/**
 * Mission Control's email results (owner 2026-12-01): every batch of outreach email from the last
 * 14 days. Tap a batch to see which businesses it went to. Refreshes every two minutes.
 */
export function EmailResults() {
  const [batches, setBatches] = useState<EmailBatch[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    const load = () =>
      fetch("/api/admin/email-results", { credentials: "include" })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((d: { batches: EmailBatch[] }) => {
          if (!live) return;
          setBatches(d.batches);
          setFailed(false);
        })
        .catch(() => live && setFailed(true));
    load();
    const t = setInterval(load, 120_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, []);

  return (
    <div className="mc-panel mt-4">
      <h2 className="mc-title">Emails sent, last 14 days: tap a batch to see who got it</h2>
      {failed && !batches ? (
        <p className="text-sm text-slate-400">Email results could not load. It will try again in two minutes.</p>
      ) : !batches ? (
        <p className="text-sm text-slate-400">Loading…</p>
      ) : !batches.length ? (
        <p className="text-sm text-slate-400">No outreach email has gone out in the last 14 days.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="mc-table">
            <thead>
              <tr>
                <th>Sent</th>
                <th>Email</th>
                <th className="!text-right">Delivered</th>
                <th className="!text-right">Clicked through</th>
                <th className="!text-right">Unsubscribed</th>
              </tr>
            </thead>
            <tbody>
              {batches.map((b) => {
                const key = `${b.kind}-${b.day}`;
                const on = open === key;
                return (
                  <Fragment key={key}>
                    <tr onClick={() => setOpen(on ? null : key)} className="cursor-pointer border-t border-slate-800 hover:bg-slate-800/40" aria-expanded={on}>
                      <td className="whitespace-nowrap px-2.5 py-2 text-slate-300">{dayLabel(b.day)}</td>
                      <td className="px-2.5 py-2 font-semibold text-slate-100">{b.label}</td>
                      <td className="px-2.5 py-2 text-right tabular-nums text-slate-200">{b.sent}{b.failed ? <span className="text-rose-400"> ({b.failed} failed)</span> : null}</td>
                      <td className={`px-2.5 py-2 text-right tabular-nums ${b.clicked > 0 ? "font-semibold text-emerald-400" : "text-slate-400"}`}>{clickedText(b.clicked, b.sent)}</td>
                      <td className="px-2.5 py-2 text-right tabular-nums text-slate-400">{b.unsubscribed}</td>
                    </tr>
                    {on && (
                      <tr className="bg-slate-950/60">
                        <td colSpan={5} className="px-2.5 py-2 text-xs leading-relaxed text-slate-300">
                          {b.recipients.length
                            ? b.recipients.map((r) => `${r.business}${r.place ? ` (${r.place})` : ""}`).join(" · ")
                            : "No recipients recorded for this batch."}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
          <p className="mt-2 text-[11px] text-slate-500">Clicked through = people who came to the site from a link in that batch. Opens are not known: the emails carry no tracking image.</p>
        </div>
      )}
    </div>
  );
}
