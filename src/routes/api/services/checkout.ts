import { GOVERNMENT_SALES_CLOSED, governmentSaleClosed } from "~/lib/government-sales";
import { createFileRoute } from "@tanstack/react-router";
import { checkIpLimit, rateLimitedResponse } from "~/lib/rate-limit";
import { isBlockedIp } from "~/lib/request-ip";
import { serviceBySlug } from "~/lib/services";
import { createServiceCheckout } from "~/lib/services.server";

/** POST { service: "sam-renewal" | … } → { url } for a one-time done-for-you service order. */
async function handler({ request }: { request: Request }) {
  if (GOVERNMENT_SALES_CLOSED) return governmentSaleClosed();
  if (isBlockedIp(request)) return Response.json({ error: "Forbidden" }, { status: 403 });
  const ip = await checkIpLimit(request, "services_checkout_ip", 10, 3600);
  if (!ip.allowed) return rateLimitedResponse(ip);
  const body = (await request.json().catch(() => ({}))) as { service?: unknown };
  const service = serviceBySlug(typeof body.service === "string" ? body.service : null);
  if (!service) return Response.json({ error: "Choose a service." }, { status: 400 });
  try {
    return Response.json({ url: await createServiceCheckout(service) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[services/checkout] failed", error);
    return Response.json({ error: "Checkout is unavailable right now. Email contrax.companyllc@gmail.com and we will send a payment link." }, { status: 503 });
  }
}

export const Route = createFileRoute("/api/services/checkout")({ server: { handlers: { POST: handler } } });
