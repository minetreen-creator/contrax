/**
 * Mission Control's overview board (owner 2026-12-02, with a reference screenshot: stat tiles with
 * small trend lines and rings, one large two-line chart, a bar card, and two lists). Pure
 * definitions and chart geometry here; the queries are in src/routes/api/admin/overview-board.ts.
 */
export interface BoardDay {
  /** ET calendar day, "2026-12-02". */
  day: string;
  people: number;
  readers: number;
  /** People who tapped a pay button. */
  taps: number;
  /** People who reached a Stripe page. */
  checkouts: number;
  /** Completed purchases. */
  sales: number;
}
export interface BoardSource {
  name: string;
  people: number;
  /** One value per day, oldest first, over the same days as `days7`. */
  trend: number[];
}
export interface BoardReader {
  at: string;
  place: string | null;
  path: string;
  /** The visitor id, so the row can open that visitor's trail (owner 2026-12-25: "It doesn't give me the trail"). Null when the visit carried none. */
  vid?: string | null;
  source: string;
}
export interface BoardData {
  /** Oldest first; the last entry is today. */
  days: BoardDay[];
  sources: BoardSource[];
  readers: BoardReader[];
}

export const BOARD_DAYS = 30;
export const BOARD_CHART_DAYS = 14;

/** The last `count` ET calendar days ending today, oldest first. PURE given `nowMs`. */
export function boardDayKeys(nowMs: number, count: number = BOARD_DAYS): string[] {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
  const [y, m, d] = fmt.format(new Date(nowMs)).split("-").map(Number);
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i--) out.push(new Date(Date.UTC(y, m - 1, d - i)).toISOString().slice(0, 10));
  return out;
}

/** "Dec 2" from "2026-12-02". PURE. */
export function boardDayLabel(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** Share of `whole` as a 0 to 1 number; 0 when there is nothing to divide. PURE. */
export function boardShare(part: number, whole: number): number {
  if (!(whole > 0) || !(part > 0)) return 0;
  return Math.min(1, part / whole);
}

/** "12%", "2.5%", or a dash when there is nothing to divide. PURE. */
export function boardPct(part: number, whole: number): string {
  if (!(whole > 0)) return "–";
  const pct = (part / whole) * 100;
  return `${pct >= 10 || pct === 0 ? Math.round(pct) : pct.toFixed(1)}%`;
}

export interface Point { x: number; y: number }

/** Lay values out left to right in a box, highest value at the top. PURE. */
export function boardPoints(values: readonly number[], width: number, height: number, max?: number, pad: number = 0): Point[] {
  const top = Math.max(1, max ?? Math.max(0, ...values));
  const step = values.length > 1 ? (width - pad * 2) / (values.length - 1) : 0;
  return values.map((v, i) => ({ x: pad + (values.length > 1 ? i * step : (width - pad * 2) / 2), y: pad + (height - pad * 2) * (1 - Math.max(0, v) / top) }));
}

/** A smooth SVG path through the points (horizontal-tangent curves, so it never dips below a point). PURE. */
export function boardSmoothPath(points: readonly Point[]): string {
  if (points.length === 0) return "";
  const r = (n: number) => Math.round(n * 10) / 10;
  let d = `M${r(points[0].x)},${r(points[0].y)}`;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const mid = (a.x + b.x) / 2;
    d += ` C${r(mid)},${r(a.y)} ${r(mid)},${r(b.y)} ${r(b.x)},${r(b.y)}`;
  }
  return d;
}

/** A round axis top at or above the largest value: 5, 10, 20, 25, 50, 100, 200… PURE. */
export function boardAxisMax(max: number): number {
  if (!(max > 0)) return 4;
  const pow = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * pow >= max) return Math.max(4, m * pow);
  return 10 * pow;
}
