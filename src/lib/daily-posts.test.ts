import { describe, expect, test } from "bun:test";
import { isPostingDay, pickDailyPosts, postPlace, postText, postTitle, postTradeOf, DAILY_POST_TRADES, type PostCandidate } from "./daily-posts";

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
