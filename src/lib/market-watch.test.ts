import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { MARKET_WATCH_ADDRESS, marketWatchEmail, marketWatchLine, marketWatchMarket, marketWatchTokenOk } from "./market-watch";

// Owner 2026-12-23 ("nothing for free"): the Monday Market Watch.
const cards = [
  { what: "Commercial development plan in city review", where: "Charleston, SC (Peninsula)", when: "Filed December 17, 2026" },
  { what: "Commercial project, about $920,000", where: "Greenville, SC", when: "Filed November 13, 2026" },
];
const token = "a".repeat(48);

test("the email names no one, never says free, and carries the unsubscribe link and the postal address", () => {
  const m = marketWatchEmail({ market: "South Carolina", cards, counts: { total: 81, owner: 76, contractor: 21 }, token, signedUp: "2026-12-23 21:30:00+00" });
  expect(m.subject).toBe("South Carolina: 2 new commercial projects this week");
  expect(m.text).toContain("1. Commercial development plan in city review");
  expect(m.text).toContain("Charleston, SC (Peninsula) · filed December 17, 2026");
  expect(m.text).toContain(": on the full list");
  expect(m.text).toContain("81 private projects are on the South Carolina list right now. 76 name the owner. 21 name the contractor.");
  expect(m.text).toContain("https://www.contrax.company/projects/south-carolina?source=market_watch");
  expect(m.text).toContain(`Stop these emails: https://www.contrax.company/api/market-watch-unsubscribe?token=${token}`);
  expect(m.text.trimEnd().endsWith(MARKET_WATCH_ADDRESS)).toBe(true);
  expect(m.text).toContain("You asked for this at contrax.company on December 23.");
  expect(`${m.subject}\n${m.text}`).not.toMatch(/\bfree\b|cancel anytime|guarantee/i);
  expect(marketWatchLine("Dallas")).toBe("Get Monday's top 3 new commercial projects in Dallas–Fort Worth by email. Names and addresses stay on the paid list.");
});

test("one project is a singular subject, only real markets are taken, and a token is 48 hex characters", () => {
  expect(marketWatchEmail({ market: "Miami", cards: cards.slice(0, 1), counts: { total: 5, owner: 0, contractor: 0 }, token, signedUp: "" }).subject).toBe("Miami: 1 new commercial project this week");
  expect(marketWatchMarket("South Carolina")).toBe("South Carolina");
  expect(marketWatchMarket("Oklahoma City")).toBeNull();
  expect(marketWatchTokenOk(token)).toBe(true);
  expect(marketWatchTokenOk("abc")).toBe(false);
});

test("the send selects no name, address or phone, skips buyers and quiet markets, and both pages carry the bar", () => {
  const server = readFileSync("src/lib/market-watch.server.ts", "utf8");
  const select = server.slice(server.indexOf("SELECT source, kind, locality"), server.indexOf("LIMIT 60"));
  expect(select).not.toMatch(/owner|contractor|designer|address|phone/);
  expect(server).toContain("if (cards.length === 0) {");
  expect(server).toContain("if (w.buyer) {");
  expect(server).toContain('"List-Unsubscribe-Post": "List-Unsubscribe=One-Click"');
  expect(server).toContain("idempotencyKey: `market-watch-${w.id}-${week}`");
  expect(readFileSync("src/routes/api/market-watch-unsubscribe.ts", "utf8")).toContain("handlers: { GET: handler, POST: handler }");
  expect(readFileSync("src/routes/projects.$market.tsx", "utf8")).toContain('<MarketWatchBar market={market} where="market_page" />');
  expect(readFileSync("src/routes/projects.$market_.$project.tsx", "utf8")).toContain('<MarketWatchBar market={data.market} where="project_page" />');
  expect(readFileSync("src/components/MarketWatchBar.tsx", "utf8")).not.toMatch(/\bfree\b/i);
  expect(readFileSync(".github/workflows/market-watch.yml", "utf8")).toContain('cron: "41 11 * * 1"');
  expect(JSON.parse(readFileSync("package.json", "utf8")).scripts["market-watch"]).toBe("bun run src/jobs/market-watch.ts");
});

test("the follow link sits after a payment, after a signup and in the footer, and not in the homepage hero (owner 2026-12-23)", () => {
  const fb = "https://www.facebook.com/profile.php?id=61593835047770";
  expect(readFileSync("src/lib/home-private.ts", "utf8")).toContain(`FACEBOOK_PAGE = "${fb}"`);
  expect(readFileSync("src/routes/thanks.tsx", "utf8")).toContain('trackEvent("follow_facebook_click", "thanks")');
  expect(readFileSync("src/components/MarketWatchBar.tsx", "utf8")).toContain('trackEvent("follow_facebook_click", "market_watch")');
  expect(readFileSync("src/routes/index.tsx", "utf8")).toContain(`{ href: "${fb}", label: "Follow us on Facebook" }`);
  expect(readFileSync("src/components/HomePrivate.tsx", "utf8")).not.toContain("facebook.com");
});
