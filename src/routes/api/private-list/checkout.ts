import { createFileRoute } from "@tanstack/react-router";
import { checkIpLimit, rateLimitedResponse } from "~/lib/rate-limit";
import { isBlockedIp } from "~/lib/request-ip";
import { createPrivateListCheckout, createPrivatePassCheckout, createPrivateReportCheckout } from "~/lib/private-list.server";
import { privatePlan, privatePlanMarkets } from "~/lib/private-list";
import { PRIVATE_CHECKOUT_EVENT } from "~/lib/private-board";

/** POST → { url } for the Private Projects List monthly subscription. No account needed. */
async function handler({ request }: { request: Request }) {
  if (isBlockedIp(request)) return Response.json({ error: "Forbidden" }, { status: 403 });
  const ip = await checkIpLimit(request, "private_list_checkout_ip", 10, 3600);
  if (!ip.allowed) return rateLimitedResponse(ip);
  const body = (await request.json().catch(() => ({}))) as { plan?: unknown; markets?: unknown; yearly?: unknown; trade?: unknown; pass?: unknown; report?: unknown; passRef?: unknown };
  const pass = body?.pass === true;
  const report = body?.report === true;
  const chosen = privatePlan(report ? "all" : pass ? "one" : body?.plan);
  if (privatePlanMarkets(chosen, body?.markets) == null) return Response.json({ error: chosen.markets === 1 ? "Pick your market first." : `Pick one to ${chosen.markets} markets first.` }, { status: 400 });
  try {
    const url = report ? await createPrivateReportCheckout({ trade: body?.trade }) : pass ? await createPrivatePassCheckout({ markets: body?.markets, trade: body?.trade }) : await createPrivateListCheckout({ plan: body?.plan, markets: body?.markets, yearly: body?.yearly === true, trade: body?.trade, passRef: body?.passRef });
    // One row per trip to the payment page, for Mission Control's count. It carries the plan and nothing about the person.
    try {
      const { sql } = await import("~/db");
      await sql()`INSERT INTO funnel_events (event_name, label, path) VALUES (${PRIVATE_CHECKOUT_EVENT}, ${report ? "report" : pass ? "pass" : body?.yearly === true ? `${chosen.id}_year` : chosen.id}, '/pricing')`;
    } catch (e) {
      console.error("[private-list/checkout] count not recorded", e);
    }
    return Response.json({ url }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[private-list/checkout] failed", error);
    return Response.json({ error: "Checkout is unavailable right now. Email contrax.companyllc@gmail.com and we will send a payment link." }, { status: 503 });
  }
}

export const Route = createFileRoute("/api/private-list/checkout")({ server: { handlers: { POST: handler } } });
