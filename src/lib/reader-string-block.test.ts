import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { blockedSignedOutReader, blockedUserAgent, SIGNED_OUT_BLOCKED_USER_AGENT as UA } from "./blocked-user-agents";

describe("the one-search reader's exact browser string (owner 2026-12-18)", () => {
  test("signed out, it is refused on the finder pages and everywhere else", () => {
    for (const p of ["/radar", "/sub-finder", "/recompetes", "/", "/bid/123", "/api/radar"]) expect(blockedSignedOutReader(UA, null, p)).toBe(true);
    expect(blockedSignedOutReader(UA, "contrax_anon=1; other=2", "/radar")).toBe(true);
    expect(blockedSignedOutReader(UA, "contrax_session=", "/radar")).toBe(true);
  });
  test("a signed-in member on that browser is never refused, and anyone can still reach sign-in", () => {
    expect(blockedSignedOutReader(UA, "a=1; contrax_session=abc123", "/radar")).toBe(false);
    for (const p of ["/login", "/signup", "/forgot-password", "/reset-password", "/api/login", "/api/signup", "/api/auth/google", "/api/logout"]) expect(blockedSignedOutReader(UA, null, p)).toBe(false);
  });
  test("only the exact string: other versions, other systems and phones pass", () => {
    for (const ua of [UA.replace("159", "158"), UA.replace("159", "160"), UA.replace("X11; Linux x86_64", "Windows NT 10.0; Win64; x64"), UA.replace("X11; Linux x86_64", "Macintosh; Intel Mac OS X 10_15_7"), UA + " Edg/159.0.0.0", "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36", "Mozilla/5.0 (compatible; ContraxBot/1.0; +https://www.contrax.company)", "", null]) expect(blockedSignedOutReader(ua, null, "/radar")).toBe(false);
    expect(blockedUserAgent(UA)).toBeNull();
    expect(readFileSync(new URL("../../vercel-entry.ts", import.meta.url), "utf8")).toContain('blockedSignedOutReader(String(req.headers["user-agent"] ?? "")');
  });
});
