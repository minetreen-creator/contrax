/**
 * Cloud-server address ranges, for the visitor trail in the owner console: a "visitor" whose address
 * belongs to a cloud provider's rented servers is usually a program, not a person on home or phone
 * internet. This only adds a signal to the trail. It blocks nobody and changes no visitor count.
 *
 * The ranges are the providers' own published lists, read at run time (cloud-networks.server.ts):
 * nothing here is a remembered range. PURE: parsing and matching only.
 */
export interface CloudList {
  /** Shown to the owner: "Amazon cloud servers". */
  name: string;
  /** [first address, last address] as unsigned 32-bit numbers, IPv4 only. */
  ranges: [number, number][];
}

/** "184.169.212.170" as an unsigned 32-bit number; null for anything that is not plain IPv4. */
export function ipv4ToInt(ip: string | null | undefined): number | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(ip ?? "").trim());
  if (!m) return null;
  const p = m.slice(1).map(Number);
  if (p.some((n) => n > 255)) return null;
  return ((p[0]! << 24) >>> 0) + (p[1]! << 16) + (p[2]! << 8) + p[3]!;
}

/** "184.169.128.0/17" as [first, last]; null when it is not an IPv4 block of /8 or narrower. */
export function cidrRange(cidr: string): [number, number] | null {
  const [base, bitsRaw] = String(cidr).split("/");
  const start = ipv4ToInt(base);
  const bits = Number(bitsRaw);
  if (start === null || !Number.isInteger(bits) || bits < 8 || bits > 32) return null;
  const size = 2 ** (32 - bits);
  const first = Math.floor(start / size) * size;
  return [first, first + size - 1];
}

const toRanges = (cidrs: string[]): [number, number][] => cidrs.map(cidrRange).filter((r): r is [number, number] => !!r);

/** Amazon's ip-ranges.json: only the blocks its customers' servers use (service "EC2"). */
export function parseAmazonRanges(json: unknown): [number, number][] {
  const prefixes = (json as { prefixes?: { ip_prefix?: string; service?: string }[] } | null)?.prefixes;
  if (!Array.isArray(prefixes)) return [];
  return toRanges(prefixes.filter((p) => p?.service === "EC2" && typeof p.ip_prefix === "string").map((p) => p.ip_prefix as string));
}

/** Google's cloud.json: the blocks its cloud customers' servers use. */
export function parseGoogleCloudRanges(json: unknown): [number, number][] {
  const prefixes = (json as { prefixes?: { ipv4Prefix?: string }[] } | null)?.prefixes;
  if (!Array.isArray(prefixes)) return [];
  return toRanges(prefixes.filter((p) => typeof p?.ipv4Prefix === "string").map((p) => p.ipv4Prefix as string));
}

/** The provider whose servers hold this address, or null. */
export function cloudNetworkOf(ip: string | null | undefined, lists: readonly CloudList[]): string | null {
  const n = ipv4ToInt(ip);
  if (n === null) return null;
  for (const l of lists) if (l.ranges.some(([a, b]) => n >= a && n <= b)) return l.name;
  return null;
}

/** The line shown in the visitor trail. */
export function cloudSignalLabel(name: string): string {
  return `Address belongs to ${name}, where programs run. People browse from home, office or phone internet`;
}
