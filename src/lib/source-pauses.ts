/**
 * Sources the morning read leaves alone for a while (owner 2026-12-23: "switch it to paused until
 * December 30 so it honors your 7-day cooldown rule instead of knocking again tomorrow morning").
 * His rule for a site that answers 403: pause it seven days, then try once; if that try is refused
 * too, it stays paused until he says otherwise. Stored projects are kept the whole time. PURE.
 */
export const SOURCE_PAUSES: Record<string, { until: string; why: string }> = {
  // Houston's weekly permit reports answered 403 on the 2026-12-23 morning read.
  // Owner 2026-12-27 ("Can we try Houston now?"): the one try moves up from Dec 30 to today. If it is refused, Houston stays paused until he says otherwise.
  houston_tx_permits: { until: "2026-12-27", why: "answered 403 on Dec 23" },
};

/** The date (YYYY-MM-DD, Eastern) a source is paused until, or null when it is not paused on that day. The pause ends at the start of its `until` day. */
export function sourcePausedUntil(source: string, now: number): string | null {
  const p = SOURCE_PAUSES[source];
  if (!p) return null;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(now));
  return today < p.until ? p.until : null;
}

/** "Dec 30" from "2026-12-30". */
export function pauseDay(until: string): string {
  const [, m, d] = until.split("-").map(Number);
  return `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]} ${d}`;
}
