import { useEffect, useState } from "react";
import { agoLabel } from "~/lib/live-console";
import {
  BOARD_CHART_DAYS,
  boardAxisMax,
  boardDayLabel,
  boardPct,
  boardPoints,
  boardShare,
  boardSmoothPath,
  type BoardData,
} from "~/lib/overview-board";

const TEAL = "#2dd4bf";
const ROSE = "#fb7185";
const AMBER = "#fbbf24";
const GREEN = "#4ade80";

/**
 * Mission Control's overview board (owner 2026-12-02, from a reference screenshot): four tiles with
 * trend lines and rings, a two-line chart of people and list readers, a sales bar card, where people
 * came from, and the newest list readers (owner 2026-12-20: the board counts the private list pages, not bid pages). Real numbers only; refreshes every minute.
 */
export function OverviewBoard({ onOpen }: { onOpen?: (vid: string, label: string) => void } = {}) {
  const [data, setData] = useState<BoardData | null>(null);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let live = true;
    const load = () =>
      fetch("/api/admin/overview-board", { credentials: "include" })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((d: BoardData) => {
          if (!live) return;
          setData(d);
          setFailed(false);
          setNow(Date.now());
        })
        .catch(() => live && setFailed(true));
    load();
    const t = setInterval(load, 60_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, []);

  if (!data) {
    return <div className="mc-panel mt-4 text-sm text-slate-400">{failed ? "The overview could not load. It will try again in a minute." : "Loading the overview…"}</div>;
  }
  return <BoardView data={data} now={now} onOpen={onOpen} />;
}

