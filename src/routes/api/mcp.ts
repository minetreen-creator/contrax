import { createFileRoute } from "@tanstack/react-router";
import { MCP_ROWS, handleMcp, type McpDeps } from "~/lib/mcp";
import { checkIpLimit } from "~/lib/rate-limit";
import { isBlockedIp } from "~/lib/request-ip";

/**
 * POST /api/mcp — the Contrax Model Context Protocol endpoint (src/lib/mcp.ts). Stateless
 * "streamable HTTP": each POST carries one JSON-RPC message (or a batch) and gets JSON back.
 * There is no server-to-client stream, so GET answers 405 as the protocol allows.
 */
const HEADERS = { "content-type": "application/json", "cache-control": "no-store" };

const deps: McpDeps = {
  // Counts for the market's stored sources, and a few projects in the same name-free form the
  // homepage cards use (private-samples.ts). Virginia's cards come from the page's own sample list.
  privateProjects: async (market) => {
    const { sql } = await import("~/db");
    const { MARKET_SOURCES } = await import("~/lib/private-delivery");
    const { sampleCard } = await import("~/lib/private-samples");
    const sources = [...(MARKET_SOURCES[market] ?? [])];
    const [t] = (await sql()`
      SELECT COUNT(*)::int AS n, COUNT(owner)::int AS o, COUNT(contractor)::int AS c, COUNT(designer)::int AS d
      FROM private_leads WHERE source = ANY(${sources}::text[])
    `) as { n: number; o: number; c: number; d: number }[];
    const rows = (await sql()`
      SELECT source, locality, title, value::text AS value, sqft::text AS sqft, status, applied_at::text AS applied, issued_at::text AS issued
      FROM private_leads
      WHERE source = ANY(${sources}::text[]) AND value BETWEEN 500000 AND 25000000
      ORDER BY COALESCE(applied_at, issued_at) DESC NULLS LAST, value DESC NULLS LAST
      LIMIT 40
    `) as Parameters<typeof sampleCard>[0][];
    let samples = rows.map(sampleCard).filter((x): x is NonNullable<typeof x> => x != null).slice(0, MCP_ROWS).map((s) => ({ what: s.what, where: s.where, stage: s.stage }));
    if (!samples.length && market === "Virginia") {
      const { privateSampleSpread } = await import("~/lib/private-list-sample");
      samples = privateSampleSpread(MCP_ROWS).map((s) => ({ what: s.what, where: s.where, stage: s.stage }));
    }
    return { market, projects: t?.n ?? 0, nameOwner: t?.o ?? 0, nameContractor: t?.c ?? 0, nameDesigner: t?.d ?? 0, samples };
  },
};

async function post({ request }: { request: Request }) {
  if (isBlockedIp(request)) return new Response(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32000, message: "Forbidden" } }), { status: 403, headers: HEADERS });
  const body = await request.text();
  if (body.length > 20_000) return new Response(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Request too large" } }), { status: 413, headers: HEADERS });
  let msg: unknown;
  try { msg = JSON.parse(body); }
  catch { return new Response(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }), { status: 400, headers: HEADERS }); }
  // 40 data calls an hour per address; listing tools and connecting are not counted.
  const allowCall = async () => (await checkIpLimit(request, "mcp_tools_call_ip", 40, 3600)).allowed;
  if (Array.isArray(msg)) {
    const replies = (await Promise.all(msg.slice(0, 10).map((m) => handleMcp(m, deps, allowCall)))).filter((r) => r !== null);
    return replies.length ? new Response(JSON.stringify(replies), { headers: HEADERS }) : new Response(null, { status: 202 });
  }
  const reply = await handleMcp(msg, deps, allowCall);
  return reply ? new Response(JSON.stringify(reply), { headers: HEADERS }) : new Response(null, { status: 202 });
}

const notAllowed = () => new Response(null, { status: 405, headers: { allow: "POST" } });

export const Route = createFileRoute("/api/mcp")({ server: { handlers: { POST: post, GET: notAllowed, DELETE: notAllowed } } });
