import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import { RELATED_SEO_TRADES, SEO_TRADES, SEO_TRADE_BY_SLUG, radarHrefFor } from "~/lib/seo-trades";
import { expandTrade, isStrongTradeMatch } from "~/lib/trade-registry";
import { filterBidsToState, type SeoBid } from "~/lib/seo-landing";

const bid = (id: number, location: string | null, agency: string | null, due: string | null): SeoBid => ({
  id,
  title: `Bid ${id}`,
  agency,
  description: null,
  due_date: due,
  estimated_value: null,
  naics_code: null,
  location,
  set_aside: null,
  source_url: null,
});

describe("state + trade SEO pages", () => {
  test("every trade has a unique URL slug and expands to real Radar search terms", () => {
    expect(new Set(SEO_TRADES.map((t) => t.slug)).size).toBe(SEO_TRADES.length);
    for (const t of SEO_TRADES) {
      expect(t.slug).toMatch(/^[a-z-]+$/);
      expect(SEO_TRADE_BY_SLUG[t.slug]).toBe(t);
      expect(expandTrade(t.radarTerm).terms.length).toBeGreaterThan(0);
    }
  });

  test("waste hauling has its own pages on the existing 562111 trade, linked both ways with trucking", () => {
    const waste = SEO_TRADE_BY_SLUG["waste-hauling"];
    expect(waste.label).toBe("Waste and trash hauling");
    const e = expandTrade(waste.radarTerm);
    expect(e.naicsCodes).toEqual(["562111"]);
    for (const t of ["waste collection", "trash", "garbage", "refuse"]) expect(e.terms).toContain(t);
    // trucking itself stays freight-only
    const truck = expandTrade(SEO_TRADE_BY_SLUG["trucking"].radarTerm);
    for (const t of ["waste", "trash", "garbage", "debris", "moving services"]) expect(truck.terms).not.toContain(t);
    expect(RELATED_SEO_TRADES["trucking"]).toBe("waste-hauling");
    expect(RELATED_SEO_TRADES["waste-hauling"]).toBe("trucking");
    for (const [a, b] of Object.entries(RELATED_SEO_TRADES)) {
      expect(SEO_TRADE_BY_SLUG[a]).toBeDefined();
      expect(SEO_TRADE_BY_SLUG[b]).toBeDefined();
    }
  });

  test("the Radar link matches the homepage search (cert, size=any, trade, state)", () => {
    const href = radarHrefFor(SEO_TRADE_BY_SLUG["janitorial"], "VA");
    const params = new URL(href, "https://x").searchParams;
    expect(new URL(href, "https://x").pathname).toBe("/radar");
    expect(params.get("cert")).toBe("sdvosb");
    expect(params.get("size")).toBe("any");
    expect(params.get("trade")).toBe("janitorial");
    expect(params.get("state")).toBe("VA");
    expect(new URL(radarHrefFor(SEO_TRADE_BY_SLUG["trucking"], null), "https://x").searchParams.has("state")).toBe(false);
  });

  test("trade pages keep only Radar's default matches (owner 2026-10-19, Texas trucking)", () => {
    const trucking = expandTrade(SEO_TRADE_BY_SLUG["trucking"].radarTerm);
    const desc = "Commodity codes (NIGP): 10021-Freight And Cargo Containers (Shipping)";
    // Container purchases matched on the description's freight code only.
    expect(isStrongTradeMatch("IFB-27-004 Custom Shipping Container Offices", null, desc, null, trucking)).toBe(false);
    expect(isStrongTradeMatch("Cargo Container Office", null, desc, null, trucking)).toBe(false);
    expect(isStrongTradeMatch("Freight Hauling Services", null, null, null, trucking)).toBe(true);
    expect(isStrongTradeMatch("Office Move", null, null, "484210", trucking)).toBe(true);
    const src = readFileSync(new URL("../src/lib/seo-landing.tsx", import.meta.url), "utf8");
    // Since 2026-11-08 the page lists exactly Radar's default matches in the state (one count everywhere),
    // and Radar's default matches are the strong-trade-match rows.
    expect(src).toContain("await stateRadarMatches(sql, { trade: trade!.radarTerm, state: code! })");
    expect(readFileSync(new URL("../src/lib/radar-candidates.ts", import.meta.url), "utf8")).toContain("isStrongTradeMatch(");
  });

  test("filterBidsToState keeps only that state's bids, soonest deadline first", () => {
    const rows = [
      bid(1, "Richmond, VA", null, "2026-11-01"),
      bid(2, "Austin, TX", null, "2026-10-05"),
      bid(3, "Norfolk, Virginia", null, "2026-10-10"),
      bid(4, null, "Virginia Department of Transportation", "2026-10-20"),
      bid(5, "Richmond, VA", null, null),
    ];
    const out = filterBidsToState(rows, "VA");
    expect(out.map((b) => b.id)).toEqual([3, 4, 1, 5]);
  });

  test("the sitemap generator lists product pages and state + trade pages", () => {
    const script = readFileSync(new URL("../scripts/generate-sitemap.mjs", import.meta.url), "utf8");
    for (const p of ["/radar", "/grants"]) {
      expect(script).toContain(`["${p}",`);
    }
    // Owner 2026-12-20: the $49 Bid Fit Review is no longer sold, so its page is off the sitemap.
    expect(script).not.toContain(`["/bid-fit-review",`);
    // Bid Scout was retired 2026-11-07 (no subscriber ever); its page redirects to Radar.
    expect(script).not.toContain(`["/bid-scout",`);
    expect(script).toContain("SEO_TRADES");
    expect(script).toContain("...tradeBlocks,");
    const sitemap = readFileSync(new URL("../public/sitemap.xml", import.meta.url), "utf8");
    expect(sitemap).not.toContain("/bid-scout</loc>");
    expect(sitemap).not.toContain("/bid-fit-review</loc>");
    for (const p of ["/radar", "/grants"]) {
      expect(sitemap).toContain(`<loc>https://www.contrax.company${p}</loc>`);
    }
  });
});

describe("search-page trial button", () => {
  test("goes to the no-card signup, tagged with source and state", async () => {
    const { seoSignupHref } = await import("~/lib/seo-landing");
    expect(seoSignupHref()).toBe("/signup?source=seo_page");
    expect(seoSignupHref("seo_page", "TX")).toBe("/signup?source=seo_page&state=TX");
    expect(seoSignupHref("local_page", "IL")).toBe("/signup?source=local_page&state=IL");
    // Anything but a two-letter code is dropped, never passed through.
    expect(seoSignupHref("local_page", "texas")).toBe("/signup?source=local_page");
    expect(seoSignupHref("seo_page", null)).toBe("/signup?source=seo_page");
  });

  test("never sends visitors to the card-at-checkout Professional signup", async () => {
    const { readFileSync } = await import("node:fs");
    for (const f of ["src/lib/seo-landing.tsx", "src/routes/contracts-hvac-mechanical.tsx"]) {
      const src = readFileSync(f, "utf8");
      expect(src).not.toContain('href="/signup?plan=professional"');
      expect(src).not.toContain("Card required at checkout");
    }
  });
});
