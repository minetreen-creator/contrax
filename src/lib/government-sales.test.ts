import { expect, test } from "bun:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { GOVERNMENT_SALES_CLOSED, GOVERNMENT_SALES_CLOSED_MESSAGE, governmentSaleClosed } from "./government-sales";

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

test("government-side sales are closed and the answer says where to go (owner 2026-12-20)", async () => {
  expect(GOVERNMENT_SALES_CLOSED).toBe(true);
  const r = governmentSaleClosed();
  expect(r.status).toBe(410);
  expect(((await r.json()) as { error: string }).error).toBe(GOVERNMENT_SALES_CLOSED_MESSAGE);
  expect(GOVERNMENT_SALES_CLOSED_MESSAGE).toContain("your access is unchanged");
});

test("every checkout endpoint but the Private Projects List is closed", () => {
  const routes = walk("src/routes/api").filter((p) => /(^|\/)(checkout|create-checkout-session|grants-checkout-session)\.ts$/.test(p));
  expect(routes.length).toBeGreaterThan(15);
  for (const p of routes) {
    const closed = readFileSync(p, "utf8").includes("if (GOVERNMENT_SALES_CLOSED) return governmentSaleClosed();");
    expect([p, closed]).toEqual([p, !p.includes("private-list")]);
  }
});
