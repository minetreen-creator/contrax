import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dueUtc, MCP_BID_ROWS, MCP_PROTOCOLS, MCP_ROWS, MCP_TOOLS, handleMcp, type McpMarket, type McpOpenBids } from "./mcp";

// Owner 2026-11-14 (competitor review, idea 7): let customers ask an AI assistant about Contrax data.
const market: McpMarket = {
  state: "VA", stateName: "Virginia", trade: "it-services", tradeLabel: "IT services", asOf: "2026-11-14", until: "2027-11-14",
  totals: { n: 6382, total: 61226036244.4, holders: 1219 },
  priceRange: { low: 100000.2, median: 900000.7, high: 5000000 },
  byAgency: Array.from({ length: 12 }, (_, i) => ({ agency: `Agency ${i}`, n: 10 - i, total: 1e9 - i })),
  largest: Array.from({ length: 25 }, (_, i) => ({ award_key: `CONT_AWD_${i}`, recipient_name: `Holder ${i}`, amount: 1e9 - i, end_date: "2026-11-27", agency: "GSA", sub_agency: i ? null : "Federal Acquisition Service" })),
  holders: Array.from({ length: 10 }, (_, i) => ({ recipient_name: `Co ${i}`, n: 5, total: 1e8 })),
  openBids: [{ id: 7, title: "General IT Services", agency: "Town of Bridgewater", due: "2026-11-30" }],
};
// Owner 2026-12-14 ("yes" to answering inside AI assistants): open bids, as the public list pages show them.
const open: McpOpenBids = {
  state: "VA", stateName: "Virginia", trade: "hvac", tradeLabel: "HVAC", count: 23, nationwideCount: 4,
  bids: Array.from({ length: 12 }, (_, i) => ({ id: 100 + i, title: `Chiller replacement ${i}`, buyer: "A county government in Virginia", place: "Chesterfield County, VA", due: "2027-01-20", setAside: null })),
};
const deps = { market: async () => market, openBids: async () => open, planned: async () => ({ inState: 241, total: 4520 }) };
const call = (method: string, params?: unknown, id: unknown = 1) => handleMcp({ jsonrpc: "2.0", id, method, params }, deps) as Promise<any>;

