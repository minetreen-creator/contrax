/**
 * A site that answers HTTP 403 is telling our reader to stop, so we stop (owner rule: "403 = stop").
 *
 * Owner 2026-12-14 ("Yes"): the stop is seven days, then ONE retry. Four city boards answered 403 on
 * 2026-12-12 and 12-13 (Springfield MO, Trenton NJ, Bothell WA, Lincoln County NC) and were reading
 * normally again a day later, so a refusal from these sites is often a firewall that lets visitors
 * back. A permanent pause would have thrown away live sources over a one-day block.
 *
 *   clear    no 403 since the source last read cleanly: read as usual.
 *   watch    403s, but all inside one day: keep reading. One refused sync is usually the sites' shared
 *            firewall turning away our reader for that run, not the site's own decision.
 *   cooling  refused across a full day or more with no clean read between: stop asking for seven days.
 *   retry    seven days have passed since the last 403: this sync asks once.
 *   held     the retry was refused too: never asked again until the owner says so. A clean read is
 *            the only thing that clears it.
 *
 * 2026-12-15 correction. The first version paused a source on a single 403. That night one sync was
 * refused by 138 city boards at once (4:16 AM) and four more at midnight, and all 142 were paused
 * for a week: a firewall rejecting one run was read as 142 separate decisions. A source is now paused
 * only when its 403s span REFUSED_SPAN_HOURS with no clean read between.
 *
 * Sources in ROBOTS_PAUSED_SOURCES are separate: those are standing owner decisions and never retried.
 * BidNet groups keep their own cadence and refusal rule (~/jobs/bidnet-cadence).
 */
export const REFUSED_PAUSE_DAYS = 7;
/** 403s must span this long, with no clean read between, before a source is paused. */
export const REFUSED_SPAN_HOURS = 24;
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

export type RefusalState = "clear" | "watch" | "cooling" | "retry" | "held";

/** The 403 answers a source has given SINCE its last clean read: when the first and the last came. */
export interface Refusal {
  first403: number;
  last403: number;
}

/** PURE. */
export function refusalState(r: Refusal | null | undefined, nowMs: number): RefusalState {
  if (!r) return "clear";
  const span = r.last403 - r.first403;
  if (span < REFUSED_SPAN_HOURS * HOUR_MS) return "watch";
  // The pause begins once the span reaches a day, so the one retry falls at least seven days after
  // that: a 403 there stretches the span past seven and a half days.
  if (span >= (REFUSED_PAUSE_DAYS + 0.5) * DAY_MS) return "held";
  if (nowMs - r.last403 < REFUSED_PAUSE_DAYS * DAY_MS) return "cooling";
  return "retry";
}

/** The day the one retry falls on, as YYYY-MM-DD (UTC). PURE. */
export function retryDay(r: Refusal): string {
  return new Date(r.last403 + REFUSED_PAUSE_DAYS * DAY_MS).toISOString().slice(0, 10);
}

/** True when a run's errors include a 403 answer. PURE. */
export const refusedThisRun = (errors: readonly string[]): boolean => errors.some((e) => /\bHTTP 403\b/.test(e));

/** The sources a sync must not ask: cooling or held. PURE. */
export function refusedNow(refusals: ReadonlyMap<string, Refusal>, nowMs: number): Set<string> {
  const out = new Set<string>();
  for (const [source, r] of refusals) {
    const st = refusalState(r, nowMs);
    if (st === "cooling" || st === "held") out.add(source);
  }
  return out;
}

/** The owner's note about sources refused in the run that just finished. Null when there is nothing to say. PURE. */
export function refusalNotice(items: readonly { source: string; state: RefusalState; retryOn: string }[]): { subject: string; text: string } | null {
  const paused = items.filter((i) => i.state === "cooling");
  const held = items.filter((i) => i.state === "held");
  if (paused.length + held.length === 0) return null;
  const lines: string[] = [];
  if (paused.length) {
    lines.push("These sites have answered 403 (refused our reader) for a full day or more. We have stopped asking them. Each gets one retry after seven days:", "");
    for (const p of paused) lines.push(`- ${p.source}: one retry on ${p.retryOn}`);
  }
  if (held.length) {
    if (lines.length) lines.push("");
    lines.push("These sites refused the one retry too. They stay paused until you say otherwise:", "");
    for (const h of held) lines.push(`- ${h.source}`);
  }
  lines.push("", "Bids already collected from them stay on the site until they close. Nothing for you to do unless you want one switched back on.");
  const n = paused.length + held.length;
  return { subject: `Contrax: ${n} bid source${n === 1 ? "" : "s"} paused after a 403`, text: lines.join("\n") };
}

/**
 * Every source with a 403 since its last clean read. One read per sync. A clean read is a logged run
 * with no error text. BidNet groups are left out (their own rule).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function readRefusals(sql: any): Promise<Map<string, Refusal>> {
  const rows = (await sql`
    WITH clean AS (
      SELECT source, MAX(created_at) AS t FROM sync_logs WHERE errors IS NULL OR errors = '' GROUP BY source
    )
    SELECT l.source, MIN(l.created_at) AS first403, MAX(l.created_at) AS last403
    FROM sync_logs l
    LEFT JOIN clean c ON c.source = l.source
    WHERE l.errors ILIKE '%HTTP 403%' AND l.source NOT LIKE '%\\_bidnet' AND (c.t IS NULL OR l.created_at > c.t)
    GROUP BY l.source`) as { source: string; first403: string | Date; last403: string | Date }[];
  const out = new Map<string, Refusal>();
  for (const r of rows) out.set(r.source, { first403: new Date(r.first403).getTime(), last403: new Date(r.last403).getTime() });
  return out;
}
