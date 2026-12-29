#!/usr/bin/env node
/**
 * generate-sitemap.mjs — build-time sitemap generator for the FAR/DFARS clause
 * library (first demand channel, owner green-lit 2026-08-16).
 *
 * public/sitemap.xml used to be a hand-maintained static file (79 URLs, zero
 * clause URLs) — invisible to crawlers. This script turns it into a generated
 * artifact that preserves the existing static entries VERBATIM and appends one
 * <url> per REAL clause_number from the `far_clauses` table, plus the new
 * /clauses index page. No clause number is ever fabricated: the source of
 * truth is the database.
 *
 * FAIL-OPEN contract (never breaks a deploy):
 *   - If DATABASE_URL is missing or the query fails, the existing sitemap.xml
 *     is left untouched (the last-known good file, committed to the repo)
 *     and the script exits 0 with a warning. If no sitemap exists at all, a
 *     minimal fallback (homepage + /clauses + /pricing + /learn) is written.
 *
 * Wired into build-vercel.sh BEFORE `bun run build`, so Vite copies the fresh
 * public/sitemap.xml into dist/client → .vercel/output/static. robots.txt
 * already points crawlers at https://www.contrax.company/sitemap.xml.
 *
 * Usage:
 *   bun scripts/generate-sitemap.mjs        (DATABASE_URL optional; fails open)
 */
import { neon } from "@neondatabase/serverless";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
// Same trade matching + geography as Radar and the /contracts-in/{state}/{trade}
// pages (bun runs this script, so it can import the TS modules directly).
import { expandTrade, tradeKeywordPred } from "../src/lib/trade-registry.ts";
import { resolveBidState } from "../src/lib/location-state.ts";
import { SEO_TRADES } from "../src/lib/seo-trades.ts";
import { US_STATES } from "../src/lib/states.ts";

// Kept equal to src/lib/ending-pages.ts by src/lib/ending-pages.test.ts (that file imports with
// the ~ alias, which this script cannot resolve).
const ENDING_TRADES = ["janitorial", "hvac", "construction", "landscaping", "security-guard", "it-services"];
const ENDING_MIN_CONTRACTS = 3;
const ENDING_STATE_CODES = new Set(US_STATES);
import { LOW_CONTENT_SQL } from "../src/lib/low-content.ts";
import { AWARD_EXCLUSION_SQL } from "../src/lib/source-class.ts";

const root = process.cwd();
const SITEMAP_PATH = join(root, "public", "sitemap.xml");
const PROD_URL = "https://www.contrax.company";
const TODAY = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

const escapeXml = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/**
 * SEO landing pages (scope: /home/team/shared/seo-landing-pages-scope.md).
 * The set-aside hubs + index + /contracts-by-industry are always-valid pages
 * (they render honestly even with zero open bids), so they are emitted
 * statically. The per-state region pages are emitted from a live DB count
 * below (only states that actually have open bids), mirroring how clause URLs
 * are generated — never a fabricated/hardcoded combos list.
 */
const SEO_LANDING_PATHS = [
  "/set-aside-contracts",
  "/8a-contracts",
  "/sdvosb-contracts",
  "/wosb-contracts",
  "/hubzone-contracts",
  "/small-business-contracts",
  "/contracts-by-industry",
];
/**
 * Product pages people actually buy from or search from. Emitted fresh on every
 * run (and dropped from the preserved static set) so they can never go missing
 * from the sitemap again.
 */