test("initialize agrees a protocol version and offers tools only", async () => {
  const r = await call("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "t", version: "1" } });
  expect(r.result.protocolVersion).toBe("2025-03-26");
  expect(r.result.capabilities).toEqual({ tools: { listChanged: false } });
  expect(r.result.serverInfo.name).toBe("contrax");
  expect((await call("initialize", { protocolVersion: "1999-01-01" })).result.protocolVersion).toBe(MCP_PROTOCOLS[0]);
});

test("notifications get no reply; ping and unknown methods answer properly", async () => {
  expect(await handleMcp({ jsonrpc: "2.0", method: "notifications/initialized" }, deps)).toBeNull();
  expect((await call("ping")).result).toEqual({});
  expect((await call("resources/list")).error.code).toBe(-32601);
  expect((await handleMcp("nope", deps) as any).error.code).toBe(-32600);
});

test("four read-only tools are listed with schemas", async () => {
  const tools = (await call("tools/list")).result.tools;
  expect(tools.map((t: any) => t.name)).toEqual(["open_bids", "contracts_coming_soon", "contracts_ending_soon", "list_trades"]);
  expect(tools[0].inputSchema.required).toEqual(["state", "trade"]);
  expect(tools[1].inputSchema.required).toEqual(["state"]);
  expect(MCP_TOOLS.every((t) => t.annotations.readOnlyHint)).toBe(true);
});

test("a market comes back as totals plus a handful of rows, with the caution and links", async () => {
  const r = await call("tools/call", { name: "contracts_ending_soon", arguments: { state: "va", trade: "it-services" } });
  const d = r.result.structuredContent;
  expect(r.result.isError).toBeUndefined();
  expect(JSON.parse(r.result.content[0].text)).toEqual(d);
  expect(d.contracts_ending).toBe(6382);
  expect(d.combined_award_value_usd).toBe(61226036244);
  expect(d.largest_ending_within_6_months.length).toBe(MCP_ROWS);
  expect(d.largest_ending_within_6_months[0]).toEqual({ holder: "Holder 0", agency: "Federal Acquisition Service", award_value_usd: 1000000000, ends: "2026-11-27", record: "https://www.usaspending.gov/award/CONT_AWD_0" });
  expect(d.agencies_with_most_ending.length).toBe(MCP_ROWS);
  expect(d.caution).toContain("not a promise that the work will be rebid");
  expect(d.full_list).toBe("https://www.contrax.company/recompetes?trade=it-services&state=VA");
});

test("bad input, a rate limit and a data failure are tool errors, not crashes", async () => {
  const bad = await call("tools/call", { name: "contracts_ending_soon", arguments: { state: "ZZ", trade: "it-services" } });
  expect(bad.result.isError).toBe(true);
  expect((await call("tools/call", { name: "contracts_ending_soon", arguments: { state: "VA", trade: "catering" } })).result.isError).toBe(true);
  expect((await call("tools/call", { name: "nope" })).error.code).toBe(-32602);
  const limited = await handleMcp({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "contracts_ending_soon", arguments: { state: "VA", trade: "it-services" } } }, deps, async () => false) as any;
  expect(limited.result.isError).toBe(true);
  const broken = await handleMcp({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "contracts_ending_soon", arguments: { state: "VA", trade: "it-services" } } }, { market: async () => { throw new Error("db"); } }) as any;
  expect(broken.result.isError).toBe(true);
  expect((await call("tools/call", { name: "list_trades" })).result.structuredContent.trades.length).toBeGreaterThan(5);
});

test("the route is POST-only JSON, rate-limits data calls and reads through the report function", () => {
  const route = readFileSync("src/routes/api/mcp.ts", "utf8");
  expect(route).toContain('checkIpLimit(request, "mcp_tools_call_ip", 40, 3600)');
  expect(route).toContain("reportData(state, trade, 12)");
  expect(route).toContain("GET: notAllowed");
  expect(readFileSync("public/llms.txt", "utf8")).not.toContain("https://www.contrax.company/api/mcp");
});

// Owner 2026-11-14 (traffic idea 3): a public page for the connection, and the offer on state pages.
test("the /mcp page reads its tools from the endpoint's own list and is in the sitemap and llms.txt", async () => {
  const { readFileSync } = await import("node:fs");
  const page = readFileSync("src/routes/mcp.tsx", "utf8");
  expect(page).toContain("MCP_TOOLS.map((t) =>");
  expect(page).toContain('export const MCP_URL = "https://www.contrax.company/api/mcp"');
  // The stated limit is the one the endpoint enforces.
  expect(page).toContain("export const MCP_CALLS_PER_HOUR = 40;");
  expect(readFileSync("src/routes/api/mcp.ts", "utf8")).toContain('"mcp_tools_call_ip", 40, 3600');
  expect(readFileSync("scripts/generate-sitemap.mjs", "utf8")).toContain('["/mcp", "monthly", "0.6"]');
  expect(readFileSync("public/llms.txt", "utf8")).not.toContain("https://www.contrax.company/mcp)");
});

test("state pages name both prepared reports at the site's prices", async () => {
  const { readFileSync } = await import("node:fs");
  const block = readFileSync("src/components/PreparedForYou.tsx", "utf8");
  expect(block).toContain("Pipeline Snapshot · {REPORT_PRICE} once");
  expect(block).toContain('export const MANAGED_PRICE_LINE = "$499 a month"');
  expect(readFileSync("src/routes/teams.tsx", "utf8")).toContain('export const MANAGED_PRICE = "$499"');
  expect(readFileSync("src/routes/contracts-in.$state.tsx", "utf8")).toContain("<PreparedForYou stateName={data.name} />");
});

