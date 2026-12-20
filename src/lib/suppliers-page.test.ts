import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

// Owner 2026-11-12 ("lift it for suppliers", "$199 it is"): the Agency plan for concrete plants,
// supply houses and equipment rental.
const read = (f: string) => readFileSync(f, "utf8");

test("the suppliers page sells the existing Agency plan at $199", () => {
  const page = read("src/routes/suppliers.tsx");
  expect(page).toContain('createFileRoute("/suppliers")');
  expect(page).toContain("PLAN_COPY.agency");
  expect(page).toContain('href="/upgrade?plan=agency&source=suppliers"');
  // Owner 2026-11-18: suppliers see it as the Territory plan; it is still the Agency plan at checkout.
  expect(page).toContain("Start the {SUPPLIER_PLAN_NAME}: $199 a month");
  expect(page).toContain("{SUPPLIER_PLAN_BILLED_AS}");
  expect(page).toContain("it is not an extra user seat.");
});

test("search engines and AI assistants can find it; contractor footers stay one offer", () => {
  expect(read("scripts/generate-sitemap.mjs")).toContain('["/suppliers", "weekly", "0.7"]');
  expect(read("public/llms.txt")).not.toContain("https://www.contrax.company/suppliers");
  // Owner 2026-11-18: suppliers now lead the site, so the homepage footer links to the page.
  // Owner 2026-12-20: no government bids from this day forward; the footer no longer links the suppliers page.
  expect(read("src/routes/index.tsx")).not.toContain('{ href: "/suppliers", label: "For suppliers" }');
  expect(read("src/lib/seo-landing.tsx")).not.toContain('href="/suppliers"');
});
