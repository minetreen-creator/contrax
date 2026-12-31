import { useState } from "react";
import type { WatchlistView } from "~/lib/watchlist-purchase-preview";

/** Private map page preview: explicit click, no SSR project data, no watch or email mutations. */
const formatDate=(value:string|null)=>value?new Date(value).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"}):null;
export function MyWatchlistPreview(){
  const [result,setResult]=useState<WatchlistView|null>(null);
  const [loading,setLoading]=useState(false);
  const [failed,setFailed]=useState(false);
  async function load(){
    if(loading)return;
    setLoading(true);setFailed(false);setResult(null);
    try{
      const token=new URLSearchParams(window.location.search).get("t");
      if(!token){setResult({ok:false});return;}
      const response=await fetch("/api/private-list/map",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token}),cache:"no-store",referrerPolicy:"no-referrer"});
      if(response.status===403||response.status===401){setResult({ok:false});return;}
      if(!response.ok)throw new Error("Preview unavailable");
      const data=await response.json() as WatchlistView;
      if(!data||typeof data.ok!=="boolean"||(data.ok&&!Array.isArray(data.projects)))throw new Error("Preview unavailable");
      setResult(data);
    }catch{setFailed(true);}finally{setLoading(false);}
  }
  return <section className="mt-10 rounded-2xl border border-slate-200 bg-slate-50 p-5 sm:p-7" aria-labelledby="my-watchlist-heading">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div><h2 id="my-watchlist-heading" className="text-2xl font-extrabold text-[#0a1f44]">My watchlist</h2>
        <p className="mt-1 text-sm text-slate-600">See the projects you already watch in this purchase’s markets.</p></div>
      <button type="button" disabled={loading} onClick={load} className="rounded-lg bg-[#0a1f44] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60">{loading?"Checking access…":result?.ok?"Refresh watchlist":"View my watchlist"}</button>
    </div>
    <div className="mt-4" aria-live="polite">
      {failed&&<p className="rounded-lg border border-slate-200 bg-white p-4 text-slate-700">The watchlist preview is temporarily unavailable. Please try again later.</p>}
      {result&&!result.ok&&<p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-slate-700">This purchase could not be verified for watchlist access. Use the private map link from an active paid list.</p>}
      {result?.ok&&result.projects.length===0&&<p className="rounded-lg border border-slate-200 bg-white p-4 text-slate-700">You don’t have a watched project in this purchase’s markets yet. Use “Watch this project” on a project page to follow it.</p>}
      {result?.ok&&result.projects.length>0&&<><p className="mb-3 text-sm font-semibold text-slate-700">{result.projects.length} watched {result.projects.length===1?"project":"projects"}</p>
        <ul className="grid gap-3 md:grid-cols-2">{result.projects.map((p,i)=><li key={i} className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center gap-2"><span className="rounded bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700">{p.stage}</span>{p.pendingStartNotice&&<span className="rounded bg-amber-100 px-2 py-1 text-xs font-bold text-amber-900">Upcoming start</span>}</div>
          <h3 className="mt-2 font-bold text-[#0a1f44]">{p.title}</h3><p className="mt-1 text-sm text-slate-600">{p.locality}</p>
          <dl className="mt-3 space-y-1 text-sm text-slate-700">
            {p.plannedStart&&<div><dt className="inline font-semibold">Reported start: </dt><dd className="inline">{formatDate(p.plannedStart)}</dd></div>}
            {p.statusChangedAt&&<div><dt className="inline font-semibold">Status last changed: </dt><dd className="inline">{formatDate(p.statusChangedAt)}</dd></div>}
            {p.contractorNamedAt&&<div><dt className="inline font-semibold">Contractor first reported: </dt><dd className="inline">{formatDate(p.contractorNamedAt)}</dd></div>}
            <div><dt className="inline font-semibold">Watching since: </dt><dd className="inline">{formatDate(p.watchedAt)}</dd></div>
          </dl>
        </li>)}</ul></>}
    </div>
    <p className="mt-4 text-xs text-slate-600">Preview only. Reported dates may change; this view does not add watches or send alerts. Keep your private access link within your own team.</p>
  </section>;
}
