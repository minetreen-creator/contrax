import { createFileRoute } from "@tanstack/react-router";
import { getUserFromRequest } from "~/lib/api-auth";
import { sql } from "~/db";
import { placeLabel } from "~/lib/live-console";
import { cameFromLabel, isLikelyScraper, medianGapSeconds, scraperSignals, type VisitorTrail } from "~/lib/scraper-watch";
import { ensureTrackedVisitorsTable } from "~/lib/scraper-watch.server";
import { clearIpBlockCache, ensureBlockedIpsTable, isIpBlocked } from "~/lib/ip-block.server";
import { getClientIp } from "~/lib/request-ip";
import { cloudSignalLabel } from "~/lib/cloud-networks";
import { cloudNetworkFor } from "~/lib/cloud-networks.server";
import { hasPaidBidAccess } from "~/lib/head-start.server";

/**
 * Scraper tracker (src/lib/scraper-watch.ts). Admin only.
 *
 * GET  /api/admin/track-visitor?vid=<id>   → the visitor's trail (VisitorTrail)
 * POST /api/admin/track-visitor { vid, action: "track" | "untrack" | "block" | "unblock", note? }
 *   block / unblock put the visitor's latest IP on or off the site-wide
 *   blocklist (src/lib/ip-block.server.ts). You can't block your own IP.
 *
 * Unlike "Watch visitor" there is no lead-score gate: the point is to keep an
 * eye on traffic that is NOT a lead. The trail includes the raw IP, so every
 * read is written to admin_network_access_audit like the Visitor Intel panel.
 */
async function admin(request: Request) {
  const user = await getUserFromRequest(request);
  if (!user) return { user: null, error: Response.json({ error: "Not authenticated" }, { status: 401 }) };
  if (!user.is_admin) return { user: null, error: Response.json({ error: "Admin access required" }, { status: 403 }) };
  return { user, error: null };
}

function cleanVid(v: unknown): string {
  const s = typeof v === "string" ? v.trim() : "";
  return s && s.length <= 64 ? s : "";
}

