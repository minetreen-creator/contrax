import { expect, test } from "bun:test";
import { bidAnswers } from "./bid-answers";

const now = Date.parse("2026-12-06T22:00:00Z");
const d = { title: "Elevator Inspections, Repairs and Maintenance", place: "Dracut, MA", buyer: "A Massachusetts city or town", due: "2026-12-21T19:00:00Z", prepOk: true };

test("deadline, place and how to bid, from the page's own public data", () => {
  const qa = bidAnswers(d, now);
  expect(qa).toHaveLength(3);
  expect(qa[0].q).toBe('When are bids due for "Elevator Inspections, Repairs and Maintenance"?');
  expect(qa[0].a).toContain("December 21, 2026");
  expect(qa[1].a).toBe("Dracut, MA. The buyer is a Massachusetts city or town.");
  expect(qa[2].a).toContain("$19 a month or $90 a year");
  expect(qa[2].a).toContain("prepare the bid paperwork for $199");
});
test("no done-for-you line when the offer is not on the bid", () => {
  expect(bidAnswers({ ...d, prepOk: false }, now)[2].a).not.toContain("$199");
});
test("nothing for a past-due, undated or untitled bid", () => {
  expect(bidAnswers({ ...d, due: "2026-12-01T00:00:00Z" }, now)).toEqual([]);
  expect(bidAnswers({ ...d, due: null }, now)).toEqual([]);
  expect(bidAnswers({ ...d, title: "RFP" }, now)).toEqual([]);
});
test("no place question when the place is unknown", () => {
  expect(bidAnswers({ ...d, place: null }, now)).toHaveLength(2);
});

import { stateAnswers } from "./region-trade-answers";
test("state answers use the page's totals and never name Other as a trade", () => {
  const qa = stateAnswers({ name: "Pennsylvania", count: 1447, federalCount: 300, stateLocalCount: 1147, closingSoon: 210, industries: [{ name: "Other", count: 900 }, { name: "Construction", count: 200 }, { name: "IT Services", count: 90 }, { name: "Janitorial", count: 40 }], asOf: "December 6, 2026" });
  expect(qa[0].a).toBe("1,447 government bids are open in Pennsylvania as of December 6, 2026: 1,147 from state and local agencies and 300 from federal agencies.");
  expect(qa[1].a).toBe("Construction (200), IT Services (90) and Janitorial (40) have the most open bids in Pennsylvania as of December 6, 2026.");
  expect(qa[2].a).toContain("210 of the open bids");
  expect(qa[3].a).toContain("$19 a month or $90 a year");
  expect(stateAnswers({ name: "Ohio", count: 0, federalCount: 0, stateLocalCount: 0, closingSoon: 0, industries: [], asOf: "" })).toEqual([]);
});
