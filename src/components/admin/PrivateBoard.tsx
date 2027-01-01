import { pauseDay } from "~/lib/source-pauses";
import { useEffect, useState } from "react";
import { fetchFinance, type FinanceResult } from "~/components/AdminShared";
import type { PrivateBoardData } from "~/lib/private-board";

/**
 * Mission Control's private list board (owner 2026-12-20). Subscribers by plan, projects on the
 * list, each market, the Monday list, each reader's last run, the steps from the page to a payment,
 * and the members still on an earlier government plan. Refreshes every minute.
 */
const num = (n: number) => n.toLocaleString("en-US");
const day = (iso: string | null) => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? "never" : new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" });
};
/** One paying subscriber of the private list, as /api/admin/private-subscribers returns it. */
type Sub = { email: string; plan: string | null; billing: string | null; markets: unknown; trade: string | null; status: string | null; started_at: string | null; last_sent_at: string | null; path?: { from: string; firstSeen: string; firstPage: string; views: number; pages: string[]; lastPage: string } | null };
const PLAN_NAMES: Record<string, string> = { one: "Single Market", multi: "Multi-Market", all: "All-Access", report: "All-Markets Report" };
const subMarkets = (m: unknown) => (Array.isArray(m) ? m.join(", ") : String(m ?? "")).trim() || "all markets";
const when = (iso: string | null) => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? "" : new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
};
const SOURCE_NAMES: Record<string, string> = {
  va_deq_stormwater: "Virginia site filings", norfolk_permits: "Norfolk", vb_permits: "Virginia Beach", henrico_permits: "Henrico", cville_permits: "Charlottesville",
  moco_permits: "Montgomery County, MD", baltco_permits: "Baltimore County", baltcity_permits: "Baltimore City", dc_permits: "Washington, DC",
  nj_dca_permits: "New Jersey", nyc_dob_filings: "New York City", philly_permits: "Philadelphia", raleigh_permits: "Raleigh", cary_permits: "Cary",
  miami_permits: "Miami", miami_dade_permits: "Miami-Dade County", orlando_permits: "Orlando", hartford_permits: "Hartford", cambridge_ma_permits: "Cambridge, MA", boston_ma_permits: "Boston", charlotte_nc_plans: "Charlotte",
  buffalo_ny_permits: "Buffalo", dekalb_ga_permits: "DeKalb County, GA", charleston_sc_plans: "Charleston, SC",
  columbus_oh_permits: "Columbus, OH", cleveland_oh_permits: "Cleveland", nashville_tn_permits: "Nashville", knoxville_tn_permits: "Knoxville", cincinnati_oh_permits: "Cincinnati", austin_tx_permits: "Austin", dallas_tx_permits: "Dallas", houston_tx_permits: "Houston", chicago_il_permits: "Chicago", detroit_mi_permits: "Detroit", atlanta_ga_permits: "Atlanta", chattanooga_tn_permits: "Chattanooga", denver_co_permits: "Denver", gwinnett_ga_permits: "Gwinnett County", phoenix_az_plans: "Phoenix plans", mesa_az_permits: "Mesa", tempe_az_permits: "Tempe", minneapolis_mn_permits: "Minneapolis", tallahassee_fl_permits: "Tallahassee", san_jose_ca_permits: "San Jose", sioux_falls_sd_permits: "Sioux Falls", fort_worth_tx_permits: "Fort Worth", la_county_ca_permits: "LA County", new_orleans_la_permits: "New Orleans", greenville_sc_permits: "Greenville, SC", tucson_az_permits: "Tucson", henderson_nv_permits: "Henderson, NV", las_vegas_nv_permits: "Las Vegas, NV", little_rock_ar_permits: "Little Rock, AR", kansas_city_mo_permits: "Kansas City", durham_nc_permits: "Durham", louisville_ky_permits: "Louisville", portland_or_permits: "Portland, OR", sacramento_ca_permits: "Sacramento", seattle_wa_permits: "Seattle", sf_ca_permits: "San Francisco", la_ca_permits: "Los Angeles", san_diego_ca_permits: "San Diego",
  birmingham_al_plans: "Birmingham, AL (hand read)", baton_rouge_la_permits: "Baton Rouge, LA", collin_county_tx_permits: "Collin County, TX", arlington_tx_permits: "Arlington, TX", boise_id_plans: "Boise, ID (plans)", pittsburgh_pa_permits: "Pittsburgh", fargo_nd_permits: "Fargo, ND", madison_wi_permits: "Madison, WI", tx_tabs_houston: "Texas registry: Houston area", tx_tabs_dfw: "Texas registry: Dallas–Fort Worth area", tx_tabs_austin: "Texas registry: Austin area", tx_tabs_other: "Texas registry: rest of Texas", hand_read_plans: "Hand-read projects", va_hand_plans: "Richmond area, VA (hand read)", va_early_plans: "Virginia early plans", delaware_dev_plans: "Delaware plans",
};

