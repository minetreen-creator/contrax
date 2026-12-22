import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { keyFromSlug, marketListPath, projectPage, projectSitemapXml, projectSlug, projectStage, type ProjectRow } from "./project-pages";

const row = (over: Partial<ProjectRow>): ProjectRow => ({ source: "atlanta_ga_permits", kind: "permit", locality: "Atlanta, GA", title: "Commercial Alteration · ACME DENTAL SUITE 500, 999 PEACHTREE ST", value: "510000", sqft: "4200", status: "Routed for Review", applied: "2026-11-18", issued: null, key: "0a1b2c3d4e", ...over });

test("a project page describes the job and never carries the record's free text, address or names (owner 2026-12-21)", () => {
  const page = projectPage("Atlanta", "atlanta", 863, row({}), [row({ key: "ffffffffff", value: "900000" }), row({ key: "0a1b2c3d4e" })]);
  expect(page?.what).toBe("Commercial project, about $510,000, 4,200 sq ft");
  expect(JSON.stringify(page)).not.toMatch(/acme|peachtree|999/i);
  expect(page?.path).toBe("/projects/atlanta/commercial-project-about-510-000-4-200-sq-ft-0a1b2c3d4e");
  expect([page?.stage, page?.status, page?.cost, page?.size, page?.total]).toEqual(["Permit filed", "Routed for Review", "about $510,000", "4,200 sq ft", 863]);
  expect(page?.more.length).toBe(1);
  expect(page?.more[0].path).toContain("-ffffffffff");
  expect(keyFromSlug("commercial-project-0a1b2c3d4e")).toBe("0a1b2c3d4e");
  expect(keyFromSlug("commercial-project")).toBeNull();
  expect(projectSlug("", "0a1b2c3d4e")).toBe("project-0a1b2c3d4e");
  expect(projectStage({ kind: "plan", issued: null })).toContain("before a builder is picked");
  expect(projectPage("Atlanta", "atlanta", 1, row({ key: "not-a-key" }), [])).toBeNull();
  const q = readFileSync("src/lib/project-pages-data.ts", "utf8");
  expect(q).not.toMatch(/\baddress\b|owner|contractor|designer|phone/);
  expect(readFileSync("src/routes/projects.$market_.$project.tsx", "utf8")).not.toMatch(/cancel anytime/i);
});

test("every project page is in its own sitemap, pinged to IndexNow, and linked from its market's paged list (owner 2026-12-21)", async () => {
  const xml = projectSitemapXml(["/projects/atlanta/a-0a1b2c3d4e", "/projects/atlanta/a-0a1b2c3d4e", "/projects/chicago/b-ffffffffff"]);
  expect(xml.match(/<loc>/g)?.length).toBe(2);
  expect(xml).toContain("<loc>https://www.contrax.company/projects/chicago/b-ffffffffff</loc>");
  expect([marketListPath("Atlanta", 1), marketListPath("Atlanta", 3)]).toEqual(["/projects/atlanta", "/projects/atlanta?page=3"]);
  const { INDEXNOW_SITEMAPS } = await import("./indexnow");
  expect(INDEXNOW_SITEMAPS.pages).toContain("/sitemap-projects.xml");
  expect(INDEXNOW_SITEMAPS.projects).toEqual(["/sitemap-projects.xml"]);
  expect(readFileSync("public/robots.txt", "utf8")).toContain("Sitemap: https://www.contrax.company/sitemap-projects.xml");
  expect(readFileSync("src/routes/projects.$market.tsx", "utf8")).toContain("getMarketProjectList");
});
