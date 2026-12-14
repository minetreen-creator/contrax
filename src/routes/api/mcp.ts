import { createFileRoute } from "@tanstack/react-router";
import { MCP_BID_ROWS, handleMcp, type McpDeps } from "~/lib/mcp";
import { checkIpLimit } from "~/lib/rate-limit";
import { isBlockedIp } from "~/lib/request-ip";

/**
 * POST /api/mcp — the Contrax Model Context Protocol endpoint (src/lib/mcp.ts). Stateless
 * "streamable HTTP": each POST carries one JSON-RPC message (or a batch) and gets JSON back.
 * There is no server-to-client stream, so GET answers 405 as the protocol allows.
 */
const HEADERS = { "content-type": "application/json", "cache-control": "no-store" };

const deps: McpDeps = {
  market: async (state, trade) => {
    const { reportData } = await import("~/lib/pipeline-report-data.server");
    return reportData(state, trade, 12);
  },
  // The same rows, in the same public form, as /contracts-in/{state}/{trade}: Radar's matches in the
  // state, the buyer described and not named, no description and no official link.
  openBids: async (state, trade) => {
    const { sql } = await import("~/db");
    const { stateRadarMatches } = await import("~/lib/radar-candidates");
    const { mapSeoBid, filterBidsToState } = await import("~/lib/seo-landing");
    const { biddableFirst } = await import("~/lib/biddable-first");
    const { SEO_TRADE_BY_SLUG } = await import("~/lib/seo-trades");
    const { STATE_NAMES } = await import("~/lib/contract-map");
    const row = SEO_TRADE_BY_SLUG[trade];
    const split = await stateRadarMatches(sql, { trade: row.radarTerm, state });
    const local = filterBidsToState(split.local.map((r: any) => mapSeoBid(r)), state);
    return {
      state,
      stateName: STATE_NAMES[state],
      trade,
      tradeLabel: row.label,
      count: local.length,
      nationwideCount: split.nationwide.length,
      bids: biddableFirst(local).slice(0, MCP_BID_ROWS).map((b) => ({ id: b.id, title: b.title, buyer: b.agency, place: b.location, due: b.due_date, setAside: b.set_aside })),
    };
  },
  planned: async (state) => {
    const { getPlannedTotals } = await import("~/lib/planned-bids-read");
    const totals = await getPlannedTotals();
    return { inState: totals.states.find((s) => s.code === state)?.count ?? 0, total: totals.total };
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
