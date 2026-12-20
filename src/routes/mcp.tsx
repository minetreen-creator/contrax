import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";
import { MCP_ROWS, MCP_TOOLS } from "~/lib/mcp";
import { PRIVATE_MARKETS } from "~/lib/private-list";
import { seoHead } from "~/lib/seo-landing";

/**
 * /mcp — the public page for the Contrax AI-assistant connection (owner 2026-11-14). Since
 * 2026-12-20 the connection answers about the Private Projects List only. The tool list is read
 * from src/lib/mcp.ts, so this page cannot drift from what the endpoint answers.
 */
export const MCP_URL = "https://www.contrax.company/api/mcp";
export const MCP_CALLS_PER_HOUR = 40;
const TITLE = "Contrax MCP Server: Private Construction Projects for AI Assistants | Contrax";
const DESC =
  "Connect Claude, ChatGPT or another AI assistant to Contrax. A free, read-only MCP server that answers what private commercial construction is on the Contrax list in an East Coast market.";

export const Route = createFileRoute("/mcp")({
  head: () => seoHead({ title: TITLE, description: DESC, canonical: "https://www.contrax.company/mcp" }),
  component: McpPage,
});

const ASKS = [
  "What private commercial projects are on the Contrax list in Philadelphia?",
  "How many projects in Miami name a contractor?",
  "Does Contrax cover Raleigh, and what does it cost?",
  "Give me a few sample projects from New York City.",
];
const code = "rounded bg-slate-100 px-1.5 py-0.5 text-[13px] text-slate-900";

function McpPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-4 py-12 text-slate-700">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-600">For AI assistants</p>
        <h1 className="mt-2 text-3xl font-extrabold text-slate-900">The Contrax MCP server</h1>
        <p className="mt-3">
          Ask an AI assistant what private commercial construction is on the Contrax list in an East Coast market and get an answer from
          public permit and plan records. Contrax runs a free, read-only connection (a Model Context Protocol server) that any assistant
          supporting MCP can use. No account and no key.
        </p>

        <h2 className="mt-10 text-xl font-bold text-slate-900">Address</h2>
        <p className="mt-2"><code className={code}>{MCP_URL}</code></p>
        <p className="mt-2 text-sm">
          Transport: streamable HTTP. In Claude, add it as a custom connector. In other assistants, add it wherever remote MCP servers are set up.
        </p>

        <h2 className="mt-10 text-xl font-bold text-slate-900">Tools</h2>
        <ul className="mt-3 space-y-4">
          {MCP_TOOLS.map((t) => (
            <li key={t.name} className="rounded-xl border border-slate-200 p-4">
              <p className="font-semibold text-slate-900"><code className={code}>{t.name}</code> · {t.title}</p>
              <p className="mt-1 text-sm">{t.description}</p>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-sm">Markets: {PRIVATE_MARKETS.join(", ")}.</p>

        <h2 className="mt-10 text-xl font-bold text-slate-900">Things to ask</h2>
        <ul className="mt-3 list-disc space-y-1 pl-5">
          {ASKS.map((a) => <li key={a}>{a}</li>)}
        </ul>

        <h2 className="mt-10 text-xl font-bold text-slate-900">What it returns, and its limits</h2>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
          <li>For one market: how many projects are on the list, how many name an owner, a contractor or an architect or engineer, and up to {MCP_ROWS} sample projects described by kind, size, cost and place.</li>
          <li>It never returns an address, an owner, a contractor, an architect or a phone number. Those are in the paid weekly list.</li>
          <li>Sources: public building permit and plan records gathered by Contrax. Costs are the figures filed with the permit office, and a project on the list is not an invitation to bid.</li>
          <li>It no longer answers about government bids or contracts. Contrax stopped offering those on December 20, 2026.</li>
          <li>Read-only. It takes a market and nothing about you.</li>
          <li>{MCP_CALLS_PER_HOUR} data calls an hour from one address.</li>
        </ul>

        <h2 className="mt-10 text-xl font-bold text-slate-900">Want the whole list?</h2>
        <p className="mt-2">
          The connection gives a taste. The full list, with names, comes every Monday:{" "}
          <a href="/pricing" className="font-semibold text-blue-700 hover:underline">plans and prices</a>.
        </p>
      </main>
    </>
  );
}