export function PrivateBoard() {
  const [data, setData] = useState<PrivateBoardData | null>(null);
  const [failed, setFailed] = useState(false);
  const [legacy, setLegacy] = useState<FinanceResult["customers"] | null>(null);
  const [subs, setSubs] = useState<Sub[] | null>(null);

  useEffect(() => {
    let live = true;
    const load = () =>
      fetch("/api/admin/private-board", { credentials: "include" })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((d: PrivateBoardData) => { if (live) { setData(d); setFailed(false); } })
        .catch(() => live && setFailed(true));
    // Owner 2026-12-28: "we need a place on mission control to show new subscribers and email addresses".
    const loadSubs = () =>
      fetch("/api/admin/private-subscribers", { credentials: "include" })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((d: Sub[]) => live && setSubs(Array.isArray(d) ? d : []))
        .catch(() => undefined);
    load();
    loadSubs();
    fetchFinance().then((f) => live && setLegacy(f.customers)).catch(() => undefined);
    const t = setInterval(() => { load(); loadSubs(); }, 60_000);
    return () => { live = false; clearInterval(t); };
  }, []);

  if (failed && !data) return <div className="mc-panel mt-4 text-sm text-rose-300">The private list numbers could not be read.</div>;
  if (!data) return <div className="mc-panel mt-4 text-sm text-slate-400">Reading the private list…</div>;
  // A 14-Day Pass or a one-time report is a subscriber but not on a monthly plan; the note left them out and read "0 · 0 · 0" beside a total of 1 (owner's console, 2026-12-28).
  const onPlans = data.subscribers.byPlan.reduce((n, p) => n + p.n, 0);
  const plans = [...(data.subscribers.total > onPlans ? [`${data.subscribers.total - onPlans} 14-Day Pass or report`] : []), ...data.subscribers.byPlan.map((p) => `${p.n} ${p.name}`)].join(" · ");
  const tiles = [
    { label: "Subscribers", value: num(data.subscribers.total), note: plans },
    { label: "Paid each month", value: `$${num(data.subscribers.monthly)}`, note: "private list plans only" },
    // Owner 2026-12-28: this tile showed records (33,111) while the homepage showed separate projects (26,288). The tile now leads with the homepage's number.
    { label: "Projects on the list", value: num(data.projects.sites ?? data.projects.total),
    note: data.projects.sites ? `same as the homepage · ${num(data.projects.total)} records · ${num(data.projects.addedThisWeek)} records added in 7 days` : `${num(data.projects.addedThisWeek)} added in the last 7 days` },
    { label: "Monday list", value: data.subscribers.total ? `sent ${day(data.mondayList.lastSentAt)}` : "no one yet", note: data.subscribers.total ? `${data.mondayList.sentLast7Days} sent in 7 days${data.mondayList.neverSent ? ` · ${data.mondayList.neverSent} waiting for a first list` : ""}` : "goes out when the first subscriber joins" },
  ];
  const stale = data.sources.filter((s) => s.stale);

  return (
    <div className="mt-4 space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t, i) => (
          <div key={t.label} className={`mc-tile ${i === 0 ? "is-lead" : ""}`}>
            <div className="min-w-0 flex-1">
              <span className="block text-xs text-slate-300">{t.label}</span>
              <span className="mc-tile-value">{t.value}</span>
              <span className="block truncate text-[11px] text-slate-500" title={t.note}>{t.note}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="mc-panel">
        <h2 className="mc-title">New subscribers{subs && subs.length ? ` (${subs.length})` : ""}</h2>
        {!subs ? <p className="text-sm text-slate-400">Reading subscribers…</p> : !subs.length ? <p className="text-sm text-slate-400">No one has bought the private list yet. Each buyer shows here with their email the minute they pay.</p> : (
          <ul className="text-sm text-slate-200">
            {subs.map((s) => (
              <li key={`${s.email}|${s.started_at}`} className="flex flex-wrap items-baseline justify-between gap-x-3 border-t border-slate-700/50 py-1.5">
                <a className="min-w-0 truncate font-medium text-white underline decoration-slate-600" href={`mailto:${s.email}`}>{s.email}</a>
                <span className="shrink-0 text-xs text-slate-400">
                  {PLAN_NAMES[s.plan ?? ""] ?? s.plan ?? "plan"}{s.billing ? ` · ${s.billing === "pass" ? "14-Day Pass" : s.billing}` : ""} · {subMarkets(s.markets)}{s.trade ? ` · ${s.trade}` : ""} · joined {when(s.started_at)}{s.status && s.status !== "active" ? ` · ${s.status}` : ""}{s.last_sent_at ? ` · list sent ${day(s.last_sent_at)}` : " · no list sent yet"}
                </span>
                <span className="block w-full text-[11px] text-slate-500">
                  {s.path ? `Came from ${s.path.from} · first seen ${when(s.path.firstSeen)} on ${s.path.firstPage} · ${s.path.views} page views · last page before paying: ${s.path.lastPage} · saw: ${s.path.pages.join(", ")}` : "Visit not tied to this sale (bought before visit tracking was added, or their browser blocked it)"}
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-[11px] text-slate-500">Private list buyers, newest first. Only you see this page.</p>
      </div>

      <div className="mc-panel">
        <h2 className="mc-title">From the page to a payment</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {data.steps.map((s) => (
            <div key={s.key} className="rounded-xl border border-slate-700/60 p-3">
              <span className="block text-xs text-slate-300">{s.label}</span>
              <span className="block text-2xl font-bold text-white">{num(s.today)}</span>
              <span className="block text-[11px] text-slate-400">today · {num(s.week)} in 7 days</span>
              <span className="mt-1 block text-[11px] text-slate-500">{s.note}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Owner 2026-12-23 (space theme): the market table is split into two columns and Sources runs full width under it, so neither leaves a tall empty column. */}
      <div className="space-y-4">
        <div className="mc-panel">
          <h2 className="mc-title">Markets</h2>
          <div className="mc-markets">
            {[data.markets.slice(0, Math.ceil(data.markets.length / 2)), data.markets.slice(Math.ceil(data.markets.length / 2))].map((half, n) => (
              <table key={n} className="w-full self-start text-left text-sm text-slate-200">
                <thead className="text-xs text-slate-400">
                  <tr><th className="py-1 pr-2 font-medium">Market</th><th className="py-1 pr-2 text-right font-medium">Projects</th><th className="py-1 pr-2 text-right font-medium">Name a contractor</th><th className="py-1 text-right font-medium">Subscribers</th></tr>
                </thead>
                <tbody>
                  {half.map((m) => (
                    <tr key={m.market} className="border-t border-slate-700/50">
                      <td className="py-1.5 pr-2">{m.market}</td>
                      <td className="py-1.5 pr-2 text-right tabular-nums">{num(m.projects)}</td>
                      <td className="py-1.5 pr-2 text-right tabular-nums">{num(m.nameContractor)}</td>
                      <td className="py-1.5 text-right tabular-nums">{num(m.subscribers)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-slate-500">All-Access extras (Buffalo, Hartford, DeKalb County, Charleston): {num(data.extras.projects)} projects.</p>
        </div>

        <div className="mc-panel">
          <h2 className="mc-title">Sources {stale.length ? <span className="ml-2 rounded-full bg-rose-500/20 px-2 py-0.5 text-xs text-rose-300">{stale.length} need a look</span> : <span className="ml-2 rounded-full bg-emerald-500/20 px-2 py-0.5 text-xs text-emerald-300">all read</span>}</h2>
          <ul className="mc-sources text-sm text-slate-200">
            {data.sources.map((s) => (
              <li key={s.source} className="flex items-baseline justify-between gap-3 border-t border-slate-700/50 py-1.5">
                <span className="min-w-0 truncate"><span className={`mr-2 inline-block h-2 w-2 rounded-full ${s.stale ? "bg-rose-400" : s.pausedUntil ? "bg-sky-400" : s.retrying ? "bg-amber-400" : "bg-emerald-400"}`} aria-hidden="true" />{SOURCE_NAMES[s.source] ?? s.source}</span>
                <span className="shrink-0 text-xs text-slate-400">{num(s.kept)} kept · last run {day(s.lastRunAt)}{s.pausedUntil ? ` · paused until ${pauseDay(s.pausedUntil)}` : /^(401|403|429)$/.test(s.errors ?? "") ? " · access refused" : s.retrying ? " · last read failed, retrying" : s.errors ? " · error" : ""}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-slate-500">Blue: paused by you until the date shown; stored projects are kept and nothing is asked of the site. Red: no clean read within the source's schedule plus one day, or nothing kept. Amber: the last read failed but an earlier clean read is still current. Fast feeds run daily, selected planning feeds Sun/Tue/Thu, and bulk sources weekly.</p>
        </div>
      </div>

      {legacy && legacy.length ? (
        <div className="mc-panel">
          <h2 className="mc-title">Members on earlier plans ({legacy.length})</h2>
          <ul className="grid gap-x-6 text-sm text-slate-200 sm:grid-cols-2">
            {legacy.map((c) => (
              <li key={c.email} className="flex justify-between gap-3 border-t border-slate-700/50 py-1.5">
                <span className="min-w-0 truncate">{c.email}</span>
                <span className="shrink-0 text-xs text-slate-400">{c.planTier ?? "plan"}{c.since ? ` · since ${day(c.since)}` : ""}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-slate-500">Everyone Stripe shows as paying now. Government plans keep running until each one's paid time ends; the end dates are in Stripe.</p>
        </div>
      ) : null}
    </div>
  );
}
