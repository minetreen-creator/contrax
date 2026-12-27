import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { bidSeoDescription, bidSeoTitle } from "~/lib/bid-seo";
import { agencyInSentence } from "~/lib/bid-job-summary";
import { STARTER_YEARLY_COST } from "~/lib/bid-value-calculator";
import { BOT_EXCLUSION_SQL } from "~/lib/bot-exclusion";
import { SEO_TRADES } from "~/lib/seo-trades";

// Owner 2026-11-11 (revenue review): ChatGPT is the fastest-growing source (1 visitor a week in
// September, 31 the week of Nov 2) and its visitors click $5 at the best rate. It reads llms.txt and
// the bid pages, so both must say what is true today.
import { PRIVATE_MARKETS } from "./private-list";
const llms = readFileSync("public/llms.txt", "utf8");

test("llms.txt gives today's offer: private projects, the three plans, no government bids for sale", () => {
  // Owner 2026-12-20: "we should also change what ChatGPT and others see about Contrax".
  for (const line of ["Single Market: $49 a month", "Multi-Market: $129 a month", "All-Access: $249 a month", "There is no trial", "stopped selling government bid search"]) {
    expect({ line, there: llms.includes(line) }).toEqual({ line, there: true });
  }
  // Owner 2026-12-25 ("do them now"): the $19 14-Day Pass and the $149 report are sold, so the file names them. A paid pass is not a trial.
  expect(llms).not.toMatch(/\$79|free trial|Starter: \$|\$199 a month|\$29 one time|Contract Radar/i);
  for (const line of ["14-Day Pass: $19, one payment", "All-Markets Report: $149, one payment", "Colonial Heights, Virginia", "https://www.contrax.company/reports/commercial-permits", "https://www.contrax.company/for", "https://www.contrax.company/es"]) expect({ line, there: llms.includes(line) }).toEqual({ line, there: true });
  expect(llms).not.toContain("does not yet sell the City of Atlanta");
  for (const m of PRIVATE_MARKETS) expect({ m, there: llms.includes(m) }).toEqual({ m, there: true });
});

test("llms.txt points at the pages assistants send people to", () => {
  for (const path of ["/private-projects", "/pricing", "/megaprojects", "/about", "/our-story"]) {
    expect({ path, listed: llms.includes(`https://www.contrax.company${path}`) }).toEqual({ path, listed: true });
  }
  for (const gone of ["/radar", "/contracts-in/", "/bid/{id}", "/suppliers", "/consultants", "/api/mcp", "/local-bids"]) {
    expect({ gone, listed: llms.includes(gone) }).toEqual({ gone, listed: false });
  }
});

test("a bid page's title and description do not name a BidNet group as the buyer", () => {
  const bid = { id: 1, title: "Roof Repairs and Replacement", agency: "Ohio Purchasing Group (BidNet Direct)", location: "Ohio", set_aside: null, due_date: "2026-11-18T23:59:00Z", description: null };
  expect(bidSeoTitle(bid)).toBe("Roof Repairs and Replacement — Ohio public agency (due Nov 18, 2026) | Contrax");
  expect(bidSeoDescription(bid)).toContain("An Ohio public agency");
  expect(bidSeoDescription(bid)).not.toContain("Purchasing Group");
  // A real buyer is unchanged.
  expect(bidSeoTitle({ ...bid, agency: "City of Hudson" })).toBe("Roof Repairs and Replacement — City of Hudson (due Nov 18, 2026) | Contrax");
});

test("the buyer reads right inside a sentence", () => {
  expect(agencyInSentence("Ohio Purchasing Group (BidNet Direct)")).toBe("an Ohio public agency");
  expect(agencyInSentence("Texas Purchasing Group (BidNet Direct)")).toBe("a Texas public agency");
  expect(agencyInSentence("City of Hudson")).toBe("City of Hudson");
  expect(agencyInSentence("Ashtabula County")).toBe("Ashtabula County");
  expect(readFileSync("src/routes/bid.$bidId.tsx", "utf8")).toContain(", for ${agencyInSentence(bid.agency)}");
});

test("the pricing calculator uses today's Starter price", () => {
  expect(STARTER_YEARLY_COST).toBe(144);
});

test("mail-scanner clicks on outreach emails are not counted as visitors", () => {
  expect(BOT_EXCLUSION_SQL).toContain("COALESCE(medium,'') = 'bhgefbdu'");
  // A real click keeps the word and is not excluded by this rule.
  expect(BOT_EXCLUSION_SQL).not.toContain("= 'outreach'");
});
