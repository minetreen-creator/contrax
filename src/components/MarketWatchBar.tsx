import { useState } from "react";
import { trackEvent } from "~/lib/track";
import { FACEBOOK_PAGE, FOLLOW_LABEL, FOLLOW_LINE } from "~/lib/home-private";
import { MARKET_WATCH_BUTTON, MARKET_WATCH_SMALL, marketWatchDone, marketWatchHead, marketWatchLine } from "~/lib/market-watch";

/**
 * The Monday Market Watch signup (owner 2026-12-23): one email box at the bottom of a city page and
 * under the locked box on a project page, for the visitor who is not ready to pay. No pop-up.
 */
export function MarketWatchBar({ market, where }: { market: string; where: "market_page" | "project_page" }) {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError("Enter a valid email address.");
    setStatus("busy");
    setError("");
    try {
      const r = await fetch("/api/market-watch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: email.trim(), market, where }) });
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string })?.error ?? "Please try again.");
      setStatus("done");
      trackEvent("market_watch_signup", where);
    } catch (err) {
      setStatus("idle");
      setError((err as Error).message || "Please try again.");
    }
  }
  if (status === "done") {
    return (
      <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-5 text-sm font-semibold text-emerald-900">
        ✓ {marketWatchDone(market)}
        <p className="mt-2 font-normal">
          {FOLLOW_LINE}.{" "}
          <a href={FACEBOOK_PAGE} target="_blank" rel="noopener noreferrer" onClick={() => trackEvent("follow_facebook_click", "market_watch")} className="font-bold underline">{FOLLOW_LABEL} →</a>
        </p>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
      <p className="text-base font-extrabold text-[#0a1f44]">{marketWatchHead(market)}</p>
      <p className="mt-1 text-sm text-slate-700">{marketWatchLine(market)}</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" aria-label="Email" className="min-w-0 flex-1 rounded-xl border-2 border-slate-300 bg-white px-3 py-3 text-base text-[#0f1f38]" />
        <button type="submit" disabled={status === "busy"} className="rounded-xl bg-[#0a1f44] px-5 py-3 text-sm font-extrabold text-white hover:bg-[#12306a] disabled:opacity-60">
          {status === "busy" ? "Saving…" : MARKET_WATCH_BUTTON}
        </button>
      </div>
      {error ? <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{error}</p> : null}
      <p className="mt-2 text-xs text-slate-500">{MARKET_WATCH_SMALL}</p>
    </form>
  );
}
