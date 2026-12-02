import { createFileRoute } from "@tanstack/react-router";
import { getUserFromRequest } from "~/lib/api-auth";
import { listAgencyPosts, publishAgencyPost, rejectAgencyPost } from "~/lib/agency-bid-post.server";

async function admin(request: Request): Promise<Response | null> {
  const user = await getUserFromRequest(request);
  if (!user) return Response.json({ error: "Not authenticated" }, { status: 401 });
  if (!user.is_admin) return Response.json({ error: "Admin access required" }, { status: 403 });
  return null;
}

/** GET /api/admin/agency-posts — posts waiting for review, then the last 30 days' decided ones. Admin only. */
async function list({ request }: { request: Request }) {
  const denied = await admin(request);
  if (denied) return denied;
  try {
    return Response.json({ posts: await listAgencyPosts() }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[agency-posts] list failed:", (err as Error).message);
    return Response.json({ error: "Could not load agency posts" }, { status: 500 });
  }
}

/** POST { id, action: "publish" | "reject" } — publish lists the post as a bid and emails the agency. Admin only. */
async function act({ request }: { request: Request }) {
  const denied = await admin(request);
  if (denied) return denied;
  try {
    const body = (await request.json().catch(() => null)) as { id?: unknown; action?: unknown } | null;
    const id = Number(body?.id);
    if (!Number.isInteger(id) || id <= 0) return Response.json({ error: "Missing post" }, { status: 400 });
    if (body?.action === "publish") {
      const bidId = await publishAgencyPost(id);
      if (!bidId) return Response.json({ error: "That post is not waiting for review." }, { status: 409 });
      return Response.json({ success: true, bidId });
    }
    if (body?.action === "reject") {
      const ok = await rejectAgencyPost(id);
      if (!ok) return Response.json({ error: "That post is not waiting for review." }, { status: 409 });
      return Response.json({ success: true });
    }
    return Response.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    console.error("[agency-posts] action failed:", (err as Error).message);
    return Response.json({ error: "Something went wrong. Nothing was published." }, { status: 500 });
  }
}

export const Route = createFileRoute("/api/admin/agency-posts")({
  server: { handlers: { GET: list, POST: act } },
});
