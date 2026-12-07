import { describe, expect, test } from "bun:test";
import { daysLeftLabel, upgradeBidContext } from "./upgrade-bid-context";

const now = Date.parse("2026-12-06T15:00:00Z");
const row = { title: "ITB 27-0011: Sheriff's Office Roof Recover", location: "Gray, GA", state: "GA", due_date: "2026-12-21T20:30:00Z", closed: false };

describe("the bid shown back on the upgrade page", () => {
  test("title, place, deadline and how many more are open in the state", () => {
    const c = upgradeBidContext(row, 938, now)!;
    expect(c.title).toBe("Sheriff's Office Roof Recover");
    expect(c.place).toBe("Gray, GA");
    expect(c.closes).toBe("Dec 21");
    expect(c.daysLeft).toBe(16);
    expect(c.stateName).toBe("Georgia");
    expect(c.moreInState).toBe(937);
  });
  test("nothing for a closed, past-due or stateless bid", () => {
    expect(upgradeBidContext({ ...row, closed: true }, 10, now)).toBeNull();
    expect(upgradeBidContext({ ...row, due_date: "2026-12-01T00:00:00Z" }, 10, now)).toBeNull();
    expect(upgradeBidContext({ ...row, state: null }, 10, now)).toBeNull();
    expect(upgradeBidContext({ ...row, title: "RFP" }, 10, now)).toBeNull();
    expect(upgradeBidContext(null, 10, now)).toBeNull();
  });
  test("the count never goes below zero and a long title is cut", () => {
    expect(upgradeBidContext(row, 0, now)!.moreInState).toBe(0);
    expect(upgradeBidContext({ ...row, title: "A".repeat(200) }, 5, now)!.title.length).toBeLessThanOrEqual(110);
  });
  test("the done-for-you offer only where the bid page sells it", () => {
    expect(upgradeBidContext({ ...row, source: "ga_jones_county" }, 10, now)!.prepOk).toBe(true);
    expect(upgradeBidContext({ ...row, source: "sam.gov" }, 10, now)!.prepOk).toBe(false);
    expect(upgradeBidContext(row, 10, now)!.prepOk).toBe(false);
    expect(upgradeBidContext({ ...row, source: "ga_jones_county", due_date: "2026-12-09T20:30:00Z" }, 10, now)!.prepOk).toBe(false);
  });
  test("day label", () => {
    expect(daysLeftLabel(1)).toBe("1 day left");
    expect(daysLeftLabel(16)).toBe("16 days left");
  });
});
