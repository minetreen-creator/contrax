import { useEffect, useState } from "react";
import type { DailyPost } from "~/lib/daily-posts";

/**
 * Today's posts (owner 2026-12-02): five ready-to-paste Facebook posts each weekday, each about one
 * real bid. Copy puts the text on the clipboard; the owner posts it. The site never posts.
 */
export function DailyPosts() {
  const [data, setData] = useState<{ weekend: boolean; posts: DailyPost[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    fetch("/api/admin/daily-posts", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { weekend: boolean; posts: DailyPost[] }) => live && setData(d))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);

  const copy = (p: DailyPost) => {
    const done = () => {
      setCopied(p.bidId);
      setTimeout(() => setCopied((c) => (c === p.bidId ? null : c)), 2500);
    };
    try {
      void navigator.clipboard.writeText(p.text).then(done, () => undefined);
    } catch {
      /* clipboard unavailable: the text is on screen to select by hand */
    }
  };

  return (
    <div className="mc-panel mt-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="mc-title !mb-0">Today's posts: copy, then paste into a trade group</h2>
        <span className="text-xs text-slate-500">One real bid each, from lists with 20 or more · new set every weekday</span>
      </div>
      {failed ? (
        <p className="text-sm text-slate-400">Today's posts could not load. Reload the page to try again.</p>
      ) : !data ? (
        <p className="text-sm text-slate-400">Loading…</p>
      ) : data.weekend ? (
        <p className="text-sm text-slate-400">No posts on weekends. A new set is ready Monday.</p>
      ) : data.posts.length === 0 ? (
        <p className="text-sm text-slate-400">No bid fits the rules today (a list with 20 or more bids, one clear job, state or local, closing 10 or more days out).</p>
      ) : (
        <ol className="space-y-3">
          {data.posts.map((p, i) => (
            <li key={p.bidId} className="rounded-lg border border-slate-700/60 bg-slate-900/50 p-3">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <span>
                  <span className="font-semibold text-slate-200">{i + 1}. {p.trade.replace("-", " ")} · {p.state}</span>
                  {p.listCount ? <span className="text-teal-300"> · {p.listCount} bids on this list</span> : null} · closes {p.closes} ·{" "}
                  <a href={`/bid/${p.bidId}`} target="_blank" rel="noreferrer" className="text-teal-300 hover:underline">see the bid</a>
                </span>
                <button
                  type="button"
                  onClick={() => copy(p)}
                  className={`rounded-md px-3 py-1.5 text-xs font-bold ${copied === p.bidId ? "bg-emerald-400 text-slate-950" : "bg-teal-400 text-slate-950 hover:bg-teal-300"}`}
                >
                  {copied === p.bidId ? "Copied" : "Copy post"}
                </button>
              </div>
              <p className="select-all whitespace-pre-wrap text-sm leading-relaxed text-slate-100">{p.text}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
