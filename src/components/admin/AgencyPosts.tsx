import { useEffect, useState } from "react";
import { looksGovernmentEmail, type StoredAgencyPost } from "~/lib/agency-bid-post";

/**
 * Agency posts waiting for review (owner 2026-12-02). Shown in Mission Control only when there is
 * something to see. Publish lists the post as a bid and emails the agency its link; Reject only
 * marks it. Nothing is published without one of these buttons.
 */
export function AgencyPosts() {
  const [posts, setPosts] = useState<StoredAgencyPost[] | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState("");

  const load = () =>
    fetch("/api/admin/agency-posts", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { posts: StoredAgencyPost[] }) => setPosts(d.posts))
      .catch(() => setPosts((p) => p ?? []));

  useEffect(() => {
    void load();
  }, []);

  const act = async (id: number, action: "publish" | "reject") => {
    setBusy(id);
    setError("");
    try {
      const res = await fetch("/api/admin/agency-posts", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, action }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(body.error || "Something went wrong.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(null);
    }
  };

  if (!posts || posts.length === 0) return null;
  const waiting = posts.filter((p) => p.status === "pending").length;
  return (
    <div className="mc-panel mt-4">
      <h2 className="mc-title">Agency posts{waiting > 0 ? `: ${waiting} waiting for you` : ""}</h2>
      {error && <p role="alert" className="mb-2 text-sm font-semibold text-red-400">{error}</p>}
      <ul className="space-y-3">
        {posts.map((p) => (
          <li key={p.id} className="rounded-lg border border-slate-700/60 bg-slate-900/50 p-3 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-slate-100">{p.title}{p.solicitation_number ? ` (${p.solicitation_number})` : ""}</p>
                <p className="text-slate-300">{p.agency} · {[p.city, p.state].filter(Boolean).join(", ")} · bids due {p.deadline}</p>
                <p className="mt-1 text-xs text-slate-400">
                  {p.contact_name}{p.contact_role ? `, ${p.contact_role}` : ""} · {p.email}{" "}
                  <span className={looksGovernmentEmail(p.email) ? "text-emerald-300" : "font-semibold text-amber-300"}>
                    ({looksGovernmentEmail(p.email) ? "government-style address" : "not a .gov/.us/.edu address: check the agency's website first"})
                  </span>
                </p>
              </div>
              {p.status === "pending" ? (
                <div className="flex shrink-0 gap-2">
                  <button type="button" disabled={busy === p.id} onClick={() => void act(p.id, "publish")} className="rounded-md bg-teal-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-teal-300 disabled:opacity-60">
                    {busy === p.id ? "Working…" : "Publish"}
                  </button>
                  <button type="button" disabled={busy === p.id} onClick={() => void act(p.id, "reject")} className="rounded-md bg-slate-700 px-3 py-1.5 text-xs font-bold text-slate-100 hover:bg-slate-600 disabled:opacity-60">
                    Reject
                  </button>
                </div>
              ) : p.status === "published" && p.bid_id ? (
                <a href={`/bid/${p.bid_id}`} target="_blank" rel="noreferrer" className="shrink-0 text-xs font-semibold text-teal-300 hover:underline">Live: see the bid</a>
              ) : (
                <span className="shrink-0 text-xs text-slate-500">Rejected</span>
              )}
            </div>
            <p className="mt-2 whitespace-pre-wrap text-slate-300">{p.details}</p>
            {p.documents_url && (
              <p className="mt-1 text-xs">
                <a href={p.documents_url} target="_blank" rel="noreferrer nofollow" className="text-teal-300 hover:underline">Documents link</a>
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
