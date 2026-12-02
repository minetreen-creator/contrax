/**
 * Home internet addresses that sit inside a block we otherwise treat as cloud servers.
 *
 * Owner 2026-12-02 ("what bots?"): five South Carolina iPhone visits from Facebook were hidden as
 * link-preview fetchers because their addresses start with 35. The 35.128 to 35.151 range is
 * Charter (Spectrum) home internet, a main provider in upstate South Carolina; Amazon and Google
 * servers sit above it. A Spectrum customer tapping a Facebook post is a person and is counted.
 */
const CHARTER_35 = "^35[.](12[89]|13[0-9]|14[0-9]|15[01])[.]";

/** SQL: true when the column holds a Charter home address in the 35 block. */
export function charterHomeIpSql(column: string): string {
  return `${column} ~ '${CHARTER_35}'`;
}

/** True for a Charter home address in the 35 block. PURE. */
export function isCharterHomeIp(ip: string | null | undefined): boolean {
  return new RegExp(CHARTER_35).test(String(ip ?? ""));
}