const PRODUCT_PATHS = [
  ["/radar", "daily", "0.9"],
  ["/app", "weekly", "0.8"],
  // Owner 2026-12-20: the $49 Bid Fit Review is no longer sold; its page sends visitors to /private-projects.
  ["/trades", "weekly", "0.7"],
  ["/subcontracts", "daily", "0.7"],
  ["/forecasts", "weekly", "0.6"],
  ["/map", "daily", "0.6"],
  ["/gap-map", "weekly", "0.6"],
  // SEO audit 2026-11-14: indexable landing pages that were in no sitemap.
  ["/recompetes", "daily", "0.7"],
  ["/leads", "weekly", "0.6"],
  ["/healthcare-contracting", "weekly", "0.6"],
  ["/contracts-hvac-mechanical", "weekly", "0.6"],
  ["/success-stories", "monthly", "0.5"],
  ["/associations", "monthly", "0.5"],
  ["/prime-finder", "weekly", "0.6"],
  // Find your company (owner 2026-11-12): name search for the company pages.
  ["/company", "weekly", "0.7"],
  // Agency plan for bid consultants and proposal writers (owner 2026-11-12).
  ["/consultants", "weekly", "0.7"],
  // Professional plan for companies with a government sales or proposal person (owner 2026-11-14).
  ["/teams", "weekly", "0.7"],
  ["/sample-report", "weekly", "0.7"],
  ["/projects/virginia", "weekly", "0.8"],
  ["/projects/maryland", "weekly", "0.8"],
  ["/projects/washington-dc", "weekly", "0.8"],
  ["/projects/new-jersey", "weekly", "0.8"],
  ["/projects/new-york-city", "weekly", "0.8"],
  ["/projects/philadelphia", "weekly", "0.8"],
  ["/projects/raleigh", "weekly", "0.8"],
  ["/projects/miami", "weekly", "0.8"],
  ["/projects/orlando", "weekly", "0.8"],
  ["/projects/boston", "weekly", "0.8"],
  ["/projects/charlotte", "weekly", "0.8"],
  ["/projects/birmingham", "weekly", "0.8"],
  ["/projects/seattle", "weekly", "0.8"],
  ["/projects/san-francisco", "weekly", "0.8"],
  ["/projects/los-angeles", "weekly", "0.8"],
  ["/projects/san-diego", "weekly", "0.8"],
  ["/projects/sacramento", "weekly", "0.8"],
  ["/projects/portland-or", "weekly", "0.8"],
  ["/projects/nashville", "weekly", "0.8"],
  ["/projects/louisville", "weekly", "0.8"],
  ["/projects/columbus-oh", "weekly", "0.8"],
  ["/projects/cleveland", "weekly", "0.8"],
  ["/projects/knoxville", "weekly", "0.8"],
  ["/projects/cincinnati", "weekly", "0.8"],
  ["/projects/austin", "weekly", "0.8"],
  ["/projects/dallas", "weekly", "0.8"],
  ["/projects/houston", "weekly", "0.8"],
  ["/projects/chicago", "weekly", "0.8"],
  ["/projects/detroit", "weekly", "0.8"],
  ["/projects/atlanta", "weekly", "0.8"],
  ["/projects/denver", "weekly", "0.8"],
  ["/projects/chattanooga", "weekly", "0.8"],
  ["/projects/phoenix", "weekly", "0.8"],
  ["/projects/minneapolis", "weekly", "0.8"],
  ["/projects/kansas-city", "weekly", "0.8"],
  ["/projects/tucson", "weekly", "0.8"],
  ["/projects/las-vegas", "weekly", "0.8"],
  ["/projects/san-jose", "weekly", "0.8"],
  ["/projects/south-carolina", "weekly", "0.8"],
  ["/projects/louisiana", "weekly", "0.8"],
  ["/projects/little-rock", "weekly", "0.8"],
  ["/projects/pittsburgh", "weekly", "0.8"],
  ["/projects/sioux-falls", "weekly", "0.8"],
  ["/projects/fargo", "weekly", "0.8"],
  ["/projects/madison", "weekly", "0.8"],
  ["/compare/constructconnect", "monthly", "0.6"],
  ["/compare/dodge-construction-network", "monthly", "0.6"],
  ["/compare/planhub", "monthly", "0.6"],
  ["/contracts-ending", "weekly", "0.6"],
  ["/mcp", "monthly", "0.6"],
  ["/for-suppliers", "weekly", "0.8"],
  ["/for-brokers", "weekly", "0.8"],
  // Trade pages and how-to guides (2026-12-25). Keep in step with trade-pages.ts and guides.ts; a test checks both.
  ["/for", "weekly", "0.7"],
  ["/for/electrical-contractors", "weekly", "0.7"],
  ["/for/plumbing-contractors", "weekly", "0.7"],
  ["/for/hvac-contractors", "weekly", "0.7"],
  ["/for/roofing-contractors", "weekly", "0.7"],
  ["/for/concrete-contractors", "weekly", "0.7"],
  ["/for/drywall-and-framing-contractors", "weekly", "0.7"],
  ["/for/painting-contractors", "weekly", "0.7"],
  ["/for/flooring-contractors", "weekly", "0.7"],
  ["/for/paving-and-site-work-contractors", "weekly", "0.7"],
  ["/for/fire-protection-contractors", "weekly", "0.7"],
  ["/for/glass-and-glazing-contractors", "weekly", "0.7"],
  ["/for/post-construction-cleaning", "weekly", "0.7"],
  // The monthly permit report and the Spanish pages (2026-12-25). A test checks every market has its Spanish line.
  ["/reports/commercial-permits", "weekly", "0.8"],
  ["/es", "weekly", "0.7"],
  ["/es/precios", "monthly", "0.6"],
  ["/es/proyectos/virginia", "weekly", "0.7"],
  ["/es/proyectos/maryland", "weekly", "0.7"],
  ["/es/proyectos/washington-dc", "weekly", "0.7"],
  ["/es/proyectos/new-jersey", "weekly", "0.7"],
  ["/es/proyectos/new-york-city", "weekly", "0.7"],
  ["/es/proyectos/philadelphia", "weekly", "0.7"],
  ["/es/proyectos/raleigh", "weekly", "0.7"],
  ["/es/proyectos/miami", "weekly", "0.7"],
  ["/es/proyectos/orlando", "weekly", "0.7"],
  ["/es/proyectos/boston", "weekly", "0.7"],
  ["/es/proyectos/charlotte", "weekly", "0.7"],
  ["/es/proyectos/birmingham", "weekly", "0.7"],
  ["/es/proyectos/seattle", "weekly", "0.7"],
  ["/es/proyectos/san-francisco", "weekly", "0.7"],
  ["/es/proyectos/los-angeles", "weekly", "0.7"],
  ["/es/proyectos/san-diego", "weekly", "0.7"],
  ["/es/proyectos/sacramento", "weekly", "0.7"],
  ["/es/proyectos/portland-or", "weekly", "0.7"],
  ["/es/proyectos/nashville", "weekly", "0.7"],
  ["/es/proyectos/louisville", "weekly", "0.7"],
  ["/es/proyectos/columbus-oh", "weekly", "0.7"],
  ["/es/proyectos/cleveland", "weekly", "0.7"],
  ["/es/proyectos/knoxville", "weekly", "0.7"],
  ["/es/proyectos/cincinnati", "weekly", "0.7"],
  ["/es/proyectos/austin", "weekly", "0.7"],
  ["/es/proyectos/dallas", "weekly", "0.7"],
  ["/es/proyectos/houston", "weekly", "0.7"],
  ["/es/proyectos/chicago", "weekly", "0.7"],
  ["/es/proyectos/detroit", "weekly", "0.7"],
  ["/es/proyectos/atlanta", "weekly", "0.7"],
  ["/es/proyectos/denver", "weekly", "0.7"],
  ["/es/proyectos/chattanooga", "weekly", "0.7"],
  ["/es/proyectos/phoenix", "weekly", "0.7"],
  ["/es/proyectos/minneapolis", "weekly", "0.7"],
  ["/es/proyectos/kansas-city", "weekly", "0.7"],
  ["/es/proyectos/tucson", "weekly", "0.7"],
  ["/es/proyectos/las-vegas", "weekly", "0.7"],
  ["/es/proyectos/san-jose", "weekly", "0.7"],
  ["/es/proyectos/south-carolina", "weekly", "0.7"],
  ["/es/proyectos/louisiana", "weekly", "0.7"],
  ["/es/proyectos/little-rock", "weekly", "0.7"],
  ["/es/proyectos/pittsburgh", "weekly", "0.7"],
  ["/es/proyectos/sioux-falls", "weekly", "0.7"],
  ["/es/proyectos/fargo", "weekly", "0.7"],
  ["/es/proyectos/madison", "weekly", "0.7"],
  ["/guides", "monthly", "0.6"],
  ["/guides/find-private-commercial-construction-projects", "monthly", "0.6"],
  ["/guides/read-a-building-permit-for-leads", "monthly", "0.6"],
  ["/guides/get-on-a-general-contractors-bid-list", "monthly", "0.6"],
  ["/resellers", "monthly", "0.6"],
  // Agency plan for material suppliers and equipment rental (owner 2026-11-12).
  ["/suppliers", "weekly", "0.7"],
  ["/contractors", "weekly", "0.7"],
  ["/roadmap", "monthly", "0.5"],
  ["/pathway", "monthly", "0.7"],
  ["/co-op-contracts", "daily", "0.6"],
  ["/sub-finder", "weekly", "0.6"],
  ["/find-subcontractors", "weekly", "0.6"],
  ["/sub-finder/join", "weekly", "0.6"],
  ["/subs-wanted", "daily", "0.6"],
  ["/tampa-contractors", "daily", "0.6"],
  ["/markets", "weekly", "0.6"],
  ["/markets/hampton-roads", "daily", "0.6"],
  ["/markets/san-diego", "daily", "0.6"],
  ["/markets/san-antonio", "daily", "0.6"],
  ["/example-brief", "monthly", "0.6"],
  // Bid checklists (owner 2026-11-08); slugs match src/lib/bid-checklists.ts (a test checks).
  ["/competitor-xray", "monthly", "0.6"],
  ["/checklists", "monthly", "0.6"],
  ["/federal-construction-by-state", "monthly", "0.7"],
  // Public Bid Paperwork Pack, $19 one time (owner 2026-11-27, src/lib/bid-pack.ts).
  ["/bid-pack", "monthly", "0.7"],
  ["/checklists/municipal-landscaping-ifb", "monthly", "0.6"],
  ["/checklists/commercial-janitorial-bid-prep", "monthly", "0.6"],
  ["/checklists/public-works-construction-bid", "monthly", "0.6"],
  ["/checklists/security-guard-services-bid", "monthly", "0.6"],
  ["/checklists/snow-and-ice-removal-bid", "monthly", "0.6"],
  ["/checklists/hvac-maintenance-services-bid", "monthly", "0.6"],
];
/** Full state name -> region URL slug ("New Jersey" -> "new-jersey"). */
const STATE_SLUGS = {
  AL: "alabama", AK: "alaska", AZ: "arizona", AR: "arkansas", CA: "california",
  CO: "colorado", CT: "connecticut", DE: "delaware", FL: "florida", GA: "georgia",
  HI: "hawaii", ID: "idaho", IL: "illinois", IN: "indiana", IA: "iowa", KS: "kansas",
  KY: "kentucky", LA: "louisiana", ME: "maine", MD: "maryland", MA: "massachusetts",
  MI: "michigan", MN: "minnesota", MS: "mississippi", MO: "missouri", MT: "montana",
  NE: "nebraska", NV: "nevada", NH: "new-hampshire", NJ: "new-jersey", NM: "new-mexico",
  NY: "new-york", NC: "north-carolina", ND: "north-dakota", OH: "ohio", OK: "oklahoma",
  OR: "oregon", PA: "pennsylvania", RI: "rhode-island", SC: "south-carolina",
  SD: "south-dakota", TN: "tennessee", TX: "texas", UT: "utah", VT: "vermont",
  VA: "virginia", WA: "washington", WV: "west-virginia", WI: "wisconsin",
  WY: "wyoming", DC: "district-of-columbia",
};
// Who won federal construction work, one page per state (owner 2026-11-20).
for (const slug of Object.values(STATE_SLUGS)) PRODUCT_PATHS.push([`/federal-construction-winners/${slug}`, "monthly", "0.6"]);
/** Resolve a bid's location string to a 2-letter US state code, or null. */
function deriveStateCode(location) {
  const loc = String(location ?? "").trim();
  if (!loc) return null;
  const tokens = loc.split(/[\s,()/]+/).filter(Boolean);
  for (let i = tokens.length - 1; i >= 0; i--) {
    const t = tokens[i].toUpperCase();
    if (/^[A-Z]{2}$/.test(t) && STATE_SLUGS[t]) return t;
  }
  const lower = loc.toLowerCase();
  for (const [code, slug] of Object.entries(STATE_SLUGS)) {
    const name = slug.replace(/-/g, " ");
    const re = new RegExp(`\\b${name.replace(" ", "\\s+")}\\b`);
    if (re.test(lower)) return code;
  }
  return null;
}

