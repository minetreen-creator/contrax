import { createFileRoute } from "@tanstack/react-router";
import { checkEmailLimit, checkIpLimit, rateLimitedResponse } from "~/lib/rate-limit";
import { agencyPostNotice, agencyPostReceipt, cleanAgencyPost } from "~/lib/agency-bid-post";

/** POST an agency's solicitation for review: stores it and emails the owner. Nothing is published here (see ~/lib/agency-bid-post). */
async function handler({ request }: { request: Request }) {
  try {
    const cleaned = cleanAgencyPost(await request.json().catch(() => null), new Date().toISOString().slice(0, 10));
    if (!cleaned.ok) return Response.json({ error: cleaned.error }, { status: 400 });
    const p = cleaned.post;
    const ip = await checkIpLimit(request, "agency_post_ip", 10, 60 * 60);
    if (!ip.allowed) return rateLimitedResponse(ip);
    const em = await checkEmailLimit(p.email, "agency_post_email", 10, 60 * 60);
    if (!em.allowed) return rateLimitedResponse(em);
    const { sql } = await import("~/db");
    const { ensureAgencyPostTable } = await import("~/lib/agency-bid-post.server");
    await ensureAgencyPostTable();
    await sql()`INSERT INTO agency_bid_posts (agency, contact_name, contact_role, email, phone, title, solicitation_number, city, state, deadline, documents_url, details)
      VALUES (${p.agency}, ${p.name}, ${p.role}, ${p.email}, ${p.phone}, ${p.title}, ${p.number}, ${p.city}, ${p.state}, ${p.deadline}, ${p.documents}, ${p.details})`;
    // The post is saved either way; the email is how the owner hears about it.
    if (process.env.RESEND_API_KEY) {
      try {
        const { Resend } = await import("resend");
        const m = agencyPostNotice(p);
        await new Resend(process.env.RESEND_API_KEY).emails.send({
          from: "Contrax <hello@contrax.company>",
          to: ["contrax.companyllc@gmail.com"],
          replyTo: p.email,
          subject: m.subject,
          text: m.text,
        });
        const r = agencyPostReceipt(p);
        await new Resend(process.env.RESEND_API_KEY).emails.send({
          from: "Contrax <hello@contrax.company>",
          to: [p.email],
          replyTo: "contrax.companyllc@gmail.com",
          subject: r.subject,
          text: r.text,
        });
      } catch (err) {
        console.error("[api/agency-bid-post] notice failed:", err instanceof Error ? err.message : "error");
      }
    }
    return Response.json({ success: true });
  } catch (error) {
    console.error("[api/agency-bid-post] error:", error instanceof Error ? error.message : "error");
    return Response.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}

export const Route = createFileRoute("/api/agency-bid-post")({
  server: { handlers: { POST: handler } },
});
