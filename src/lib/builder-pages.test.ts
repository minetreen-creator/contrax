import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { BUILDER_MIN, builderDescription, builderSitemapXml, builderSlugOk, builderTitle, monthLabel, projectCategory, sourceMarket, valueBand } from "./builder-pages";
import { INDEXNOW_SITEMAPS } from "./indexnow";

// Owner 2026-12-23 ("do it", "let it go up switched on"): contractor pages. Names here are made up.
test("a record's title becomes a category and nothing else, and a cost becomes a band", () => {
  expect(projectCategory("Tenant fit-out, suite 400, Riverbend Dental")).toBe("Medical and health");
  expect(projectCategory("NEW 120 UNIT APARTMENT BUILDING")).toBe("Apartments and multifamily");
  expect(projectCategory("Interior alteration 3rd floor")).toBe("Offices and interior build-outs");
  expect(projectCategory("")).toBe("Other commercial work");
  expect(valueBand("920000")).toBe("$250,000 to $1 million");
  expect(valueBand("12800000")).toBe("$5 million and up");
  expect(valueBand(null)).toBeNull();
  expect(monthLabel("2026-12-17")).toBe("December 2026");
  expect(sourceMarket("dc_permits")).toBe("Washington, DC");
  expect(sourceMarket("hand_read_plans")).toBeNull();
});

test("titles, descriptions and the sitemap", () => {
  expect(BUILDER_MIN).toBe(3);
  expect(builderTitle("Harbor Builders Inc")).toBe("Harbor Builders Inc: Private Commercial Projects and Permits | Contrax");
  const d = builderDescription({ name: "Harbor Builders Inc", slug: "harbor-builders", projects: 7, latest: "December 2026", markets: [{ market: "Miami", projects: 7 }], towns: [], categories: [], sizes: [], months: [], plans: 0, permits: 7, topMarket: "Miami" });
  expect(d).toContain("named as contractor on 7 private commercial projects filed in the last 12 months in Miami");
  expect(builderSlugOk("harbor-builders")).toBe(true);
  expect(builderSlugOk("Harbor Builders")).toBe(false);
  expect(builderSitemapXml(["harbor-builders", "x y"])).toContain("<loc>https://www.contrax.company/builders/harbor-builders</loc>");
  expect(builderSitemapXml(["x y"])).not.toContain("x y");
});

test("the pages show counts only, the index is not a ranking, and the sitemap is wired", () => {
  const server = readFileSync("src/lib/builder-pages.server.ts", "utf8");
  // No address, owner or phone is read at all; the title is read only to be turned into a category.
  const selects = [...server.matchAll(/SELECT[\s\S]*?FROM private_leads/g)].map((m) => m[0]);
  expect(selects.length).toBe(2);
  for (const q of selects) expect(q).not.toMatch(/\baddress\b|contractor_phone|\bowner\b|designer/);
  expect(server).toContain("if (!looksLikeCompany(r.name) || looksLikePersonTrade(r.name) || notAContractor(r.name)) continue;");
  expect(server).toContain("looksCutOff(name)");
  expect(server).toContain("BUILDER_REMOVED.includes(key)");
  const page = readFileSync("src/routes/builders.$slug.tsx", "utf8");
  expect(page).not.toMatch(/projectPath|\.title\b|\.address\b|\.phone\b|\.owner\b/);
  expect(page).toContain('<PassQuick where="builder" market={p.topMarket ?? ""} monthly dark />');
  const index = readFileSync("src/routes/builders.index.tsx", "utf8");
  expect(index).not.toContain("b.projects");
  // A locked project never links to its contractor's page: that link would name the contractor.
  expect(readFileSync("src/routes/projects.$market_.$project.tsx", "utf8")).not.toContain("builderPath");
  expect(readFileSync("src/routes/projects.$market.tsx", "utf8")).not.toContain("builderPath");
  expect(readFileSync("public/robots.txt", "utf8")).toContain("Sitemap: https://www.contrax.company/sitemap-builders.xml");
  expect(INDEXNOW_SITEMAPS.builders).toEqual(["/sitemap-builders.xml"]);
  expect(INDEXNOW_SITEMAPS.pages).toContain("/sitemap-builders.xml");
});
