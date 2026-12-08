import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { primesFromDescription, BOARD_ONLY_SOURCES, subWorkDueText, subWorkFromRow, subWorkTradePatterns } from "./subs-board";

const row = {
  id: "77",
  title: "Subcontract: Boiler Room Pump Replacement",
  agency: "Acme Federal Builders",
  description: "Subcontracting work. A company that already holds the contract is looking for a subcontractor, so you send your quote to that company, not to a government agency. Kind of work: Plumbing, Heating, and Air-Conditioning Contractors. Acme Federal Builders needs pump #2 replaced with new valves.",
  location: "Rhode Island",
  category: "HVAC",
  due_date: "2026-12-23T04:59:00.000Z",
  source_url: "https://legacy.sba.gov/opportunity/boiler-room-pump-replacement",
};

test("a board card is free to read: the work, the company, the closing day and the official listing", () => {
  const j = subWorkFromRow(row);
  expect(j.id).toBe(77);
  expect(j.title).toBe("Boiler Room Pump Replacement");
  expect(j.trade).toBe("HVAC");
  expect(j.stateCode).toBe("RI");
  expect(j.place).toBe("Rhode Island");
  expect(j.summary).toBe("Acme Federal Builders needs pump #2 replaced with new valves.");
  expect(j.company).toBe("Acme Federal Builders");
  expect(j.url).toBe("https://legacy.sba.gov/opportunity/boiler-room-pump-replacement");
  expect(subWorkDueText(j.due)).toBe("Dec 22, 2026");
});

test("an uncategorized listing still gets a label, and a long description is cut", () => {
  const j = subWorkFromRow({ id: 1, title: "Subcontract: Linen Services", category: "Other", description: "x ".repeat(400), location: "Nowhere" });
  expect(j.trade).toBe("Subcontract work");
  expect(j.stateCode).toBeNull();
  expect(j.summary.length).toBeLessThanOrEqual(320);
  expect(j.url).toBeNull();
  expect(j.company).toBe("Prime contractor");
});

test("trade filters match the listing's category or title", () => {
  expect(subWorkTradePatterns("hvac", "hvac")).toContain("%plumbing%");
  expect(subWorkTradePatterns("construction", "construction")).toEqual(["%construction%"]);
});

test("board-only listings are left out of the bid lists and shown on the board and the homepage", () => {
  const cls = readFileSync(new URL("./source-class.ts", import.meta.url), "utf8");
  expect(cls).toContain("...BOARD_ONLY_SOURCES,");
  expect(BOARD_ONLY_SOURCES).toContain("sba_subnet");
  expect(readFileSync(new URL("../routes/subs-wanted.tsx", import.meta.url), "utf8")).toContain("SUB_WORK_HEADING");
  expect(readFileSync(new URL("../routes/index.tsx", import.meta.url), "utf8")).toContain("<HomeSubsWanted");
  // Free for everyone (owner 2026-12-08): the bid page gives these listings to a visitor without a plan.
  expect(readFileSync(new URL("../routes/bid.$bidId.tsx", import.meta.url), "utf8")).toContain("const open = paid || BOARD_ONLY_SOURCES.includes(");
});

test("a prime contractor can post from the top of the board and from the homepage", () => {
  const board = readFileSync(new URL("../routes/subs-wanted.tsx", import.meta.url), "utf8");
  const home = readFileSync(new URL("../routes/index.tsx", import.meta.url), "utf8");
  expect(board.indexOf("{SUBS_POST_BUTTON}")).toBeLessThan(board.indexOf("jobs.map("));
  expect(board).toContain('trackEvent("subs_wanted_post_cta", "top")');
  expect(home).toContain('trackEvent("home_subs_wanted", "post")');
});

test("the homepage shows jobs with days left to quote, not ones closing today", () => {
  const home = readFileSync(new URL("../routes/index.tsx", import.meta.url), "utf8");
  expect(home).toContain("subWorkJobs({ limit: 3, minDays: HOME_SUBS_MIN_DAYS })");
  expect(readFileSync(new URL("./subs-board.server.ts", import.meta.url), "utf8")).toContain("make_interval(days =>");
});

test("a prime can email the scope instead of typing it, from the board and from Sub Finder", () => {
  for (const f of ["../routes/subs-wanted.tsx", "../routes/sub-finder.tsx"]) {
    const page = readFileSync(new URL(f, import.meta.url), "utf8");
    expect(page).toContain("href={SUBS_CONCIERGE_HREF}");
    expect(page).toContain("{SUBS_CONCIERGE_REST}");
  }
});

test("the board points subs to Prime Finder for primes that must use small subcontractors", () => {
  const board = readFileSync(new URL("../routes/subs-wanted.tsx", import.meta.url), "utf8");
  expect(board).toContain('href="/prime-finder"');
  expect(board).toContain("{SUBS_PRIME_FINDER_LINE}");
});

test("a state bidder list becomes a card that counts its primes, and the primes read back with contacts", () => {
  const description = "Wisconsin highway letting on January 12, 2027. 2 prime contractors are cleared to bid this project. Send your quote to them before the letting. Primes bidding: R.G. HUSTON COMPANY, INC. | (608) 255-9223 | estimating@rghuston.com; Hal Coffey Contracting LLC |  | ";
  expect(primesFromDescription(description)).toEqual([
    { name: "R.G. HUSTON COMPANY, INC.", phone: "(608) 255-9223", email: "estimating@rghuston.com" },
    { name: "Hal Coffey Contracting LLC", phone: "", email: "" },
  ]);
  expect(primesFromDescription("no list here")).toEqual([]);
  const j = subWorkFromRow({ id: 5, title: "Subcontract: Bridge Replacement, US 51", agency: "2 primes bidding", description, location: "Dane County, Wisconsin", category: "Construction", due_date: "2027-01-12T14:00:00Z", source_url: "https://wisconsindot.gov/x.pdf" });
  expect(j.primeCount).toBe(2);
  expect(j.stateCode).toBe("WI");
  expect(j.summary).toBe("Wisconsin highway letting on January 12, 2027. 2 prime contractors are cleared to bid this project. Send your quote to them before the letting.");
  expect(BOARD_ONLY_SOURCES).toContain("wi_dot_bidders");
});