/** Pull the existing <url>...</url> blocks, dropping any clause URLs (they are
 * regenerated fresh from the DB below — keeps re-runs idempotent). */
function readStaticUrlBlocks() {
  if (!existsSync(SITEMAP_PATH)) return [];
  const xml = readFileSync(SITEMAP_PATH, "utf8");
  const blocks = [];
  const re = /<url>([\s\S]*?)<\/url>/g;
  let m;
  while ((m = re.exec(xml)) !== null) {
    const block = m[0];
    const loc = block.match(/<loc>([^<]+)<\/loc>/)?.[1] ?? "";
    // Both the per-clause URLs and the /clauses index URL are generated —
    // drop them from the preserved set so re-runs stay idempotent. Likewise
    // the SEO landing pages (set-aside hubs, /contracts-by-industry and every
    // /contracts-in/* region page) are regenerated fresh below, so drop them
    // too — otherwise a re-run would duplicate each one.
    // Owner 2026-11-09 (Search Console): the set-aside x NAICS pages (/opportunities/8a/335314,
    // a set-aside crossed with a manufacturing code) were "Crawled - currently not indexed" and
    // brought 4 visitors in 60 days, so they stay live but leave the sitemap.
    if (
      loc.includes("/opportunities/") ||
      loc.includes("/clauses/") ||
      loc === `${PROD_URL}/clauses` ||
      loc.includes("/contracts-in/") ||
      loc.includes("/find-subcontractors/") ||
      SEO_LANDING_PATHS.some((p) => loc === `${PROD_URL}${p}`) ||
      PRODUCT_PATHS.some(([p]) => loc === `${PROD_URL}${p}`)
    ) continue;
    blocks.push(block);
  }
  return blocks;
}

