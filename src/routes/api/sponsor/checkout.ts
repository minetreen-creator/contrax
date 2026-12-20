import { GOVERNMENT_SALES_CLOSED, governmentSaleClosed } from "~/lib/government-sales";
import { createFileRoute } from "@tanstack/react-router";
import { checkIpLimit, checkEmailLimit, rateLimitedResponse } from "~/lib/rate-limit";
import { isBlockedIp } from "~/lib/request-ip";
import { CURRENT_SPONSOR, SPONSOR_TAKEN_NOTE, cleanSponsorOrder } from "~/lib/sponsor";
import { createSponsorCheckout } from "~/lib/sponsor.server";

/** POST { email, business, site } → { url } for the $99 a month sitewide sponsor spot. */
async function handler({ request }: { request: Request }) {
  if (GOVERNMENT_SALES_CLOSED) return governmentSaleClosed();
  if (isBlockedIp(request)) return Response.json({ error: "Forbidden" }, { status: 403 });
  const body = await request.text();
  if (body.length > 2000) return Response.json({ error: "Request too large" }, { status: 413 });
  let raw: unknown;
  try { raw = JSON.parse(body); }
  catch { return Response.json({ error: "Invalid request" }, { status: 400 }); }
  // Honeypot: a filled "fax" field is a bot; answer as if it worked.
  if (raw && typeof raw === "object" && (raw as { fax?: unknown }).fax) return Response.json({ ok: true });
  // One sponsor at a time: while the spot is held, nobody else can pay for it.
  if (CURRENT_SPONSOR) return Response.json({ error: SPONSOR_TAKEN_NOTE }, { status: 409 });
  const order = cleanSponsorOrder(raw);
  if (!order) return Response.json({ error: "Enter your business name, your website and your email." }, { status: 400 });
  const ip = await checkIpLimit(request, "sponsor_checkout_ip", 8, 3600);
  if (!ip.allowed) return rateLimitedResponse(ip);
  const email = await checkEmailLimit(order.email, "sponsor_checkout_email", 5, 3600);
  if (!email.allowed) return rateLimitedResponse(email);
  try {
    return Response.json({ url: await createSponsorCheckout(order) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[sponsor/checkout] failed", error);
    return Response.json({ error: "Checkout is unavailable right now. Email contrax.companyllc@gmail.com and we will send a payment link." }, { status: 503 });
  }
}

export const Route = createFileRoute("/api/sponsor/checkout")({ server: { handlers: { POST: handler } } });