async function GET({ request }: { request: Request }) {
  const { user, error } = await admin(request);
  if (!user) return error;
  const vid = cleanVid(new URL(request.url).searchParams.get("vid"));
  if (!vid) return Response.json({ error: "vid is required" }, { status: 400 });
  const db = sql();
  try {
    await ensureTrackedVisitorsTable();
    const [v] = (await db`
      SELECT first_seen_at, last_seen_at, last_ip, city, region, country, device_type, browser_label
      FROM visitors WHERE visitor_id = ${vid}
    `) as {
      first_seen_at: string | null;
      last_seen_at: string | null;
      last_ip: string | null;
      city: string | null;
      region: string | null;
      country: string | null;
      device_type: string | null;
      browser_label: string | null;
    }[];
    const [agg] = (await db`
      SELECT COUNT(*)::int AS total,
             MIN(created_at) AS first_at,
             MAX(created_at) AS last_at,
             BOOL_OR(user_id IS NOT NULL) AS signed_in,
             (ARRAY_AGG(user_agent ORDER BY created_at DESC))[1] AS ua,
             (ARRAY_AGG(medium ORDER BY created_at ASC))[1] AS medium,
             (ARRAY_AGG(ip ORDER BY created_at DESC))[1] AS ip,
             (ARRAY_AGG(city ORDER BY created_at DESC))[1] AS city,
             (ARRAY_AGG(region ORDER BY created_at DESC))[1] AS region
      FROM page_views WHERE visitor_id = ${vid}
    `) as { total: number; first_at: string | null; last_at: string | null; signed_in: boolean | null; ua: string | null; medium: string | null; ip: string | null; city: string | null; region: string | null }[];
    if (!v && !Number(agg?.total)) return Response.json({ error: "Visitor not found" }, { status: 404 });

    const hourRows = (await db`
      SELECT created_at FROM page_views
      WHERE visitor_id = ${vid} AND created_at > NOW() - INTERVAL '60 minutes'
      ORDER BY created_at ASC
    `) as { created_at: string }[];
    const pages = (await db`
      SELECT split_part(path, '?', 1) AS path, COUNT(*)::int AS views, MAX(created_at) AS last_at
      FROM page_views WHERE visitor_id = ${vid}
      GROUP BY 1 ORDER BY views DESC, last_at DESC LIMIT 15
    `) as { path: string; views: number; last_at: string }[];
    const [bids] = (await db`
      SELECT COUNT(DISTINCT split_part(path, '?', 1))::int AS n FROM page_views
      WHERE visitor_id = ${vid} AND created_at > NOW() - INTERVAL '60 minutes' AND path LIKE '/bid/%'
    `) as { n: number }[];

    let cameFrom = cameFromLabel([]);
    try {
      const refs = (await db`
        SELECT referrer, source, medium FROM page_views
        WHERE visitor_id = ${vid} AND (referrer IS NOT NULL OR source IS NOT NULL)
        ORDER BY created_at ASC LIMIT 10
      `) as { referrer: string | null; source: string | null; medium: string | null }[];
      cameFrom = cameFromLabel(refs);
    } catch {
      // Older rows without referrer columns: leave it as Direct.
    }

    let searches: VisitorTrail["searches"] = [];
    let searchesHour = 0;
    try {
      const rows = (await db`
        SELECT trade, state, matched, created_at FROM radar_search_log
        WHERE visitor_id = ${vid} ORDER BY created_at DESC LIMIT 10
      `) as { trade: string; state: string; matched: number; created_at: string }[];
      searches = rows.map((r) => ({ trade: r.trade, state: r.state, matched: Number(r.matched), at: new Date(r.created_at).toISOString() }));
      searchesHour = rows.filter((r) => Date.now() - new Date(r.created_at).getTime() <= 3_600_000).length;
    } catch {
      // No searches saved yet.
    }

    const ip = agg?.ip ?? v?.last_ip ?? null;
    let sameIpVisitors = 0;
    if (ip) {
      const [n] = (await db`
        SELECT COUNT(DISTINCT visitor_id)::int AS n FROM page_views
        WHERE ip = ${ip} AND visitor_id IS NOT NULL AND visitor_id <> ${vid}
          AND created_at > NOW() - INTERVAL '24 hours'
      `) as { n: number }[];
      sameIpVisitors = Number(n?.n ?? 0);
    }

    const [t] = (await db`SELECT tracked_at, note FROM tracked_visitors WHERE visitor_id = ${vid}`) as { tracked_at: string; note: string | null }[];

    // The account this visitor signed in to, if any (owner 2026-11-08, "I want to know who
    // people are"): only from their own sign-ins on this device (page_views.user_id).
    let account: VisitorTrail["account"] = null;
    if (agg?.signed_in) {
      try {
        const [a] = (await db`
          SELECT u.id, u.is_admin, u.email, u.company_name, u.created_at
          FROM users u
          WHERE u.id::text = (
            SELECT user_id FROM page_views
            WHERE visitor_id = ${vid} AND user_id IS NOT NULL
            ORDER BY created_at DESC LIMIT 1
          )
        `) as { id: number; is_admin: boolean; email: string; company_name: string | null; created_at: string | null }[];
        if (a?.email) {
          account = {
            email: String(a.email),
            company: a.company_name ? String(a.company_name) : null,
            signedUp: a.created_at ? new Date(a.created_at).toISOString() : null,
            paid: await hasPaidBidAccess({ id: a.id, is_admin: a.is_admin }),
          };
        }
      } catch (accountError) {
        console.error("[api/admin/track-visitor] account lookup failed", accountError);
      }
    }

    // Raw IP in the payload: record the access first, fail closed.
    try {
      await db`CREATE TABLE IF NOT EXISTS admin_network_access_audit (
        id BIGSERIAL PRIMARY KEY,
        admin_user_id INTEGER NOT NULL,
        admin_email TEXT NOT NULL,
        visitor_id TEXT NOT NULL,
        accessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`;
      await db`INSERT INTO admin_network_access_audit (admin_user_id, admin_email, visitor_id)
        VALUES (${user.id}, ${user.email}, ${vid})`;
    } catch (auditError) {
      console.error("[api/admin/track-visitor] network audit unavailable", auditError);
      return Response.json({ error: "Network access audit unavailable" }, { status: 503 });
    }

    const hitTimesHour = hourRows.map((r) => new Date(r.created_at).getTime());
    const signals = scraperSignals({
      country: v?.country ?? null,
      userAgent: agg?.ua ?? null,
      medium: agg?.medium ?? null,
      hitTimesHour,
      bidPagesHour: Number(bids?.n ?? 0),
      searchesHour,
      signedIn: !!agg?.signed_in,
      sameIpVisitors,
    });
    // An address on a cloud provider's rented servers is a signal, never a block or a count change.
    const cloud = await cloudNetworkFor(ip).catch(() => null);
    if (cloud) signals.push({ key: "cloud-server", label: cloudSignalLabel(cloud) });
    const iso = (x: string | null | undefined) => (x ? new Date(x).toISOString() : null);
    const trail: VisitorTrail = {
      vid,
      tracked: !!t,
      trackedAt: iso(t?.tracked_at),
      note: t?.note ?? null,
      place: placeLabel(agg?.city ?? v?.city, agg?.region ?? v?.region),
      country: v?.country ?? null,
      ip,
      ipBlocked: ip ? await isIpBlocked(ip) : false,
      browser: v?.browser_label ?? null,
      device: v?.device_type ?? null,
      userAgent: agg?.ua ? String(agg.ua).slice(0, 300) : null,
      firstSeen: iso(agg?.first_at ?? v?.first_seen_at),
      lastSeen: iso(agg?.last_at ?? v?.last_seen_at),
      cameFrom,
      viewsTotal: Number(agg?.total ?? 0),
      viewsHour: hitTimesHour.length,
      medianGap: medianGapSeconds(hitTimesHour),
      sameIpVisitors,
      pages: pages.map((p) => ({ path: String(p.path).slice(0, 80), views: Number(p.views), lastAt: new Date(p.last_at).toISOString() })),
      searches,
      signals,
      likelyScraper: isLikelyScraper(signals),
      account,
    };
    return Response.json(trail, { headers: { "Cache-Control": "private, no-store, max-age=0" } });
  } catch (err) {
    console.error("[api/admin/track-visitor] error:", err);
    return Response.json({ error: "Failed to load the visitor trail" }, { status: 500 });
  }
}

