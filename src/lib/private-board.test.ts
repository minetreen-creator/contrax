import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { BOARD_STEPS, PRIVATE_CHECKOUT_EVENT, boardMarkets, boardSources, boardSubscribers } from "./private-board";

// Owner 2026-12-20: "I guess we need to change mission control too", then "yes" to the private list board.
const subs = [
  { plan: "one", markets: "Raleigh", status: "active" },
  { plan: "four", markets: "Miami; Orlando", status: "active" },
  { plan: "all", markets: "", status: "active" },
  { plan: "one", markets: "Miami", status: "ended" },
];
const counts = [
  { source: "raleigh_permits", n: 245, contractor: 212, week: 10 },
  { source: "cary_permits", n: 34, contractor: 24, week: 1 },
  { source: "miami_permits", n: 273, contractor: 271, week: 5 },
  { source: "miami_dade_permits", n: 242, contractor: 242, week: 242 },
  { source: "hartford_permits", n: 87, contractor: 0, week: 0 },
];

test("subscribers are counted by plan and summed at the plan prices; ended ones are left out", () => {
  const s = boardSubscribers(subs);
  expect(s.total).toBe(3);
  expect(s.monthly).toBe(49 + 129 + 249);
  expect(s.byPlan.map((p) => p.n)).toEqual([1, 1, 1]);
});

test("a market's row adds its sources, and an all-markets plan counts toward every market", () => {
  const rows = boardMarkets(counts, subs);
  const raleigh = rows.find((r) => r.market === "Raleigh")!;
  expect([raleigh.projects, raleigh.nameContractor, raleigh.subscribers]).toEqual([279, 236, 2]);
  const miami = rows.find((r) => r.market === "Miami")!;
  expect([miami.projects, miami.subscribers]).toEqual([515, 2]);
  expect(rows.find((r) => r.market === "Virginia")!.projects).toBe(0);
});

test("a source is marked when it has no recent run, an error, or nothing kept", () => {
  const now = Date.parse("2026-12-20T15:00:00Z");
  const runs = [
    { source: "raleigh_permits", fetched: 985, added: 0, errors: "0", at: "2026-12-20T13:30:00Z" },
    { source: "miami_permits", fetched: 4445, added: 0, errors: null, at: "2026-12-10T13:30:00Z" },
    { source: "hartford_permits", fetched: 1120, added: 0, errors: "answered 500", at: "2026-12-20T13:30:00Z" },
  ];
  const s = boardSources(counts, runs, now);
  const stale = (name: string) => s.find((x) => x.source === name)!.stale;
  expect(stale("raleigh_permits")).toBe(false);
  expect(stale("miami_permits")).toBe(true);
  expect(stale("hartford_permits")).toBe(true);
  expect(stale("cary_permits")).toBe(true);
  expect(s[0].stale).toBe(true);
  // Owner 2026-12-21: a failed newest run with a clean read inside two days is amber, not red.
  const flaky = boardSources(counts, [{ source: "raleigh_permits", fetched: 0, added: 0, errors: "socket closed", at: "2026-12-20T13:30:00Z", goodAt: "2026-12-20T05:00:00Z" }], now).find((x) => x.source === "raleigh_permits")!;
  expect([flaky.stale, flaky.retrying]).toEqual([false, true]);
  const broken = boardSources(counts, [{ source: "raleigh_permits", fetched: 0, added: 0, errors: "socket closed", at: "2026-12-20T13:30:00Z", goodAt: "2026-12-15T05:00:00Z" }], now).find((x) => x.source === "raleigh_permits")!;
  expect([broken.stale, broken.retrying]).toEqual([true, false]);
  // Owner 2026-12-20, from the live board: every source read "Invalid Date · error". The job stores
  // "0" for a clean run, and the stored time was in a form the browser could not read.
  expect(s.find((x) => x.source === "raleigh_permits")!.errors).toBeNull();
  expect(readFileSync("src/routes/api/admin/private-board.ts", "utf8")).toContain('HH24:MI:SS"Z"');
});

test("the board is on Mission Control, admin only, and returns counts with no email or project name", () => {
  const page = readFileSync("src/routes/admin/live.tsx", "utf8");
  expect(page).toContain("<PrivateBoard />");
  for (const gone of ["<MoneyTrail />", "<DailyPosts />", "<AgencyPosts />", "<EmailResults />", "Contract Radar: latest searches"]) expect(page).not.toContain(gone);
  const api = readFileSync("src/routes/api/admin/private-board.ts", "utf8");
  expect(api).toContain("if (!user.is_admin)");
  expect(api).not.toMatch(/SELECT[^`]*\b(email|title|address|owner)\b/);
  expect(BOARD_STEPS.map((s) => s.key)).toEqual(["page", "pricing", "checkout", "paid"]);
  expect(readFileSync("src/routes/api/private-list/checkout.ts", "utf8")).toContain("PRIVATE_CHECKOUT_EVENT");
  expect(PRIVATE_CHECKOUT_EVENT).toBe("private_checkout_start");
});

test("weekly bulk feeds are not overdue after two days, but are after eight", () => {
  const count = [{ source: "henrico_permits", n: 1, contractor: 0, week: 0 }];
  const runs = [{ source: "henrico_permits", fetched: 1, added: 0, errors: null, at: "2026-12-20T10:00:00Z" }];
  expect(boardSources(count, runs, Date.parse("2026-12-23T10:00:00Z")).find(s => s.source === "henrico_permits")!.stale).toBe(false);
  expect(boardSources(count, runs, Date.parse("2026-12-29T10:00:00Z")).find(s => s.source === "henrico_permits")!.stale).toBe(true);
});
