import { useState } from "react";
import { trackEvent } from "~/lib/track";
import { PRIVATE_MARKETS, PRIVATE_TRADES, marketLabel } from "~/lib/private-list";
import { JOB_SAMPLE_BUTTON, JOB_SAMPLE_PICK_CITY, JOB_SAMPLE_SMALL, jobSampleDone, jobSampleHead, jobSampleLine } from "~/lib/job-sample";

/**
 * The three-job sample (owner 2026-12-26): for the visitor who will not pay $19 on trust. An email
 * and a trade; three current projects from this city arrive by email, once per address.
 */
export function JobSample({ market: fixed = "", trade = "", where }: { market?: string; trade?: string; where: string }) {
  const [city, setCity] = useState(fixed);
  const market = fixed || city;
  const [email, setEmail] = useState("");
  const [pick, setPick] = useState(trade);
  const [status, setStatus] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!market) return setError(JOB_SAMPLE_PICK_CITY);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError("Enter a valid email address.");
    setStatus("busy");
    setError("");
    try {
      const r = await fetch("/api/job-sample", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: email.trim(), market, trade: pick }) });
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string })?.error ?? "Please try again.");
      setStatus("done");
      trackEvent("job_sample_sent", where);
    } catch (err) {
      setStatus("idle");
      setError((err as Error).message || "Please try again.");
    }
  }
  if (status === "done") {
    return <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-5 text-sm font-semibold text-emerald-900">✓ {jobSampleDone(market)}</div>;
  }
  return (
    <form onSubmit={submit} className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-5">
      <p className="text-base font-extrabold text-[#0a1f44]">{jobSampleHead(market)}</p>
      <p className="mt-1 text-sm text-slate-700">{jobSampleLine(market)}</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {fixed ? null : (
          <select value={city} onChange={(e) => setCity(e.target.value)} aria-label="Your city" className="rounded-xl border-2 border-slate-300 bg-white px-3 py-3 text-base text-[#0f1f38]">
            <option value="">Your city</option>
            {PRIVATE_MARKETS.map((m) => <option key={m} value={m}>{marketLabel(m)}</option>)}
          </select>
        )}
        <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Your trade" className="rounded-xl border-2 border-slate-300 bg-white px-3 py-3 text-base text-[#0f1f38]">
          <option value="">Your trade (optional)</option>
          {PRIVATE_TRADES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" aria-label="Email" className="min-w-0 flex-1 rounded-xl border-2 border-slate-300 bg-white px-3 py-3 text-base text-[#0f1f38]" />
        <button type="submit" disabled={status === "busy"} className="rounded-xl bg-[#0a1f44] px-5 py-3 text-sm font-extrabold text-white hover:bg-[#12306a] disabled:opacity-60">
          {status === "busy" ? "Sending…" : JOB_SAMPLE_BUTTON}
        </button>
      </div>
      {error ? <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{error}</p> : null}
      <p className="mt-2 text-xs text-slate-500">{JOB_SAMPLE_SMALL}</p>
    </form>
  );
}
