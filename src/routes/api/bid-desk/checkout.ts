import { GOVERNMENT_SALES_CLOSED, governmentSaleClosed } from "~/lib/government-sales";
import { createFileRoute } from "@tanstack/react-router";
import { checkIpLimit, checkEmailLimit, rateLimitedResponse } from "~/lib/rate-limit";
import { isBlockedIp } from "~/lib/request-ip";
import { cleanBidDeskOrder } from "~/lib/bid-desk";
import { createBidDeskCheckout } from "~/lib/bid-desk.server";

/** POST { email, company, trade, area } → { url } for the Contrax Bid Desk monthly subscription. */
async function handler({ request }: { request: Request }) {
  if (GOVERNMENT_SALES_CLOSED) return governmentSaleClosed();
  if (isBlockedIp(request)) return Response.json({ error: "Forbidden" }, { status: 403 });
  const body = await request.text();
  if (body.length > 3000) return Response.json({ error: "Request too large" }, { status: 413 });
  let raw: unknown;
  try { raw = JSON.parse(body); }
  catch { return Response.json({ error: "Invalid request" }, { status: 400 }); }
  // Honeypot: a filled "website" field is a bot; answer as if it worked.
  if (raw && typeof raw === "object" && (raw as { website?: unknown }).website) return Response.json({ ok: true });
  const order = cleanBidDeskOrder(raw);
  if (!order) return Response.json({ error: "Enter your email, company, trade and the area you work in." }, { status: 400 });
  const ip = await checkIpLimit(request, "bid_desk_checkout_ip", 8, 3600);
  if (!ip.allowed) return rateLimitedResponse(ip);
  const email = await checkEmailLimit(order.email, "bid_desk_checkout_email", 5, 3600);
  if (!email.allowed) return rateLimitedResponse(email);
  try {
    return Response.json({ url: await createBidDeskCheckout(order) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[bid-desk/checkout] failed", error);
    return Response.json({ error: "Checkout is unavailable right now. Email contrax.companyllc@gmail.com and we will send a payment link." }, { status: 503 });
  }
}

export const Route = createFileRoute("/api/bid-desk/checkout")({ server: { handlers: { POST: handler } } });