/** The board itself, given its numbers. Exported for the render test. */
export function BoardView({ data, now, onOpen }: { data: BoardData; now: number; onOpen?: (vid: string, label: string) => void }) {
  const days = data.days;
  const today = days[days.length - 1];
  const yesterday = days[days.length - 2];
  const last7 = days.slice(-7);
  const sum = (rows: typeof days, k: "people" | "readers" | "taps" | "checkouts" | "sales") => rows.reduce((n, r) => n + r[k], 0);
  const readers7 = sum(last7, "readers");
  const taps7 = sum(last7, "taps");
  const sales30 = sum(days, "sales");
  const checkouts30 = sum(days, "checkouts");
  const month = today.day.slice(0, 7);
  const salesMonth = days.filter((d) => d.day.startsWith(month)).reduce((n, d) => n + d.sales, 0);
  const chart = days.slice(-BOARD_CHART_DAYS);

  return (
    <div className="mt-4 space-y-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <SparkTile label="People today" value={today.people} note={`${yesterday.people} yesterday`} values={chart.map((d) => d.people)} color={TEAL} />
        <SparkTile label="Saw the list or pricing today" value={today.readers} note={`${yesterday.readers} yesterday`} values={chart.map((d) => d.readers)} color={GREEN} />
        <RingTile label="List readers who went to checkout" sub="Last 7 days" share={boardShare(taps7, readers7)} center={boardPct(taps7, readers7)} value={`${taps7} of ${readers7}`} color={ROSE} />
        <RingTile label="Checkouts that paid" sub="Last 30 days" share={boardShare(sales30, checkouts30)} center={boardPct(sales30, checkouts30)} value={`${sales30} of ${checkouts30}`} color={AMBER} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2.3fr)_minmax(0,1fr)]">
        <div className="mc-panel">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="mc-title !mb-0">People and list readers</h2>
            <div className="flex items-center gap-4 text-xs text-slate-300">
              <Legend color={TEAL} text="People" />
              <Legend color={ROSE} text="Saw the list or pricing" />
              <span className="text-slate-500">Last {BOARD_CHART_DAYS} days</span>
            </div>
          </div>
          <LineChart labels={chart.map((d) => boardDayLabel(d.day))} a={chart.map((d) => d.people)} b={chart.map((d) => d.readers)} />
        </div>

        <div className="mc-panel flex flex-col">
          <div className="flex items-baseline justify-between">
            <h2 className="mc-title !mb-0">Sales</h2>
            <span className="text-xs text-slate-500">Last 30 days</span>
          </div>
          <div className="mt-2 text-4xl font-semibold tabular-nums" style={{ color: TEAL }}>{sales30}</div>
          <Bars values={days.map((d) => d.sales)} labels={days.map((d) => boardDayLabel(d.day))} />
          <div className="mt-3 grid grid-cols-2 gap-3 border-t border-slate-700/50 pt-3 text-sm">
            <div>
              <div className="text-xl font-semibold tabular-nums" style={{ color: TEAL }}>{salesMonth}</div>
              <div className="text-xs text-slate-400">Sales this month</div>
            </div>
            <div>
              <div className="text-xl font-semibold tabular-nums" style={{ color: ROSE }}>{sales30 > 0 ? Math.round(sum(days, "readers") / sales30) : "–"}</div>
              <div className="text-xs text-slate-400">List readers per sale</div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="mc-panel">
          <h2 className="mc-title">Where people came from, last 7 days</h2>
          {data.sources.length === 0 ? (
            <p className="text-sm text-slate-400">No visitors in the last 7 days.</p>
          ) : (
            <ul className="divide-y divide-slate-700/50">
              {data.sources.map((s, i) => (
                <li key={s.name} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span className="min-w-0 flex-1 truncate text-slate-200">{s.name}</span>
                  <span className="w-12 text-right tabular-nums text-slate-100">{s.people}</span>
                  <Spark values={s.trend} color={[TEAL, ROSE, AMBER, GREEN][i % 4]} width={72} height={22} />
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="mc-panel">
          <h2 className="mc-title">Newest list readers</h2>
          <p className="-mt-1 mb-2 text-xs text-slate-500">Tap a place to see that visitor&rsquo;s trail.</p>
          {data.readers.length === 0 ? (
            <p className="text-sm text-slate-400">Nobody has opened the list or the pricing page in the last two days.</p>
          ) : (
            <ul className="divide-y divide-slate-700/50">
              {data.readers.map((r) => (
                <li key={r.at + r.path} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span className="min-w-0 flex-1">
                    {r.vid && onOpen ? (
                      <button type="button" onClick={() => onOpen(r.vid as string, `${r.place ?? "Unknown place"} · ${r.path}`)} className="block max-w-full truncate text-left text-slate-100 underline decoration-dotted underline-offset-4 hover:text-teal-200" title="See this visitor's trail">
                        {r.place ?? "Unknown place"}
                      </button>
                    ) : (
                      <span className="block truncate text-slate-100">{r.place ?? "Unknown place"}</span>
                    )}
                    <a href={r.path} target="_blank" rel="noreferrer" className="block truncate text-xs text-teal-300 hover:underline">{r.path}</a>
                  </span>
                  <span className="shrink-0 text-right text-xs text-slate-400">
                    <span className="block text-slate-300">{r.source}</span>
                    {agoLabel(r.at, now)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function Legend({ color, text }: { color: string; text: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: color }} aria-hidden="true" />
      {text}
    </span>
  );
}

function Spark({ values, color, width, height }: { values: number[]; color: string; width: number; height: number }) {
  const d = boardSmoothPath(boardPoints(values, width, height, undefined, 2));
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" className="shrink-0">
      <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function SparkTile({ label, value, note, values, color }: { label: string; value: number; note: string; values: number[]; color: string }) {
  return (
    <div className="mc-panel flex items-center justify-between gap-3">
      <Spark values={values} color={color} width={84} height={44} />
      <div className="min-w-0 text-right">
        <div className="text-3xl font-semibold tabular-nums" style={{ color }}>{value}</div>
        <div className="truncate text-xs text-slate-300">{label}</div>
        <div className="text-[11px] text-slate-500">{note}</div>
      </div>
    </div>
  );
}

function RingTile({ label, sub, share, center, value, color }: { label: string; sub: string; share: number; center: string; value: string; color: string }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <div className="mc-panel flex items-center justify-between gap-3">
      <svg width="68" height="68" viewBox="0 0 68 68" role="img" aria-label={`${label}: ${center}`} className="shrink-0">
        <circle cx="34" cy="34" r={r} fill="none" stroke="rgba(148,163,184,0.18)" strokeWidth="5" />
        <circle cx="34" cy="34" r={r} fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${c * share} ${c}`} transform="rotate(-90 34 34)" />
        <text x="34" y="39" textAnchor="middle" fontSize="14" fontWeight="600" fill={color}>{center}</text>
      </svg>
      <div className="min-w-0 text-right">
        <div className="text-xl font-semibold tabular-nums" style={{ color }}>{value}</div>
        <div className="text-xs leading-snug text-slate-300">{label}</div>
        <div className="text-[11px] text-slate-500">{sub}</div>
      </div>
    </div>
  );
}

function LineChart({ labels, a, b }: { labels: string[]; a: number[]; b: number[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 720;
  const H = 300;
  const L = 34;
  const B = 26;
  const T = 10;
  const max = boardAxisMax(Math.max(0, ...a, ...b));
  const place = (vals: number[]) => boardPoints(vals, W - L - 8, H - B - T, max).map((p) => ({ x: p.x + L, y: p.y + T }));
  const pa = place(a);
  const pb = place(b);
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const every = Math.ceil(labels.length / 7);
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="People and list readers per day" onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => {
          const y = T + (H - B - T) * (1 - t);
          return (
            <g key={t}>
              <line x1={L} x2={W - 8} y1={y} y2={y} stroke="rgba(148,163,184,0.12)" />
              <text x={L - 6} y={y + 4} textAnchor="end" fontSize="11" fill="#94a3b8">{Math.round(max * t)}</text>
            </g>
          );
        })}
        {labels.map((l, i) => (i % every === 0 || i === labels.length - 1) && (
          <text key={l} x={pa[i].x} y={H - 6} textAnchor="middle" fontSize="11" fill="#94a3b8">{l}</text>
        ))}
        <path d={boardSmoothPath(pa)} fill="none" stroke={TEAL} strokeWidth="2.5" />
        <path d={boardSmoothPath(pb)} fill="none" stroke={ROSE} strokeWidth="2.5" />
        {pa.map((p, i) => <circle key={`a${i}`} cx={p.x} cy={p.y} r={hover === i ? 5.5 : 3.5} fill={TEAL} />)}
        {pb.map((p, i) => <circle key={`b${i}`} cx={p.x} cy={p.y} r={hover === i ? 5.5 : 3.5} fill={ROSE} />)}
        {hover != null && <line x1={pa[hover].x} x2={pa[hover].x} y1={T} y2={H - B} stroke="rgba(148,163,184,0.35)" strokeDasharray="3 3" />}
        {pa.map((p, i) => (
          <rect key={`h${i}`} x={p.x - (W - L) / labels.length / 2} y={0} width={(W - L) / labels.length} height={H} fill="transparent" onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} />
        ))}
      </svg>
      {hover != null && (
        <div className="pointer-events-none absolute top-1 rounded-md border border-slate-600 bg-slate-900/95 px-2.5 py-1.5 text-xs text-slate-200 shadow-lg" style={{ left: `${Math.min(78, Math.max(6, (pa[hover].x / W) * 100))}%` }}>
          <div className="font-semibold">{labels[hover]}</div>
          <div><span style={{ color: TEAL }}>●</span> {a[hover]} people</div>
          <div><span style={{ color: ROSE }}>●</span> {b[hover]} saw the list or pricing</div>
        </div>
      )}
    </div>
  );
}

function Bars({ values, labels }: { values: number[]; labels: string[] }) {
  const W = 260;
  const H = 120;
  const max = Math.max(1, ...values);
  const slot = W / values.length;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 h-auto w-full flex-1" role="img" aria-label="Sales per day, last 30 days">
      <line x1="0" x2={W} y1={H - 1} y2={H - 1} stroke="rgba(148,163,184,0.25)" />
      {values.map((v, i) => {
        const h = v > 0 ? Math.max(6, (v / max) * (H - 8)) : 0;
        return (
          <rect key={labels[i]} x={i * slot + slot * 0.25} y={H - 1 - h} width={slot * 0.5} height={h} rx="1.5" fill={GREEN}>
            <title>{`${labels[i]}: ${v} ${v === 1 ? "sale" : "sales"}`}</title>
          </rect>
        );
      })}
    </svg>
  );
}
