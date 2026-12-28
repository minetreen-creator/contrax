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
    const rows = await sql()`
      SELECT email, plan, billing, markets, trade, status,
        to_char(started_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS started_at,
        to_char(last_sent_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS last_sent_at
      FROM private_subscribers ORDER BY started_at DESC LIMIT 500`;
    return Response.json(rows, { headers: { "Cache-Control": "no-store" } });
  } catch {
    // The table is created by the first sale; before that there is nobody to list.
    return Response.json([], { headers: { "Cache-Control": "no-store" } });
  }
}

export const Route = createFileRoute("/api/admin/private-subscribers")({ server: { handlers: { GET: handler } } });