async function POST({ request }: { request: Request }) {
  const { user, error } = await admin(request);
  if (!user) return error;
  let body: { vid?: unknown; action?: unknown; note?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const vid = cleanVid(body.vid);
  if (!vid) return Response.json({ error: "vid is required" }, { status: 400 });
  const action = body.action;
  if (action !== "track" && action !== "untrack" && action !== "block" && action !== "unblock") {
    return Response.json({ error: 'action must be "track", "untrack", "block" or "unblock"' }, { status: 400 });
  }
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 200) || null : null;
  const db = sql();
  if (action === "block" || action === "unblock") {
    try {
      const [row] = (await db`
        SELECT ip FROM page_views WHERE visitor_id = ${vid} AND ip IS NOT NULL AND ip <> ''
        ORDER BY created_at DESC LIMIT 1
      `) as { ip: string }[];
      const ip = row?.ip ?? null;
      if (!ip) return Response.json({ error: "No IP on file for this visitor" }, { status: 404 });
      await ensureBlockedIpsTable();
      if (action === "block") {
        if (ip === getClientIp(request)) {
          return Response.json({ error: "That's your own IP, so it wasn't blocked" }, { status: 400 });
        }
        // Never block an address a member uses (owner 2026-11-08): phone carriers and
        // offices share one address among many people, and blocking it locks them out too.
        const [use] = (await db`
          SELECT COUNT(DISTINCT user_id)::int AS members, COUNT(DISTINCT visitor_id)::int AS visitors
          FROM page_views WHERE ip = ${ip} AND created_at > NOW() - INTERVAL '30 days'
        `) as { members: number; visitors: number }[];
        if ((use?.members ?? 0) > 0) {
          return Response.json(
            { error: "A signed-in Contrax account used this address in the last 30 days (likely a shared phone or office address), so it wasn't blocked." },
            { status: 409 },
          );
        }
        // Re-blocking restarts the BLOCK_DAYS clock.
        await db`INSERT INTO blocked_ips (ip, visitor_id, note) VALUES (${ip}, ${vid}, ${note})
          ON CONFLICT (ip) DO UPDATE SET blocked_at = NOW(), visitor_id = EXCLUDED.visitor_id, note = EXCLUDED.note`;
        // Blocked visitors stay on the tracked list so you can see if they try a new IP.
        await ensureTrackedVisitorsTable();
        await db`INSERT INTO tracked_visitors (visitor_id, note) VALUES (${vid}, ${note ?? "blocked"})
          ON CONFLICT (visitor_id) DO NOTHING`;
      } else {
        await db`DELETE FROM blocked_ips WHERE ip = ${ip}`;
      }
      clearIpBlockCache();
      return Response.json({ ok: true, vid, ip, blocked: action === "block" });
    } catch (err) {
      console.error("[api/admin/track-visitor] block failed:", err);
      return Response.json({ error: "Could not save the block" }, { status: 500 });
    }
  }
  try {
    await ensureTrackedVisitorsTable();
    if (action === "track") {
      await db`INSERT INTO tracked_visitors (visitor_id, note) VALUES (${vid}, ${note})
        ON CONFLICT (visitor_id) DO UPDATE SET note = COALESCE(EXCLUDED.note, tracked_visitors.note)`;
    } else {
      await db`DELETE FROM tracked_visitors WHERE visitor_id = ${vid}`;
    }
    return Response.json({ ok: true, vid, tracked: action === "track" });
  } catch (err) {
    console.error("[api/admin/track-visitor] write failed:", err);
    return Response.json({ error: "Could not save" }, { status: 500 });
  }
}

export const Route = createFileRoute("/api/admin/track-visitor")({
  server: { handlers: { GET, POST } },
});
