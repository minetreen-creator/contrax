import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { marketFaq, faqJsonLd } from "./market-faq";
import { TRADE_PAGES, tradeFaq, tradePath, tradeTitle, tradeFromSlug } from "./trade-pages";
import { GUIDES, guidePath } from "./guides";
import { PRIVATE_MARKETS } from "./private-list";
import { marketHasNames, MARKET_PAGES } from "./market-pages";
import { buildPermitReport, reportMonths, reportSummary, REPORT_METHOD } from "./permit-report";
import { ES_PLANS, esMarketFaq, esMarketPath, esNamed } from "./es-pages";
import { PRIVATE_TRADES } from "./private-list";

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

  test("the buy box asks for the trade and sends it, and each trade page preselects a real choice", () => {
    const box = readFileSync(new URL("../components/PassQuick.tsx", import.meta.url), "utf8");
    expect(box).toContain("{ pass: true, markets: [market], trade, email }");
    expect(box).toContain("PASS_QUICK_TRADE");
    for (const t of TRADE_PAGES) expect(t.tradeId === "" || PRIVATE_TRADES.some((x) => x.id === t.tradeId)).toBe(true);
  });
  test("the permit report waits for a month to settle, and compares only sources whose dates mean the same thing in both months", () => {
    const today = new Date("2026-12-25T12:00:00Z");
    expect(reportMonths(today)).toEqual({ now: "2026-11", before: "2026-10", start: "2026-10-01", end: "2026-12-01", fresh: "2026-12-11" });
    // Five days into January, December has not settled: the page still shows November.
    expect(reportMonths(new Date("2027-01-05T00:00:00Z")).now).toBe("2026-11");
    expect(reportMonths(new Date("2027-01-22T00:00:00Z")).now).toBe("2026-12");
    const m = (market: string, ...s: string[]) => ({ market, slug: market.toLowerCase(), sources: s });
    const c = (source: string, basis: "issued" | "filed" | "mixed", oct: number, nov: number, latest = "2026-12-20") => [
      { source, basis, month: "2026-11", n: nov, latest }, { source, basis, month: "2026-10", n: oct, latest },
    ];
    const r = buildPermitReport([
      ...c("a", "issued", 100, 120), ...c("b", "filed", 40, 8), ...c("c", "issued", 100, 300), ...c("k", "issued", 30, 20),
      ...c("d", "filed", 50, 45), ...c("mix", "mixed", 140, 86), ...c("late", "issued", 1012, 668, "2026-12-02"),
      ...c("big", "issued", 200, 190), ...c("small", "mixed", 30, 10),
    ], [m("Alpha", "a"), m("Beta", "b"), m("Gamma", "c"), m("Knoxville", "k"), m("Delta", "d"), m("Mixed", "mix"), m("Late", "late"), m("Two", "big", "small"), m("Empty", "z")], today);
    expect(r.label).toBe("November 2026");
    // "Two" is counted from its comparable source only: the small mixed one holds under 15% of its permits.
    expect(r.rows.map((x) => [x.market, x.now, x.before, x.change])).toEqual([["Two", 190, 200, -5], ["Alpha", 120, 100, 20], ["Delta", 45, 50, -10]]);
    expect(Object.fromEntries(r.leftOut.map((x) => [x.market, x.why.split(",")[0].split(" ").slice(0, 4).join(" ")]))).toEqual({
      Beta: "too few filings in", Gamma: "the two months are", Knoxville: "its public permit feed", Mixed: "its records show a", Late: "its public permit feed",
    });
    expect(r.total).toEqual({ now: 355, before: 350, change: 1 });
    expect(reportSummary(r)).toContain("355 private commercial permits were filed in November 2026, up 1% from 350 in October 2026");
    expect(r.weekdays).toEqual({ now: 21, before: 22 });
    expect(reportSummary(r)).toContain("November 2026 had 21 weekdays and October 2026 had 22, before holidays.");
    const method = REPORT_METHOD.join(" ");
    expect(method).toContain("should not be compared with a city's own totals");
    expect(method).toContain("would show a fall that is not real");
    expect(method).toContain("fewer than October because of the holidays");
  });
  test("the Spanish pages cover every market, quote the same prices and never promise names the records lack", () => {
    const map = readFileSync(new URL("../../scripts/generate-sitemap.mjs", import.meta.url), "utf8");
    for (const p of MARKET_PAGES) expect(map).toContain(`"${esMarketPath(p.market)}"`);
    const faq = esMarketFaq("Miami", counts);
    expect(faq.length).toBe(6);
    expect(faq[5].a).toContain("$19");
    expect(faq[5].a).toContain("$49 al mes");
    expect(faq[4].a.startsWith("No.")).toBe(true);
    expect(ES_PLANS.map((p) => p.price)).toEqual(["$19, un solo pago", "$49 al mes", "$129 al mes", "$249 al mes", "$149, un solo pago"]);
    for (const m of PRIVATE_MARKETS.filter((x) => !marketHasNames(x))) expect(esNamed(m, counts)).toContain("no nombran a las empresas");
    const all = JSON.stringify([ES_PLANS, PRIVATE_MARKETS.map((x) => esMarketFaq(x, counts))]).toLowerCase();
    expect(all).not.toMatch(/gratis|\bfree\b|cancele cuando/);
  });

  test("a trade-and-city page exists only where the records name the work at least five times, and shows masked rows only", () => {
    const tc = require("./trade-city") as typeof import("./trade-city");
    expect(tc.TRADE_CITY_TRADES.length).toBe(8);
    expect(tc.TRADE_CITY_TRADES.every((t) => t.tradeId !== "" && t.tradeId !== "cleaning" && t.tradeId !== "supplier")).toBe(true);
    expect(tc.tradeMatches(["Re-roof existing warehouse", "Tenant fit-out", "New roof and RTU replacement", ""], "roofing")).toBe(2);
    // Rooftop units are air conditioning, tile is not painting, sprinklers are not plumbing, brick is not concrete.
    expect(tc.tradeMatches(["Replace rooftop unit", "Roof top HVAC replacement", "Roof-top unit swap", "Reroofing", "Roof repair"], "roofing")).toBe(2);
    expect(tc.tradeMatches(["Replace rooftop unit"], "hvac")).toBe(1);
    expect(tc.tradeMatches(["New tile and carpet", "Interior painting", "Paint booth"], "painting")).toBe(2);
    expect(tc.tradeMatches(["Fire sprinkler modification", "Plumbing for new restrooms"], "plumbing")).toBe(1);
    expect(tc.tradeMatches(["Brick veneer repair", "Concrete slab on grade"], "concrete")).toBe(1);
    expect(tc.tradeCityLead(tc.tradeCityTrade("drywall-and-framing-contractors")!, "Miami", 9, 100)).toContain("are interior build-outs or name framing or drywall work");
    expect(tc.tradeMatches(["Re-roof existing warehouse"], "nope")).toBe(0);
    const pairs = [{ market: "Columbus, OH", trade: "roofing-contractors", n: 5 }, { market: "Miami", trade: "roofing-contractors", n: 4 }, { market: "Miami", trade: "post-construction-cleaning", n: 90 }];
    expect(tc.tradeCityPairs(pairs).map((p) => p.market)).toEqual(["Columbus, OH"]);
    const xml = tc.tradeCitySitemapXml(pairs);
    expect(xml).toContain("https://www.contrax.company/for/roofing-contractors/columbus-oh");
    expect(xml).not.toContain("miami");
    const t = tc.tradeCityTrade("roofing-contractors")!;
    expect(tc.tradeCityTitle(t, "Columbus, OH")).toBe("Roofing Projects in Columbus, OH: Commercial Permits | Contrax");
    expect(tc.tradeCityLead(t, "Columbus, OH", 12, 303)).toBe("12 of the 303 private commercial projects on the Columbus, OH list right now name roofing work in their permit record.");
    const route = readFileSync(new URL("../routes/for.$trade_.$market.tsx", import.meta.url), "utf8");
    expect(route).not.toMatch(/\.(title|address|owner|contractor|designer|phone)\b/);
    expect(route).toContain("c.what");
    const data = readFileSync(new URL("./trade-city-data.ts", import.meta.url), "utf8");
    expect(data).toContain("matched < TRADE_CITY_MIN) return null");
    expect(data).toContain("marketCard(r)");
    expect(readFileSync(new URL("../../public/robots.txt", import.meta.url), "utf8")).toContain("sitemap-trades.xml");
  });
  test("a project page says where the project stands and how busy its market is, and the Spanish pages have a Spanish menu", () => {
    const pp = require("./project-pages") as typeof import("./project-pages");
    expect(pp.PROJECT_STEPS.length).toBe(3);
    expect(pp.projectStep({ kind: "plan", issued: null })).toBe(0);
    expect(pp.projectStep({ kind: "permit", issued: null })).toBe(1);
    expect(pp.projectStep({ kind: "permit", issued: "2026-12-01" })).toBe(2);
    expect(JSON.stringify(pp.PROJECT_STEPS).toLowerCase()).not.toMatch(/hearing|will be|guarantee/);
    const page = readFileSync(new URL("../routes/projects.$market_.$project.tsx", import.meta.url), "utf8");
    expect(page).toContain("Where this project stands");
    expect(page).toContain("in the last 30 days");
    for (const f of ["es.index.tsx", "es.precios.tsx", "es.proyectos.$market.tsx"]) expect(readFileSync(new URL(`../routes/${f}`, import.meta.url), "utf8")).toContain('<SiteHeader lang="es" />');
    const header = readFileSync(new URL("../components/SiteHeader.tsx", import.meta.url), "utf8");
    expect(header).toContain('pricing: "Precios"');
    const box = readFileSync(new URL("../components/PassQuick.tsx", import.meta.url), "utf8");
    for (const t of PRIVATE_TRADES) expect(box).toContain(`${t.id}: "`);
  });

  test("the buy box asks where to send the list before the payment page, and a reminder goes only to someone told it would (owner 2026-12-26)", () => {
    const pl = require("./private-list") as typeof import("./private-list");
    expect(pl.privateBuyerEmail("  Bob@Example.COM ")).toBe("bob@example.com");
    for (const bad of ["", "bob", "bob@", "bob@x", "a b@x.com", 7, null]) expect(pl.privateBuyerEmail(bad)).toBe("");
    expect(pl.PRIVATE_EMAIL_NOTE).toContain("one reminder and nothing else");
    const box = readFileSync(new URL("../components/PassQuick.tsx", import.meta.url), "utf8");
    expect(box).toContain("if (!privateBuyerEmail(email))");
    expect(box).toContain("PRIVATE_EMAIL_NOTE");
    const server = readFileSync(new URL("./private-list.server.ts", import.meta.url), "utf8");
    expect(server).toContain('const agreed = meta.asked_email === "1" || session.consent?.promotions === "opt_in";');
    expect(server).toContain("if (PRIVATE_RECOVERY_ON && email && link && agreed) {");
    expect(server).toContain("!(await boughtRecently(email))");
    expect(server.match(/askedEmail\(choice\.email\)\.params/g)?.length).toBe(3);
  });
});
