/**
 * /reports/commercial-permits: commercial permit filings by market for the last full month against
 * the month before (owner 2026-12-25, "1,2,3": the one idea from the competitor review that earns
 * links, since the big lead services publish their own numbers as news). Counted from the same
 * stored permits the list is built from, so it says only what we read: filings kept after houses,
 * small jobs and public work are taken out. A market is left out, and named as left out, when its
 * two months cannot be fairly compared. No names, addresses or project details. PURE.
 */
/**
 * `basis` says how a source dates its permits, worked out from the stored rows (2026-12-25, after the
 * first version of this page showed nearly every market falling):
 *  - "issued": the city publishes only the issue date. Counted by the month a permit was issued.
 *  - "filed": the city publishes applications, issued or not. Counted by the month it was filed.
 *  - "mixed": the city publishes a permit only once it is issued, but we store it under its filing
 *    date. The newest months are then always short (permits filed but not yet issued are missing), so
 *    counting by filing date shows a fall that is not real, and counting by issue date shows a rise
 *    that is not real. These sources are not compared.
 * `latest` is the newest date the source has, so a feed that posts weeks late can be told apart.
 */
export type SourceMonth = { source: string; month: string; n: number; basis?: "issued" | "filed" | "mixed"; latest?: string | null };
export type ReportMarket = { market: string; slug: string; sources: readonly string[] };
export type ReportRow = { market: string; slug: string; now: number; before: number; change: number };
export type LeftOut = { market: string; why: string };
export type PermitReport = { month: string; label: string; beforeLabel: string; weekdays: { now: number; before: number }; rows: ReportRow[]; leftOut: LeftOut[]; total: { now: number; before: number; change: number } };

/** Fewer filings than this in either month and a percentage means nothing. */
export const REPORT_MIN = 25;
/** A swing past this is far more often a feed that posted late or was cut short than a real change. */
export const REPORT_MAX_SWING = 60;
/** Markets whose public feed runs months behind, so last month is never whole when the report is written. */
export const REPORT_LAGGING: readonly string[] = ["Knoxville"];

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const key = (y: number, m: number) => `${y}-${String(m + 1).padStart(2, "0")}`;
export const monthLabelLong = (k: string): string => { const [y, m] = k.split("-").map(Number); return `${MONTHS[(m || 1) - 1]} ${y}`; };

/** A month is reported once it has been over for this many days, so cities have had time to post it. */
export const REPORT_SETTLE_DAYS = 21;
/** A source must hold a permit dated at least this many days past the end of the reported month, or its feed is running behind. */
export const REPORT_FRESH_DAYS = 10;
/** A market still counts when the sources that cannot be compared hold no more than this share of its permits. */
export const REPORT_MAX_UNCOUNTED = 0.15;

/**
 * The reported month (the last full month that ended at least REPORT_SETTLE_DAYS ago), the month before
 * it, the dates that bound the two, and the date a source must reach to count as current (UTC).
 */
export function reportMonths(today: Date): { now: string; before: string; start: string; end: string; fresh: string } {
  const y = today.getUTCFullYear(), m = today.getUTCMonth();
  const back = today.getUTCDate() > REPORT_SETTLE_DAYS ? 1 : 2;
  const n = new Date(Date.UTC(y, m - back, 1)), b = new Date(Date.UTC(y, m - back - 1, 1)), e = new Date(Date.UTC(y, m - back + 1, 1));
  const f = new Date(e.getTime() + REPORT_FRESH_DAYS * 86400000);
  return { now: key(n.getUTCFullYear(), n.getUTCMonth()), before: key(b.getUTCFullYear(), b.getUTCMonth()), start: `${key(b.getUTCFullYear(), b.getUTCMonth())}-01`, end: `${key(e.getUTCFullYear(), e.getUTCMonth())}-01`, fresh: f.toISOString().slice(0, 10) };
}

/** Monday-to-Friday days in a month ("2026-11" has 21), before holidays, so a reader can judge a change against the calendar. */
export function weekdaysIn(month: string): number {
  const [y, m] = month.split("-").map(Number);
  let n = 0;
  for (let d = new Date(Date.UTC(y, m - 1, 1)); d.getUTCMonth() === m - 1; d = new Date(d.getTime() + 86400000)) if (d.getUTCDay() >= 1 && d.getUTCDay() <= 5) n++;
  return n;
}
export const pctChange = (now: number, before: number): number => (before > 0 ? Math.round(((now - before) / before) * 100) : 0);

