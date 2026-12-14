/**
 * A Model Context Protocol endpoint for Contrax (owner 2026-11-14, competitor review idea 7:
 * the self-serve tools let customers ask Claude or ChatGPT about their data). PURE: turns one
 * JSON-RPC message into its reply. The route at /api/mcp supplies the data function and the
 * rate limit. It is stateless (no sessions, no streaming) and read-only, and it gives the same
 * taste the public pages give: the totals and a handful of rows, with a link to the rest.
 */
import { STATE_NAMES } from "~/lib/contract-map";
import { publicAgency, publicTitle } from "~/lib/public-bid";
import { SEO_TRADES, SEO_TRADE_BY_SLUG } from "~/lib/seo-trades";

export const MCP_SERVER = { name: "contrax", title: "Contrax government contracts", version: "1.1.0" };
/** Protocol revisions this endpoint answers; the first is offered when a client asks for another. */
export const MCP_PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"] as const;
export const MCP_ROWS = 5;
/** Open bids returned by open_bids: enough to answer "what is out there", with the list page for the rest. */
export const MCP_BID_ROWS = 8;

export interface McpMarket {
  state: string;
  stateName: string;
  trade: string;
  tradeLabel: string;
  asOf: string;
  until: string;
  totals: { n: number; total: number; holders: number };
  priceRange: { low: number; median: number; high: number } | null;
  byAgency: { agency: string; n: number; total: number }[];
  largest: { award_key: string; recipient_name: string; amount: number; end_date: string; agency: string | null; sub_agency: string | null }[];
  holders: { recipient_name: string; n: number; total: number; hasPlan?: boolean }[];
  openBids: { id: number; title: string; agency: string | null; due: string }[];
}

/** One open bid as the public list pages show it: the buyer described, never named. */
export interface McpOpenBid { id: number; title: string; buyer: string | null; place: string | null; due: string | null; setAside: string | null }
export interface McpOpenBids {
  state: string;
  stateName: string;
  trade: string;
  tradeLabel: string;
  /** Open bids in the state for this line of work. */
  count: number;
  /** Open to a business in any state; never counted in `count`. */
  nationwideCount: number;
  bids: McpOpenBid[];
}

export interface McpDeps {
  market: (state: string, trade: string) => Promise<McpMarket>;
  openBids?: (state: string, trade: string) => Promise<McpOpenBids>;
  /** Planned contracts, not yet open for bids: the count in one state and in all. */
  planned?: (state: string) => Promise<{ inState: number; total: number }>;
}

const TRADE_SLUGS = SEO_TRADES.map((t) => t.slug);

