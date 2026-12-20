import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { MCP_PROTOCOLS, MCP_RETIRED_TOOLS, MCP_ROWS, MCP_TOOLS, handleMcp, type McpPrivateMarket } from "./mcp";
import { PRIVATE_MARKETS } from "./private-list";

// Owner 2026-11-14: let people ask an AI assistant about Contrax data. Owner 2026-12-20: Contrax is
// private projects only, and what ChatGPT and others see must say so.
const philly: McpPrivateMarket = {
  market: "Philadelphia", projects: 644, nameOwner: 600, nameContractor: 643, nameDesigner: 0,
  samples: Array.from({ length: 9 }, (_, i) => ({ what: `Alteration, about $${i + 1}.2 million`, where: "Philadelphia, PA", stage: "Issued" })),
};
const deps = { privateProjects: async () => philly };
const call = (method: string, params?: unknown, id: unknown = 1) => handleMcp({ jsonrpc: "2.0", id, method, params }, deps) as Promise<any>;

test("initialize agrees a protocol version, offers tools only and says what the connection covers", async () => {
  const r = await call("initialize", { protocolVersion: MCP_PROTOCOLS[1] });
  expect(r.result.protocolVersion).toBe(MCP_PROTOCOLS[1]);
  expect((await call("initialize", { protocolVersion: "1999-01-01" })).result.protocolVersion).toBe(MCP_PROTOCOLS[0]);
  expect(Object.keys(r.result.capabilities)).toEqual(["tools"]);
  expect(r.result.serverInfo.title).toBe("Contrax private construction projects");
  expect(r.result.instructions).toContain("no longer offers government bid data");
});

test("notifications get no reply; ping and unknown methods answer properly", async () => {
  expect(await handleMcp({ jsonrpc: "2.0", method: "notifications/initialized" }, deps)).toBeNull();
  expect((await call("ping")).result).toEqual({});
  expect((await call("resources/list")).error.code).toBe(-32601);
  expect(((await handleMcp("nope", deps)) as any).error.code).toBe(-32600);
});

test("two read-only tools are listed, and none is about government bids", async () => {
  const tools = (await call("tools/list")).result.tools;
  expect(tools.map((t: any) => t.name)).toEqual(["private_projects", "list_markets"]);
  for (const t of tools) expect(t.annotations.readOnlyHint).toBe(true);
  expect(tools[0].inputSchema.properties.market.enum).toEqual([...PRIVATE_MARKETS]);
  expect(JSON.stringify(MCP_TOOLS)).not.toMatch(/government|federal|bids open/i);
});

test("a market comes back as counts and a few projects, with no name, address or phone", async () => {
  const r = await call("tools/call", { name: "private_projects", arguments: { market: "philadelphia" } });
  const d = r.result.structuredContent;
  expect(d.market).toBe("Philadelphia");
  expect(d.projects_on_the_list).toBe(644);
  expect(d.name_a_contractor).toBe(643);
  expect(d.sample_projects.length).toBe(MCP_ROWS);
  expect(Object.keys(d.sample_projects[0])).toEqual(["what", "where", "stage"]);
  expect(d.plans.map((p: any) => p.price)).toEqual(["$49 a month", "$129 a month", "$249 a month"]);
  expect(d.sign_up).toBe("https://www.contrax.company/pricing");
  expect(d.what_is_not_here).toContain("phone number");
  expect(JSON.parse(r.result.content[0].text)).toEqual(d);
});

test("markets and plans are listed without a data call", async () => {
  const d = (await call("tools/call", { name: "list_markets", arguments: {} })).result.structuredContent;
  expect(d.markets).toEqual([...PRIVATE_MARKETS]);
  expect(d.plans.length).toBe(3);
  expect(d.note).toContain("December 20, 2026");
});

test("bad input, a rate limit, a data failure and a retired tool are tool errors, not crashes", async () => {
  const bad = await call("tools/call", { name: "private_projects", arguments: { market: "Atlantis" } });
  expect(bad.result.isError).toBe(true);
  expect(bad.result.content[0].text).toContain("market must be one of");
  const limited = (await handleMcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "private_projects", arguments: { market: "Miami" } } }, deps, async () => false)) as any;
  expect(limited.result.isError).toBe(true);
  expect(limited.result.content[0].text).toContain("Too many requests");
  const down = (await handleMcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "private_projects", arguments: { market: "Miami" } } }, { privateProjects: async () => { throw new Error("db"); } })) as any;
  expect(down.result.isError).toBe(true);
  for (const name of MCP_RETIRED_TOOLS) {
    const gone = await call("tools/call", { name, arguments: { state: "VA", trade: "hvac" } });
    expect(gone.result.isError).toBe(true);
    expect(gone.result.content[0].text).toContain("stopped offering government bid");
  }
  expect((await call("tools/call", { name: "nope", arguments: {} })).error.code).toBe(-32602);
});

test("the route is POST-only JSON, rate-limits data calls and reads only name-free columns for samples", () => {
  const route = readFileSync("src/routes/api/mcp.ts", "utf8");
  expect(route).toContain('checkIpLimit(request, "mcp_tools_call_ip", 40, 3600)');
  expect(route).toContain("GET: notAllowed");
  expect(route).toContain("sampleCard");
  // The sample query never selects a name, an address or a phone number.
  const sampleQuery = route.slice(route.indexOf("SELECT source, locality"), route.indexOf("LIMIT 40"));
  expect(sampleQuery).not.toMatch(/owner|contractor|designer|address|phone/);
  expect(route).not.toContain("reportData");
  expect(readFileSync("public/llms.txt", "utf8")).not.toContain("https://www.contrax.company/api/mcp");
});

test("the /mcp page reads its tools from the endpoint's own list and no longer promises government bids", () => {
  const page = readFileSync("src/routes/mcp.tsx", "utf8");
  expect(page).toContain("MCP_TOOLS.map((t) =>");
  expect(page).toContain('export const MCP_URL = "https://www.contrax.company/api/mcp"');
  expect(page).toContain("export const MCP_CALLS_PER_HOUR = 40;");
  expect(page).not.toMatch(/Open Government Bids|federal contracts are ending|Pipeline Snapshot/);
  expect(readFileSync("scripts/generate-sitemap.mjs", "utf8")).toContain('["/mcp", "monthly", "0.6"]');
});

// Kept from the earlier file: the government state pages stay up for members until their time runs out.
test("state pages name both prepared reports at the site's prices", () => {
  const block = readFileSync("src/components/PreparedForYou.tsx", "utf8");
  expect(block).toContain("Pipeline Snapshot · {REPORT_PRICE} once");
  expect(block).toContain('export const MANAGED_PRICE_LINE = "$499 a month"');
  expect(readFileSync("src/routes/teams.tsx", "utf8")).toContain('export const MANAGED_PRICE = "$499"');
  expect(readFileSync("src/routes/contracts-in.$state.tsx", "utf8")).toContain("<PreparedForYou stateName={data.name} />");
});
