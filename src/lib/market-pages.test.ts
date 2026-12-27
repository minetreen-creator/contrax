import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { MARKET_LOCKED, MARKET_PAGES, marketCard, marketCta, marketFromSlug, marketPath, marketTitle } from "./market-pages";
import { PRIVATE_MARKETS } from "./private-list";

// Owner 2026-12-20 (pasted plan): one public page per market, with no freebies.
test("every market sold has a page, a slug and sources", () => {
  expect(MARKET_PAGES.map((p) => p.market)).toEqual([...PRIVATE_MARKETS]);
  expect(marketPath("Washington, DC")).toBe("/projects/washington-dc");
  expect(marketPath("New York City")).toBe("/projects/new-york-city");
  expect(marketFromSlug("boston")?.sources).toContain("boston_ma_permits");
  expect(marketFromSlug("atlantis")).toBeNull();
  for (const p of MARKET_PAGES) expect(p.sources.length).toBeGreaterThan(0);
  expect(marketTitle("Miami")).toBe("Construction Projects in Miami: Commercial Permits & Private Jobs | Contrax");
  expect(marketCta("Miami", 515)).toBe("Get all 515 Miami projects every Monday: $49 a month, month to month");
});

test("a card never carries the stored title of a free-text source, an address or a name", () => {
  const boston = { source: "boston_ma_permits", locality: "Boston, MA", title: "Long Form/Alteration Permit · Interior Renovation · Fit out for ACME DENTAL LLC at 100 Summer St", value: "1250000", sqft: "12000", status: "Open", applied: null, issued: "2026-12-01" };
  const card = marketCard(boston)!;
  expect(card).toEqual({ what: "Commercial project, about $1.3 million, 12,000 sq ft", where: "Boston, MA", when: "Permit issued December 1, 2026" });
  expect(JSON.stringify(card)).not.toMatch(/ACME|Summer|Fit out/);
  const nyc = { source: "nyc_dob_filings", locality: "New York City, NY", title: "Alteration · Renovation · secret", value: "2380000", sqft: "8400", status: "Approved", applied: "2026-11-20", issued: null };
  expect(marketCard(nyc)!.what).toBe("Alteration, Renovation, about $2.4 million, 8,400 sq ft");
  expect(marketCard({ ...boston, value: null, sqft: null })).toBeNull();
  expect(marketCard({ ...boston, issued: null })).toBeNull();
});

test("the page shows the locked label and never selects a name, an address or a phone", () => {
  const page = readFileSync("src/routes/projects.$market.tsx", "utf8");
  expect(page).toContain("{MARKET_LOCKED}");
  expect(MARKET_LOCKED).toBe("Subscriber access");
  const data = readFileSync("src/lib/market-pages-data.ts", "utf8");
  const select = data.slice(data.indexOf("SELECT source, locality"), data.indexOf("LIMIT 40"));
  expect(marketCard({ source: "charlotte_nc_plans", kind: "plan", locality: "Charlotte, NC", title: "Land development construction plan · ACME Tower", value: null, sqft: null, status: "In Progress", applied: "2026-12-10", issued: null })).toEqual({ what: "Commercial development plan in city review", where: "Charlotte, NC", when: "Filed December 10, 2026" });
  for (const col of ["address", "owner", "contractor", "designer", "contractor_phone"]) expect(select).not.toContain(col);
  const map = readFileSync("scripts/generate-sitemap.mjs", "utf8");
  for (const p of MARKET_PAGES) expect(map).toContain(`"/projects/${p.slug}"`);
});

test("pool, accessory and fence permits are not used as sample cards", () => {
  const orl = { source: "orlando_permits", locality: "Orlando, FL", title: "Pool · x", value: "450000", sqft: "1574", status: "Issued", applied: "2026-12-17", issued: null };
  expect(marketCard(orl)).toBeNull();
  expect(marketCard({ ...orl, title: "Accessory · x" })).toBeNull();
  expect(marketCard({ ...orl, title: "Alteration · x" })!.what).toContain("Alteration");
});

test("a market whose filings name no companies does not promise names (owner 2026-12-22, Kansas City)", async () => {
  const m = await import("./market-pages");
  const p = await import("./project-pages");
  expect(m.marketHasNames("Kansas City")).toBe(false);
  expect(m.marketHasNames("Minneapolis")).toBe(true);
  const d = m.marketDescription("Kansas City", 302);
  expect(d).not.toContain("names and phone numbers");
  expect(d).toContain("do not publish contractor or owner names");
  expect(m.marketDescription("Denver", 310)).toContain("names and phone numbers");
  expect(p.projectLocked("Kansas City")).toEqual(["Street address", "Project name", "Work description", "Filing status"]);
  expect(p.projectLocked("Denver")).toContain("General contractor or builder");
  expect(p.projectDescription("Office", "Kansas City, MO", "Filed", "Kansas City")).not.toContain("companies");
});

