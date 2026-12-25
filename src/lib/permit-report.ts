/**
 * /reports/commercial-permits: commercial permit filings by market for the last full month against
 * the month before (owner 2026-12-25, "1,2,3": the one idea from the competitor review that earns
 * links, since the big lead services publish their own numbers as news). Counted from the same
 * stored permits the list is built from, so it says only what we read: filings kept after houses,
 * small jobs and public work are taken out. A market is left out, and named as left out, when its
 * two months cannot be fairly compared. No names, addresses or project details. PURE.
 */
export type SourceMonth = { source: string; month: string; n: number };
export type ReportMarket = { market: string; slug: string; sources: readonly string[] };
export type ReportRow = { market: string; slug: string; now: number; before: number; change: number };
export type LeftOut = { market: string; why: string };
export type PermitReport = { month: string; label: string; beforeLabel: string; rows: ReportRow[]; leftOut: LeftOut[]; total: { now: number; before: number; change: number } };

/** Fewer filings than this in either month and a percentage means nothing. */
export const REPORT_MIN = 15;
/** A swing past this is far more often a feed that posted late or was cut short than a real change. */
export const REPORT_MAX_SWING = 60;
/** Markets whose public feed runs months behind, so last month is never whole when the report is written. */
export const REPORT_LAGGING: readonly string[] = ["Knoxville"];

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const key = (y: number, m: number) => `${y}-${String(m + 1).padStart(2, "0")}`;
export const monthLabelLong = (k: string): string => { const [y, m] = k.split("-").map(Number); return `${MONTHS[(m || 1) - 1]} ${y}`; };

/** The last full calendar month before `today`, the month before it, and the dates that bound the two (UTC). */
export function reportMonths(today: Date): { now: string; before: string; start: string; end: string } {
  const y = today.getUTCFullYear(), m = today.getUTCMonth();
  const n = new Date(Date.UTC(y, m - 1, 1)), b = new Date(Date.UTC(y, m - 2, 1));
  return { now: key(n.getUTCFullYear(), n.getUTCMonth()), before: key(b.getUTCFullYear(), b.getUTCMonth()), start: `${key(b.getUTCFullYear(), b.getUTCMonth())}-01`, end: `${key(y, m)}-01` };
}

export const pctChange = (now: number, before: number): number => (before > 0 ? Math.round(((now - before) / before) * 100) : 0);

export function buildPermitReport(counts: readonly SourceMonth[], markets: readonly ReportMarket[], today: Date): PermitReport {
  const { now, before } = reportMonths(today);
  const at = (sources: readonly string[], month: string) => counts.filter((c) => c.month === month && sources.includes(c.source)).reduce((s, c) => s + (Number(c.n) || 0), 0);
  const rows: ReportRow[] = [];
  const leftOut: LeftOut[] = [];
  for (const mk of markets) {
    const a = at(mk.sources, now), b = at(mk.sources, before);
    if (a === 0 && b === 0) continue;
    const change = pctChange(a, b);
    if (REPORT_LAGGING.includes(mk.market)) leftOut.push({ market: mk.market, why: "its public permit feed runs months behind" });
    else if (a < REPORT_MIN || b < REPORT_MIN) leftOut.push({ market: mk.market, why: "too few filings in one of the two months to compare" });
    else if (Math.abs(change) > REPORT_MAX_SWING) leftOut.push({ market: mk.market, why: "the two months are not comparable in our read of its records" });
    else rows.push({ market: mk.market, slug: mk.slug, now: a, before: b, change });
  }
  rows.sort((x, y) => y.now - x.now || x.market.localeCompare(y.market));
  const tn = rows.reduce((s, r) => s + r.now, 0), tb = rows.reduce((s, r) => s + r.before, 0);
  return { month: now, label: monthLabelLong(now), beforeLabel: monthLabelLong(before), rows, leftOut, total: { now: tn, before: tb, change: pctChange(tn, tb) } };
}

const signed = (n: number) => (n > 0 ? `up ${n}%` : n < 0 ? `down ${Math.abs(n)}%` : "flat");
export const changeWords = signed;
export const reportTitle = (r: PermitReport): string => `Commercial Building Permit Filings by City, ${r.label} | Contrax`;
export function reportSummary(r: PermitReport): string {
  if (r.rows.length === 0) return "There are not enough comparable filings to report this month.";
  const up = [...r.rows].sort((a, b) => b.change - a.change)[0], down = [...r.rows].sort((a, b) => a.change - b.change)[0];
  const parts = [`Across ${r.rows.length} markets, ${r.total.now.toLocaleString("en-US")} private commercial permits were filed in ${r.label}, ${signed(r.total.change)} from ${r.total.before.toLocaleString("en-US")} in ${r.beforeLabel}.`];
  if (up && up.change > 0) parts.push(`The largest rise was ${up.market}, ${signed(up.change)}.`);
  if (down && down.change < 0 && down.market !== up?.market) parts.push(`The largest fall was ${down.market}, ${signed(down.change)}.`);
  return parts.join(" ");
}
export const REPORT_PATH = "/reports/commercial-permits";
export const REPORT_METHOD: readonly string[] = [
  "Contrax reads public building permit records every day in each market it covers. This report counts the commercial permits in those records by the month they were filed, or issued where a city publishes only the issue date.",
  "Houses, small repairs and trade-only permits, and government work are left out, the same way they are left out of the Contrax list. So these are not a city's total permit counts, and they should not be compared with a city's own totals.",
  "Early plans, rezonings and projects read from news and agendas are not counted here. Only permits are.",
  `A market is left out when either month has fewer than ${REPORT_MIN} filings, when its feed runs months behind, or when the change is larger than ${REPORT_MAX_SWING}%, which in our experience is more often a record posted late than a real change. Markets left out are named below.`,
  "Cities post some permits late, so a month's count can rise after this page is written. The page is recounted every day and always shows the last full month.",
];
