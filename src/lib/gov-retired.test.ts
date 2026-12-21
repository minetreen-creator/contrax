import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { isRetiredGovPath, RETIRED_GOV_SEGMENTS } from "./gov-retired";

test("old government pages are retired for visitors; the private product, megaprojects and legal pages are not (owner 2026-12-21)", () => {
  for (const p of ["/radar", "/score", "/copilot", "/demo", "/contracts-ending/virginia/construction", "/contracts-in/texas", "/open-bids/ohio", "/trades", "/map", "/services/sam-renewal", "/Guide"]) expect([p, isRetiredGovPath(p)]).toEqual([p, true]);
  for (const p of ["/", "/private-projects", "/projects/chicago", "/pricing", "/megaprojects", "/mega-projects/x", "/megaprojects-in/virginia", "/compare/planhub", "/for-suppliers", "/login", "/upgrade", "/admin", "/api/stripe/webhook", "/terms", "/privacy", "/about", "/our-story", "/dashboard", "/settings", "/bid/42"]) expect([p, isRetiredGovPath(p)]).toEqual([p, false]);
  expect(RETIRED_GOV_SEGMENTS.size).toBeGreaterThan(55);
  expect(readFileSync("src/routes/__root.tsx", "utf8")).toContain("isRetiredGovPath(location.pathname) ? sendVisitorsToList() : undefined");
});