test("open bids come back as the count and a few rows, each with its Contrax link and nothing a member pays for", async () => {
  const r = await call("tools/call", { name: "open_bids", arguments: { state: "va", trade: "hvac" } });
  const d = r.result.structuredContent;
  expect(r.result.isError).toBeUndefined();
  expect(d.open_bids_in_state).toBe(23);
  expect(d.open_to_any_state).toBe(4);
  expect(d.bids.length).toBe(MCP_BID_ROWS);
  expect(d.bids[0]).toEqual({ job: "Chiller replacement 0", where: "Chesterfield County, VA", buyer: "A county government in Virginia", set_aside: null, bids_due_utc: "2027-01-20T00:00:00Z", link: "https://www.contrax.company/bid/100" });
  expect(d.full_list).toBe("https://www.contrax.company/contracts-in/virginia/hvac");
  expect(d.what_is_not_here).toContain("$12 a month");
  // No description, no official notice link and no document link ever leaves through this tool.
  expect(JSON.stringify(d)).not.toMatch(/description"|source_url|official_link/);
});

test("planned contracts come back as counts only, with the plain warning", async () => {
  const d = (await call("tools/call", { name: "contracts_coming_soon", arguments: { state: "VA" } })).result.structuredContent;
  expect(d).toMatchObject({ state: "Virginia", planned_not_yet_open_in_state: 241, planned_not_yet_open_nationwide: 4520, where_to_see_them: "https://www.contrax.company/coming-soon" });
  expect(d.caution).toContain("not open bids");
});

test("the new tools check their input, obey the rate limit and fail softly", async () => {
  expect((await call("tools/call", { name: "open_bids", arguments: { state: "ZZ", trade: "hvac" } })).result.isError).toBe(true);
  expect((await call("tools/call", { name: "open_bids", arguments: { state: "VA", trade: "catering" } })).result.isError).toBe(true);
  expect((await call("tools/call", { name: "contracts_coming_soon", arguments: { state: "ZZ" } })).result.isError).toBe(true);
  const limited = await handleMcp({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "open_bids", arguments: { state: "VA", trade: "hvac" } } }, deps, async () => false) as any;
  expect(limited.result.isError).toBe(true);
  expect(limited.result.content[0].text).toContain("/contracts-in/virginia/hvac");
  const broken = await handleMcp({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "open_bids", arguments: { state: "VA", trade: "hvac" } } }, { market: async () => market, openBids: async () => { throw new Error("db"); } }) as any;
  expect(broken.result.isError).toBe(true);
});

test("an open bid inside the contracts-ending answer describes its buyer and never names it (owner 2026-11-18)", async () => {
  const d = (await call("tools/call", { name: "contracts_ending_soon", arguments: { state: "VA", trade: "it-services" } })).result.structuredContent;
  expect(d.open_bids_that_fit[0].agency).toBeUndefined();
  expect(JSON.stringify(d.open_bids_that_fit)).not.toContain("Bridgewater");
  expect(d.open_bids_that_fit[0].link).toBe("https://www.contrax.company/bid/7");
});

test("the route reads open bids through the public list form", async () => {
  const { readFileSync } = await import("node:fs");
  const route = readFileSync("src/routes/api/mcp.ts", "utf8");
  expect(route).toContain("mapSeoBid(r)");
  expect(route).toContain("filterBidsToState(");
  expect(route).toContain("getPlannedTotals()");
});

test("a due date leaves as an exact UTC time, whatever form it was stored in", () => {
  expect(dueUtc("Tue Dec 22 2026 04:59:00 GMT+0000 (Coordinated Universal Time)")).toBe("2026-12-22T04:59:00Z");
  expect(dueUtc("2027-01-13")).toBe("2027-01-13T00:00:00Z");
  expect(dueUtc("see notice")).toBe("see notice");
  expect(dueUtc(null)).toBeNull();
});