/** Minimal fallback when there is no previous sitemap AND the DB is down. */
/** The first path parts of the retired government pages, read from the list the site itself redirects by. Empty if it cannot be read, so the sitemap is still written. */
function retiredSegments() {
  try {
    const src = readFileSync(join(root, "src", "lib", "gov-retired.ts"), "utf8");
    const body = src.slice(src.indexOf("RETIRED_GOV_SEGMENTS"), src.indexOf("]);", src.indexOf("RETIRED_GOV_SEGMENTS")));
    return new Set([...body.matchAll(/"([a-z0-9-]+)"/g)].map((m) => m[1]));
  } catch {
    return new Set();
  }
}

function writeFallback(reason) {
  const blocks = [
    `<url>\n    <loc>${PROD_URL}/</loc>\n    <lastmod>${TODAY}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>1.0</priority>\n  </url>`,
    `<url>\n    <loc>${PROD_URL}/clauses</loc>\n    <lastmod>${TODAY}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.7</priority>\n  </url>`,
    `<url>\n    <loc>${PROD_URL}/pricing</loc>\n    <lastmod>${TODAY}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.9</priority>\n  </url>`,
    `<url>\n    <loc>${PROD_URL}/learn</loc>\n    <lastmod>${TODAY}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.9</priority>\n  </url>`,
  ];
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...blocks.map((b) => `  ${b}`),
    "</urlset>",
    "",
  ].join("\n");
  writeFileSync(SITEMAP_PATH, xml);
  console.warn(
    `[generate-sitemap] ${reason} — wrote minimal fallback (${blocks.length} URLs) to ${SITEMAP_PATH}`,
  );
}

