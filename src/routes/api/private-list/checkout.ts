import { createFileRoute } from "@tanstack/react-router";
import { checkIpLimit, rateLimitedResponse } from "~/lib/rate-limit";
import { isBlockedIp } from "~/lib/request-ip";
import { createPrivateListCheckout } from "~/lib/private-list.server";
import { privatePlan, privatePlanMarkets } from "~/lib/private-list";

/** POST → { url } for the Private Projects List monthly subscription. No account needed. */
async function handler({ request }: { request: Request }) {
  if (isBlockedIp(request)) return Response.json({ error: "Forbidden" }, { status: 403 });
  const ip = await checkIpLimit(request, "private_list_checkout_ip", 10, 3600);
  if (!ip.allowed) return rateLimitedResponse(ip);
  const body = (await request.json().catch(() => ({}))) as { plan?: unknown; markets?: unknown };
  const chosen = privatePlan(body?.plan);
  if (privatePlanMarkets(chosen, body?.markets) == null) return Response.json({ error: chosen.markets === 1 ? "Pick your market first." : `Pick one to ${chosen.markets} markets first.` }, { status: 400 });
  try {
    return Response.json({ url: await createPrivateListCheckout({ plan: body?.plan, markets: body?.markets }) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[private-list/checkout] failed", error);
    return Response.json({ error: "Checkout is unavailable right now. Email contrax.companyllc@gmail.com and we will send a payment link." }, { status: 503 });
  }
}

export const Route = createFileRoute("/api/private-list/checkout")({ server: { handlers: { POST: handler } } });
