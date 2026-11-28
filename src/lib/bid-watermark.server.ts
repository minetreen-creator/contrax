import { createHash } from "node:crypto";
import { sql } from "~/db";
import { getRequestContext } from "~/lib/request-context";
import { isDeclaredCrawler, newWatermarkToken } from "~/lib/bid-watermark";

/** See src/lib/bid-watermark.ts. The IP is kept only as an md5 hash. */
let ready = false;
async function ensureTable(): Promise<void> {
  if (ready) return;
  await sql()`CREATE TABLE IF NOT EXISTS bid_watermarks (
    token TEXT PRIMARY KEY,
    bid_id INTEGER NOT NULL,
    ip_md5 TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`;
  // Owner 2026-11-15 ("watermark the pages too"): report pages carry the same mark. bid_id is 0
  // for those rows and `page` holds the address that was served.
  await sql()`ALTER TABLE bid_watermarks ADD COLUMN IF NOT EXISTS page TEXT`;
  // Owner 2026-11-28 ("1"): about 20,000 marked bid pages a day were being read from a pool of
  // rotating addresses and the row could not say by whom. Each mark now also keeps the browser
  // string, the country and the network number of the request. The IP itself is still never kept.
  await sql()`ALTER TABLE bid_watermarks ADD COLUMN IF NOT EXISTS ua TEXT, ADD COLUMN IF NOT EXISTS country TEXT, ADD COLUMN IF NOT EXISTS asn TEXT`;
  ready = true;
}

/** Who asked for the page, from the request's own headers: browser string, country, network number. Never throws. */
async function requestOrigin(): Promise<{ ua: string | null; country: string | null; asn: string | null }> {
  try {
    const { getRequest } = await import("@tanstack/react-start/server");
    const h = getRequest().headers;
    const clean = (v: string | null, max: number) => (v ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max) || null : null);
    return { ua: clean(h.get("user-agent"), 180), country: clean(h.get("x-vercel-ip-country"), 2), asn: clean(h.get("x-vercel-ip-as-number"), 12) };
  } catch {
    return { ua: null, country: null, asn: null };
  }
}

/** The browser string of the request being served, or "" when there is none (a job, a test). */
async function requestUserAgent(): Promise<string> {
  try {
    const { getRequest } = await import("@tanstack/react-start/server");
    return getRequest().headers.get("user-agent") ?? "";
  } catch {
    return "";
  }
}

/** Record a token for this render of a bid page. Fail-open: null means no watermark. */
export async function recordBidWatermark(bidId: number): Promise<string | null> {
  try {
    // A search or AI crawler that names itself gets the page without a mark and without a row.
    if (isDeclaredCrawler(await requestUserAgent())) return null;
    await ensureTable();
    const ip = getRequestContext().ip;
    const ipMd5 = ip ? createHash("md5").update(ip).digest("hex") : null;
    const token = newWatermarkToken();
    const who = await requestOrigin();
    await sql()`INSERT INTO bid_watermarks (token, bid_id, ip_md5, ua, country, asn) VALUES (${token}, ${bidId}, ${ipMd5}, ${who.ua}, ${who.country}, ${who.asn}) ON CONFLICT (token) DO NOTHING`;
    return token;
  } catch (e) {
    console.error("[bid-watermark] not recorded:", (e as Error).message);
    return null;
  }
}

/**
 * Record a token for this render of a report page (the reseller preview, the sample report).
 * Fail-open: null means no watermark. `page` is the address served, e.g. "/partner-preview/acme".
 */
export async function recordPageWatermark(page: string): Promise<string | null> {
  try {
    await ensureTable();
    const ip = getRequestContext().ip;
    const ipMd5 = ip ? createHash("md5").update(ip).digest("hex") : null;
    const token = newWatermarkToken();
    const who = await requestOrigin();
    await sql()`INSERT INTO bid_watermarks (token, bid_id, ip_md5, page, ua, country, asn) VALUES (${token}, 0, ${ipMd5}, ${page.slice(0, 200)}, ${who.ua}, ${who.country}, ${who.asn}) ON CONFLICT (token) DO NOTHING`;
    return token;
  } catch (e) {
    console.error("[bid-watermark] page mark not recorded:", (e as Error).message);
    return null;
  }
}

/** Owner lookup: who was served each token (bid, time, and that visit's country and browser). */
export async function lookupBidWatermarks(tokens: string[]): Promise<
  { token: string; bid_id: number | null; bid_title: string | null; page: string | null; served_at: string | null; country: string | null; user_agent: string | null; views_that_hour: number }[]
> {
  if (!tokens.length) return [];
  await ensureTable();
  const out = [];
  for (const token of tokens.slice(0, 20)) {
    const [w] = (await sql()`
      SELECT w.bid_id, w.created_at, w.ip_md5, w.page, b.title FROM bid_watermarks w LEFT JOIN bids b ON b.id = w.bid_id WHERE w.token = ${token}`) as {
      bid_id: number; created_at: string | Date; ip_md5: string | null; title: string | null; page: string | null;
    }[];
    if (!w) {
      out.push({ token, bid_id: null, bid_title: null, page: null, served_at: null, country: null, user_agent: null, views_that_hour: 0 });
      continue;
    }
    const at = new Date(w.created_at);
    const [pv] = (w.ip_md5
      ? await sql()`
        SELECT v.country, pv.user_agent FROM page_views pv LEFT JOIN visitors v ON v.visitor_id = pv.visitor_id
        WHERE md5(pv.ip) = ${w.ip_md5} AND pv.created_at BETWEEN ${new Date(at.getTime() - 120_000)} AND ${new Date(at.getTime() + 120_000)}
        ORDER BY abs(extract(epoch from pv.created_at - ${at})) LIMIT 1`
      : []) as { country: string | null; user_agent: string | null }[];
    const [n] = (w.ip_md5
      ? await sql()`SELECT COUNT(*)::int AS n FROM bid_watermarks WHERE ip_md5 = ${w.ip_md5} AND created_at BETWEEN ${new Date(at.getTime() - 1_800_000)} AND ${new Date(at.getTime() + 1_800_000)}`
      : [{ n: 0 }]) as { n: number }[];
    out.push({
      token,
      bid_id: Number(w.bid_id),
      bid_title: w.title ? String(w.title) : null,
      page: w.page ? String(w.page) : null,
      served_at: at.toISOString(),
      country: pv?.country ?? null,
      user_agent: pv?.user_agent ?? null,
      views_that_hour: Number(n?.n ?? 0),
    });
  }
  return out;
}
