import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

// Owner 2026-11-28 ("1"): a pool of rotating addresses read the whole catalog and the record could not say who.
const server = readFileSync(new URL("./bid-watermark.server.ts", import.meta.url), "utf8");

test("each mark keeps the browser string, country and network number, and still no IP", () => {
  expect(server).toContain("ADD COLUMN IF NOT EXISTS ua TEXT, ADD COLUMN IF NOT EXISTS country TEXT, ADD COLUMN IF NOT EXISTS asn TEXT");
  expect(server).toContain("INSERT INTO bid_watermarks (token, bid_id, ip_md5, ua, country, asn)");
  expect(server).toContain("INSERT INTO bid_watermarks (token, bid_id, ip_md5, page, ua, country, asn)");
  expect(server).toContain('h.get("x-vercel-ip-country")');
  // The address itself is only ever hashed.
  expect(server).toContain('createHash("md5")');
  expect(server).not.toMatch(/INSERT INTO bid_watermarks \([^)]*\bip\b[^_]/);
});

test("reading who asked can never stop a page from being served", () => {
  expect(server).toContain("return { ua: null, country: null, asn: null };");
});
