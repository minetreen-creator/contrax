import { createFileRoute } from "@tanstack/react-router";

/**
 * /api/market-watch-unsubscribe?token=… — stops the Monday Market Watch for one address. GET is the link
 * in the email; POST is the one-click request mail providers send from their own Unsubscribe button.
 */
const PAGE = (title: string, body: string) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta name="robots" content="noindex"><title>${title} | Contrax</title></head>
<body style="margin:0;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<div style="max-width:520px;margin:0 auto;padding:48px 20px;text-align:center;">
<p style="margin:0 0 8px;font-size:13px;font-weight:700;letter-spacing:.12em;color:#b45309;text-transform:uppercase;">Contrax</p>
<h1 style="margin:0 0 12px;font-size:24px;color:#0f172a;">${title}</h1>
<p style="margin:0;font-size:15px;line-height:1.6;color:#334155;">${body}</p>
</div></body></html>`;

const html = (title: string, body: string, status = 200) =>
  new Response(PAGE(title, body), { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });

async function handler({ request }: { request: Request }) {
  const token = (new URL(request.url).searchParams.get("token") ?? "").trim();
  try {
    const { unsubscribeMarketWatcher } = await import("~/lib/market-watch.server");
    const r = await unsubscribeMarketWatcher(token);
    if (r === "missing") return html("Link not found", "This link does not match a Market Watch signup.");
    return html("You're unsubscribed", "You will not get any more Monday Market Watch emails at this address.");
  } catch (err) {
    console.error("[api/market-watch-unsubscribe] error:", (err as Error).message);
    return html("Something went wrong", "Please try the link again in a moment.", 500);
  }
}

export const Route = createFileRoute("/api/market-watch-unsubscribe")({
  server: { handlers: { GET: handler, POST: handler } },
});
