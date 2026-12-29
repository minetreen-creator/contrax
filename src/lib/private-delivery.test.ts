import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PRIVATE_MARKETS } from "./private-list";
import { LIST_CSV_HEAD, MARKET_SOURCES, listCsv, listEmail, sourcesFor, type ListRow, ALL_ACCESS_EXTRA, BEST_MATCHES, bestMatches } from "./private-delivery";

const row: ListRow = { locality: "Philadelphia, PA", title: "New Construction · Five-story mixed-use", address: "1200 MARKET ST, 19107", value: "2400000", sqft: "12000", status: "Issued", applied: null, issued: "2026-12-01", owner: "MARKET ST PARTNERS LP", contractor: "Acme Builders, Inc", phone: "215-555-0100" };

test("every market on sale has stored sources behind it, and no source feeds two markets", () => {
  for (const m of PRIVATE_MARKETS) expect([m, (MARKET_SOURCES[m] ?? []).length > 0]).toEqual([m, true]);
  const all = Object.values(MARKET_SOURCES).flat();
  expect(new Set(all).size).toBe(all.length);
  const sync = readFileSync("src/lib/private-leads.ts", "utf8");
  for (const s of all) expect([s, sync.includes(`"${s}"`)]).toEqual([s, true]);
  expect(sourcesFor(["Raleigh", "Miami"], false)).toEqual(["raleigh_permits", "cary_permits", "durham_nc_permits", "miami_permits", "miami_dade_permits"]);
  expect(sourcesFor([], true).length).toBe(all.length + ALL_ACCESS_EXTRA.length);
  for (const s of ALL_ACCESS_EXTRA) expect([s, sync.includes(`"${s}"`), all.includes(s)]).toEqual([s, true, false]);
  expect(sourcesFor(["Atlantis"], false)).toEqual([]);
});

test("the spreadsheet file quotes commas and cannot carry a formula", () => {
  const csv = listCsv([row, { ...row, title: "=HYPERLINK(1)", owner: 'A "B" C' }]).split("\r\n");
  expect(csv[0]).toBe(LIST_CSV_HEAD);
  expect(csv[1]).toContain('"Acme Builders, Inc"');
  expect(csv[1]).toContain("$2,400,000".replace(/,/g, ",")); // the value is written as money
  expect(csv[2]).toContain("'=HYPERLINK(1)");
  expect(csv[2]).toContain('"A ""B"" C"');
});

test("the list email names the plan, shows the newest projects and says honestly when there is nothing new", () => {
  const first = listEmail({ first: true, planName: "Single Market", markets: "Philadelphia", rows: [row], shown: 40, builders: [{ locality: "Philadelphia, PA", contractor: "Acme Builders, Inc", jobs: 7, total: "9000000", phone: null }] });
  expect(first.subject).toContain("first Private Projects List");
  expect(first.text).toContain("Your plan: Single Market (Philadelphia).");
  expect(first.text).toContain("Contractor: Acme Builders, Inc, 215-555-0100");
  expect(listEmail({ first: true, planName: "Single Market", markets: "New York City", rows: [{ ...row, contractor: null, phone: null, designer: "Jane Doe, RA" }], shown: 40, builders: [] }).text).toContain("Architect or engineer: Jane Doe, RA");
  expect(listCsv([{ ...row, designer: "Jane Doe, RA" }]).split("\r\n")[1].endsWith(',"Jane Doe, RA"')).toBe(true);
  expect(first.text).toContain("WHO IS BUILDING RIGHT NOW");
  expect(first.text).toContain("Acme Builders, Inc, 7 projects, $9,000,000");
  const none = listEmail({ first: false, planName: "Multi-Market", markets: "Miami, Orlando", rows: [], shown: 40, builders: [] });
  expect(none.text).toContain("Nothing new turned up in your markets");
  expect(`${first.text} ${none.text}`).not.toMatch(/cancel anytime|guarantee|\bfree\b/i);
});

test("the All-Access line on the pricing page names exactly the extra places delivered", () => {
  const line = readFileSync("src/lib/private-list.ts", "utf8");
  expect(line).toContain("Also includes Buffalo, NY, Hartford, CT, DeKalb County, GA (metro Atlanta), state-registered projects across the rest of Texas (San Antonio, El Paso and beyond), planning projects in Boise, ID, approved development plans across Delaware, and planning and review board projects read weekly in Portland, ME, Manchester, NH, Providence, RI, Long Island, NY, Atlanta, GA, Charlotte, NC, and Tampa, Jacksonville and Fort Lauderdale, FL.");
  expect([...ALL_ACCESS_EXTRA].sort()).toEqual(["boise_id_plans", "buffalo_ny_permits", "delaware_dev_plans", "hand_read_plans", "hartford_permits", "tallahassee_fl_permits", "tx_tabs_other"]);
});