async function main() {
  const staticBlocks = readStaticUrlBlocks();

  if (!process.env.DATABASE_URL) {
    if (staticBlocks.length > 0) {
      console.warn(
        `[generate-sitemap] DATABASE_URL not set — keeping existing sitemap.xml (${staticBlocks.length} static URLs, clause URLs untouched)`,
      );
      return; // fail open: leave the committed last-known file in place
    }
    writeFallback("DATABASE_URL not set and no existing sitemap");
    return;
  }

  let clauseNumbers;
  let partNumbers = [];
  let regionSlugs = [];
  try {
    const db = neon(process.env.DATABASE_URL);
    const rows = await db`SELECT clause_number FROM far_clauses ORDER BY clause_number`;
    clauseNumbers = rows.map((r) => r.clause_number).filter(Boolean);
    // Part landing pages (/clauses/52, /clauses/252, …) — DB-driven distinct
    // part list, never hardcoded. Shares the same try/catch so a DB failure
    // keeps the fail-open contract (last-known sitemap preserved).
    // GROUP BY (not DISTINCT): Postgres rejects ORDER BY part::int under DISTINCT
    // (ORDER BY expressions must appear in the select list). GROUP BY permits
    // ordering by an expression of the grouped column.
    const partRows = await db`SELECT part FROM far_clauses WHERE part IS NOT NULL GROUP BY part ORDER BY part::int`;
    partNumbers = partRows.map((r) => String(r.part)).filter(Boolean);
  } catch (err) {
    console.warn(
      `[generate-sitemap] far_clauses query failed (${err?.message ?? err}) — keeping existing sitemap.xml`,
    );
    if (staticBlocks.length === 0) writeFallback("far_clauses query failed and no existing sitemap");
    return; // fail open: keep last-known sitemap, never break the deploy
  }
  // Region landing pages (/contracts-in/{state}) — live per-state count over
  // open bids, mirroring the clause generation so only real combos appear.
  // Isolated try/catch: a region failure must NOT drop the clause URLs, so we
  // fall back to emitting the static set-aside-hub set only (regionSlugs = []).
  try {
    const db = neon(process.env.DATABASE_URL);
    const regionRows = await db`SELECT location FROM bids WHERE (due_date IS NULL OR due_date::date >= NOW()::date)`;
    const seen = new Set();
    for (const r of regionRows) {
      const code = deriveStateCode(r.location);
      if (code && !seen.has(code)) seen.add(code);
    }
    regionSlugs = Array.from(seen).sort();
  } catch (err) {
    console.warn(
      `[generate-sitemap] region query failed (${err?.message ?? err}) — emitting set-aside hubs only`,
    );
  }

  // State + trade pages (/contracts-in/{state}/{trade}) — only combos with at
  // least one real open, matching bid right now (empty pages are noindex, so
  // listing them would waste crawl budget). Isolated try/catch: a failure here
  // keeps every other URL.
  const tradeCombos = [];
  try {
    const sqlFactory = () => neon(process.env.DATABASE_URL);
    for (const trade of SEO_TRADES) {
      const db = sqlFactory();
      const rows = await db`
        SELECT location, agency FROM bids
        WHERE due_date > NOW()
          AND ${db.unsafe(LOW_CONTENT_SQL)}
          AND ${db.unsafe(AWARD_EXCLUSION_SQL)}
          ${tradeKeywordPred(sqlFactory, expandTrade(trade.radarTerm))}
        LIMIT 5000
      `;
      const states = new Set();
      for (const r of rows) {
        const code = resolveBidState(r.location, r.agency);
        if (code && STATE_SLUGS[code]) states.add(code);
      }
      for (const code of Array.from(states).sort()) tradeCombos.push([code, trade.slug]);
    }
  } catch (err) {
    console.warn(`[generate-sitemap] state+trade query failed (${err?.message ?? err}) — skipping those URLs`);
    tradeCombos.length = 0;
  }
  const tradeBlocks = tradeCombos.map(
    ([code, slug]) =>
      `  <url>\n    <loc>${PROD_URL}/contracts-in/${STATE_SLUGS[code]}/${slug}</loc>\n    <lastmod>${TODAY}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.7</priority>\n  </url>`,
  );
  // Prime search pages (/find-subcontractors/{state}/{trade}, owner 2026-11-09): only pairs with
  // federal spending in the latest synced year, the same test the page uses to allow indexing.
  const subCombos = [];
  try {
    const db = neon(process.env.DATABASE_URL);
    const slugs = new Set(SEO_TRADES.map((t) => t.slug));
    const rows = await db`
      SELECT s.trade_slug, s.state FROM federal_trade_spending s
      WHERE s.total_amount > 0
        AND s.fiscal_year = (SELECT MAX(fiscal_year) FROM federal_trade_spending x WHERE x.trade_slug = s.trade_slug)
      ORDER BY s.trade_slug, s.state
    `;
    for (const r of rows) if (slugs.has(r.trade_slug) && STATE_SLUGS[r.state]) subCombos.push([r.state, r.trade_slug]);
  } catch (err) {
    console.warn(`[generate-sitemap] find-subcontractors query failed (${err?.message ?? err}) — skipping those URLs`);
  }
  const subBlocks = subCombos.map(
    ([code, slug]) =>
      `  <url>\n    <loc>${PROD_URL}/find-subcontractors/${STATE_SLUGS[code]}/${slug}</loc>\n    <lastmod>${TODAY}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.6</priority>\n  </url>`,
  );
  // Contracts-ending pages (/contracts-ending/{state}/{trade}, owner 2026-11-14): only markets
  // the page itself allows into search (src/lib/ending-pages.ts endingIndexable): at least
  // ENDING_MIN_CONTRACTS ending in 12 months and one of them inside 6 months.
  const endingCombos = [];
  try {
    const db = neon(process.env.DATABASE_URL);
    const rows = await db`
      SELECT trade_slug, pop_state AS state FROM recompete_contracts
      WHERE end_date >= CURRENT_DATE AND end_date <= CURRENT_DATE + INTERVAL '12 months'
      GROUP BY 1, 2
      HAVING COUNT(*) >= ${ENDING_MIN_CONTRACTS} AND COUNT(*) FILTER (WHERE end_date <= CURRENT_DATE + 180) > 0
      ORDER BY 1, 2
    `;
    for (const r of rows) if (ENDING_TRADES.includes(r.trade_slug) && STATE_SLUGS[r.state] && ENDING_STATE_CODES.has(r.state)) endingCombos.push([r.state, r.trade_slug]);
  } catch (err) {
    console.warn(`[generate-sitemap] contracts-ending query failed (${err?.message ?? err}) — skipping those URLs`);
  }
  const endingBlocks = endingCombos.map(
    ([code, slug]) =>
      `  <url>\n    <loc>${PROD_URL}/contracts-ending/${STATE_SLUGS[code]}/${slug}</loc>\n    <lastmod>${TODAY}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.7</priority>\n  </url>`,
  );
  const productBlocks = PRODUCT_PATHS.map(
    ([p, freq, prio]) =>
      `  <url>\n    <loc>${PROD_URL}${p}</loc>\n    <lastmod>${TODAY}</lastmod>\n    <changefreq>${freq}</changefreq>\n    <priority>${prio}</priority>\n  </url>`,
  );

  const partBlocks = partNumbers.map(
    (p) =>
      `  <url>\n    <loc>${PROD_URL}/clauses/${escapeXml(p)}</loc>\n    <lastmod>${TODAY}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.6</priority>\n  </url>`,
  );
  const clauseBlocks = clauseNumbers.map(
    (n) =>
      `  <url>\n    <loc>${PROD_URL}/clauses/${escapeXml(n)}</loc>\n    <lastmod>${TODAY}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.5</priority>\n  </url>`,
  );
  const indexBlock = `  <url>\n    <loc>${PROD_URL}/clauses</loc>\n    <lastmod>${TODAY}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.7</priority>\n  </url>`;

  // SEO landing pages: set-aside hubs + index + /contracts-by-industry, plus
  // the live region pages. All are always-valid pages; the region set is
  // DB-driven above so only states with real open bids appear.
  const landBlocks = SEO_LANDING_PATHS.map(
    (p) =>
      `  <url>\n    <loc>${PROD_URL}${escapeXml(p)}</loc>\n    <lastmod>${TODAY}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.7</priority>\n  </url>`,
  );
  const regionBlocks = regionSlugs
    .filter((code) => STATE_SLUGS[code])
    .map(
      (code) =>
        `  <url>\n    <loc>${PROD_URL}/contracts-in/${STATE_SLUGS[code]}</loc>\n    <lastmod>${TODAY}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.6</priority>\n  </url>`,
    );

  // Owner 2026-12-23 (the buying-path review, "do everything but 2"): 42 of the 90 fixed entries, and
  // every region, trade and ending page, were government pages that now send a visitor to the private
  // list. A sitemap that lists redirects tells a search engine to keep the old pages. Any address
  // whose first part is retired (src/lib/gov-retired.ts) is left out here; the entries above stay
  // as they are so nothing else that reads them changes.
  const retired = retiredSegments();
  const live = (block) => {
    const loc = /<loc>([^<]+)<\/loc>/.exec(block)?.[1] ?? "";
    const first = loc.replace(PROD_URL, "").split("/")[1] ?? "";
    return !retired.has(first.toLowerCase());
  };
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...staticBlocks.filter(live).map((b) => `  ${b}`),
    ...productBlocks.filter(live),
    ...[indexBlock].filter(live),
    ...landBlocks.filter(live),
    ...regionBlocks.filter(live),
    ...tradeBlocks.filter(live),
    ...subBlocks.filter(live),
    ...endingBlocks.filter(live),
    // Owner 2026-11-09 (Search Console): 4,730 FAR clause pages, word for word the government's own
    // text, were most of the "Crawled - currently not indexed" list and brought 4 visitors in 60
    // days. They stay live (and indexable) but leave the sitemap so Google spends its crawl on bid,
    // state and city pages (sitemap-bids.xml, sitemap-local.xml). The /clauses index stays listed.
    "</urlset>",
    "",
  ].join("\n");
  writeFileSync(SITEMAP_PATH, xml);
  console.log(
    `[generate-sitemap] wrote ${SITEMAP_PATH}: ${staticBlocks.length} static + ${productBlocks.length} product + 1 clauses index + ${landBlocks.length} landing + ${regionBlocks.length} region + ${tradeBlocks.length} state+trade = ${staticBlocks.length + productBlocks.length + 1 + landBlocks.length + regionBlocks.length + tradeBlocks.length} total (${partBlocks.length} part + ${clauseBlocks.length} clause pages left out on purpose)`,
  );
}

main().catch((err) => {
  // Absolute last-resort guard — still fail open.
  console.warn(`[generate-sitemap] unexpected error (${err?.message ?? err}) — leaving existing sitemap.xml`);
  if (!existsSync(SITEMAP_PATH)) writeFallback("unexpected error and no existing sitemap");
});
