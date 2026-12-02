import { useState } from "react";
import { trackEvent } from "~/lib/track";
import { STATE_NAMES } from "~/lib/contract-map";
import { AGENCY_POST_FINE_PRINT } from "~/lib/agency-bid-post";

/** The agency posting form on /for-agencies (see ~/lib/agency-bid-post). */
const STATES = Object.entries(STATE_NAMES).sort((a, b) => a[1].localeCompare(b[1]));

export function AgencyPostForm() {
  const [v, setV] = useState({ agency: "", name: "", role: "", email: "", phone: "", title: "", number: "", city: "", state: "", deadline: "", documents: "", details: "", website: "" });
  const [status, setStatus] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState("");
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((old) => ({ ...old, [k]: e.target.value }));
  if (status === "done") {
    return (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-slate-900">
        <p className="text-lg font-bold">Got it. Your solicitation is with us for review.</p>
        <p className="mt-2 text-sm text-slate-700">We will email {v.email} when it is listed, usually within one business day, or sooner if we have a question.</p>
      </div>
    );
  }
  const field = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900";
  return (
    <form
      className="rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm"
      onSubmit={async (e) => {
        e.preventDefault();
        setError("");
        setStatus("sending");
        trackEvent("agency_post", "for-agencies");
        try {
          const res = await fetch("/api/agency-bid-post", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(v),
          });
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          if (!res.ok) throw new Error(body.error || "Something went wrong. Please try again.");
          setStatus("done");
        } catch (err) {
          setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
          setStatus("idle");
        }
      }}
    >
      <label className="block text-sm font-semibold">
        Agency name
        <input type="text" required autoComplete="organization" placeholder="Example: Town of Ashland" value={v.agency} onChange={set("agency")} className={field} />
      </label>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-semibold">
          Your name
          <input type="text" required autoComplete="name" value={v.name} onChange={set("name")} className={field} />
        </label>
        <label className="block text-sm font-semibold">
          Your title <span className="font-normal text-slate-500">(optional)</span>
          <input type="text" autoComplete="organization-title" placeholder="Purchasing Agent" value={v.role} onChange={set("role")} className={field} />
        </label>
        <label className="block text-sm font-semibold">
          Work email
          <input type="email" required autoComplete="email" value={v.email} onChange={set("email")} className={field} />
        </label>
        <label className="block text-sm font-semibold">
          Phone <span className="font-normal text-slate-500">(optional)</span>
          <input type="tel" autoComplete="tel" value={v.phone} onChange={set("phone")} className={field} />
        </label>
      </div>
      <label className="mt-3 block text-sm font-semibold">
        Solicitation title
        <input type="text" required maxLength={160} placeholder="Example: Town Hall Roof Replacement" value={v.title} onChange={set("title")} className={field} />
      </label>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-semibold">
          Solicitation number <span className="font-normal text-slate-500">(optional)</span>
          <input type="text" maxLength={60} placeholder="IFB 26-04" value={v.number} onChange={set("number")} className={field} />
        </label>
        <label className="block text-sm font-semibold">
          Bids due
          <input type="date" required value={v.deadline} onChange={set("deadline")} className={field} />
        </label>
        <label className="block text-sm font-semibold">
          City or county
          <input type="text" autoComplete="address-level2" value={v.city} onChange={set("city")} className={field} />
        </label>
        <label className="block text-sm font-semibold">
          State
          <select required value={v.state} onChange={set("state")} className={field}>
            <option value="">Choose</option>
            {STATES.map(([code, name]) => (
              <option key={code} value={code}>{name}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="mt-3 block text-sm font-semibold">
        Link to the bid documents <span className="font-normal text-slate-500">(optional)</span>
        <input type="url" inputMode="url" placeholder="https://" value={v.documents} onChange={set("documents")} className={field} />
      </label>
      <label className="mt-3 block text-sm font-semibold">
        About the work
        <textarea required rows={5} maxLength={3000} placeholder="What is being bought, where, any pre-bid meeting, and how bids are submitted." value={v.details} onChange={set("details")} className={field} />
      </label>
      {/* Left empty by people; automated form fillers complete it. */}
      <div aria-hidden="true" className="hidden">
        <label>
          Website
          <input type="text" tabIndex={-1} autoComplete="off" value={v.website} onChange={set("website")} />
        </label>
      </div>
      {error && <p role="alert" className="mt-3 text-sm font-semibold text-red-700">{error}</p>}
      <button type="submit" disabled={status === "sending"} className="mt-5 w-full rounded-xl bg-amber-500 px-6 py-3 font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-60">
        {status === "sending" ? "Sending…" : "Send for review →"}
      </button>
      <p className="mt-2 text-xs text-slate-500">{AGENCY_POST_FINE_PRINT}</p>
    </form>
  );
}