export const MCP_TOOLS = [
  {
    name: "open_bids",
    title: "Government bids open now",
    description:
      "Government contracts open for bids right now in one US state for one line of work, gathered from federal, state, county, city, school and authority sources: how many are open, and the soonest ones with the job, the city or county, the kind of buyer, the due date and a link. The buyer's name, the full description and the bid documents are on the linked Contrax page for members.",
    inputSchema: {
      type: "object",
      properties: {
        state: { type: "string", description: "Two-letter US state code, for example VA" },
        trade: { type: "string", enum: TRADE_SLUGS, description: "Line of work" },
      },
      required: ["state", "trade"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "contracts_coming_soon",
    title: "Planned contracts, not yet open for bids",
    description:
      "How many government contracts agencies have announced as planned but not yet opened for bids, in one US state and nationwide. These are agency plans: details can change and none is open yet.",
    inputSchema: {
      type: "object",
      properties: { state: { type: "string", description: "Two-letter US state code, for example VA" } },
      required: ["state"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "contracts_ending_soon",
    title: "Federal contracts ending soon",
    description:
      "Federal contracts in one line of work whose end date falls in the next 12 months in one US state: how many, their combined award value, how many companies hold them, the typical award size, the largest ones ending within 6 months, the agencies and companies with the most, and open bids that fit. Source: USAspending.gov records gathered by Contrax. An ending contract is not a promise that the work will be rebid.",
    inputSchema: {
      type: "object",
      properties: {
        state: { type: "string", description: "Two-letter US state code, for example VA" },
        trade: { type: "string", enum: TRADE_SLUGS, description: "Line of work" },
      },
      required: ["state", "trade"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "list_trades",
    title: "Lines of work Contrax tracks",
    description: "The lines of work (trades) that contracts_ending_soon accepts, with their plain names.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
] as const;

type Json = Record<string, unknown>;
const ok = (id: unknown, result: Json) => ({ jsonrpc: "2.0", id, result });
const fail = (id: unknown, code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
const toolText = (id: unknown, data: Json, isError = false) =>
  ok(id, { content: [{ type: "text", text: JSON.stringify(data, null, 2) }], ...(isError ? { isError: true } : { structuredContent: data }) });

/** The public shape of one market: totals, a handful of rows, and where the rest is. */
export function marketResult(m: McpMarket): Json {
  const site = "https://www.contrax.company";
  return {
    state: m.stateName,
    line_of_work: m.tradeLabel,
    as_of: m.asOf,
    window_ends: m.until,
    contracts_ending: m.totals.n,
    combined_award_value_usd: Math.round(m.totals.total),
    companies_holding_them: m.totals.holders,
    typical_award_usd: m.priceRange ? { middle_half_from: Math.round(m.priceRange.low), midpoint: Math.round(m.priceRange.median), middle_half_to: Math.round(m.priceRange.high) } : null,
    largest_ending_within_6_months: m.largest.slice(0, MCP_ROWS).map((c) => ({
      holder: c.recipient_name, agency: c.sub_agency ?? c.agency, award_value_usd: Math.round(c.amount), ends: c.end_date,
      record: `https://www.usaspending.gov/award/${encodeURIComponent(c.award_key)}`,
    })),
    agencies_with_most_ending: m.byAgency.slice(0, MCP_ROWS).map((a) => ({ agency: a.agency, contracts: a.n, award_value_usd: Math.round(a.total) })),
    companies_holding_most: m.holders.slice(0, MCP_ROWS).map((h) => ({ company: h.recipient_name, contracts: h.n, award_value_usd: Math.round(h.total), has_small_business_subcontracting_plan: Boolean(h.hasPlan) })),
    // Owner 2026-11-18 ("no more freebies"): an open bid's buyer is described, not named, here as on the public pages.
    open_bids_that_fit: m.openBids.slice(0, MCP_ROWS).map((b) => ({ title: publicTitle(b.title, b.agency), buyer: publicAgency(b.agency, m.stateName), due: b.due, link: `${site}/bid/${b.id}` })),
    caution: "Award values are as USAspending.gov reports them, not yearly spending. End dates can move. An ending contract is not a promise that the work will be rebid.",
    full_list: `${site}/recompetes?trade=${m.trade}&state=${m.state}`,
    report_prepared_for_you: `${site}/sample-report`,
    source: "USAspending.gov contract records, gathered by Contrax (contrax.company)",
  };
}

const SITE = "https://www.contrax.company";
const stateSlug = (name: string) => name.toLowerCase().replace(/\s+/g, "-");
/** A stored due date as an exact UTC time an assistant can convert ("2026-12-22T04:59:00Z"); the stored text when it cannot be read. */
export function dueUtc(due: string | null): string | null {
  if (!due) return null;
  const t = Date.parse(due);
  return Number.isNaN(t) ? due : new Date(t).toISOString().replace(".000Z", "Z");
}

/** The public shape of an open-bid list: the count, the soonest rows as the list page shows them, and where the rest is. */
export function openBidsResult(o: McpOpenBids): Json {
  const list = `${SITE}/contracts-in/${stateSlug(o.stateName)}/${o.trade}`;
  return {
    state: o.stateName,
    line_of_work: o.tradeLabel,
    open_bids_in_state: o.count,
    open_to_any_state: o.nationwideCount,
    bids: o.bids.slice(0, MCP_BID_ROWS).map((b) => ({ job: b.title, where: b.place, buyer: b.buyer, set_aside: b.setAside, bids_due_utc: dueUtc(b.due), link: `${SITE}/bid/${b.id}` })),
    full_list: list,
    what_is_not_here: "The buyer's name, the full description, the official notice and the bid documents. They open on each linked page with a Contrax Starter plan ($19 a month).",
    caution: "Due dates and details come from each agency's notice and can change. Check the official notice before bidding.",
    source: "Public bid notices from federal, state and local sources, gathered by Contrax (contrax.company)",
  };
}

/** The public shape of the planned-contract counts. */
export function plannedResult(stateName: string, p: { inState: number; total: number }): Json {
  return {
    state: stateName,
    planned_not_yet_open_in_state: p.inState,
    planned_not_yet_open_nationwide: p.total,
    caution: "These are agency plans, not open bids. Details can change, an agency can cancel one, and none can be bid on yet.",
    where_to_see_them: `${SITE}/coming-soon`,
    source: "Agency procurement forecasts, gathered by Contrax (contrax.company)",
  };
}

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
        instructions: "Read-only public data about US government contracts: bids open now by state and line of work (open_bids), contracts agencies plan but have not opened (contracts_coming_soon), and federal contracts ending soon (contracts_ending_soon). Call list_trades for the accepted lines of work. Give the link with each bid, and always pass on the caution in each result.",
      });
    }
    case "ping":
      return ok(m.id, {});
    case "tools/list":
      return ok(m.id, { tools: MCP_TOOLS });
    case "tools/call": {
      const name = params.name;
      const args = (params.arguments && typeof params.arguments === "object" ? params.arguments : {}) as Json;
      if (name === "list_trades") return toolText(m.id, { trades: SEO_TRADES.map((t) => ({ trade: t.slug, name: t.label })) });
      if (name !== "contracts_ending_soon" && name !== "open_bids" && name !== "contracts_coming_soon") return fail(m.id, -32602, `Unknown tool: ${String(name)}`);
      const state = typeof args.state === "string" ? args.state.trim().toUpperCase() : "";
      const trade = typeof args.trade === "string" ? args.trade.trim().toLowerCase() : "";
      if (!STATE_NAMES[state]) return toolText(m.id, { error: "state must be a two-letter US state code, for example VA" }, true);
      if (name === "contracts_coming_soon") {
        if (!deps.planned) return toolText(m.id, { error: "The data could not be read just now. Try again shortly." }, true);
        if (!(await allowCall())) return toolText(m.id, { error: "Too many requests from this address. Try again in an hour, or see https://www.contrax.company/coming-soon" }, true);
        try {
          return toolText(m.id, plannedResult(STATE_NAMES[state], await deps.planned(state)));
        } catch {
          return toolText(m.id, { error: "The data could not be read just now. Try again shortly." }, true);
        }
      }
      if (!SEO_TRADE_BY_SLUG[trade]) return toolText(m.id, { error: `trade must be one of: ${TRADE_SLUGS.join(", ")}` }, true);
      if (name === "open_bids") {
        if (!deps.openBids) return toolText(m.id, { error: "The data could not be read just now. Try again shortly." }, true);
        if (!(await allowCall())) return toolText(m.id, { error: `Too many requests from this address. Try again in an hour, or see https://www.contrax.company/contracts-in/${stateSlug(STATE_NAMES[state])}/${trade}` }, true);
        try {
          return toolText(m.id, openBidsResult(await deps.openBids(state, trade)));
        } catch {
          return toolText(m.id, { error: "The data could not be read just now. Try again shortly." }, true);
        }
      }
      if (!(await allowCall())) return toolText(m.id, { error: "Too many requests from this address. Try again in an hour, or see https://www.contrax.company/recompetes" }, true);
      try {
        return toolText(m.id, marketResult(await deps.market(state, trade)));
      } catch {
        return toolText(m.id, { error: "The data could not be read just now. Try again shortly." }, true);
      }
    }
    default:
      return fail(m.id, -32601, `Method not found: ${m.method}`);
  }
}
