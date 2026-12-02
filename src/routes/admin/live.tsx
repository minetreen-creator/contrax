import { createFileRoute, redirect } from "@tanstack/react-router";
import { pollWhileVisible } from "~/lib/visible-poll";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { afterWakeWord, bootReport, isWakePhrase, JARVIS_VISUALS, type JarvisAction, type JarvisServerStats, type JarvisSnapshot, type JarvisVisual, type SimMonth, type SimResult } from "~/lib/jarvis";
import { announcements, isRedAlert, pageName, type Announcement, type AnnounceState } from "~/lib/hot-leads";
import { speakable } from "~/lib/speakable";
import { Search, UserPlus, Timer, CreditCard, PartyPopper, Radio, Flame, DollarSign, X, Volume2, VolumeX, ScanEye, Mic, TrendingUp, Smartphone, Users, Eye } from "lucide-react";
import type { AppStats, AppWindowCounts } from "~/lib/app-stats";
import { dollars, weekGrowthLabel, type InvestorNumbers } from "~/lib/investor-numbers";
import { getCurrentUser } from "~/lib/auth";
import { TRIAL_DAYS } from "~/lib/trial";
import { AdminHeader, AdminTabs, MrrScoreboard, SectionError, SectionLoading } from "~/components/AdminShared";
import { MoneyTrail } from "~/components/admin/MoneyTrail";
import { OverviewBoard } from "~/components/admin/OverviewBoard";
import { DailyPosts } from "~/components/admin/DailyPosts";
import { AgencyPosts } from "~/components/admin/AgencyPosts";
import { EmailResults } from "~/components/admin/EmailResults";
import {
  agoLabel,
  dotOffset,
  isRecentSearch,
  moneySteps,
  trialsEndingWithin,
  mapTone,
  timeLeftLabel,
  trialFractionLeft,
  type FeedItem,
  type FeedKind,
  type MapTone,
  type MoneyStats,
  type OnlineVisitor,
  type StateSearchStat,
  type TodayStats,
  type TrialCard,
  type TrialHeat,
  type TrendDay,
  dayChange,
  matchCount,
  trendPaths,
  bidOpensNote,
  chatgptNote,
} from "~/lib/live-console";
import type { TrackedVisitor, VisitorTrail } from "~/lib/scraper-watch";

/**
 * /admin/live — the owner console's live activity feed and trial countdown
 * board (owner 2026-10-19: "do 2,3"). Data: /api/admin/live-console, polled
 * every 15 seconds. New feed rows slide in; money rows glow.
 */

interface LiveData {
  generatedAt: string;
  map: StateSearchStat[];
  onlineCount: number;
  scannersHidden?: number;
  online: OnlineVisitor[];
  tracked?: TrackedVisitor[];
  feed: FeedItem[];
  trials: TrialCard[];
  money?: MoneyStats | null;
  /** Paid Stripe checkouts in the last 48 hours; null when Stripe could not be read. */
  paid48h?: number | null;
  /** The top strip: today vs yesterday (owner 2026-11-03 rework). */
  today?: TodayStats | null;
  /** Investor numbers (owner 2026-11-04). */
  investor?: InvestorNumbers | null;
  /** The Contrax app: installs and alerts (owner 2026-11-07). */
  app?: AppStats | null;
  /** People and searches on each of the last 14 Eastern days (owner 2026-11-16). */
  trend?: TrendDay[];
}

const POLL_MS = 15_000;

const KIND_STYLE: Record<FeedKind, { icon: typeof Search; color: string; label: string }> = {
  search: { icon: Search, color: "#38bdf8", label: "Search" },
  signup: { icon: UserPlus, color: "#a78bfa", label: "Signup" },
  trial: { icon: Timer, color: "#34d399", label: "Trial" },
  checkout: { icon: CreditCard, color: "#fbbf24", label: "Checkout" },
  purchase: { icon: PartyPopper, color: "#f472b6", label: "Purchase" },
};

const HEAT_STYLE: Record<TrialHeat, { label: string; color: string }> = {
  hot: { label: "🔥 Hot", color: "#f97316" },
  warm: { label: "🌤 Warming", color: "#facc15" },
  cold: { label: "🧊 Cold", color: "#60a5fa" },
};

function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

function CountdownRing({ fraction, color }: { fraction: number; color: string }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  return (
    <svg width="84" height="84" viewBox="0 0 84 84" aria-hidden="true" className="live-ring">
      <circle cx="42" cy="42" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="7" />
      <circle
        cx="42"
        cy="42"
        r={r}
        fill="none"
        stroke={color}
        strokeWidth="7"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - fraction)}
        transform="rotate(-90 42 42)"
        style={{ transition: "stroke-dashoffset 1s linear", filter: `drop-shadow(0 0 6px ${color})` }}
      />
    </svg>
  );
}

function FeedRow({ item, now, fresh }: { item: FeedItem; now: number; fresh: boolean }) {
  const s = KIND_STYLE[item.kind];
  const Icon = s.icon;
  const zero = item.kind === "search" && item.detail === "0 matches";
  return (
    <li className={`live-row ${fresh ? "is-fresh" : ""} ${item.money ? "is-money" : ""}`} style={{ ["--kind" as string]: s.color }}>
      <span className="live-icon relative">
        <Icon size={16} aria-hidden="true" />
        {fresh && item.money ? <Confetti /> : null}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-white">
          {item.place ? <span className="text-slate-300">{item.place} · </span> : null}
          {item.title}
        </p>
        {item.detail ? (
          <p className={`text-xs ${zero ? "font-semibold text-rose-400" : "text-slate-400"}`}>{item.detail}</p>
        ) : null}
      </div>
      <span className="shrink-0 text-xs text-slate-500" title={new Date(item.at).toLocaleString()}>{agoLabel(item.at, now)}</span>
    </li>
  );
}

const CONFETTI = ["#fbbf24", "#f472b6", "#34d399", "#38bdf8", "#a78bfa", "#fb7185", "#facc15", "#22d3ee"];

/** A one-shot confetti burst for a money row that just arrived. */
function Confetti() {
  return (
    <span className="live-confetti" aria-hidden="true">
      {CONFETTI.concat(CONFETTI).map((c, i) => (
        <i key={i} style={{ background: c, ["--a" as string]: `${(i * 360) / 16}deg`, ["--d" as string]: `${28 + (i % 4) * 10}px` }} />
      ))}
    </span>
  );
}

const TONE_COLOR: Record<MapTone, string> = {
  none: "#1e293b",
  found: "#10b981",
  mixed: "#f59e0b",
  empty: "#f43f5e",
};

interface UsMapData {
  viewBox: string;
  states: Record<string, string>;
  label: Record<string, [number, number]>;
}

