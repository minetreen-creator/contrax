import { createFileRoute } from "@tanstack/react-router";
import { cookieHeader, resolvePaidCheckout } from "~/lib/post-checkout.server";

/**
 * POST /api/post-checkout { sessionId } (owner 2026-12-09). Finishes a paid Stripe checkout: makes
 * or finds the account, starts a session and signs the buyer in. The cookies go out as ordinary
 * Set-Cookie headers on this response, so the launcher sees the session being issued and clears the
 * "known signed out" marker with it (src/lib/anon-hint.ts). The Stripe session id is the proof of
 * payment: resolvePaidCheckout refuses any session that is not complete.
 */
async function handler({ request }: { request: Request }) {
  let sessionId = "";
  try {
    const body = (await request.json()) as { sessionId?: unknown };
    sessionId = typeof body?.sessionId === "string" ? body.sessionId.trim() : "";
  } catch {
    /* not JSON */
  }
  if (!/^cs_[A-Za-z0-9_]{8,200}$/.test(sessionId)) {
    return Response.json({ error: "No checkout session found." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  const cookies: string[] = [];
  try {
    const result = await resolvePaidCheckout(sessionId, (name, value, options) => cookies.push(cookieHeader(name, value, options)));
    const headers = new Headers({ "Content-Type": "application/json", "Cache-Control": "no-store" });
    for (const c of cookies) headers.append("Set-Cookie", c);
    return new Response(JSON.stringify(result), { status: 200, headers });
  } catch (e) {
    // The message goes to the buyer's screen: keep our own wording, never a stack or a Stripe error body.
    const known = e instanceof Error && /^(This checkout is not complete yet\.|No customer email found|Could not set up your account|Stripe is not configured)/.test(e.message);
    console.error("[api/post-checkout] failed:", e instanceof Error ? e.message : e);
    return Response.json({ error: known ? (e as Error).message : "We could not finish setting up your account." }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}

export const Route = createFileRoute("/api/post-checkout")({
  server: { handlers: { POST: handler } },
});
