import { describe, expect, test } from "bun:test";
import { mapEvaPlanned, plannedForViewer, plannedTitle, EVA_PLANNED_QUERY } from "./planned-bids";

const now = new Date("2026-12-04T21:00:00Z").getTime();
const doc = { id: "IV-123", app: "IV", doccd: "FPR", internalid: "123", agencyname: "Virginia Department of Transportation", shortdesc: "Electrical Maintenance and Repair", longdesc: "Electrical Maintenance and Repair", workloc: "Hampton Roads District", closedate: "2027-03-31T00:00:00Z", pubdate: "2026-11-23T15:00:00Z", category: "Non-professional Services - Non-Technology" };

describe("planned bids (owner 2026-12-04)", () => {
  test("a live Future Procurement becomes a planned bid with the agency's listed date", () => {
    const p = mapEvaPlanned(doc, now, () => "https://example.test/x")!;
    expect([p.title, p.agency, p.state, p.place]).toEqual(["Electrical Maintenance and Repair", "Virginia Department of Transportation", "VA", "Hampton Roads District"]);
    expect(p.listedDate).toBe("2027-03-31T00:00:00.000Z");
    expect(p.description).toBeNull(); // it only repeated the title
    expect(p.sourceUrl).toBe("https://example.test/x");
  });
  test("closed, cancelled, past-dated, and ordinary solicitations are never planned bids", () => {
    expect(mapEvaPlanned({ ...doc, status: "Closed" }, now)).toBeNull();
    expect(mapEvaPlanned({ ...doc, status: "Cancelled" }, now)).toBeNull();
    expect(mapEvaPlanned({ ...doc, closedate: "2026-12-01T00:00:00Z" }, now)).toBeNull();
    expect(mapEvaPlanned({ ...doc, closedate: undefined }, now)).toBeNull();
    expect(mapEvaPlanned({ ...doc, doccd: "IFB" }, now)).toBeNull();
    expect(mapEvaPlanned({ ...doc, app: "VBO" }, now)).toBeNull();
    expect(mapEvaPlanned({ ...doc, agencyname: "" }, now)).toBeNull();
  });
  test("the words 'Future Procurement' are trimmed from a title, and a real description is kept", () => {
    expect(plannedTitle("Future Procurement - Emergency Response/Critical Debris Removal")).toBe("Emergency Response/Critical Debris Removal");
    expect(plannedTitle("FAM-27-023 Roanoke Multidisciplinary Pilot - Future Procurement")).toBe("FAM-27-023 Roanoke Multidisciplinary Pilot");
    expect(plannedTitle("CVS-27-035 Future Procurement")).toBe("CVS-27-035");
    expect(plannedTitle("Future Procurement")).toBe("Future Procurement");
    expect(mapEvaPlanned({ ...doc, longdesc: "Future Procurement" }, now)!.description).toBeNull();
    expect(mapEvaPlanned({ ...doc, longdesc: "VDOT is planning on-call electrical repair for district facilities." }, now)!.description).toContain("on-call electrical repair");
  });
  test("a visitor without a paid plan gets the count and no rows; a member gets the list", () => {
    const rows = [mapEvaPlanned(doc, now)!];
    expect(plannedForViewer("VA", rows, false)).toEqual({ state: "VA", count: 1, locked: true, items: [] });
    expect(plannedForViewer("VA", rows, true).items).toHaveLength(1);
  });
  test("the query never reaches the open set or the archived app", () => {
    expect(EVA_PLANNED_QUERY).toBe("app:IV AND doccd:FPR AND closedate:[NOW TO *]");
  });
});
