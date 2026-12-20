import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { BoardView } from "~/components/admin/OverviewBoard";
import { boardDayKeys, type BoardData } from "~/lib/overview-board";

const now = Date.UTC(2026, 11, 2, 16, 0);
const keys = boardDayKeys(now);
const data: BoardData = {
  days: keys.map((day, i) => ({ day, people: i === keys.length - 1 ? 28 : i === keys.length - 2 ? 100 : 20 + i, readers: i === keys.length - 1 ? 10 : 8, taps: i % 9 === 0 ? 1 : 0, checkouts: i % 10 === 0 ? 1 : 0, sales: i === 5 || i === 28 ? 1 : 0 })),
  sources: [{ name: "Facebook", people: 71, trend: [0, 1, 0, 1, 0, 51, 16] }, { name: "ChatGPT", people: 80, trend: [11, 6, 12, 7, 8, 18, 16] }],
  readers: [{ at: new Date(now - 600_000).toISOString(), place: "Greenville, SC", path: "/bid/2574238", source: "Facebook" }],
};

describe("overview board", () => {
  test("shows today's numbers, both charts and both lists", () => {
    const html = renderToStaticMarkup(<BoardView data={data} now={now} />);
    expect(html).toContain("People today");
    expect(html).toContain(">28<");
    expect(html).toContain("100 yesterday");
    expect(html).toContain("People and list readers");
    expect(html).toContain("Sales this month");
    expect(html).toContain("Greenville, SC");
    expect(html).toContain("/bid/2574238");
    expect(html).not.toContain("NaN");
  });
  test("an empty month renders without dividing by nothing", () => {
    const empty: BoardData = { days: keys.map((day) => ({ day, people: 0, readers: 0, taps: 0, checkouts: 0, sales: 0 })), sources: [], readers: [] };
    const html = renderToStaticMarkup(<BoardView data={empty} now={now} />);
    expect(html).not.toContain("NaN");
    expect(html).toContain("No visitors in the last 7 days.");
  });
});
