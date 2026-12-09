import { describe, expect, test } from "bun:test";
import { fancyPostText, listPath, pickPostsFromLists, spotlightOk, DAILY_POST_MIN_LIST, type ListRow, type TradeList, isPostingDay, pickDailyPosts, postPlace, postText, postTitle, postTradeOf, DAILY_POST_TRADES, type PostCandidate } from "./daily-posts";

const c = (id: number, title: string, state: string, location: string | null = null, due = "2026-12-15T19:00:00Z"): PostCandidate => ({ id, title, state, location, due_date: due });

describe("today's posts", () => {
  test("a post names the trade, the place, the job, the close date, Bid Prep, and a bare link", () => {
    const text = postText(c(2136116, "Overnight Unarmed Security Services SMV-2739", "VA", "Richmond, VA", "2026-12-17T19:00:00Z"), DAILY_POST_TRADES.find((t) => t.key === "security")!);
    expect(text.startsWith('SECURITY companies in Richmond, VA: "Overnight Unarmed Security Services SMV-2739" is open for bids until Dec 17.')).toBe(true);
    expect(text).toContain("We prepare the bid for you for $199.");
    expect(text).toContain("not a job listing.");
    expect(text.endsWith("www.contrax.company/bid/2136116")).toBe(true);
    expect(text).not.toContain("https://");
  });
  test("labels and bid numbers come off the front of a title", () => {
    expect(postTitle("ITB - TIA Project for Resurfacing Improvements to 5 City Streets")).toBe("TIA Project for Resurfacing Improvements to 5 City Streets");
    expect(postTitle("IFB#161249 Sidewalk Replacement Phase 2")).toBe("Sidewalk Replacement Phase 2");
    expect(postTitle("27-0011 Courthouse Renovations")).toBe("Courthouse Renovations");
    expect(postTitle("2-Rail Low Profile Fence")).toBe("2-Rail Low Profile Fence");
  });
  test("goods, studies and notices about a bid are not jobs to post", () => {
    expect(postTradeOf("Petroleum Asphalt Products")).toBeNull();
    expect(postTradeOf("Roof Replacement Addendum 2")).toBeNull();
    expect(postTradeOf("Zuma Beach Roof Repairs Job Walk")).toBeNull();
    expect(postTradeOf("Citywide Custodial Services")?.key).toBe("janitorial");
  });
  test("the place is the town only when it sits in the bid's own state", () => {
    expect(postPlace("Douglas, GA", "GA")).toBe("Douglas, GA");
    expect(postPlace("South Carolina", "SC")).toBe("South Carolina");
    expect(postPlace("Douglas, GA", "SC")).toBe("South Carolina");
  });
  test("five posts: one per trade, two per state at most, strongest states first, rested bids left out", () => {
    const rows = [
      c(1, "Citywide Custodial Services Contract", "FL"),
      c(2, "Janitorial Services at Cohen Campbell", "SC"),
      c(3, "Building K Roof Replacement Project", "SC"),
      c(4, "Road Resurfacing Project for the Town", "SC"),
      c(5, "Overnight Unarmed Security Services", "VA"),
      c(6, "Landscaping and Grounds Maintenance Services", "NC"),
      c(7, "Auditorium HVAC Replacement Project", "TN"),
      c(8, "Roof Repair at the Global Center", "VA"),
    ];
    const posts = pickDailyPosts(rows, new Set([2]));
    expect(posts.length).toBe(5);
    expect(posts.map((p) => p.bidId)).not.toContain(2);
    expect(new Set(posts.map((p) => p.trade)).size).toBe(5);
    expect(posts.filter((p) => p.state === "SC").length).toBe(2);
    expect(posts[0].state).toBe("SC");
  });
  test("no posts on a weekend", () => {
    expect(isPostingDay("2026-12-02")).toBe(true);
    expect(isPostingDay("2026-12-05")).toBe(false);
    expect(isPostingDay("2026-12-06")).toBe(false);
  });
});

