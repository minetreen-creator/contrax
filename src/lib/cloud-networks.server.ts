import { cloudNetworkOf, parseAmazonRanges, parseGoogleCloudRanges, type CloudList } from "./cloud-networks";

/** The providers' own published lists. Read at most once a day per server instance. */
const SOURCES: { name: string; url: string; parse: (j: unknown) => [number, number][] }[] = [
  { name: "Amazon cloud servers", url: "https://ip-ranges.amazonaws.com/ip-ranges.json", parse: parseAmazonRanges },
  { name: "Google cloud servers", url: "https://www.gstatic.com/ipranges/cloud.json", parse: parseGoogleCloudRanges },
];
const DAY = 24 * 60 * 60 * 1000;
let cache: { at: number; lists: CloudList[] } | null = null;

export async function loadCloudLists(now: number = Date.now()): Promise<CloudList[]> {
  if (cache && now - cache.at < DAY) return cache.lists;
  const lists: CloudList[] = [];
  for (const s of SOURCES) {
    try {
      const res = await fetch(s.url, { signal: AbortSignal.timeout(4000) });
      if (!res.ok) continue;
      const ranges = s.parse(await res.json());
      if (ranges.length) lists.push({ name: s.name, ranges });
    } catch {
      // A list that cannot be read adds no signal. The trail still loads.
    }
  }
  // Keep a failed read for ten minutes only, so one slow moment does not hide the signal all day.
  cache = { at: lists.length === SOURCES.length ? now : now - DAY + 10 * 60 * 1000, lists };
  return lists;
}

/** "Amazon cloud servers" when this address is one of a provider's rented servers, else null. */
export async function cloudNetworkFor(ip: string | null | undefined): Promise<string | null> {
  if (!ip) return null;
  return cloudNetworkOf(ip, await loadCloudLists());
}
