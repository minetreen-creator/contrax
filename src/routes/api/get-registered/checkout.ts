import { GOVERNMENT_SALES_CLOSED, governmentSaleClosed } from "~/lib/government-sales";
import { createFileRoute } from "@tanstack/react-router";
import { checkIpLimit, rateLimitedResponse } from "~/lib/rate-limit";
import { isBlockedIp } from "~/lib/request-ip";
import { createRegisterCheckout } from "~/lib/get-registered.server";

/** POST → { url } for the $99 one-time Get Registered to Bid order. */
async function handler({ request }: { request: Request }) {
  if (GOVERNMENT_SALES_CLOSED) return governmentSaleClosed();
  if (isBlockedIp(request)) return Response.json({ error: "Forbidden" }, { status: 403 });
  const ip = await checkIpLimit(request, "get_registered_checkout_ip", 10, 3600);
  if (!ip.allowed) return rateLimitedResponse(ip);
  try {
    return Response.json({ url: await createRegisterCheckout() }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[get-registered/checkout] failed", error);
    return Response.json({ error: "Checkout is unavailable right now. Email contrax.companyllc@gmail.com and we will send a payment link." }, { status: 503 });
  }
}

export const Route = createFileRoute("/api/get-registered/checkout")({ server: { handlers: { POST: handler } } });