export function buildPermitReport(counts: readonly SourceMonth[], markets: readonly ReportMarket[], today: Date): PermitReport {
  const { now, before, fresh } = reportMonths(today);
  const sum = (sources: readonly string[], month: string) => counts.filter((c) => c.month === month && sources.includes(c.source)).reduce((s, c) => s + (Number(c.n) || 0), 0);
  // A source is compared only when its dates mean the same thing in both months and it is current.
  const basisOf = (source: string) => counts.find((c) => c.source === source)?.basis ?? "issued";
  const latestOf = (source: string) => counts.filter((c) => c.source === source).map((c) => c.latest ?? "").sort().pop() ?? "";
  const behind = (source: string) => { const l = latestOf(source); return l !== "" && l.slice(0, 10) < fresh; };
  const rows: ReportRow[] = [];
  const leftOut: LeftOut[] = [];
  for (const mk of markets) {
    const all = sum(mk.sources, now) + sum(mk.sources, before);
    if (all === 0) continue;
    const mixed = mk.sources.filter((s) => basisOf(s) === "mixed"), late = mk.sources.filter((s) => basisOf(s) !== "mixed" && behind(s));
    const good = mk.sources.filter((s) => !mixed.includes(s) && !late.includes(s));
    const a = sum(good, now), b = sum(good, before);
    const uncounted = all - a - b;
    const change = pctChange(a, b);
    if (REPORT_LAGGING.includes(mk.market)) leftOut.push({ market: mk.market, why: "its public permit feed runs months behind" });
    else if (uncounted / all > REPORT_MAX_UNCOUNTED) leftOut.push({ market: mk.market, why: sum(mixed, now) + sum(mixed, before) >= sum(late, now) + sum(late, before) ? "its records show a permit only once it is issued, so its newest months are not yet whole" : "its public permit feed is running behind" });
    else if (a < REPORT_MIN || b < REPORT_MIN) leftOut.push({ market: mk.market, why: "too few filings in one of the two months to compare" });
    else if (Math.abs(change) > REPORT_MAX_SWING) leftOut.push({ market: mk.market, why: "the two months are not comparable in our read of its records" });
    else rows.push({ market: mk.market, slug: mk.slug, now: a, before: b, change });
  }
  rows.sort((x, y) => y.now - x.now || x.market.localeCompare(y.market));
  const tn = rows.reduce((s, r) => s + r.now, 0), tb = rows.reduce((s, r) => s + r.before, 0);
  return { month: now, label: monthLabelLong(now), beforeLabel: monthLabelLong(before), weekdays: { now: weekdaysIn(now), before: weekdaysIn(before) }, rows, leftOut, total: { now: tn, before: tb, change: pctChange(tn, tb) } };
}

const signed = (n: number) => (n > 0 ? `up ${n}%` : n < 0 ? `down ${Math.abs(n)}%` : "flat");
export const changeWords = signed;
export const reportTitle = (r: PermitReport): string => `Commercial Building Permit Filings by City, ${r.label} | Contrax`;
export function reportSummary(r: PermitReport): string {
  if (r.rows.length === 0) return "There are not enough comparable filings to report this month.";
  const up = [...r.rows].sort((a, b) => b.change - a.change)[0], down = [...r.rows].sort((a, b) => a.change - b.change)[0];
  const parts = [`Across ${r.rows.length} markets, ${r.total.now.toLocaleString("en-US")} private commercial permits were filed in ${r.label}, ${signed(r.total.change)} from ${r.total.before.toLocaleString("en-US")} in ${r.beforeLabel}.`];
  parts.push(`${r.label} had ${r.weekdays.now} weekdays and ${r.beforeLabel} had ${r.weekdays.before}, before holidays.`);
  if (up && up.change > 0) parts.push(`The largest rise was ${up.market}, ${signed(up.change)}.`);
  if (down && down.change < 0 && down.market !== up?.market) parts.push(`The largest fall was ${down.market}, ${signed(down.change)}.`);
  return parts.join(" ");
}
export const REPORT_PATH = "/reports/commercial-permits";
export const REPORT_METHOD: readonly string[] = [
  "Contrax reads public building permit records every day in each market it covers. This report counts the commercial permits in those records by the month they were filed, or by the month they were issued where a city publishes only the issue date. Each market is counted the same way in both months.",
  "Houses, small repairs and trade-only permits, and government work are left out, the same way they are left out of the Contrax list. So these are not a city's total permit counts, and they should not be compared with a city's own totals.",
  "Early plans, rezonings and projects read from news and agendas are not counted here. Only permits are.",
  "Some cities publish a permit only after it is issued. In those places a recent month is never complete, because permits filed that month and still in review are not yet in the record. Comparing such a month with an older one would show a fall that is not real, so those markets are left out.",
  `A market is also left out when either month has fewer than ${REPORT_MIN} filings, when its feed is running behind, or when the change is larger than ${REPORT_MAX_SWING}%, which in our experience is more often a record posted late than a real change. Where a market is read from several sources and a small one cannot be compared, that source is not counted. Markets left out are named below.`,
  "Months differ in working days. November and December have fewer than October because of the holidays, so some fall late in the year is normal and is not a sign of a slowing market by itself.",
  `A month is reported once it has been over for ${REPORT_SETTLE_DAYS} days, so cities have had time to post it. Counts can still rise a little afterwards. The page is recounted every day.`,
];
