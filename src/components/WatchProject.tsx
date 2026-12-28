import { useState } from "react";
import { marketPath } from "~/lib/market-pages";
import { WATCH_BAD_EMAIL, WATCH_BUTTON, WATCH_FULL, WATCH_HEAD, WATCH_NOTE, WATCH_NOT_SUBSCRIBER, WATCH_OK } from "~/lib/project-watch";
import { trackEvent } from "~/lib/track";

/** The watch box on a project's page (owner 2026-12-28). Subscribers only; an email that is not on a plan for this market is shown the pass. */
export function WatchProject({ market, marketSlug, projectKey }: { market: string; marketSlug: string; projectKey: string }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<"" | "ok" | "not_subscriber" | "full" | "bad_email" | "error">("");
  const go = async () => {
    setBusy(true); setState("");
    trackEvent("project_watch", `try|${marketSlug}`);
    try {
      const r = await fetch("/api/private-list/watch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ market: marketSlug, key: projectKey, email }) });
      const d = (await r.json().catch(() => ({}))) as { result?: string };
      const res = d.result === "ok" || d.result === "not_subscriber" || d.result === "full" || d.result === "bad_email" ? d.result : "error";
      setState(res);
      trackEvent("project_watch", `${res}|${marketSlug}`);
    } catch {
      setState("error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section aria-labelledby="project-watch" className="mt-8 rounded-2xl border border-slate-200 bg-slate-50 p-5">
      <h2 id="project-watch" className="text-xl font-bold text-slate-900">{WATCH_HEAD}</h2>
      <p className="mt-1 text-sm text-slate-700">{WATCH_NOTE}</p>
      {state === "ok" ? <p className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800" role="status">{WATCH_OK}</p> : (
        <div className="mt-3 flex flex-wrap gap-2">
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" aria-label="The email your list goes to" className="min-w-0 flex-1 rounded-xl border-2 border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900" />
          <button type="button" onClick={go} disabled={busy} className="rounded-xl bg-[#0a1f44] px-5 py-2.5 text-sm font-extrabold text-white hover:bg-[#12306a] disabled:opacity-60">{busy ? "One moment…" : WATCH_BUTTON}</button>
        </div>
      )}
      {state === "bad_email" ? <p className="mt-2 text-sm font-semibold text-rose-700" role="alert">{WATCH_BAD_EMAIL}</p> : null}
      {state === "full" ? <p className="mt-2 text-sm font-semibold text-rose-700" role="alert">{WATCH_FULL}</p> : null}
      {state === "error" ? <p className="mt-2 text-sm font-semibold text-rose-700" role="alert">That did not go through. Try again in a minute.</p> : null}
      {state === "not_subscriber" ? (
        <p className="mt-2 text-sm font-semibold text-slate-800" role="alert">{WATCH_NOT_SUBSCRIBER} <a href={`${marketPath(market)}?source=watch`} className="text-blue-700 underline">Get the {market} list for 14 days: $19</a></p>
      ) : null}
    </section>
  );
}