test("Kansas City cards come from the type of work, never the project name (owner 2026-12-22)", async () => {
  const m = await import("./market-pages");
  const row = { source: "kansas_city_mo_permits", kind: "permit", locality: "Kansas City, MO", title: "Building (Commercial) · New · Quiktrip Store 0168", value: null, sqft: null, status: "Issued", applied: "2026-10-01", issued: "2026-12-18" };
  const c = m.marketCard(row as never);
  expect(c?.what).toBe("Commercial building permit, new building");
  expect(JSON.stringify(c)).not.toContain("Quiktrip");
  expect(m.marketCard({ ...row, title: "Building (Commercial) · Grading Only · X" } as never)?.what).toBe("Commercial building permit, grading");
  expect(m.marketCard({ ...row, title: "Something Else" } as never)).toBeNull();
});

test("Tucson says its records name no companies; Henderson cards come from the work class (owner 2026-12-22)", async () => {
  const m = await import("./market-pages");
  expect(m.marketHasNames("Tucson")).toBe(false);
  expect(m.marketHasNames("Henderson, NV")).toBe(true);
  const row = { source: "henderson_nv_permits", kind: "permit", locality: "Henderson, NV", title: "Commercial Remodel · Cabinets To Go | Interior Remodel", value: null, sqft: null, status: "Done", applied: "2026-10-14", issued: null };
  const c = m.marketCard(row as never);
  expect(c?.what).toBe("Commercial building permit, remodel");
  expect(JSON.stringify(c)).not.toContain("Cabinets");
  expect(m.marketCard({ ...row, title: "Commercial Tenant Improvement · X" } as never)?.what).toBe("Commercial building permit, tenant improvement");
});

test("Henderson became the Las Vegas market: one page at /projects/las-vegas, the old address still opens it, and it promises names now that the City of Las Vegas record carries them (owner 2026-12-26)", async () => {
  const m = await import("./market-pages");
  const l = await import("./private-list");
  expect(l.marketLabel("Henderson, NV")).toBe("Las Vegas");
  expect(m.marketPath("Henderson, NV")).toBe("/projects/las-vegas");
  expect(m.marketFromSlug("las-vegas")?.market).toBe("Henderson, NV");
  expect(m.marketFromSlug("henderson-nv")?.market).toBe("Henderson, NV");
  expect(m.marketFromSlug("las-vegas")?.sources).toEqual(["las_vegas_nv_permits", "henderson_nv_permits"]);
  expect(m.marketTitle("Henderson, NV")).toContain("Construction Projects in Las Vegas");
  expect(m.marketLockedFields("Henderson, NV")).toBe("Address, owner, contractor, architect and phone");
  expect(m.marketLockedFields("Tucson")).toBe("Street address, project name and filing status");
  expect(m.marketOwnerOnly("Henderson, NV")).toBe(false);
});

test("every city page offers the $19 14-Day Pass with its market picked (owner 2026-12-22)", async () => {
  const m = await import("./market-pages");
  expect(m.marketPassCta("Dallas")).toBe("Or see the full Dallas–Fort Worth list for 14 days: $19 (comes off your first month if you stay)");
  expect(m.marketPassHref("Washington, DC")).toBe("/pricing?market=Washington%2C%20DC&source=market_page_pass#pass");
  const page = readFileSync("src/routes/projects.$market.tsx", "utf8");
  // Owner 2026-12-23: the top of the page now takes the payment itself, city already chosen; the lower button still points at pricing.
  expect(page.split("marketPassHref(market)").length - 1).toBe(1);
  expect(page).toContain('<PassQuick where="city" market={market} monthly dark />');
  const box = readFileSync("src/components/PassQuick.tsx", "utf8");
  expect(box).toContain('{ plan: "one", markets: [market], yearly: false, trade, email }');
  expect(box).toContain('trackEvent("private_projects_city_pick", where)');
  expect(box).toContain('trackEvent("private_projects_checkout_error"');
  expect(readFileSync("src/components/PrivatePlans.tsx", "utf8")).toContain('id="pass"');
  // The pass box lives on the pricing page; the button must point at the page that shows it.
  expect(readFileSync("src/routes/pricing/index.tsx", "utf8")).toContain("<PrivatePlans");
  expect(m.MARKET_PASS_NOTE).not.toMatch(/free|cancel/i);
});

test("the pass box shows a picked market's masked sample cards above the $19 button (owner 2026-12-22)", () => {
  const box = readFileSync("src/components/PrivatePlans.tsx", "utf8");
  expect(box).toContain("getMarketPage({ data: { slug: marketSlug(passMarket) } })");
  expect(box.indexOf("passSample.cards.slice(0, 4).map")).toBeLessThan(box.indexOf("Get my list for $19"));
  expect(box).toContain("{MARKET_LOCKED}");
  // A card is what, where and when only: the card type carries no address or name to show.
  expect(box).not.toMatch(/c\.(address|owner|contractor)/);
});

