/**
 * A Model Context Protocol endpoint for Contrax (owner 2026-11-14: let people ask Claude or ChatGPT
 * about Contrax data). Since 2026-12-20 Contrax is private projects only, so the connection answers
 * about the Private Projects List and nothing about government bids (owner: "we should also change
 * what ChatGPT and others see about Contrax"). PURE: turns one JSON-RPC message into its reply. The
 * route at /api/mcp supplies the data function and the rate limit. Stateless and read-only. It
 * gives the same taste the public pages give: counts and a few projects described without names.
 */
import { PRIVATE_ALL_ACCESS_EXTRA_LINE, PRIVATE_MARKETS, PRIVATE_PLANS } from "~/lib/private-list";

export const MCP_SERVER = { name: "contrax", title: "Contrax private construction projects", version: "2.0.0" };
/** Protocol revisions this endpoint answers; the first is offered when a client asks for another. */
export const MCP_PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"] as const;
/** Sample projects returned for one market. */
export const MCP_ROWS = 5;

export interface McpSample { what: string; where: string; stage: string }
export interface McpPrivateMarket {
  market: string;
  /** Projects stored for the market's sources. */
  projects: number;
  nameOwner: number;
  nameContractor: number;
  nameDesigner: number;
  /** Described without an address, an owner, a contractor or free text. */
  samples: McpSample[];
}
export interface McpDeps {
  privateProjects: (market: string) => Promise<McpPrivateMarket>;
}

const MARKETS = PRIVATE_MARKETS as readonly string[];

export const MCP_TOOLS = [
  {
    name: "private_projects",
    title: "Private construction projects in one market",
    description:
      "Private commercial construction projects on the Contrax list in one U.S. market, from public permit and plan records: how many are on the list, how many name an owner, a contractor or an architect or engineer, and a few sample projects described by kind, size, cost and place. Names, addresses and phone numbers are in the paid weekly list, not here. Use it when someone asks what is being built in a market or whether Contrax covers it.",
    inputSchema: {
      type: "object",
      properties: { market: { type: "string", enum: MARKETS, description: "One of the markets Contrax sells" } },
      required: ["market"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "list_markets",
    title: "Markets and plans",
    description: "The markets the Contrax Private Projects List covers today and the three monthly plans with their prices.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
] as const;

/** The tools the connection offered before 2026-12-20. A call to one gets a plain answer, not "unknown tool". */
export const MCP_RETIRED_TOOLS = ["open_bids", "contracts_coming_soon", "contracts_ending_soon", "list_trades"] as const;

type Json = Record<string, unknown>;
const ok = (id: unknown, result: Json) => ({ jsonrpc: "2.0", id, result });
const fail = (id: unknown, code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
const toolText = (id: unknown, data: Json, isError = false) =>
  ok(id, { content: [{ type: "text", text: JSON.stringify(data, null, 2) }], ...(isError ? { isError: true } : { structuredContent: data }) });

const SITE = "https://www.contrax.company";
const plans = () => PRIVATE_PLANS.map((p) => ({ plan: p.name, price: p.price, covers: p.covers }));

/** The public shape of one market: counts, a few projects without names, and where to get the rest. */
export function privateMarketResult(m: McpPrivateMarket): Json {
  return {
    market: m.market,
    projects_on_the_list: m.projects,
    name_an_owner: m.nameOwner,
    name_a_contractor: m.nameContractor,
    name_an_architect_or_engineer: m.nameDesigner,
    sample_projects: m.samples.slice(0, MCP_ROWS).map((s) => ({ what: s.what, where: s.where, stage: s.stage })),
    what_is_not_here: "The address, the owner, the contractor, the architect or engineer and the phone number. They are in the paid weekly list.",
    plans: plans(),
    sign_up: `${SITE}/pricing`,
    caution: "Counts cover private commercial projects of $50,000 or more from public permit and plan records. Not every record names an owner or a contractor. Costs are the figures filed with the permit office. A project on the list is not an invitation to bid.",
    source: "Public building permit and plan records, gathered by Contrax (contrax.company)",
  };
}

export function marketsResult(): Json {
  return {
    markets: [...MARKETS],
    all_access_extra: PRIVATE_ALL_ACCESS_EXTRA_LINE,
    plans: plans(),
    terms: "Month to month until cancelled. Monthly payments are not refunded. No trial.",
    sign_up: `${SITE}/pricing`,
    note: "Contrax stopped selling government bid search on December 20, 2026. It is a private projects service only.",
  };
}

const TRY_LATER = { error: "The data could not be read just now. Try again shortly." };

/**
 * One JSON-RPC message in, its reply out. Null means "no reply" (a notification).
 * `allowCall` is the rate limit's answer for a tools/call; false returns a tool error.
 */
export async function handleMcp(msg: unknown, deps: McpDeps, allowCall: () => Promise<boolean> = async () => true): Promise<Json | null> {
  if (!msg || typeof msg !== "object" || Array.isArray(msg)) return fail(null, -32600, "Invalid request");
  const m = msg as { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown };
  if (m.jsonrpc !== "2.0" || typeof m.method !== "string") return fail(m.id, -32600, "Invalid request");
  const isNotification = m.id === undefined;
  if (isNotification) return null;
  const params = (m.params && typeof m.params === "object" ? m.params : {}) as Json;
  switch (m.method) {
    case "initialize": {
      const asked = typeof params.protocolVersion === "string" ? params.protocolVersion : "";
      const protocolVersion = (MCP_PROTOCOLS as readonly string[]).includes(asked) ? asked : MCP_PROTOCOLS[0];
      return ok(m.id, {
        protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: MCP_SERVER,
        instructions: "Read-only public data about the Contrax Private Projects List: private commercial construction projects in U.S. markets on both coasts, from public permit and plan records. private_projects gives the counts and a few sample projects for one market, without names. list_markets gives the markets and the plans. Contrax no longer offers government bid data.",
      });
    }
    case "ping":
      return ok(m.id, {});
    case "tools/list":
      return ok(m.id, { tools: MCP_TOOLS });
    case "tools/call": {
      const name = params.name;
      const args = (params.arguments && typeof params.arguments === "object" ? params.arguments : {}) as Json;
      if (name === "list_markets") return toolText(m.id, marketsResult());
      if ((MCP_RETIRED_TOOLS as readonly string[]).includes(String(name))) {
        return toolText(m.id, { error: "Contrax stopped offering government bid and contract data on December 20, 2026. It now covers private construction projects: use private_projects or list_markets." }, true);
      }
      if (name !== "private_projects") return fail(m.id, -32602, `Unknown tool: ${String(name)}`);
      const asked = typeof args.market === "string" ? args.market.trim().toLowerCase() : "";
      const market = MARKETS.find((x) => x.toLowerCase() === asked);
      if (!market) return toolText(m.id, { error: `market must be one of: ${MARKETS.join(", ")}` }, true);
      if (!(await allowCall())) return toolText(m.id, { error: `Too many requests from this address. Try again in an hour, or see ${SITE}/private-projects` }, true);
      try {
        return toolText(m.id, privateMarketResult(await deps.privateProjects(market)));
      } catch {
        return toolText(m.id, TRY_LATER, true);
      }
    }
    default:
      return fail(m.id, -32601, `Method not found: ${m.method}`);
  }
}
