import { createFileRoute } from "@tanstack/react-router";
import { sql } from "~/db";
import { getUserFromRequest } from "~/lib/api-auth";
import { BOT_EXCLUSION_SQL } from "~/lib/bot-exclusion";
import { CLICK_RECIPIENT_SQL, clickWindows, emailCampaign, emailKindLabel, UNTAGGED_KIND_PATHS, type EmailBatch } from "~/lib/email-results";
import { ensureOutreach } from "~/lib/outreach.server";

const DAYS = 14;

/**
 * GET /api/admin/email-results — outreach email by batch (kind and Eastern day sent) for the last
 * 14 days: sent, failed, people who clicked through, unsubscribes, and the businesses it went to.
 * Admin only. Business names are returned; email addresses are not.
 */
async function handler({ request }: { request: Request }) {
  const user = await getUserFromRequest(request);
  if (!user) return Response.json({ error: "Not authenticated" }, { status: 401 });
  if (!user.is_admin) return Response.json({ error: "Admin access required" }, { status: 403 });
  try {
    await ensureOutreach();
    const db = sql();
    const rows = (await db`
      SELECT c.kind, to_char(c.sent_at AT TIME ZONE 'America/New_York', 'YYYY-MM-DD') AS day, MIN(c.sent_at) AS first_sent,
             COUNT(*) FILTER (WHERE c.status = 'sent')::int AS sent, COUNT(*) FILTER (WHERE c.status = 'failed')::int AS failed,
             COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM outreach_suppressions s WHERE s.email = LOWER(c.email) AND s.created_at >= c.sent_at))::int AS unsubscribed,
             COALESCE(json_agg(json_build_object('business', c.business, 'place', c.place) ORDER BY c.business) FILTER (WHERE c.status = 'sent'), '[]'::json) AS recipients
      FROM outreach_contacts c
      WHERE c.sent_at > NOW() - make_interval(days => ${DAYS})
      GROUP BY 1, 2 ORDER BY MIN(c.sent_at) DESC LIMIT 40`) as {
      kind: string; day: string; first_sent: string | Date; sent: number; failed: number; unsubscribed: number; recipients: { business: string; place: string | null }[] | string;
    }[];
    const windows = clickWindows(rows.map((r) => ({ ...r, firstSentAt: new Date(r.first_sent).toISOString() })), new Date().toISOString());
    const batches: EmailBatch[] = [];
    for (const b of windows) {
      const untagged = UNTAGGED_KIND_PATHS[b.kind];
      const [c] = (untagged
        ? await db`SELECT COUNT(DISTINCT COALESCE(visitor_id, ip))::int AS n FROM page_views
            WHERE created_at >= ${b.firstSentAt} AND created_at < ${b.until} AND path LIKE ${untagged + "%"} AND NOT ${db.unsafe(BOT_EXCLUSION_SQL)}`
        : await db`SELECT COUNT(DISTINCT ${db.unsafe(CLICK_RECIPIENT_SQL)})::int AS n FROM page_views
            WHERE created_at >= ${b.firstSentAt} AND created_at < ${b.until} AND campaign = ${emailCampaign(b.kind)} AND NOT ${db.unsafe(BOT_EXCLUSION_SQL)}`) as { n: number }[];
      const recipients = typeof b.recipients === "string" ? (JSON.parse(b.recipients) as { business: string; place: string | null }[]) : b.recipients;
      batches.push({ kind: b.kind, label: emailKindLabel(b.kind), day: b.day, firstSentAt: b.firstSentAt, sent: b.sent, failed: b.failed, clicked: c?.n ?? 0, unsubscribed: b.unsubscribed, recipients: recipients.slice(0, 80) });
    }
    return Response.json({ days: DAYS, batches }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[email-results] failed:", (e as Error).message);
    return Response.json({ error: "Could not load email results" }, { status: 500 });
  }
}

export const Route = createFileRoute("/api/admin/email-results")({
  server: { handlers: { GET: handler } },
});
