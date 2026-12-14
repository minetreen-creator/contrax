import { createFileRoute } from "@tanstack/react-router";
import { checkIpLimit, rateLimitedResponse } from "~/lib/rate-limit";
import { isBlockedIp } from "~/lib/request-ip";
import { safeWebsiteUrl, websiteFit, WEBSITE_FIT_MAX_BYTES, WEBSITE_FIT_MAX_REDIRECTS, WEBSITE_FIT_TIMEOUT_MS } from "~/lib/website-fit";

/**
 * POST { url } → { trade, state } read from the front page of the visitor's own website
 * (src/lib/website-fit.ts). One GET, a short timeout, a size cap, HTML only. Every address,
 * including each redirect hop, must pass safeWebsiteUrl, so this can never be pointed at an
 * internal or raw address. Nothing is stored and the page text is not returned.
 */
async function readFrontPage(start: string): Promise<string | null> {
  let url = start;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WEBSITE_FIT_TIMEOUT_MS);
  try {
    for (let hop = 0; hop <= WEBSITE_FIT_MAX_REDIRECTS; hop++) {
      const resp = await fetch(url, {
        redirect: "manual",
        signal: controller.signal,
        headers: { "user-agent": "ContraxBot/1.0 (+https://www.contrax.company; reads a site its owner pasted)", accept: "text/html" },
      });
      if (resp.status >= 300 && resp.status < 400) {
        const next = resp.headers.get("location");
        const safe = next ? safeWebsiteUrl(new URL(next, url).toString()) : null;
        if (!safe) return null;
        url = safe;
        continue;
      }
      if (!resp.ok || !/text\/html|application\/xhtml/i.test(resp.headers.get("content-type") ?? "")) return null;
      const reader = resp.body?.getReader();
      if (!reader) return null;
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (size < WEBSITE_FIT_MAX_BYTES) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        chunks.push(value);
        size += value.length;
      }
      void reader.cancel().catch(() => {});
      const all = new Uint8Array(Math.min(size, WEBSITE_FIT_MAX_BYTES));
      let at = 0;
      for (const c of chunks) {
        const part = c.subarray(0, Math.max(0, all.length - at));
        all.set(part, at);
        at += part.length;
      }
      return new TextDecoder("utf-8", { fatal: false }).decode(all);
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function handler({ request }: { request: Request }) {
  if (isBlockedIp(request)) return Response.json({ error: "Forbidden" }, { status: 403 });
  const ip = await checkIpLimit(request, "website_fit_ip", 20, 3600);
  if (!ip.allowed) return rateLimitedResponse(ip);
  let typed = "";
  try {
    typed = String(((await request.json()) as { url?: unknown })?.url ?? "");
  } catch {
    typed = "";
  }
  const url = safeWebsiteUrl(typed);
  if (!url) return Response.json({ error: "bad_address" }, { status: 400, headers: { "Cache-Control": "no-store" } });
  const html = await readFrontPage(url);
  if (html === null) return Response.json({ error: "not_read" }, { status: 200, headers: { "Cache-Control": "no-store" } });
  return Response.json(websiteFit(html), { headers: { "Cache-Control": "no-store" } });
}

export const Route = createFileRoute("/api/website-fit")({ server: { handlers: { POST: handler } } });
