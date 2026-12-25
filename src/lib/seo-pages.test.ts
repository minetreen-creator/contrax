import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { marketFaq, faqJsonLd } from "./market-faq";
import { TRADE_PAGES, tradeFaq, tradePath, tradeTitle, tradeFromSlug } from "./trade-pages";
import { GUIDES, guidePath } from "./guides";
import { PRIVATE_MARKETS } from "./private-list";
import { marketHasNames } from "./market-pages";

const counts = { total: 303, early: 12, filed: 291, contractor: 266, designer: 0, owner: 0, month: 64 };
const everything = () => JSON.stringify([TRADE_PAGES, GUIDES, PRIVATE_MARKETS.map((m) => marketFaq(m, counts)), TRADE_PAGES.map((t) => tradeFaq(t, 28000))]);

describe("city questions, trade pages and guides (owner 2026-12-25: 'do the 3 we don't have')", () => {
  test("a city's questions use that city's own numbers and prices", () => {
    const faq = marketFaq("Columbus, OH", counts);
    expect(faq.length).toBe(6);
    expect(faq[0].a).toContain("303");
    expect(faq[0].a).toContain("64 were filed in the last 30 days");
    expect(faq[2].a).toContain("266 name the contractor");
    expect(faq[5].a).toContain("$19");
    expect(faq[5].a).toContain("$49 a month");
    expect(marketFaq("Columbus, OH", { ...counts, total: 0 })).toEqual([]);
  });
  test("a market whose records name no companies never promises names", () => {
    const quiet = PRIVATE_MARKETS.filter((m) => !marketHasNames(m));
    for (const m of quiet) expect(marketFaq(m, { ...counts, contractor: 0 })[2].a.startsWith("No.")).toBe(true);
  });
  test("nothing says free or cancel anytime, and nothing promises work", () => {
    const text = everything().toLowerCase();
    expect(text).not.toMatch(/\bfree\b/);
    expect(text).not.toContain("cancel anytime");
    expect(text).not.toContain("guarantee");
  });
  test("the structured data carries every question", () => {
    const faq = marketFaq("Miami", counts);
    const ld = faqJsonLd(faq) as { mainEntity: unknown[] };
    expect(ld.mainEntity.length).toBe(faq.length);
  });
  test("twelve trades, each with its own page, title and questions", () => {
    expect(TRADE_PAGES.length).toBe(12);
    expect(new Set(TRADE_PAGES.map((t) => t.slug)).size).toBe(12);
    for (const t of TRADE_PAGES) {
      expect(tradeFromSlug(t.slug)).toBe(t);
      expect(tradeTitle(t)).toContain(t.who);
      expect(t.jobs.length).toBeGreaterThanOrEqual(5);
      expect(tradeFaq(t, 28000)[1].a).toContain("28,000");
    }
  });
  test("every trade page and guide is in the sitemap, and the retired segments are not reused", () => {
    const map = readFileSync(new URL("../../scripts/generate-sitemap.mjs", import.meta.url), "utf8");
    for (const t of TRADE_PAGES) expect(map).toContain(`"${tradePath(t)}"`);
    for (const g of GUIDES) expect(map).toContain(`"${guidePath(g)}"`);
    const retired = readFileSync(new URL("./gov-retired.ts", import.meta.url), "utf8");
    expect(retired).not.toMatch(/"for"|"guides"/);
  });
  test("the footer has a top-markets column of real markets and the renamed directory link", () => {
    const page = readFileSync(new URL("../routes/index.tsx", import.meta.url), "utf8");
    const names = /const FOOTER_TOP_MARKETS = \[(.*?)\] as const/.exec(page)?.[1].match(/"[^"]+"/g)?.map((x) => x.slice(1, -1)) ?? [];
    expect(names.length).toBe(7);
    for (const m of names) expect((PRIVATE_MARKETS as readonly string[]).includes(m)).toBe(true);
    expect(page).toContain('title: "Top markets"');
    expect(page).toContain('label: "Builder & GC directory"');
    expect(page).toContain("lg:grid-cols-3");
    expect(page).toContain("Read every day from public permit and planning records");
  });
  test("the city page shows the questions and links to trades and guides", () => {
    const page = readFileSync(new URL("../routes/projects.$market.tsx", import.meta.url), "utf8");
    expect(page).toContain("marketFaq(market, counts)");
    expect(page).toContain("faqJsonLd(faq)");
    expect(page).toContain("tradePath(t)");
    expect(page).toContain("guidePath(g)");
  });
});
