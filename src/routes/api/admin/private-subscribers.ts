import { createFileRoute } from "@tanstack/react-router";
import { sql } from "~/db";
import { getUserFromRequest } from "~/lib/api-auth";

/**
 * GET /api/admin/private-subscribers — who pays for the Private Projects List (owner 2026-12-20:
 * the Signups page showed only accounts from the closed government product). Admin only.
 */
async function handler({ request }: { request: Request }) {
  const user = await getUserFromRequest(request);
  if (!user) return Response.json({ error: "Not authenticated" }, { status: 401 });
  if (!user.is_admin) return Response.json({ error: "Admin access required" }, { status: 403 });
  try {
    // The visitor column is added by this step; without it the first read after a deploy failed and the panel showed no one (2026-12-28).
    const { ensureSubscribersTable } = await import("~/lib/private-delivery.server");
    await ensureSubscribersTable();
    const rows = await sql()`
      SELECT email, plan, billing, markets, trade, status, visitor_id,
        to_char(started_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS started_at,
        to_char(last_sent_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS last_sent_at
      FROM private_subscribers ORDER BY started_at DESC LIMIT 500`;
    // Owner 2026-12-28: the visit behind each sale (where they came from, first page, pages seen, last page before paying).
    const out = [] as Record<string, unknown>[];
    for (const r of rows as Record<string, unknown>[]) {
      const { visitor_id, ...rest } = r;
      let path: unknown = null;
      if (typeof visitor_id === "string" && visitor_id) {
        try {
          const v = (await sql()`
            SELECT path, referrer, source, to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS at
            FROM page_views WHERE visitor_id = ${visitor_id} AND created_at <= ${String(r.started_at)}::timestamptz + INTERVAL '5 minutes'
            ORDER BY created_at LIMIT 200`) as { path: string; referrer: string | null; source: string | null; at: string }[];
          if (v.length) {
            const host = (u: string | null) => { try { return u ? new URL(u).hostname.replace(/^www\./, "") : ""; } catch { return ""; } };
            const from = v[0].source || host(v[0].referrer) || "typed the address or an untracked link";
            path = { from, firstSeen: v[0].at, firstPage: v[0].path, views: v.length, pages: [...new Set(v.map((x) => x.path))].slice(0, 12), lastPage: v[v.length - 1].path };
          }
        } catch { path = null; }
      }
      out.push({ ...rest, path });
    }
    return Response.json(out, { headers: { "Cache-Control": "no-store" } });
  } catch {
    // The table is created by the first sale; before that there is nobody to list.
    return Response.json([], { headers: { "Cache-Control": "no-store" } });
  }
}

export const Route = createFileRoute("/api/admin/private-subscribers")({ server: { handlers: { GET: handler } } });
