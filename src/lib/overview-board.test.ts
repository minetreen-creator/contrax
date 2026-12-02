import { describe, expect, test } from "bun:test";
import { boardAxisMax, boardDayKeys, boardDayLabel, boardPct, boardPoints, boardShare, boardSmoothPath } from "./overview-board";

describe("overview board helpers", () => {
  test("days end on today's Eastern date, oldest first", () => {
    // 2026-12-02 03:30 UTC is still Dec 1 in New York.
    const keys = boardDayKeys(Date.UTC(2026, 11, 2, 3, 30), 3);
    expect(keys).toEqual(["2026-11-29", "2026-11-30", "2026-12-01"]);
    expect(boardDayKeys(Date.UTC(2026, 11, 2, 15, 0), 2)).toEqual(["2026-12-01", "2026-12-02"]);
    expect(boardDayLabel("2026-12-02")).toBe("Dec 2");
  });
  test("shares and percents never divide by nothing", () => {
    expect(boardShare(1, 0)).toBe(0);
    expect(boardShare(3, 2)).toBe(1);
    expect(boardPct(1, 0)).toBe("–");
    expect(boardPct(1, 40)).toBe("2.5%");
    expect(boardPct(10, 40)).toBe("25%");
  });
  test("points fill the box with the largest value at the top", () => {
    const pts = boardPoints([0, 5, 10], 100, 50, 10);
    expect(pts[0]).toEqual({ x: 0, y: 50 });
    expect(pts[2]).toEqual({ x: 100, y: 0 });
    expect(boardSmoothPath(pts).startsWith("M0,50 C")).toBe(true);
    expect(boardSmoothPath([])).toBe("");
  });
  test("the axis top is a round number at or above the peak", () => {
    expect(boardAxisMax(0)).toBe(4);
    expect(boardAxisMax(100)).toBe(100);
    expect(boardAxisMax(101)).toBe(200);
    expect(boardAxisMax(42)).toBe(50);
    expect(boardAxisMax(3)).toBe(5);
  });
});