describe("posts from the big lists (owner 2026-12-03)", () => {
  const now = Date.parse("2026-12-03T12:00:00Z");
  const row = (id: number, title: string, state: string, due: string, source = "sc_octc", location: string | null = null): ListRow => ({ id, title, state, location, due_date: due, source });
  const list = (state: string, tradeSlug: string, count: number, rows: ListRow[]): TradeList => ({ state, tradeSlug, count, rows });

  test("the fancy post names the audience, the job, where, when, how many more, Bid Prep and both links", () => {
    const l = list("SC", "construction", 134, []);
    const text = fancyPostText(row(2574238, "OCTC - Building K Roof Replacement", "SC", "2026-12-14T19:00:00Z", "sc_octc", "Orangeburg, SC"), l);
    expect(text.split("\n")[0]).toBe("🏗️ CONSTRUCTION CONTRACTORS · SOUTH CAROLINA");
    expect(text).toContain('📋 "OCTC - Building K Roof Replacement"');
    expect(text).toContain("📍 Orangeburg, SC");
    expect(text).toContain("⏰ Bids due Dec 14");
    expect(text).toContain("This is 1 of 134 open construction bids in South Carolina right now.");
    expect(text).toContain("Bid paperwork done for you: $199. You set your own price for the job.");
    expect(text).toContain("👉 This bid: www.contrax.company/bid/2574238");
    expect(text).toContain("👉 All 134: www.contrax.company/contracts-in/south-carolina/construction");
    // The list link comes before the single bid (owner 2026-12-06).
    expect(text.indexOf("👉 All 134")).toBeLessThan(text.indexOf("👉 This bid"));
    expect(text).toContain("Not a job listing.");
    expect(text).not.toContain("https://");
    expect(listPath("NC", "security-guard")).toBe("/contracts-in/north-carolina/security-guard");
  });

  test("a list with few bids is never posted, however good its bid", () => {
    const small = list("SC", "security-guard", DAILY_POST_MIN_LIST - 1, [row(1, "Unarmed Security Guard Services for County", "SC", "2026-12-20T19:00:00Z")]);
    expect(pickPostsFromLists([small], new Set(), now)).toEqual([]);
  });

  test("each priority state gets its biggest list first, South Carolina leading; then the biggest lists left", () => {
    const mk = (state: string, trade: string, count: number, base: number) =>
      list(state, trade, count, [row(base, `County Facility Renovation Project ${base}`, state, "2026-12-18T19:00:00Z"), row(base + 1, `School Addition and Site Work ${base}`, state, "2026-12-22T19:00:00Z")]);
    const lists = [mk("FL", "construction", 117, 80), mk("TX", "construction", 349, 10), mk("VA", "construction", 229, 20), mk("SC", "construction", 122, 30), mk("TX", "hvac", 60, 40), mk("VA", "landscaping", 36, 50), mk("GA", "hvac", 30, 60), mk("NC", "construction", 80, 70), mk("SC", "hvac", 15, 80)];
    const posts = pickPostsFromLists(lists, new Set(), now);
    expect(posts.map((p) => `${p.state}:${p.trade}`)).toEqual(["SC:construction", "VA:construction", "NC:construction", "FL:construction", "GA:hvac", "TX:hvac"]);
    expect(posts[0].listCount).toBe(122);
    expect(posts.every((p) => (p.listCount ?? 0) >= DAILY_POST_MIN_LIST)).toBe(true);
    // Texas construction lost its place to the three-per-trade cap; South Carolina's thin HVAC list is never used.
    expect(posts.some((p) => p.state === "SC" && p.trade === "hvac")).toBe(false);
  });

  test("goods are not jobs to post", () => {
    expect(spotlightOk(row(1, "Ductile Water Main Fittings (Three (3) Year Multiyear Contract)", "GA", "2026-12-18T19:00:00Z"), now)).toBe(false);
    expect(spotlightOk(row(1, "HVAC Services and Related Items", "TX", "2026-12-18T19:00:00Z"), now)).toBe(true);
  });

  test("the spotlight is the agency's own listing, state or local, closing 10 to 35 days out, and not a rested bid", () => {
    expect(spotlightOk(row(1, "County Facility Renovation Project", "SC", "2026-12-18T19:00:00Z", "sam_gov"), now)).toBe(false);
    expect(spotlightOk(row(1, "County Facility Renovation Project", "SC", "2026-12-18T19:00:00Z", "sc_bidnet"), now)).toBe(false);
    expect(spotlightOk(row(1, "County Facility Renovation Project", "SC", "2026-12-08T19:00:00Z"), now)).toBe(false);
    expect(spotlightOk(row(1, "County Facility Renovation Project", "SC", "2027-02-18T19:00:00Z"), now)).toBe(false);
    expect(spotlightOk(row(1, "Roof Replacement Addendum 2", "SC", "2026-12-18T19:00:00Z"), now)).toBe(false);
    const l = list("SC", "construction", 134, [row(5, "County Facility Renovation Project", "SC", "2026-12-18T19:00:00Z"), row(6, "School Addition and Site Work Package", "SC", "2026-12-22T19:00:00Z")]);
    expect(pickPostsFromLists([l], new Set([5]), now).map((p) => p.bidId)).toEqual([6]);
  });
});

test("a post prints the title without the buyer's name (owner 2026-12-08)", async () => {
  const { postPublicTitle, fancyPostText } = await import("./daily-posts");
  const r = { id: 2749347, title: "Hampton Regional Medical Center Roof Replacement", agency: "Hampton Regional Medical Center", state: "SC", location: "South Carolina", due_date: "2026-12-18T19:00:00Z", source: "sc" };
  expect(postPublicTitle(r)).toBe("Roof Replacement");
  const text = fancyPostText(r, { state: "SC", tradeSlug: "construction", count: 111, rows: [] });
  expect(text).toContain('📋 "Roof Replacement"');
  expect(text).not.toContain("Hampton");
  // With no buyer on file the cleaned title is printed as before.
  expect(postPublicTitle({ title: "Plumbing Maintenance and Repair Services -FTW", location: null })).toBe("Plumbing Maintenance and Repair Services -FTW");
});
