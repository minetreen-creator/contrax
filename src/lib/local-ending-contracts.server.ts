import { LOCAL_ENDING_SOURCES, localEndingRows, localEndingUrl, type LocalEnding } from "./local-ending-contracts";

/**
 * Reads the open-data services live and keeps each answer for six hours in this server's memory. A
 * source that is down or slow is left out; the others still show. Never throws.
 */
const CACHE_MS = 6 * 3_600_000;
const cache = new Map<string, { at: number; rows: LocalEnding[] }>();

export async function loadLocalEnding(months: number, state: string | null, now = Date.now()): Promise<LocalEnding[]> {
  const from = new Date(now).toISOString().slice(0, 10);
  const to = new Date(now + months * 30.5 * 86_400_000).toISOString().slice(0, 10);
  const sources = LOCAL_ENDING_SOURCES.filter((s) => !state || s.state === state);
  const lists = await Promise.all(
    sources.map(async (s) => {
      const key = `${s.key}:${months}`;
      const hit = cache.get(key);
      if (hit && now - hit.at < CACHE_MS) return hit.rows;
      try {
        const res = await fetch(localEndingUrl(s, from, to), { headers: { Accept: "application/json", "User-Agent": "ContraxBot/1.0 (+https://www.contrax.company)" }, signal: AbortSignal.timeout(8000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const rows = localEndingRows(s, await res.json());
        cache.set(key, { at: now, rows });
        return rows;
      } catch (e) {
        console.error(`[local-ending] ${s.key} left out:`, (e as Error).message);
        return hit?.rows ?? [];
      }
    }),
  );
  return lists.flat().sort((a, b) => a.endDate.localeCompare(b.endDate));
}
