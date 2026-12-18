/**
 * Client-IP resolution + single-IP block guard for the auth/signup endpoints.
 *
 * `getClientIp` mirrors the exact resolution order used by the analytics routes
 * (src/routes/api/event.ts, src/routes/api/page-view.ts): read `x-forwarded-for`
 * first value, then `cf-connecting-ip`, then `x-real-ip`. Extracted here so the
 * guarded auth endpoints share one DRY implementation.
 *
 * `isBlockedIp` is an exact-match guard (NOT a range): it returns true only when
 * the resolved client IP equals an entry in `BLOCKED_IPS`. Kept as a small
 * exported array so future IPs are trivial to add and it can be unit-tested.
 *
 * This module is pure (no node builtins, no DB, no env), so it is safe both on
 * the server and when imported from client-bundled route files.
 */
export const BLOCKED_IPS: string[] = [
  "5.175.149.80",
  "158.62.139.139",
];

/**
 * Whole address blocks, refused until a date (owner 2026-12-14, "block the former scraper from
 * Miami"). One address would do nothing: this visitor arrived from a different address in the same
 * rented block on every visit. Checked before it was added: every visit the site has ever had from
 * the block (18, all since December 3) used one identical automated browser string, each opened a
 * single page and named that same page as where it came from, and no signed-in member has ever
 * used an address in it. Like a console block it ends by itself, after 30 days, because rented
 * address space changes hands; renew it only after checking again. A refused visitor sees the
 * message with our contact email, like any other block.
 */
export const BLOCKED_NETWORKS: readonly { prefix: string; until: string }[] = [
  { prefix: "152.163.", until: "2027-01-13" },
];

/** True when the address is inside a blocked block that has not yet ended. PURE. */
export function isBlockedNetwork(ip: string | null | undefined, nowMs: number = Date.now()): boolean {
  const v = String(ip ?? "").trim();
  if (!v) return false;
  return BLOCKED_NETWORKS.some((n) => v.startsWith(n.prefix) && nowMs < Date.parse(`${n.until}T00:00:00Z`));
}

/**
 * Whole networks, by network number, refused until a date (owner 2026-12-18, "yes and block them",
 * after the reports to the address owners' abuse desks). The one-search reader on the bid finder
 * came through these on December 15 to 18. Checked before adding: every visit the site has ever
 * recorded from each of them (14 in all) used the reader's one Linux desktop browser string; none
 * was a phone, a Windows or Mac computer, or a signed-in member. Each ends by itself after 30 days;
 * renew only after checking again.
 *
 * NOT here, on purpose: 6079 (a home internet company's own network; the reader used it 3 times,
 * but real households in the Northeast and around Washington use it too) and the home and mobile
 * providers the reader also borrows (src/lib/proxy-burst-notes.ts). 46516 and 212238 from the
 * 2026-12-16 agreement were not seen in this run and are left for the marker (marker-listing.ts);
 * 3257 and 62874 are blocked here, so their markers no longer reach them.
 */
export const BLOCKED_NETWORK_NUMBERS: readonly { network: string; until: string }[] = [
  { network: "3257", until: "2027-01-17" },
  { network: "30058", until: "2027-01-17" },
  { network: "62874", until: "2027-01-17" },
  { network: "18779", until: "2027-01-17" },
  { network: "27411", until: "2027-01-17" },
];

/** True when the network number (Vercel's x-vercel-ip-as-number) is blocked and the block has not ended. PURE. */
export function isBlockedNetworkNumber(asn: string | null | undefined, nowMs: number = Date.now()): boolean {
  const n = String(asn ?? "").replace(/^AS/i, "").trim();
  if (!/^\d+$/.test(n)) return false;
  return BLOCKED_NETWORK_NUMBERS.some((b) => b.network === n && nowMs < Date.parse(`${b.until}T00:00:00Z`));
}

/**
 * Resolves the client IP from a Request using the same proxy header order as
 * the analytics routes: x-forwarded-for (first entry) → cf-connecting-ip →
 * x-real-ip. Returns null when no header is present.
 */
export function getClientIp(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const ip = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-real-ip");
  return ip ? ip.slice(0, 64) : null;
}

/**
 * Returns true when the resolved client IP is on the exact-match blocklist.
 * A missing/unresolvable IP is never blocked (fail-open on unknown, so real
 * users behind misconfigured proxies are not locked out).
 */
export function isBlockedIp(request: Request): boolean {
  const ip = getClientIp(request);
  if (!ip) return false;
  return BLOCKED_IPS.includes(ip);
}