test("the quoted Facebook comment is labelled as a comment, carries no name and promises no contractor names (owner 2026-12-22)", async () => {
  const m = await import("./market-pages");
  expect(m.CONTRACTOR_COMMENT.text).toBe("That's powerful data.");
  expect(m.CONTRACTOR_COMMENT.by).toMatch(/commenting on/);
  expect(`${m.CONTRACTOR_COMMENT.text} ${m.CONTRACTOR_COMMENT.by}`).not.toMatch(/customer|member|subscriber|review|running each job|Earl/i);
  expect(readFileSync("src/components/PrivatePlans.tsx", "utf8")).toContain("CONTRACTOR_COMMENT.text");
});

test("the homepage shows the contractor's comment once, under the hero (owner 2026-12-22)", () => {
  const home = readFileSync("src/components/HomePrivate.tsx", "utf8");
  expect(home.split("CONTRACTOR_COMMENT.text").length - 1).toBe(1);
  expect(home.indexOf("CONTRACTOR_COMMENT.text")).toBeLessThan(home.indexOf("home-private-sample"));
});

test("the city hall line sits in the homepage hero and above the $19 button (owner 2026-12-22)", async () => {
  const m = await import("./market-pages");
  const { readFileSync } = await import("node:fs");
  expect(m.CITY_HALL_LINE).toMatch(/city hall/);
  expect(m.CITY_HALL_LINE).toMatch(/\$19/);
  expect(m.CITY_HALL_LINE).not.toMatch(/free|cancel/i);
  expect(readFileSync("src/components/HomePrivate.tsx", "utf8")).toContain("{CITY_HALL_LINE}");
  expect(readFileSync("src/components/PrivatePlans.tsx", "utf8")).toContain("{CITY_HALL_LINE}");
});

test("San Jose promises only the address and contractor (owner 2026-12-22)", async () => {
  const m = await import("./market-pages");
  const p = await import("./project-pages");
  expect(m.marketLockedFields("San Jose")).toBe("Address and contractor");
  expect(m.marketLockedFields("Chicago")).toBe(m.MARKET_LOCKED_FIELDS);
  expect(p.projectLocked("San Jose").join(" ")).not.toMatch(/owner|architect|phone/i);
});

test("the $19 pass can be bought from the homepage hero and the top of the list page (owner 2026-12-22)", async () => {
  const { readFileSync } = await import("node:fs");
  const c = readFileSync("src/components/PassQuick.tsx", "utf8");
  expect(c).toContain("/api/private-list/checkout");
  expect(c).toContain("pass: true");
  expect(c).toContain("PRIVATE_PASS_TERMS");
  expect(c).not.toMatch(/cancel anytime|\bfree\b/i);
  expect(readFileSync("src/components/HomePrivate.tsx", "utf8")).toContain('<PassQuick where="home_hero" dark />');
  expect(readFileSync("src/routes/private-projects.tsx", "utf8")).toContain('<PassQuick where="list_top" />');
});

test("San Jose's search description promises no phone numbers; Fort Worth rides in the Dallas market (owner 2026-12-23)", async () => {
  const m = await import("./market-pages");
  const d = await import("./private-delivery");
  expect(m.marketDescription("San Jose", 265)).not.toMatch(/phone/i);
  expect(m.marketDescription("San Jose", 265)).toContain("contractor");
  expect(d.MARKET_SOURCES["Dallas"]).toEqual(["dallas_tx_permits", "fort_worth_tx_permits", "collin_county_tx_permits", "arlington_tx_permits", "tx_tabs_dfw"]);
});

test("LA County rides in the Los Angeles market (owner 2026-12-23)", async () => {
  const d = await import("./private-delivery");
  expect(d.MARKET_SOURCES["Los Angeles"]).toEqual(["la_ca_permits", "la_county_ca_permits"]);
  expect(d.ALL_ACCESS_EXTRA).not.toContain("la_county_ca_permits");
});

test("New Orleans became the Louisiana market with Baton Rouge: one page at /projects/louisiana, and the old address still opens it (owner 2026-12-26)", async () => {
  const m = await import("./market-pages");
  const l = await import("./private-list");
  expect(l.marketLabel("New Orleans")).toBe("Louisiana");
  expect(m.marketPath("New Orleans")).toBe("/projects/louisiana");
  expect(m.marketFromSlug("louisiana")?.market).toBe("New Orleans");
  expect(m.marketFromSlug("new-orleans")?.market).toBe("New Orleans");
  expect(m.marketFromSlug("louisiana")?.sources).toEqual(["new_orleans_la_permits", "baton_rouge_la_permits"]);
});