// Owner 2026-12-20 ("do all that is still open"): daily alerts for the all-markets plan, the
// insurance partner line with its disclosure, and a page for suppliers.
test("the daily email says so, and the insurance line always carries its disclosure", () => {
  const daily = listEmail({ first: false, daily: true, planName: "All-Access", markets: "every market", rows: [row], shown: 40, builders: [], insuranceUrl: "https://example.com/quote" });
  expect(daily.subject).toBe("Private Projects List: 1 new today");
  expect(daily.text).toContain("since yesterday's email");
  expect(daily.text).toContain("https://example.com/quote");
  expect(daily.text).toContain("Partner link. Contrax may earn a referral fee");
  expect(listEmail({ first: false, planName: "Single Market", markets: "Raleigh", rows: [row], shown: 40, builders: [] }).text).not.toContain("NEXT Insurance");
  const send = readFileSync("src/lib/private-delivery.server.ts", "utf8");
  expect(send).toContain('if (daily && plan.id !== "all") continue;');
  expect(send).toContain("if (daily && rows.length === 0) continue;");
});

test("the supplier page sells the same plans, names no one and is linked from the footer and the sitemap", () => {
  const page = readFileSync("src/routes/for-suppliers.tsx", "utf8");
  expect(page).toContain("PRIVATE_PLANS.map");
  expect(page).toContain('href="/pricing"');
  expect(page).not.toMatch(/guarantee|\bfree trial\b/i);
  expect(readFileSync("src/routes/index.tsx", "utf8")).toContain('{ href: "/for-suppliers", label: "For suppliers and rental yards" }');
  expect(readFileSync("scripts/generate-sitemap.mjs", "utf8")).toContain('["/for-suppliers", "weekly", "0.8"]');
  // Owner 2026-12-23 ("Only do 4"): a buy box on the page, live counts, and a link a visitor can see.
  expect(page).toContain('<PassQuick where="suppliers" />');
  expect(page).toContain("getPrivateLiveCounts()");
  expect(readFileSync("src/components/HomePrivate.tsx", "utf8")).toContain('href="/for-suppliers"');
  expect(readFileSync("src/routes/pricing/index.tsx", "utf8")).toContain('href="/for-suppliers"');
  expect(readFileSync("src/components/HomePrivate.tsx", "utf8")).toContain("<HomeInsurance privateWork />");
});

import { bigJobLines } from "./private-delivery";
import { megaListTie, PRIVATE_STATE_FLOORS } from "./private-list-sample";

describe("megaprojects tied to the list (owner 2026-12-20)", () => {
  const list = [
    { company: "Unnamed", project: "Plant", city: "Gastonia", state: "NC", amount: 898000000, status: "Proposed", checked: "2026-12-20" },
    { company: "Port Authority", project: "Terminal B", city: "Newark", state: "NJ", amount: 230000000, status: "Design funded.", checked: "2026-12-20" },
    { company: "Micron", project: "Fab", city: "Boise", state: "ID", amount: 15e9, status: "Under way", checked: "2026-12-21" },
    { company: "Old Co", project: "Mill", city: "Dover", state: "DE", amount: 2.5e9, status: "Announced", checked: "2026-10-01" },
  ];
  test("the Monday email lists megaprojects in the subscriber's states with the builder and the sign-up link", () => {
    const withGc = [...list, { company: "LS Cable", project: "Cable plant", city: "Chesapeake", state: "VA", amount: 689000000, status: "Site bought", checked: "2026-12-15", generalContractor: { name: "Acme Builders", url: null }, supplierUrl: { label: "Register", url: "https://example.com/subs" } }];
    expect(bigJobLines(list)).toEqual([
      "Gastonia, NC: Unnamed, Plant ($898 million). Proposed. General contractor not announced.",
      "Newark, NJ: Port Authority, Terminal B ($230 million). Design funded. General contractor not announced.",
      "Dover, DE: Old Co, Mill ($2.5 billion). Announced. General contractor not announced.",
    ]);
    expect(bigJobLines(withGc, ["VA"])).toEqual(["Chesapeake, VA: LS Cable, Cable plant ($689 million). Site bought. Built by Acme Builders. Sign up as a sub or supplier: https://example.com/subs"]);
    expect(bigJobLines(withGc, ["GA"])).toEqual([]);
    const mail = listEmail({ first: false, planName: "All-Access", markets: "every market", rows: [], shown: 40, builders: [], bigJobs: bigJobLines(list) });
    expect(mail.text).toContain("BIG JOBS TO WATCH");
    expect(listEmail({ first: false, planName: "Single Market", markets: "Richmond", rows: [], shown: 40, builders: [] }).text).not.toContain("BIG JOBS TO WATCH");
  });
  test("a megaproject page says how many private projects the list holds in its state, and nothing where it holds none", () => {
    expect(megaListTie("NJ", "New Jersey")).toContain(`${PRIVATE_STATE_FLOORS.NJ.toLocaleString("en-US")} more private projects in New Jersey`);
    expect(megaListTie("ID", "Idaho")).toBeNull();
  });
});

