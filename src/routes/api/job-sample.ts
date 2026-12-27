import { createFileRoute } from "@tanstack/react-router";
import { checkEmailLimit, checkIpLimit, rateLimitedResponse } from "~/lib/rate-limit";
import { isBlockedIp } from "~/lib/request-ip";
import { JOB_SAMPLE_CLOSED, JOB_SAMPLE_NONE, JOB_SAMPLE_OFF, JOB_SAMPLE_USED } from "~/lib/job-sample";

/**
 * POST /api/job-sample { email, market, trade } — the three-job sample (owner 2026-12-26). Sends
 * three current projects from that market's list to the address, once per address. Three samples a
 * day from one network, so one person cannot collect a city by rotating addresses.
 */
async function handler({ request }: { request: Request }) {
  if (isBlockedIp(request)) return Response.json({ error: "Forbidden" }, { status: 403 });
  // Owner 2026-12-26: the sample is off. Nothing is sent; the caller is pointed at the $19 pass.
  if (JOB_SAMPLE_OFF) return Response.json({ error: JOB_SAMPLE_CLOSED }, { status: 410 });
  try {
    const body = ((await request.json().catch(() => null)) ?? {}) as { email?: unknown; market?: unknown; trade?: unknown };
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || typeof body.market !== "string") {
      return Response.json({ error: "Please enter a valid email address." }, { status: 400 });
    }
    const ip = await checkIpLimit(request, "job_sample_ip", 3, 86400);
    if (!ip.allowed) return rateLimitedResponse(ip);
    const em = await checkEmailLimit(email, "job_sample_email", 3, 3600);
    if (!em.allowed) return rateLimitedResponse(em);
    const { sendJobSample } = await import("~/lib/job-sample.server");
    const status = await sendJobSample(email, body.market, body.trade);
    if (status === "sent") return Response.json({ success: true });
    if (status === "used") return Response.json({ error: JOB_SAMPLE_USED }, { status: 409 });
    if (status === "none") return Response.json({ error: JOB_SAMPLE_NONE }, { status: 404 });
    if (status === "invalid") return Response.json({ error: "Please enter a valid email address." }, { status: 400 });
    return Response.json({ error: "We could not send that just now. Please try again." }, { status: 502 });
  } catch (error) {
    console.error("[api/job-sample] error:", (error as Error).message);
    return Response.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}

export const Route = createFileRoute("/api/job-sample")({
  server: { handlers: { POST: handler } },
});