/** State outlines from /us-states-albers.json (us-atlas, US Census shapes), fetched once. */
function useUsMap() {
  const [map, setMap] = useState<UsMapData | null>(null);
  useEffect(() => {
    let stop = false;
    fetch("/us-states-albers.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!stop && d) setMap(d as UsMapData); })
      .catch(() => {});
    return () => { stop = true; };
  }, []);
  return map;
}

/** A real US map; color = how each state's searches went, pulse = searched in the last 15 minutes. */
function SearchMap({ stats, visitors, now, onChat }: { stats: StateSearchStat[]; visitors: OnlineVisitor[]; now: number; onChat: (v: OnlineVisitor) => void }) {
  const us = useUsMap();
  const byState = new Map(stats.map((s) => [s.state, s]));
  return (
    <div>
      {us ? (
        <svg viewBox={us.viewBox} className="live-usmap" role="img" aria-label="Searches by state, last 48 hours">
          {Object.entries(us.states).map(([code, d]) => {
            const stat = byState.get(code);
            const tone = mapTone(stat);
            return (
              <path
                key={code}
                d={d}
                className={`live-state ${tone !== "none" ? "is-on" : ""} ${isRecentSearch(stat, now) ? "is-recent" : ""}`}
                style={{ ["--tone" as string]: TONE_COLOR[tone] }}
              >
                <title>
                  {stat
                    ? `${code}: ${stat.searches} search${stat.searches === 1 ? "" : "es"}, ${stat.zero} with 0 matches, last ${agoLabel(stat.lastAt, now)}`
                    : `${code}: no searches`}
                </title>
              </path>
            );
          })}
          {stats.map((s) => {
            const at = us.label[s.state];
            if (!at) return null;
            return (
              <g key={s.state} className="live-state-badge" transform={`translate(${at[0]} ${at[1]})`}>
                <circle r="15" />
                <text y="1" textAnchor="middle" dominantBaseline="middle">{s.searches}</text>
              </g>
            );
          })}
          {(() => {
            // Live visitors: a glowing dot per person at their city when the
            // coordinates are known (owner 2026-10-21: San Jose sat in the
            // middle of California), else above their state's center; dots on
            // the same spot spread in a small spiral.
            const seen = new Map<string, number>();
            return visitors.map((v) => {
              const center = v.state ? us.label[v.state] : undefined;
              if (!v.state || (!v.point && !center)) return null;
              const [x, y] = v.point ?? [center![0], center![1] - 22];
              const spot = v.point ? `${Math.round(x / 8)},${Math.round(y / 8)}` : v.state;
              const i = seen.get(spot) ?? 0;
              seen.set(spot, i + 1);
              const [dx, dy] = dotOffset(i);
              return (
                <g
                  key={v.visitorKey}
                  className={`live-visitor-dot cursor-pointer${v.lead?.level === "hot" ? " is-hot" : ""}`}
                  transform={`translate(${x + dx} ${y + dy})`}
                  onClick={() => onChat(v)}
                >
                  <circle className="live-visitor-ring" r="7" />
                  <circle r="6" />
                  <title>{`${v.place ?? v.state} · on ${v.path} · ${agoLabel(v.at, now)} · click for their trail`}</title>
                </g>
              );
            });
          })()}
        </svg>
      ) : (
        <div className="live-usmap-loading">Loading map…</div>
      )}
      <p className="mt-2 flex flex-wrap gap-3 text-[11px] text-slate-400">
        <span><i className="live-key" style={{ background: TONE_COLOR.found }} /> found bids</span>
        <span><i className="live-key" style={{ background: TONE_COLOR.mixed }} /> some empty</span>
        <span><i className="live-key" style={{ background: TONE_COLOR.empty }} /> all 0 matches</span>
        <span><i className="live-key" style={{ background: "#22d3ee", borderRadius: 999 }} /> on the site now</span>
        <span><i className="live-key" style={{ background: "#f43f5e", borderRadius: 999 }} /> hot lead</span>
        <span>Number = searches · pulsing = last 15 min · hover for details</span>
      </p>
    </div>
  );
}

function OnlineNow({ count, visitors, now, hidden, onTrack }: { count: number; visitors: OnlineVisitor[]; now: number; hidden: number; onTrack: (v: OnlineVisitor) => void }) {
  return (
    <div className="live-online">
      <div className="flex items-baseline gap-3">
        <span className="live-online-count">{count}</span>
        <span className="text-sm text-slate-300">on the site right now<br /><span className="text-xs text-slate-500">tap one to see their trail</span></span>
      </div>
      {hidden > 0 ? (
        <p className="mt-2 text-xs text-slate-500">
          {hidden} email link scanner{hidden === 1 ? "" : "s"} hidden (same page, same minute, or a data-center town)
        </p>
      ) : null}
      {visitors.length ? (
        <ul className="mt-3 space-y-1.5">
          {visitors.map((v) => (
            <li key={v.visitorKey} className="flex items-center gap-2 text-xs">
              <span className="live-dot shrink-0" aria-hidden="true" />
              <span className="truncate text-slate-200">{v.place ?? "Unknown location"}</span>
              <span className="truncate font-mono text-sky-300">{v.path}</span>
              <span className="ml-auto shrink-0 text-slate-500">{agoLabel(v.at, now)}</span>
              <button type="button" onClick={() => onTrack(v)} className={`live-track${v.tracked ? " is-on" : ""}`} title="See what this visitor is doing and keep tabs on them">
                <ScanEye size={12} aria-hidden="true" /> {v.tracked ? "Tracked" : "Track"}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-xs text-slate-500">Nobody right now.</p>
      )}
    </div>
  );
}

/** Scraper tracker list (src/lib/scraper-watch.ts): pinned visitors, live or not. */
function TrackedList({ tracked, now, onOpen }: { tracked: TrackedVisitor[]; now: number; onOpen: (vid: string, label: string) => void }) {
  if (!tracked.length) return null;
  return (
    <div className="mt-4">
      <p className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-400">
        <ScanEye size={13} aria-hidden="true" /> Tracked · {tracked.length}
      </p>
      <ul className="space-y-1.5">
        {tracked.map((t) => {
          const label = `${t.place ?? "Unknown location"}${t.country && t.country !== "US" ? ` (${t.country})` : ""}`;
          return (
            <li key={t.vid}>
              <button type="button" onClick={() => onOpen(t.vid, label)} className="live-tracked-row">
                <span className={`h-2 w-2 shrink-0 rounded-full ${t.online ? "bg-emerald-400" : "bg-slate-600"}`} aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate text-left text-slate-200">
                  {label}
                  {t.note ? <span className="text-slate-500"> · {t.note}</span> : null}
                </span>
                {t.returned ? <span className="shrink-0 text-[10px] font-bold uppercase text-amber-300">came back</span> : null}
                <span className="shrink-0 text-slate-500">{t.online ? "on now" : agoLabel(t.lastSeen, now)}</span>
                <span className="shrink-0 text-slate-500">{t.views24h} views/24h</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** One visitor's trail: what they hit, how fast, from where, and which bot signals fired. */
function TrackDrawer({ vid, label, onClose, onChanged }: { vid: string; label: string; onClose: () => void; onChanged: () => void }) {
  const [trail, setTrail] = useState<VisitorTrail | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const now = useNow(1000);

  const load = useCallback(() => {
    fetch(`/api/admin/track-visitor?vid=${encodeURIComponent(vid)}`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || "Could not load this visitor");
        setTrail(d as VisitorTrail);
        setError("");
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load this visitor"));
  }, [vid]);
  useEffect(() => {
    load();
    return pollWhileVisible(load, POLL_MS);
  }, [load]);

  const block = async () => {
    if (!trail || saving) return;
    if (!trail.ipBlocked && !window.confirm(`Block ${trail.ip ?? "this IP"} from the whole site? Anyone on that address is refused for 30 days (they see an email address to reach you). Takes effect within a minute. Addresses a signed-in member uses can't be blocked.`)) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/track-visitor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vid, action: trail.ipBlocked ? "unblock" : "block", note: note || "blocked" }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Could not save the block");
      load();
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the block");
    } finally {
      setSaving(false);
    }
  };

  const toggle = async () => {
    if (!trail || saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/track-visitor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vid, action: trail.tracked ? "untrack" : "track", note: note || (trail.likelyScraper ? "likely scraper" : "") }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Could not save");
      load();
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <aside className="live-chat-drawer" aria-label="Visitor trail">
      <header className="flex items-start justify-between gap-2 border-b border-slate-700/60 px-4 py-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-bold text-white">
            <ScanEye size={15} aria-hidden="true" /> Visitor trail
          </p>
          <p className="truncate text-xs text-slate-400">{label}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white">
          <X size={18} />
        </button>
      </header>
      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-3 text-xs">
        {error ? <p className="text-rose-300">{error}</p> : null}
        {!trail ? (
          !error ? <p className="text-slate-500">Loading…</p> : null
        ) : (
          <>
            <div className={`rounded-xl border px-3 py-2 ${trail.likelyScraper ? "border-rose-500/40 bg-rose-500/10" : "border-slate-700 bg-slate-800/40"}`}>
              <p className={`text-sm font-bold ${trail.likelyScraper ? "text-rose-200" : "text-slate-200"}`}>
                {trail.likelyScraper ? "Likely a scraper" : trail.signals.length ? "Some bot signals" : "Looks like a person"}
              </p>
              {trail.signals.length ? (
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-300">
                  {trail.signals.map((sig) => <li key={sig.key}>{sig.label}</li>)}
                </ul>
              ) : (
                <p className="mt-1 text-slate-400">No bot signals so far.</p>
              )}
            </div>

            {/* Who it is, when they signed in to their own account (owner 2026-11-08: "I want to know who people are"). */}
            {trail.account ? (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2">
                <p className="text-sm font-bold text-emerald-200">Signed in: {trail.account.company || trail.account.email}</p>
                <p className="mt-0.5 break-all text-slate-200">{trail.account.email}</p>
                <p className="mt-0.5 text-slate-400">
                  {trail.account.paid ? "Paid member" : "No paid plan"}
                  {trail.account.signedUp ? ` · account made ${agoLabel(trail.account.signedUp, now)}` : ""}
                </p>
              </div>
            ) : (
              <p className="text-slate-500">Not signed in. Their name shows here once they sign in to a Contrax account.</p>
            )}

            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
              <dt className="text-slate-500">Where</dt><dd className="text-slate-200">{trail.place ?? "Unknown"}{trail.country ? ` · ${trail.country}` : ""} <span className="text-slate-500">(from IP, approximate)</span></dd>
              <dt className="text-slate-500">IP</dt><dd className="font-mono text-slate-200">{trail.ip ?? "not kept"}{trail.ipBlocked ? <span className="ml-1 font-sans text-[10px] font-bold uppercase text-rose-300">blocked</span> : null}{trail.sameIpVisitors ? <span className="text-slate-500"> · {trail.sameIpVisitors} other id{trail.sameIpVisitors === 1 ? "" : "s"} today</span> : null}</dd>
              <dt className="text-slate-500">Browser</dt><dd className="text-slate-200">{[trail.browser, trail.device].filter(Boolean).join(" · ") || "Unknown"}</dd>
              <dt className="text-slate-500">First seen</dt><dd className="text-slate-200">{agoLabel(trail.firstSeen, now)}</dd>
              <dt className="text-slate-500">Last seen</dt><dd className="text-slate-200">{agoLabel(trail.lastSeen, now)}</dd>
              <dt className="text-slate-500">Came from</dt><dd className="text-slate-200">{trail.cameFrom ?? "Unknown"}</dd>
              <dt className="text-slate-500">Pages</dt><dd className="text-slate-200">{trail.viewsTotal} total · {trail.viewsHour} this hour{trail.medianGap !== null ? ` · ~${Math.round(trail.medianGap)}s apart` : ""}</dd>
            </dl>
            {trail.userAgent ? <p className="break-all font-mono text-[10px] leading-relaxed text-slate-500">{trail.userAgent}</p> : null}

            <div>
              <p className="mb-1 font-bold uppercase tracking-wide text-slate-400">Pages hit</p>
              <ul className="space-y-0.5">
                {trail.pages.map((p) => (
                  <li key={p.path} className="flex gap-2">
                    <span className="min-w-0 flex-1 truncate font-mono text-sky-300">{p.path}</span>
                    <span className="shrink-0 text-slate-400">×{p.views}</span>
                    <span className="shrink-0 text-slate-500">{agoLabel(p.lastAt, now)}</span>
                  </li>
                ))}
              </ul>
            </div>

            {trail.searches.length ? (
              <div>
                <p className="mb-1 font-bold uppercase tracking-wide text-slate-400">Radar searches</p>
                <ul className="space-y-0.5">
                  {trail.searches.map((r, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="min-w-0 flex-1 truncate text-slate-200">{r.trade}{r.state ? ` · ${r.state}` : ""}</span>
                      <span className="shrink-0 text-slate-400">{r.matched} match{r.matched === 1 ? "" : "es"}</span>
                      <span className="shrink-0 text-slate-500">{agoLabel(r.at, now)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        )}
      </div>
      {trail ? (
        <div className="flex items-center gap-2 border-t border-slate-700/60 px-3 py-3">
          {!trail.tracked ? (
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={trail.likelyScraper ? "likely scraper" : "Note (optional)"}
              maxLength={200}
              className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
            />
          ) : (
            <p className="min-w-0 flex-1 truncate text-xs text-slate-400">Tracked {agoLabel(trail.trackedAt, now)}{trail.note ? ` · ${trail.note}` : ""}</p>
          )}
          {trail.ip ? (
            <button type="button" onClick={block} disabled={saving} className={`live-block${trail.ipBlocked ? " is-on" : ""}`} title="Block or unblock this visitor's IP across the whole site">
              {trail.ipBlocked ? "Unblock IP" : "Block IP"}
            </button>
          ) : null}
          <button type="button" onClick={toggle} disabled={saving} className={`live-track${trail.tracked ? " is-on" : ""} !px-3 !py-1.5 !text-xs`}>
            <ScanEye size={13} aria-hidden="true" /> {trail.tracked ? "Stop tracking" : "Track"}
          </button>
        </div>
      ) : null}
    </aside>
  );
}


/**
 * Money panel (owner 2026-10-20): who pays now, which trials end in the next
 * 3 days, and the last 7 days from the plan pages to Stripe checkout.
 */
function MoneyPanel({ money, trials, now }: { money: MoneyStats; trials: TrialCard[]; now: number }) {
  const ending = trialsEndingWithin(trials, 3, now);
  const steps = moneySteps(money);
  return (
    <div className="live-money">
      <div className="flex flex-wrap items-stretch gap-3">
        <div className="live-money-paying">
          <span className="text-3xl font-extrabold text-amber-300">{money.payingNow}</span>
          <span className="text-[11px] uppercase tracking-wide text-slate-400">paying now</span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Last 7 days · unique visitors</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {steps.map((st, i) => (
              <span key={st.label} className="flex items-center gap-2">
                {i > 0 ? <span aria-hidden="true" className="text-slate-500">→</span> : null}
                <span className="live-money-step">
                  <b className={st.value > 0 ? "text-white" : "text-slate-500"}>{st.value}</b> {st.label}
                </span>
              </span>
            ))}
          </div>
          {money.starterPass ? (
            <p className="mt-2 text-xs text-slate-300">
              <b className="text-amber-300">$9 for 30 days:</b> {money.starterPass.bought} bought · {money.starterPass.activeNow} active now ·{" "}
              {money.starterPass.continued} continued monthly · {money.starterPass.ended} ended
            </p>
          ) : null}
          {money.signinRequired || money.failed ? (
            <p className="mt-2 text-xs text-slate-400">
              {money.signinRequired ? `${money.signinRequired} clicked buy signed out and were sent to sign up. ` : ""}
              {money.failed ? <span className="text-rose-300">{money.failed} hit a checkout error.</span> : null}
            </p>
          ) : null}
        </div>
      </div>
      <div className="mt-4">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Trials ending in the next 3 days</p>
        {ending.length ? (
          <ul className="mt-2 space-y-1">
            {ending.map((t) => (
              <li key={t.userId} className="flex items-center justify-between gap-3 text-sm">
                <span className="truncate text-white">{t.email}</span>
                <span className="shrink-0 font-semibold text-amber-300">{timeLeftLabel(new Date(t.endsAt).getTime() - now)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-slate-500">None.</p>
        )}
      </div>
    </div>
  );
}

/**
 * Investor numbers (owner 2026-11-04: "yes add the investor numbers panel"):
 * the figures an early-stage valuation rests on, in plain words.
 */
function InvestorPanel({ n }: { n: InvestorNumbers }) {
  const growth = weekGrowthLabel(n.sales7d, n.salesPrev7d);
  const renewal = n.renewal.rate == null ? "No passes ended yet" : Math.round(n.renewal.rate * 100) + "% renew";
  const tiles: { label: string; value: string; note: string }[] = [
    { label: "Paying customers", value: String(n.payingCustomers), note: "running $9 passes + subscriptions" },
    { label: "Monthly recurring", value: dollars(n.mrr), note: "active subscriptions x monthly price" },
    { label: "Revenue, 30 days", value: dollars(n.revenue30d), note: "real paid checkouts" },
    { label: "Sales this week", value: String(n.sales7d), note: growth === "new" ? "first sales vs last week" : growth + " vs last week (" + n.salesPrev7d + ")" },
    { label: "Renewal", value: renewal, note: n.renewal.continued + " went on monthly · " + n.renewal.ended + " ended" },
    { label: "Customers ever", value: String(n.customersEver), note: "everyone who has paid" },
  ];
  return (
    <div className="grid grid-cols-2 gap-2">
      {tiles.map((t) => (
        <div key={t.label} className="rounded-xl border border-slate-700/60 bg-slate-900/70 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{t.label}</p>
          <p className="mt-1 text-xl font-extrabold text-emerald-300">{t.value}</p>
          <p className="mt-0.5 text-[11px] leading-snug text-slate-500">{t.note}</p>
        </div>
      ))}
    </div>
  );
}

/**
 * The App card (owner 2026-11-07: "Is there a way to track downloads of the
 * app?"). Installs = Android's install event, or the first open from the home
 * screen on iPhone (Apple gives no install event). Counts only.
 */
function AppPanel({ app }: { app: AppStats }) {
  const cols: { key: "today" | "week" | "sinceLaunch"; label: string }[] = [
    { key: "today", label: "Today" },
    { key: "week", label: "7 days" },
    { key: "sinceLaunch", label: "Since launch" },
  ];
  const rows: { label: string; value: (w: AppWindowCounts) => number; note?: string }[] = [
    { label: "Installs", value: (w) => w.installs },
    { label: "  iPhone", value: (w) => w.iphone },
    { label: "  Android", value: (w) => w.android },
    { label: "Opened the app page", value: (w) => w.opened },
    { label: "Clicked an app link", value: (w) => w.linkClicks, note: "homepage, bid page or phone banner" },
    { label: "Tapped $9 for alerts", value: (w) => w.starterClicks },
    { label: "Turned alerts on", value: (w) => w.alertsTurnedOn },
  ];
  return (
    <div>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl border border-slate-700/60 bg-slate-900/70 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Installs</p>
          <p className="mt-1 text-2xl font-extrabold text-amber-300">{app.sinceLaunch.installs}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">{app.today.installs} today</p>
        </div>
        <div className="rounded-xl border border-slate-700/60 bg-slate-900/70 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Phones with alerts on</p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-300">{app.alertsOnNow}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">paid members only</p>
        </div>
      </div>
      <table className="mt-4 w-full text-sm">
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
            <th className="py-1 font-semibold" />
            {cols.map((c) => (
              <th key={c.key} className="py-1 text-right font-semibold">{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="border-t border-slate-800">
              <td className={`py-1.5 ${r.label.startsWith("  ") ? "pl-4 text-slate-400" : "text-slate-200"}`}>
                {r.label.trim()}
                {r.note ? <span className="block text-[11px] text-slate-500">{r.note}</span> : null}
              </td>
              {cols.map((c) => (
                <td key={c.key} className="py-1.5 text-right font-semibold text-white">{r.value(app[c.key])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-[11px] leading-snug text-slate-500">
        An install is Android&apos;s install signal, or the first time Contrax opens from an iPhone home screen (Apple sends no install signal). People, not taps; bots, test traffic and your own visits are left out.
      </p>
    </div>
  );
}

function TrialTile({ t, now }: { t: TrialCard; now: number }) {
  const msLeft = new Date(t.endsAt).getTime() - now;
  const fraction = trialFractionLeft(msLeft, TRIAL_DAYS);
  const heat = HEAT_STYLE[t.heat];
  const ringColor = fraction < 0.25 ? "#f43f5e" : fraction < 0.6 ? "#fbbf24" : "#34d399";
  return (
    <article className="live-trial">
      <div className="relative shrink-0">
        <CountdownRing fraction={fraction} color={ringColor} />
        <span className="absolute inset-0 flex flex-col items-center justify-center text-center text-[11px] font-bold leading-tight text-white">
          <span>{timeLeftLabel(msLeft).replace(" left", "")}</span>
          {msLeft > 0 ? <span className="font-normal text-slate-400">left</span> : null}
        </span>
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate text-sm font-semibold text-white" title={t.email}>{t.email}</p>
          <span className="live-heat" style={{ color: heat.color, borderColor: heat.color }}>{heat.label}</span>
        </div>
        <p className="text-xs text-slate-400">
          Last seen {agoLabel(t.lastSeen, now)} · {t.visits7d} visit{t.visits7d === 1 ? "" : "s"} this week
        </p>
        <p className="text-xs text-slate-400">
          Trade: {t.trade ? <span className="text-slate-200">{t.trade}</span> : <span className="text-rose-400">not set</span>}
          {" · "}
          {t.stateCount} state{t.stateCount === 1 ? "" : "s"}
        </p>
        {t.searches.length ? (
          <ul className="flex flex-wrap gap-1 pt-1">
            {t.searches.map((s, i) => (
              <li key={i} className={`live-chip ${s.matched === 0 ? "is-zero" : ""}`}>
                {s.trade}{s.state ? ` · ${s.state}` : ""} → {s.matched}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-slate-500">No saved searches yet</p>
        )}
      </div>
    </article>
  );
}

const VOICE_KEY = "contrax_live_voice";

/** Short tones before each spoken line (WebAudio, no sound files). */
function playTone(ctx: AudioContext, tone: Announcement["tone"]) {
  const notes: [number, number][] =
    tone === "money" ? [[1318, 0], [1760, 0.09], [2093, 0.18]] : tone === "hot" ? [[523, 0], [784, 0.12]] : [[880, 0]];
  for (const [freq, delay] of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = tone === "money" ? "triangle" : "sine";
    osc.frequency.value = freq;
    const t = ctx.currentTime + delay;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.18, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.25);
  }
}

/** Red Alert siren: two rising-and-falling wails, about 1.6 seconds. */
function playSiren(ctx: AudioContext) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sawtooth";
  const t = ctx.currentTime;
  for (let i = 0; i < 2; i++) {
    osc.frequency.setValueAtTime(620, t + i * 0.8);
    osc.frequency.linearRampToValueAtTime(1180, t + i * 0.8 + 0.4);
    osc.frequency.linearRampToValueAtTime(620, t + i * 0.8 + 0.8);
  }
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.12, t + 0.05);
  gain.gain.setValueAtTime(0.12, t + 1.5);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 1.65);
}

/**
 * Voice Announcer: Mission Control reads new activity out loud. Off until the
 * owner clicks the button (browsers only allow sound after a click); the
 * choice is remembered on this device.
 */
function useVoiceAnnouncer() {
  const [on, setOn] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const queue = useRef<Announcement[]>([]);
  const speaking = useRef(false);
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;

  useEffect(() => {
    try {
      if (localStorage.getItem(VOICE_KEY) === "on") setOn(true);
    } catch {
      /* storage blocked */
    }
  }, []);

  // Voice remembered as "on" after a reload: the siren's AudioContext only
  // exists after a click (browsers block sound until then), so the Red Alert
  // siren stayed silent until voice was toggled off and on (owner 2026-10-27:
  // "make an alarm sound for a hot lead"). Unlock it on the first click or key.
  useEffect(() => {
    if (!on || audio.current) return;
    const unlock = () => {
      try {
        audio.current ??= new AudioContext();
        audio.current.resume().catch(() => {});
      } catch {
        /* no WebAudio */
      }
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, [on]);

  const next = () => {
    const line = queue.current.shift();
    if (!line) {
      speaking.current = false;
      return;
    }
    speaking.current = true;
    if (audio.current) {
      if (audio.current.state === "suspended") audio.current.resume().catch(() => {});
      playTone(audio.current, line.tone);
    }
    setTimeout(() => {
      speakNatural(line.text).then(() => setTimeout(next, 400));
    }, 350);
  };

  const say = (lines: Announcement[]) => {
    if (!on || !supported || !lines.length) return;
    // A tab left open in the background shouldn't build up a backlog.
    queue.current = [...queue.current, ...lines].slice(-8);
    if (speaking.current) return;
    // Red Alert: the siren first, then the words.
    if (audio.current && lines.some(isRedAlert)) {
      speaking.current = true;
      if (audio.current.state === "suspended") audio.current.resume().catch(() => {});
      playSiren(audio.current);
      setTimeout(next, 1700);
    } else {
      next();
    }
  };

  const toggle = () => {
    const v = !on;
    setOn(v);
    try {
      localStorage.setItem(VOICE_KEY, v ? "on" : "off");
    } catch {
      /* storage blocked */
    }
    if (v) {
      try {
        audio.current ??= new AudioContext();
        audio.current.resume().catch(() => {});
      } catch {
        /* no WebAudio */
      }
      queue.current = [{ text: "Voice announcer on. I'll tell you when something happens.", tone: "blip" }];
      speaking.current = false;
      next();
    } else {
      queue.current = [];
      speaking.current = false;
      if (supported) window.speechSynthesis.cancel();
    }
  };

  return { on, toggle, say, supported };
}

function VoiceToggle({ on, onToggle, supported }: { on: boolean; onToggle: () => void; supported: boolean }) {
  if (!supported) return null;
  return (
    <button type="button" onClick={onToggle} className={`live-voice ${on ? "live-voice-on" : ""}`} aria-pressed={on} title="Mission Control reads new activity out loud">
      {on ? <Volume2 size={15} aria-hidden="true" /> : <VolumeX size={15} aria-hidden="true" />}
      {on ? "Voice on" : "Turn on voice"}
      {on ? <span className="live-voice-bars" aria-hidden="true"><i /><i /><i /></span> : null}
    </button>
  );
}

/**
 * Red Alert Mode: a sale, a checkout or a visitor who just turned hot flashes
 * the whole screen red with an INCOMING banner (siren too when the voice is
 * on). Closes itself after 30 seconds.
 */
function RedAlert({ alert, more, visitor, onSayHi, onClose }: { alert: Announcement; more: number; visitor: OnlineVisitor | null; onSayHi: (v: OnlineVisitor) => void; onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 30_000);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const title = document.title;
    let flip = false;
    const blink = setInterval(() => {
      flip = !flip;
      document.title = flip ? "🚨 INCOMING" : title;
    }, 900);
    return () => {
      clearTimeout(t);
      clearInterval(blink);
      document.title = title;
      window.removeEventListener("keydown", onKey);
    };
  }, [alert, onClose]);
  const money = alert.tone === "money";
  return (
    <div className={`live-redalert ${money ? "live-redalert-money" : ""}`} role="alertdialog" aria-live="assertive" aria-label="Red alert">
      <div className="live-redalert-card">
        <p className="live-redalert-kicker">🚨 {money ? "Money incoming" : "Hot lead incoming"} 🚨</p>
        <p className="live-redalert-title">INCOMING</p>
        <p className="live-redalert-text">{alert.text}</p>
        {visitor?.lead?.reasons.length ? <p className="live-redalert-sub">{visitor.lead.reasons.join(" · ")}</p> : null}
        {more > 0 ? <p className="live-redalert-sub">+{more} more alert{more === 1 ? "" : "s"}</p> : null}
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          {visitor ? (
            <button type="button" className="live-redalert-go" onClick={() => onSayHi(visitor)}>
              <ScanEye size={16} aria-hidden="true" /> See what they're doing
            </button>
          ) : null}
          <button type="button" className="live-redalert-close" onClick={onClose}>
            {visitor ? "Not now" : "Got it"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** What Mission Control shows, trimmed for Jarvis. */
function jarvisSnapshot(data: LiveData, now: number): JarvisSnapshot {
  return {
    onlineCount: data.onlineCount,
    online: data.online
      .filter((v) => v.lead)
      .sort((a, b) => b.lead!.score - a.lead!.score)
      .slice(0, 15)
      .map((v) => ({ vid: v.vid, place: v.place, page: pageName(v.path), path: v.path.slice(0, 120), score: v.lead!.score, level: v.lead!.level, reasons: v.lead!.reasons })),
    feed: data.feed.slice(0, 25).map((f) => ({ kind: f.kind, title: f.title, place: f.place, detail: f.detail, minutesAgo: Math.round((now - new Date(f.at).getTime()) / 60_000) })),
    trials: data.trials.slice(0, 15).map((t) => ({
      who: t.email.split("@")[0],
      hoursLeft: Math.round((new Date(t.endsAt).getTime() - now) / 3_600_000),
      heat: t.heat,
      trade: t.trade,
      visits7d: t.visits7d,
    })),
    money: data.money ? { payingNow: data.money.payingNow, sawPlans: data.money.sawPlans, clickedBuy: data.money.clickedBuy, openedCheckout: data.money.openedCheckout } : null,
  };
}

type JarvisState = "idle" | "listening" | "thinking" | "speaking";
interface JarvisTurn {
  role: "user" | "assistant";
  content: string;
}
type Recognizer = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start: () => void;
  stop: () => void;
};
const WAKE_KEY = "contrax_jarvis_wake";

function makeRecognizer(): Recognizer | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognizer; webkitSpeechRecognition?: new () => Recognizer };
  const R = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!R) return null;
  const r = new R();
  r.lang = "en-US";
  r.interimResults = false;
  return r;
}

/**
 * The browser's own voice, used only when the AI voice can't play: the most natural English
 * female voice it has (owner 2026-11-08: "the voice of a sexy sounding female"). "Natural"/"Online"
 * voices (Edge) and Samantha/Ava (Apple) sound far less robotic than the defaults.
 */
function jarvisVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.startsWith("en"));
  return (
    voices.find((v) => /(aria|jenny|michelle|ava|emma|sonia|libby).*(natural|online)/i.test(v.name)) ??
    voices.find((v) => /^(ava|samantha|allison|susan|serena|karen|moira|tessa)\b/i.test(v.name)) ??
    voices.find((v) => /google us english|google uk english female|zira|female/i.test(v.name)) ??
    voices.find((v) => v.lang === "en-US") ??
    voices[0] ??
    null
  );
}

/**
 * Say one line in Mission Control's AI voice (/api/admin/jarvis-voice), else in the browser's own
 * voice (owner 2026-11-08: the activity announcer used the browser default and "sounds too
 * robotic"). State codes are spelled out either way ("Hampton, VA" → "Hampton, Virginia").
 */
async function speakNatural(text: string, rate = 1): Promise<void> {
  const words = speakable(text);
  let src = "";
  try {
    const res = await fetch("/api/admin/jarvis-voice", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: words }) });
    if (res.ok) src = URL.createObjectURL(await res.blob());
  } catch {
    /* fall back below */
  }
  const browserVoice = () =>
    new Promise<void>((done) => {
      if (!("speechSynthesis" in window)) return done();
      const u = new SpeechSynthesisUtterance(words);
      const v = jarvisVoice();
      if (v) u.voice = v;
      u.rate = rate;
      u.onend = u.onerror = () => done();
      window.speechSynthesis.speak(u);
    });
  if (!src) return browserVoice();
  const audio = new Audio(src);
  await new Promise<void>((done) => {
    audio.onended = audio.onerror = () => {
      URL.revokeObjectURL(src);
      done();
    };
    audio.play().catch(() => {
      URL.revokeObjectURL(src);
      browserVoice().then(done);
    });
  });
}

/**
 * Jarvis: ask Mission Control anything out loud (or type it). Click the
 * reactor (or press J) to talk; "Wake word" keeps listening for "Jarvis…".
 * Answers come from /api/admin/jarvis and are spoken back.
 */
/** A "show me" display: what the server looked up (map draws from the page's data). */
interface HoloVisual {
  kind: JarvisVisual | "simulation";
  days: number;
  rows?: unknown;
}

const HOLO_TITLES: Record<HoloVisual["kind"], string> = {
  simulation: "Simulation",
  map: "Live map",
  funnel: "Funnel",
  traffic: "Visitors per day",
  sources: "Traffic sources",
  pages: "Top pages",
  searches: "Top searches",
};

/** Horizontal glowing bars, growing in one after another. */
function HoloBars({ items }: { items: { label: string; value: number; sub?: string }[] }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  if (!items.length) return <p className="text-center text-cyan-200">No data for this period.</p>;
  return (
    <ul className="space-y-2.5">
      {items.map((it, i) => (
        <li key={it.label + i} className="holo-row" style={{ animationDelay: `${i * 90}ms` }}>
          <div className="flex justify-between gap-3 text-sm">
            <span className="truncate text-cyan-50">{it.label}</span>
            <span className="shrink-0 font-bold text-cyan-200">{it.value.toLocaleString("en-US")}{it.sub ? <span className="ml-1 font-normal text-cyan-400">{it.sub}</span> : null}</span>
          </div>
          <div className="holo-track">
            <div className="holo-fill" style={{ width: `${Math.max(2, (it.value / max) * 100)}%`, animationDelay: `${i * 90}ms` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function HoloFunnel({ rows }: { rows: Record<string, number> }) {
  const steps: [string, string][] = [
    ["visited", "Visited"],
    ["searched", "Searched"],
    ["search_found_bids", "Found bids"],
    ["saw_signup", "Saw signup"],
    ["signed_up", "Signed up"],
    ["saw_pricing", "Saw pricing"],
    ["clicked_buy", "Clicked buy"],
  ];
  const top = Math.max(1, Number(rows.visited) || 0);
  return (
    <div className="space-y-1.5">
      {steps.map(([k, label], i) => {
        const v = Number(rows[k]) || 0;
        const w = Math.max(6, (v / top) * 100);
        return (
          <div key={k} className="holo-row" style={{ animationDelay: `${i * 120}ms` }}>
            <div className="holo-funnel-step" style={{ width: `${w}%`, animationDelay: `${i * 120}ms` }}>
              <span>{label}</span>
              <strong>{v.toLocaleString("en-US")}</strong>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function HoloColumns({ rows }: { rows: { day: string; visitors: number; from_paid_ads?: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => Number(r.visitors) || 0));
  if (!rows.length) return <p className="text-center text-cyan-200">No visitors in this period.</p>;
  return (
    <div className="holo-columns">
      {rows.map((r, i) => (
        <div key={r.day} className="holo-col" title={`${r.day}: ${r.visitors}`}>
          <span className="text-xs font-bold text-cyan-100">{r.visitors}</span>
          <div className="holo-col-bar" style={{ height: `${Math.max(3, (Number(r.visitors) / max) * 100)}%`, animationDelay: `${i * 60}ms` }} />
          <span className="holo-col-label">{r.day.split(" ").slice(1).join(" ")}</span>
        </div>
      ))}
    </div>
  );
}

/** "Jarvis, what if…": one month today vs the scenario, side by side. */
function HoloSimulation({ sim }: { sim: SimResult }) {
  const rows: [keyof SimMonth, string, (n: number) => string][] = [
    ["visitors", "Visitors", (n) => n.toLocaleString("en-US")],
    ["searches", "Searches", (n) => n.toLocaleString("en-US")],
    ["signups", "Signups", (n) => n.toLocaleString("en-US")],
    ["newPaying", "New paying customers", (n) => n.toLocaleString("en-US")],
    ["newMonthlyRevenue", "New monthly revenue", (n) => `$${n.toLocaleString("en-US")}`],
  ];
  return (
    <div>
      <div className="grid grid-cols-[1fr_auto_auto_auto] items-baseline gap-x-4 gap-y-2 text-sm">
        <span />
        <span className="text-xs uppercase tracking-widest text-cyan-400">Today</span>
        <span className="text-xs uppercase tracking-widest text-cyan-400">Projected</span>
        <span />
        {rows.map(([k, label, fmt]) => {
          const a = sim.today[k];
          const b = sim.projected[k];
          const pct = a > 0 ? Math.round(((b - a) / a) * 100) : b > 0 ? null : 0;
          return (
            <div key={k} className="contents">
              <span className="text-cyan-50">{label}</span>
              <span className="text-right text-cyan-200">{fmt(a)}</span>
              <span className="text-right text-lg font-extrabold text-cyan-50">{fmt(b)}</span>
              <span className={`text-right text-xs font-bold ${b > a ? "text-emerald-300" : b < a ? "text-rose-300" : "text-cyan-400"}`}>
                {pct === null ? "new" : pct === 0 ? "=" : `${pct > 0 ? "+" : ""}${pct}%`}
              </span>
            </div>
          );
        })}
      </div>
      <ul className="mt-4 space-y-1 border-t border-cyan-400/20 pt-3 text-xs text-cyan-300">
        {sim.assumptions.map((a) => (
          <li key={a}>▸ {a}</li>
        ))}
      </ul>
    </div>
  );
}

/** "Jarvis, show me…": a hologram-style display over Mission Control. */
function HoloDisplay({ visual, data, now, onChat, onClose }: { visual: HoloVisual; data: LiveData; now: number; onChat: (v: OnlineVisitor) => void; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const rows = visual.rows;
  const list = (Array.isArray(rows) ? rows : []) as Record<string, unknown>[];
  let body: ReactNode;
  if (visual.kind === "simulation") body = <HoloSimulation sim={rows as SimResult} />;
  else if (visual.kind === "map") body = <SearchMap stats={data.map} visitors={data.online} now={now} onChat={onChat} />;
  else if (visual.kind === "funnel") body = <HoloFunnel rows={(rows ?? {}) as Record<string, number>} />;
  else if (visual.kind === "traffic") body = <HoloColumns rows={list as { day: string; visitors: number }[]} />;
  else if (visual.kind === "sources")
    body = <HoloBars items={list.map((r) => ({ label: `${r.source}${r.medium && r.medium !== "-" ? ` · ${r.medium}` : ""}`, value: Number(r.visitors) || 0 }))} />;
  else if (visual.kind === "pages") body = <HoloBars items={list.map((r) => ({ label: String(r.page), value: Number(r.visitors) || 0, sub: "visitors" }))} />;
  else
    body = (
      <HoloBars
        items={list.map((r) => ({
          label: `${r.trade} · ${r.state || "any state"}`,
          value: Number(r.searches) || 0,
          sub: Number(r.found_nothing) ? `${r.found_nothing} found nothing` : undefined,
        }))}
      />
    );
  return (
    <div className="holo-overlay" role="dialog" aria-label={HOLO_TITLES[visual.kind]} onClick={onClose}>
      <div className="holo-panel" onClick={(e) => e.stopPropagation()}>
        <div className="holo-scan" aria-hidden="true" />
        <div className="flex items-baseline justify-between gap-3">
          <p className="holo-title">
            {HOLO_TITLES[visual.kind]}
            {visual.kind === "simulation" ? <span className="ml-2 text-sm font-normal text-cyan-300">one month, projected</span> : visual.kind !== "map" ? <span className="ml-2 text-sm font-normal text-cyan-300">last {visual.days} day{visual.days === 1 ? "" : "s"}</span> : null}
          </p>
          <button type="button" onClick={onClose} className="text-cyan-300 hover:text-white" aria-label="Close display">
            ✕
          </button>
        </div>
        <p className="mb-4 text-xs text-cyan-400">{visual.kind === "simulation" ? "A projection from your own last 30 days, not a promise." : JARVIS_VISUALS[visual.kind]}</p>
        <div className="holo-body">{body}</div>
      </div>
    </div>
  );
}

/** "Jarvis, wake up": a full-screen boot sequence that reads the day's status. */
function BootSequence({ lines, done, onClose }: { lines: string[]; done: boolean; onClose: () => void }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    setShown(0);
    const t = setInterval(() => setShown((n) => (n >= lines.length ? n : n + 1)), 420);
    return () => clearInterval(t);
  }, [lines]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="boot-overlay" role="dialog" aria-label="Jarvis start-up" onClick={onClose}>
      <div className="boot-grid" aria-hidden="true" />
      <div className="boot-core" aria-hidden="true">
        <span className="boot-ring b1" />
        <span className="boot-ring b2" />
        <span className="boot-ring b3" />
        <span className="boot-ring b4" />
        <span className="boot-heart" />
      </div>
      <p className="boot-title">J.A.R.V.I.S.</p>
      <ul className="boot-lines">
        {lines.slice(0, shown).map((l, i) => (
          <li key={i} className={i === lines.length - 1 ? "boot-ok" : ""}>
            <span className="boot-tick">{i === lines.length - 1 ? "◆" : "▸"}</span> {l}
            {i > 1 && i < lines.length - 1 ? <span className="boot-check"> ✓</span> : null}
          </li>
        ))}
      </ul>
      <p className="boot-hint">{done ? "Click anywhere to continue" : " "}</p>
    </div>
  );
}

/** Start-up sound: a rising sweep and a chime (WebAudio, after a click or voice command). */
function playBootSound() {
  try {
    const ctx = new AudioContext();
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(110, t);
    osc.frequency.exponentialRampToValueAtTime(880, t + 1.6);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.12, t + 0.3);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 1.85);
    for (const [f, d] of [[1318, 1.7], [1760, 1.85]] as const) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + d);
      g.gain.exponentialRampToValueAtTime(0.1, t + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.6);
      o.connect(g).connect(ctx.destination);
      o.start(t + d);
      o.stop(t + d + 0.65);
    }
    setTimeout(() => ctx.close().catch(() => {}), 3000);
  } catch {
    /* no WebAudio */
  }
}

function Jarvis({ data, now, onChat }: { data: LiveData; now: number; onChat: (v: OnlineVisitor) => void }) {
  const [state, setState] = useState<JarvisState>("idle");
  const [turns, setTurns] = useState<JarvisTurn[]>([]);
  const [typed, setTyped] = useState("");
  const [wake, setWake] = useState(false);
  const [note, setNote] = useState("");
  const dataRef = useRef({ data, now });
  dataRef.current = { data, now };
  const turnsRef = useRef<JarvisTurn[]>([]);
  turnsRef.current = turns;
  const wakeRef = useRef<Recognizer | null>(null);
  const wakeOn = useRef(false);
  const busy = useRef(false);
  const [hasMic, setHasMic] = useState(false);
  const [display, setDisplay] = useState<HoloVisual | null>(null);
  const [boot, setBoot] = useState<{ lines: string[]; done: boolean } | null>(null);
  const closeDisplay = useCallback(() => setDisplay(null), []);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const stopSpeaking = () => {
    window.speechSynthesis?.cancel();
    audioRef.current?.pause();
  };
  const closeBoot = useCallback(() => {
    window.speechSynthesis?.cancel();
    audioRef.current?.pause();
    setBoot(null);
  }, []);

  useEffect(() => {
    setHasMic(!!makeRecognizer());
    try {
      if (localStorage.getItem(WAKE_KEY) === "on") setWake(true);
    } catch {
      /* storage blocked */
    }
    if ("speechSynthesis" in window) window.speechSynthesis.getVoices();
  }, []);

  /** The browser's own voice: the fallback when the AI voice can't play. */
  const speakBrowser = (text: string) =>
    new Promise<void>((done) => {
      if (!("speechSynthesis" in window)) return done();
      const u = new SpeechSynthesisUtterance(speakable(text));
      const v = jarvisVoice();
      if (v) u.voice = v;
      u.rate = 1;
      u.onend = u.onerror = () => done();
      window.speechSynthesis.speak(u);
    });

  /** Jarvis's real voice (owner 2026-10-23, "1,2,5"): /api/admin/jarvis-voice, else the browser's. */
  const speak = async (text: string) => {
    stopSpeaking();
    let src = "";
    try {
      const res = await fetch("/api/admin/jarvis-voice", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) });
      if (res.ok) src = URL.createObjectURL(await res.blob());
    } catch {
      /* fall back below */
    }
    if (!src) return speakBrowser(text);
    const audio = new Audio(src);
    audioRef.current = audio;
    await new Promise<void>((done) => {
      const end = () => {
        URL.revokeObjectURL(src);
        if (audioRef.current === audio) audioRef.current = null;
        done();
      };
      audio.onended = audio.onerror = audio.onpause = end;
      audio.play().catch(() => {
        // Autoplay blocked: say it with the browser's voice instead.
        audio.onended = audio.onerror = audio.onpause = null;
        URL.revokeObjectURL(src);
        if (audioRef.current === audio) audioRef.current = null;
        speakBrowser(text).then(done);
      });
    });
  };

  const act = (a: JarvisAction | null, visual?: HoloVisual | null) => {
    if (!a) return;
    if (a.type === "chat") {
      const v = dataRef.current.data.online.find((o) => o.vid === a.vid);
      if (v) onChat(v);
    } else if (a.type === "show") {
      setDisplay(a.visual === "map" ? { kind: "map", days: a.days } : visual ?? null);
    } else {
      window.open(a.path, "_blank", "noopener");
    }
  };

  /** "Jarvis, wake up": the boot sequence, then the day's status out loud. */
  const runBoot = async () => {
    setState("thinking");
    playBootSound();
    setBoot({ lines: ["Initializing J.A.R.V.I.S."], done: false });
    let stats: JarvisServerStats = { now: new Date().toLocaleString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }), visitorsToday: null, visitorsYesterday: null, week: null, outreach: null };
    try {
      const res = await fetch("/api/admin/jarvis");
      if (res.ok) stats = (await res.json()) as JarvisServerStats;
    } catch {
      /* boot with what the page has */
    }
    const report = bootReport(stats, jarvisSnapshot(dataRef.current.data, dataRef.current.now));
    setBoot({ lines: report.lines, done: false });
    setTurns((t) => [...t, { role: "assistant" as const, content: report.spoken }].slice(-12));
    await new Promise((r) => setTimeout(r, 420 * report.lines.length + 300));
    setState("speaking");
    wakeRef.current?.stop();
    await speak(report.spoken);
    setBoot((b) => (b ? { ...b, done: true } : b));
  };

  const ask = async (question: string) => {
    const q = question.trim();
    if (!q || busy.current) return;
    busy.current = true;
    setNote("");
    if (isWakePhrase(q)) {
      setTurns((t) => [...t, { role: "user" as const, content: q }].slice(-12));
      try {
        await runBoot();
      } finally {
        busy.current = false;
        setState("idle");
        if (wakeOn.current) startWake();
      }
      return;
    }
    const history = turnsRef.current.slice(-8);
    setTurns((t) => [...t, { role: "user" as const, content: q }].slice(-12));
    setState("thinking");
    try {
      const res = await fetch("/api/admin/jarvis", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: q, snapshot: jarvisSnapshot(dataRef.current.data, dataRef.current.now), history }),
      });
      const j = (await res.json().catch(() => ({}))) as { say?: string; action?: JarvisAction | null; visual?: HoloVisual | null; error?: string };
      const say = j.say ?? j.error ?? "Sorry, sir, something went wrong.";
      setTurns((t) => [...t, { role: "assistant" as const, content: say }].slice(-12));
      if (j.visual?.kind === "simulation") setDisplay(j.visual);
      act(j.action ?? null, j.visual ?? null);
      setState("speaking");
      wakeRef.current?.stop();
      await speak(say);
    } catch {
      setNote("Couldn't reach Jarvis. Check the connection.");
    } finally {
      busy.current = false;
      setState("idle");
      if (wakeOn.current) startWake();
    }
  };
  const askRef = useRef(ask);
  askRef.current = ask;

  /** Push to talk: one question. */
  const listenOnce = () => {
    if (busy.current) {
      stopSpeaking();
      return;
    }
    const r = makeRecognizer();
    if (!r) {
      setNote("Voice needs Chrome or Edge. You can type below.");
      return;
    }
    wakeRef.current?.stop();
    r.continuous = false;
    let heard = "";
    r.onresult = (e) => {
      heard = Array.from(e.results).map((x) => x[0].transcript).join(" ");
    };
    r.onerror = (e) => e.error === "not-allowed" && setNote("Allow the microphone for this site to talk to Jarvis.");
    r.onend = () => {
      if (heard.trim()) askRef.current(afterWakeWord(heard) || heard);
      else {
        setState("idle");
        if (wakeOn.current) startWake();
      }
    };
    setState("listening");
    try {
      r.start();
    } catch {
      setState("idle");
    }
  };

  /** Wake word: keep listening; anything after "Jarvis" is a question. */
  const startWake = () => {
    if (!wakeOn.current || busy.current) return;
    const r = makeRecognizer();
    if (!r) return;
    r.continuous = true;
    let pending = false;
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (!e.results[i].isFinal) continue;
        const text = e.results[i][0].transcript;
        const q = afterWakeWord(text);
        if (q === null) continue;
        pending = true;
        r.stop();
        if (q) askRef.current(q);
        else {
          speak("Yes, sir?").then(listenOnce);
        }
        return;
      }
    };
    r.onerror = (e) => {
      if (e.error === "not-allowed") {
        wakeOn.current = false;
        setWake(false);
        setNote("Allow the microphone for this site to use the wake word.");
      }
    };
    // Browsers end continuous listening every so often; pick it back up.
    r.onend = () => {
      if (!pending && wakeOn.current && !busy.current) setTimeout(startWake, 300);
    };
    wakeRef.current = r;
    try {
      r.start();
    } catch {
      /* already running */
    }
  };

  useEffect(() => {
    wakeOn.current = wake;
    try {
      localStorage.setItem(WAKE_KEY, wake ? "on" : "off");
    } catch {
      /* storage blocked */
    }
    if (wake) startWake();
    else wakeRef.current?.stop();
    return () => wakeRef.current?.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wake]);

  // Press J (outside a text box) to talk.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key.toLowerCase() !== "j" || e.metaKey || e.ctrlKey || e.altKey || t?.closest("input, textarea, [contenteditable]")) return;
      e.preventDefault();
      listenOnce();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const label = { idle: hasMic ? "Click the reactor or press J to talk" : "Type a question below", listening: "Listening…", thinking: "Thinking…", speaking: "Speaking… (click to stop)" }[state];
  const last = turns.slice(-4);

  return (
    <div className="live-jarvis">
      <button type="button" className={`live-jarvis-core is-${state}`} onClick={listenOnce} aria-label="Talk to Jarvis">
        <span className="live-jarvis-ring r1" />
        <span className="live-jarvis-ring r2" />
        <span className="live-jarvis-ring r3" />
        <span className="live-jarvis-heart">J</span>
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-lg font-extrabold tracking-[0.25em] text-cyan-200">J.A.R.V.I.S.</p>
          <span className="text-xs text-slate-400">{label}</span>
          {hasMic ? (
            <label className="ml-auto flex items-center gap-1.5 text-xs text-slate-300">
              <input type="checkbox" checked={wake} onChange={(e) => setWake(e.target.checked)} />
              Always listening for "Jarvis"
            </label>
          ) : null}
        </div>
        {last.length ? (
          <ul className="mt-2 space-y-1.5">
            {last.map((t, i) => (
              <li key={i} className={t.role === "user" ? "text-xs text-slate-400" : "text-sm text-cyan-50"}>
                {t.role === "user" ? `You: ${t.content}` : t.content}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-slate-400">Try: "Jarvis, wake up", "Show me the funnel", "What if I double the ad budget?", "Any hot leads?", "Show me the hottest lead".</p>
        )}
        {note ? <p className="mt-2 text-xs font-semibold text-amber-300">{note}</p> : null}
        <form
          className="mt-3 flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            ask(typed);
            setTyped("");
          }}
        >
          <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Ask Jarvis…" className="live-jarvis-input min-w-0 flex-1" maxLength={300} />
          <button type="submit" className="live-jarvis-btn" disabled={state === "thinking"}>Ask</button>
          <button type="button" className="live-jarvis-btn" disabled={state === "thinking"} onClick={() => ask("Give me my briefing: how things are going today versus yesterday, anything hot right now, and the one thing I should do next.")}>
            Briefing
          </button>
          <button type="button" className="live-jarvis-btn" disabled={state === "thinking"} onClick={() => ask("Wake up")}>
            Wake up
          </button>
        </form>
      </div>
      {boot ? <BootSequence lines={boot.lines} done={boot.done} onClose={closeBoot} /> : null}
      {display ? <HoloDisplay visual={display} data={data} now={now} onChat={onChat} onClose={closeDisplay} /> : null}
    </div>
  );
}

function LivePage() {
  const [data, setData] = useState<LiveData | null>(null);
  const [error, setError] = useState("");
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [track, setTrack] = useState<{ vid: string; label: string } | null>(null);
  const [reload, setReload] = useState(0);
  const [panel, setPanel] = useState(false);
  const [appPanel, setAppPanel] = useState(false);
  const openTrack = (v: OnlineVisitor) => setTrack({ vid: v.vid, label: `${v.place ?? "Unknown location"} · ${v.path}` });
  // Owner 2026-11-01: the live chat with visitors is removed; every visitor click
  // (map dot, hot-lead list, red alert) opens the visitor trail instead.
  const openChat = openTrack;
  const voice = useVoiceAnnouncer();
  const sayRef = useRef(voice.say);
  sayRef.current = voice.say;
  const heard = useRef<AnnounceState | null>(null);
  const [redAlert, setRedAlert] = useState<{ alert: Announcement; more: number } | null>(null);
  const closeRedAlert = useCallback(() => setRedAlert(null), []);

  const now = useNow(1000);

  useEffect(() => {
    let stop = false;
    async function load() {
      try {
        const res = await fetch("/api/admin/live-console");
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || "Failed to load the live console");
        if (stop) return;
        const d = body as LiveData;
        // Rows not in the previous poll slide in; nothing glows on first load.
        if (seen.current) setFresh(new Set(d.feed.filter((f) => !seen.current!.has(f.id)).map((f) => f.id)));
        seen.current = new Set(d.feed.map((f) => f.id));
        const said = announcements(heard.current, d.feed, d.online);
        heard.current = said.state;
        sayRef.current(said.lines);
        const red = said.lines.filter(isRedAlert);
        if (red.length) setRedAlert({ alert: red[0], more: red.length - 1 });
        setData(d);
        setError("");
      } catch (e) {
        if (!stop) setError(e instanceof Error ? e.message : "Failed to load the live console");
      }
    }
    load();
    const stopPolling = pollWhileVisible(load, POLL_MS);
    return () => {
      stop = true;
      stopPolling();
    };
  }, [reload]);

  return (
    <div className="admin-console min-h-screen bg-slate-50">
      <AdminHeader scoreboard={<MrrScoreboard />} />
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
        <AdminTabs active="live" />
        {/* Owner 2026-11-16 ("I want it to look just like screenshot"): the layout of a dashboard
            picture the owner liked, filled with Mission Control's own numbers. A logo bar; four
            tiles; the latest searches beside the map; a 14-day chart beside what just happened;
            then who is on the site, since every visitor there opens a trail. Money, trials and
            the app still slide out; Jarvis is still the button in the corner. */}
        <section className="live-shell live-cockpit mc-shell">
          <div className="mc-topbar">
            <div className="flex min-w-0 items-center gap-3">
              <img src="/logo-horizontal-white.png" alt="Contrax" className="h-6 w-auto shrink-0" />
              <span className="live-dot" aria-hidden="true" />
              <h1 className="truncate text-base font-semibold text-white">Mission control</h1>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <VoiceToggle on={voice.on} onToggle={voice.toggle} supported={voice.supported} />
              <button type="button" onClick={() => setAppPanel(true)} className="live-panel-btn">
                <Smartphone size={14} aria-hidden="true" /> App
                {data?.app?.sinceLaunch.installs ? <span className="live-panel-count">{data.app.sinceLaunch.installs}</span> : null}
              </button>
              <button type="button" onClick={() => setPanel(true)} className="live-panel-btn">
                <DollarSign size={14} aria-hidden="true" /> Money &amp; trials
                {data?.trials.length ? <span className="live-panel-count">{data.trials.length}</span> : null}
              </button>
            </div>
          </div>

          {error ? <SectionError message={error} /> : !data ? <SectionLoading message="Tuning in…" /> : (
            <>
              <StatStrip today={data.today ?? null} online={data.onlineCount} />
              {/* Owner 2026-12-02: the overview board (tiles, charts, sources, newest readers). */}
              {/* Owner 2026-12-02: agency posts waiting for a Publish or Reject; hidden when there are none. */}
              <AgencyPosts />
              <OverviewBoard />
              {/* Owner 2026-12-02: five ready-to-paste posts each weekday. */}
              <DailyPosts />
              {/* Owner 2026-12-01: the steps from reading a bid to paying, each one tappable. */}
              <MoneyTrail />
              <EmailResults />

              <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
                <div className="mc-panel">
                  <h2 className="mc-title">Contract Radar: latest searches</h2>
                  <SearchTable feed={data.feed} now={now} />
                </div>
                <div className="mc-panel">
                  <h2 className="mc-title">Searches by state, last 48 hours</h2>
                  <SearchMap stats={data.map} visitors={data.online} now={now} onChat={openChat} />
                </div>
              </div>

              <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
                <div className="mc-panel">
                  <TrendChart trend={data.trend ?? []} />
                </div>
                <div className="mc-panel">
                  <h2 className="mc-title flex items-center gap-2"><Radio size={14} aria-hidden="true" /> What just happened</h2>
                  {data.feed.length ? (
                    <ul className="live-feed live-feed-short mc-feed">
                      {data.feed.slice(0, 5).map((f) => <FeedRow key={f.id} item={f} now={now} fresh={fresh.has(f.id)} />)}
                    </ul>
                  ) : (
                    <p className="text-sm text-slate-400">Quiet for the last 48 hours.</p>
                  )}
                </div>
              </div>

              <div className="mc-panel mt-4">
                <OnlineNow count={data.onlineCount} visitors={data.online.slice(0, 5)} now={now} hidden={data.scannersHidden ?? 0} onTrack={openTrack} />
              </div>
            </>
          )}
        </section>
      </main>
      {appPanel && data ? (
        <SidePanel onClose={() => setAppPanel(false)}>
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-300">
            <Smartphone size={15} aria-hidden="true" /> The Contrax app
          </h2>
          {data.app ? <AppPanel app={data.app} /> : <p className="text-sm text-slate-400">App numbers are unavailable right now.</p>}
        </SidePanel>
      ) : null}
      {panel && data ? (
        <SidePanel onClose={() => setPanel(false)}>
          {data.investor ? (
            <div className="mb-6">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-300">
                <TrendingUp size={15} aria-hidden="true" /> Investor numbers
              </h2>
              <InvestorPanel n={data.investor} />
            </div>
          ) : null}
          {data.money ? (
            <div>
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-300">
                <DollarSign size={15} aria-hidden="true" /> Money
              </h2>
              <MoneyPanel money={data.money} trials={data.trials} now={now} />
            </div>
          ) : null}
          <div className="mt-6">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-300">
              <Flame size={15} aria-hidden="true" /> Trials on the clock ({data.trials.length})
            </h2>
            {data.trials.length ? (
              <div className="space-y-3">
                {data.trials.map((t) => <TrialTile key={t.userId} t={t} now={now} />)}
              </div>
            ) : (
              <p className="text-sm text-slate-400">No trials running right now.</p>
            )}
          </div>
          <div className="mt-6">
            <TrackedList tracked={data.tracked ?? []} now={now} onOpen={(vid, label) => { setPanel(false); setTrack({ vid, label }); }} />
          </div>
        </SidePanel>
      ) : null}
      {data ? <JarvisDock data={data} now={now} onChat={openChat} /> : null}
      {redAlert ? (
        <RedAlert
          alert={redAlert.alert}
          more={redAlert.more}
          visitor={(redAlert.alert.vid && data?.online.find((v) => v.vid === redAlert.alert.vid)) || null}
          onSayHi={(v) => {
            setRedAlert(null);
            openTrack(v);
          }}
          onClose={closeRedAlert}
        />
      ) : null}
      {track ? <TrackDrawer vid={track.vid} label={track.label} onClose={() => setTrack(null)} onChanged={() => setReload((n) => n + 1)} /> : null}
    </div>
  );
}

/** Four tiles across the top: an icon, a label, today's number and how it compares (Eastern). */
function StatStrip({ today, online }: { today: TodayStats | null; online: number }) {
  if (!today) return null;
  const money = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  const cards: { label: string; value: string; change: ReturnType<typeof dayChange> | null; color: string; note?: string; note2?: string | null; icon: typeof Search; lead?: boolean }[] = [
    { label: "People today", value: today.people.today.toLocaleString("en-US"), change: dayChange(today.people.today, today.people.yesterdaySoFar), color: "#2dd4bf", icon: Users, lead: true, note2: chatgptNote(today.chatgpt), note: `${today.people.yesterday.toLocaleString("en-US")} all day yesterday · bots and scanners left out` },
    // Owner 2026-11-04: "Thats a stat I don't really need" (Checkouts tile removed).
    {
      label: "Paid today",
      value: today.paid ? money(today.paid.today) : "—",
      change: today.paid ? dayChange(today.paid.today, today.paid.yesterdaySoFar, true) : null,
      color: "#4ade80",
      icon: DollarSign,
      note: today.paid ? `${today.paid.salesToday} sale${today.paid.salesToday === 1 ? "" : "s"}` : "Stripe not reachable",
    },
    { label: "On the site now", value: online.toLocaleString("en-US"), change: null, color: "#fbbf24", icon: Eye, note: online ? "tap one below to see their trail" : "nobody right now" },
    {
      label: "Searches",
      value: today.searches.today.toLocaleString("en-US"),
      change: dayChange(today.searches.today, today.searches.yesterdaySoFar),
      color: "#38bdf8",
      icon: Search,
      note: `${today.searches.yesterday.toLocaleString("en-US")} all day yesterday${today.searches.zeroToday ? ` · ${today.searches.zeroToday} found nothing today` : ""}`,
      // Owner 2026-11-16: Facebook visitors read bids without searching, so bid opens sit beside searches.
      note2: bidOpensNote(today.bidOpens),
    },
  ];
  return (
    <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {cards.map((c) => {
        const Icon = c.icon;
        return (
          <div key={c.label} className={`mc-tile ${c.lead ? "is-lead" : ""}`} style={{ ["--kind" as string]: c.color }}>
            <span className="mc-tile-icon" aria-hidden="true"><Icon size={18} /></span>
            <div className="min-w-0 flex-1">
              <span className="block text-xs text-slate-300">{c.label}</span>
              <span className="mc-tile-value">{c.value}</span>
              {c.change ? <span className={`live-bigstat-change is-${c.change.dir} block`}>{c.change.label}</span> : null}
              {c.note ? <span className="block truncate text-[11px] text-slate-500" title={c.note}>{c.note}</span> : null}
              {c.note2 ? <span className="block truncate text-[11px] font-semibold text-sky-300" title={c.note2}>{c.note2}</span> : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** The latest Contract Radar searches: what, where, what it found (a bar against the largest) and when. */
function SearchTable({ feed, now }: { feed: FeedItem[]; now: number }) {
  const rows = feed.filter((f) => f.kind === "search").slice(0, 6);
  if (!rows.length) return <p className="text-sm text-slate-400">No searches in the last 48 hours.</p>;
  const max = Math.max(1, ...rows.map((r) => matchCount(r.detail) ?? 0));
  return (
    <table className="mc-table">
      <thead>
        <tr>
          <th>Search</th>
          <th className="hidden sm:table-cell">Where</th>
          <th>Found</th>
          <th className="text-right">When</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const n = matchCount(r.detail);
          return (
            <tr key={r.id}>
              <td className="font-semibold text-white">{r.title}</td>
              <td className="hidden text-slate-300 sm:table-cell">{r.place ?? "Not known"}</td>
              <td>
                <span className="flex items-center gap-2">
                  <span className="mc-bar" aria-hidden="true"><i style={{ width: `${n ? Math.max(4, (n / max) * 100) : 0}%`, background: n ? "#2dd4bf" : "transparent" }} /></span>
                  <span className={`tabular-nums ${n === 0 ? "font-semibold text-rose-400" : "text-slate-200"}`}>{n === null ? r.detail ?? "" : n.toLocaleString("en-US")}</span>
                </span>
              </td>
              <td className="whitespace-nowrap text-right text-slate-400" title={new Date(r.at).toLocaleString()}>{agoLabel(r.at, now)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** People and searches on each of the last 14 days, as two filled lines. */
function TrendChart({ trend }: { trend: TrendDay[] }) {
  const W = 640;
  const H = 170;
  const max = Math.max(1, ...trend.map((d) => Math.max(d.people, d.searches)));
  const people = trendPaths(trend.map((d) => d.people), W, H, max);
  const searches = trendPaths(trend.map((d) => d.searches), W, H, max);
  const label = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const ticks = trend.length ? [0, Math.floor((trend.length - 1) / 2), trend.length - 1] : [];
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="mc-title !mb-0">People and searches, last 14 days</h2>
        <p className="flex items-center gap-4 text-xs text-slate-300">
          <span className="flex items-center gap-1.5"><i className="mc-key" style={{ background: "#2dd4bf" }} /> People</span>
          <span className="flex items-center gap-1.5"><i className="mc-key" style={{ background: "#3b82f6" }} /> Searches</span>
        </p>
      </div>
      {trend.length ? (
        <>
          <div className="mt-3 flex gap-2">
            <div className="flex flex-col justify-between text-right text-[10px] tabular-nums text-slate-500" style={{ height: H / 1.6 }} aria-hidden="true">
              <span>{max.toLocaleString("en-US")}</span>
              <span>{Math.round(max / 2).toLocaleString("en-US")}</span>
              <span>0</span>
            </div>
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="mc-chart" role="img" aria-label={`People and searches per day. Today: ${trend[trend.length - 1].people} people, ${trend[trend.length - 1].searches} searches.`}>
              <defs>
                <linearGradient id="mc-people" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#2dd4bf" stopOpacity="0.55" /><stop offset="1" stopColor="#2dd4bf" stopOpacity="0.05" /></linearGradient>
                <linearGradient id="mc-searches" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#3b82f6" stopOpacity="0.45" /><stop offset="1" stopColor="#3b82f6" stopOpacity="0.04" /></linearGradient>
              </defs>
              {[0.25, 0.5, 0.75].map((f) => <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} stroke="rgba(148,163,184,0.12)" strokeWidth="1" />)}
              <path d={searches.area} fill="url(#mc-searches)" />
              <path d={searches.line} fill="none" stroke="#3b82f6" strokeWidth="2" vectorEffect="non-scaling-stroke" />
              <path d={people.area} fill="url(#mc-people)" />
              <path d={people.line} fill="none" stroke="#2dd4bf" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            </svg>
          </div>
          <div className="ml-8 mt-1 flex justify-between text-[10px] text-slate-500">
            {ticks.map((i) => <span key={i}>{label(trend[i].day)}</span>)}
          </div>
        </>
      ) : (
        <p className="mt-3 text-sm text-slate-400">The chart is unavailable right now.</p>
      )}
    </>
  );
}

/** Slide-out panel from the right (money, trials, tracked visitors). */
function SidePanel({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    // No .admin-console class here: that class carries min-height: 100vh and
    // the page background (owner 2026-11-03: "a lot of empty space at the
    // bottom"). This sits inside the page's own .admin-console already.
    <div className="live-panel-wrap" role="dialog" aria-modal="true" aria-label="Money and trials">
      <button type="button" className="live-panel-scrim" aria-label="Close" onClick={onClose} />
      <aside className="live-panel">
        <div className="mb-4 flex items-center justify-between">
          <p className="text-sm font-bold uppercase tracking-[0.18em] text-slate-300">Money &amp; trials</p>
          <button type="button" onClick={onClose} className="rounded-full p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white" aria-label="Close">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        {children}
      </aside>
    </div>
  );
}

/** Jarvis as a floating button in the corner; opens the full assistant. */
function JarvisDock({ data, now, onChat }: { data: LiveData; now: number; onChat: (v: OnlineVisitor) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {open ? (
        <div className="live-jarvis-dock" role="dialog" aria-label="Jarvis">
          <div className="mb-2 flex justify-end">
            <button type="button" onClick={() => setOpen(false)} className="rounded-full p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white" aria-label="Close Jarvis">
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <Jarvis data={data} now={now} onChat={onChat} />
        </div>
      ) : null}
      <button type="button" onClick={() => setOpen((o) => !o)} className="live-jarvis-fab" aria-label={open ? "Close Jarvis" : "Open Jarvis"} title="Jarvis">
        <Mic size={22} aria-hidden="true" />
      </button>
    </>
  );
}

export const Route = createFileRoute("/admin/live")({
  loader: async () => {
    const user = await getCurrentUser();
    if (!user) throw redirect({ to: "/login" });
    if (!user.is_admin) throw redirect({ href: "/dashboard?notice=admin-only" });
    return { user };
  },
  component: LivePage,
  head: () => ({
    meta: [
      { name: "robots", content: "noindex, nofollow" },
      { title: "Live | Admin | Contrax" },
      // iPhone Home Screen app, needed for web push on iOS 16.4+ (issue #788).
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "Contrax" },
      { name: "theme-color", content: "#0b1220" },
    ],
    links: [
      { rel: "manifest", href: "/admin.webmanifest" },
      { rel: "apple-touch-icon", href: "/logo-square.png" },
    ],
  }),
});
