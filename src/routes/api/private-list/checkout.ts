import { createFileRoute } from "@tanstack/react-router";
import { checkIpLimit, rateLimitedResponse } from "~/lib/rate-limit";
import { isBlockedIp } from "~/lib/request-ip";
import { createPrivateListCheckout, createPrivatePassCheckout, createPrivateReportCheckout } from "~/lib/private-list.server";
import { privatePlan, privatePlanMarkets } from "~/lib/private-list";
import { PRIVATE_CHECKOUT_EVENT } from "~/lib/private-board";
import { visitorIdFromCookieHeader } from "~/lib/checkout-attribution.server";

/** POST → { url } for the Private Projects List monthly subscription. No account needed. */
async function handler({ request }: { request: Request }) {
  if (isBlockedIp(request)) return Response.json({ error: "Forbidden" }, { status: 403 });
  const ip = await checkIpLimit(request, "private_list_checkout_ip", 10, 3600);
  if (!ip.allowed) return rateLimitedResponse(ip);
  const body = (await request.json().catch(() => ({}))) as { plan?: unknown; markets?: unknown; yearly?: unknown; trade?: unknown; pass?: unknown; report?: unknown; passRef?: unknown; email?: unknown };
  const pass = body?.pass === true;
  const report = body?.report === true;
  const chosen = privatePlan(report ? "all" : pass ? "one" : body?.plan);
  if (privatePlanMarkets(chosen, body?.markets) == null) return Response.json({ error: chosen.markets === 1 ? "Pick your market first." : `Pick one to ${chosen.markets} markets first.` }, { status: 400 });
  // Owner 2026-12-28: the visitor id rides on the payment so each sale can be tied to the pages behind it.
  const visitor = visitorIdFromCookieHeader(request.headers.get("cookie"));
  try {
    const url = report ? await createPrivateReportCheckout({ trade: body?.trade, email: body?.email, visitor }) : pass ? await createPrivatePassCheckout({ markets: body?.markets, trade: body?.trade, email: body?.email, visitor }) : await createPrivateListCheckout({ plan: body?.plan, markets: body?.markets, yearly: body?.yearly === true, trade: body?.trade, passRef: body?.passRef, email: body?.email, visitor });
    // One row per trip to the payment page, for Mission Control's count. It carries the plan and nothing about the person.
    try {
      const { sql } = await import("~/db");
      await sql()`INSERT INTO funnel_events (event_name, label, path, visitor_id) VALUES (${PRIVATE_CHECKOUT_EVENT}, ${report ? "report" : pass ? "pass" : body?.yearly === true ? `${chosen.id}_year` : chosen.id}, '/pricing', ${visitor})`;
    } catch (e) {
      console.error("[private-list/checkout] count not recorded", e);
    }
    // Owner 2026-12-23: a phone alert the moment someone is sent to the payment page, with the plan and city and nothing about the person.
    try {
      const { alertOwner } = await import("~/lib/live-push.server");
      const { checkoutAlert } = await import("~/lib/sale-alerts");
      const { PRIVATE_PASS_NAME, PRIVATE_REPORT_NAME, privateYearlyPrice, privatePlanMarkets: marketsOf } = await import("~/lib/private-list");
      await alertOwner(checkoutAlert({
        what: report ? PRIVATE_REPORT_NAME : pass ? PRIVATE_PASS_NAME : chosen.name,
        price: report ? "$149 one time" : pass ? "$19 one time" : body?.yearly === true ? privateYearlyPrice(chosen) : chosen.price,
        markets: report ? [] : marketsOf(chosen, body?.markets) ?? [],
        at: Date.now(),
      }));
    } catch (e) {
      console.error("[private-list/checkout] alert not sent", e);
    }
    return Response.json({ url }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[private-list/checkout] failed", error);
    return Response.json({ error: "Checkout is unavailable right now. Email contrax.companyllc@gmail.com and we will send a payment link." }, { status: 503 });
  }
}

export const Route = createFileRoute("/api/private-list/checkout")({ server: { handlers: { POST: handler } } });