test("the Monday email carries the projects whose status changed, and says nothing when none did (owner 2026-12-20)", () => {
  const row = { locality: "Raleigh, NC", title: "Office fit-out", address: "1 Main St", value: "250000", sqft: null, status: "Permit issued", applied: "2026-11-01", issued: "2026-12-18", owner: null, contractor: "Acme Builders", phone: null, designer: null };
  const withMoved = listEmail({ first: false, planName: "Single Market", markets: "Raleigh", rows: [], shown: 40, builders: [], moved: [row] });
  expect(withMoved.text).toContain("WHAT MOVED THIS WEEK");
  expect(withMoved.text).toContain("Office fit-out");
  expect(listEmail({ first: false, planName: "Single Market", markets: "Raleigh", rows: [], shown: 40, builders: [], moved: [] }).text).not.toContain("WHAT MOVED THIS WEEK");
});

test("the list says the subscriber's trade and how many projects name it (owner 2026-12-20)", () => {
  const r1 = { locality: "Raleigh, NC", title: "New roof on warehouse", address: "1 Main St", value: "250000", sqft: null, status: "Issued", applied: "2026-12-01", issued: null, owner: null, contractor: null, phone: null, designer: null };
  const withTrade = listEmail({ first: false, planName: "Single Market", markets: "Raleigh", rows: [r1], shown: 40, builders: [], trade: "Roofing", tradeMatched: 1 });
  expect(withTrade.text).toContain("Your trade is Roofing: the 1 project that name it come first");
  expect(withTrade.text).not.toContain("Reply to this email with your trade");
  expect(listEmail({ first: false, planName: "Single Market", markets: "Raleigh", rows: [r1], shown: 40, builders: [] }).text).toContain("Reply to this email with your trade");
});

// Owner 2026-12-26 ("2,3,4"): a new buyer's first email opens with the five jobs to call about first.
test("the first email opens with the buyer's five best matches; later emails do not", () => {
  const mk = (i: number, extra: Partial<ListRow> = {}): ListRow => ({ ...row, title: `Job ${i}`, contractor: null, phone: null, owner: null, value: "60000", ...extra });
  const rows = [mk(1), mk(2, { contractor: "ACME BUILDERS INC" }), mk(3, { contractor: "BETA CONSTRUCTION LLC", phone: "555-0100" }), mk(4), mk(5, { owner: "GAMMA HOLDINGS LLC" }), mk(6, { contractor: "DELTA CONTRACTORS INC", value: "9000000" }), mk(7)];
  const best = bestMatches(rows);
  expect(best.length).toBe(BEST_MATCHES);
  expect(best.slice(0, 3).map((r) => r.title)).toEqual(["Job 3", "Job 6", "Job 2"]);
  // With a trade, only the rows that name it are candidates (they are first in the list).
  expect(bestMatches(rows, 2).map((r) => r.title)).toEqual(["Job 2", "Job 1"]);
  const first = listEmail({ first: true, planName: "14-Day Pass", markets: "Atlanta", rows, shown: 40, builders: [], trade: "Electrical", tradeMatched: 2, best: bestMatches(rows, 2) });
  expect(first.subject).toBe("Your 2 best electrical jobs to call first, and your full Private Projects List");
  expect(first.text.startsWith("START HERE: YOUR 2 BEST ELECTRICAL JOBS TO CALL ABOUT FIRST")).toBe(true);
  expect(first.text).toContain("The full list follows.");
  const monday = listEmail({ first: false, planName: "Single Market", markets: "Atlanta", rows, shown: 40, builders: [], best });
  expect(monday.text).not.toContain("START HERE");
  expect(listEmail({ first: true, planName: "Single Market", markets: "Atlanta", rows, shown: 40, builders: [] }).subject).toBe("Your first Private Projects List from Contrax");
});

test("one list email a day: a first list earlier today holds back that day's Monday list (2026-12-28 double send)", async () => {
  const { sentToday } = await import("./private-delivery");
  const now = new Date("2026-12-28T21:34:00Z");
  expect(sentToday("2026-12-28 18:23:10+00", now)).toBe(true);
  expect(sentToday("2026-12-27 18:23:10+00", now)).toBe(false);
  expect(sentToday(null, now)).toBe(false);
  const { readFileSync } = await import("node:fs");
  expect(readFileSync("src/lib/private-delivery.server.ts", "utf8")).toContain("if (sentToday(s.last_sent_at, now)) continue;");
});
