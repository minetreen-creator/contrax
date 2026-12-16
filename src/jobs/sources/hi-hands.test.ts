import { describe, expect, test } from "bun:test";
import { HI_HANDS_QUERY, buildHiHandsRows, hiHandsAgency, hiHandsDueMs, hiHandsLocation, type HiHandsRecord } from "./hi-hands";

// The first row is the record the public list returned on 2026-12-16.
const REAL: HiHandsRecord = { category: "Services", closed: false, department: "Health", detailsUrl: "https://hiepro.ehawaii.gov/public-display-solicitation.html?rfid=27000952", division: "State Laboratories Division", dueDate: "01/05/2027 12:00 PM", island: "Oahu", jurisdiction: "Executive", publishDate: "12/16/2026", status: "Released", system: "HIEPRO", title: "WASTEWATER COLLECTION AND SAMPLING  FROM NURSING HOMES ", solicitionNo: "B27000952", id: 27000952 };
const NOW = Date.UTC(2026, 11, 16, 15, 0);

describe("Hawaii HANDS (owner 2026-12-16)", () => {
  test("a posted row becomes a bid: Hawaii time, the island, the state as buyer, the row's own link", () => {
    const { rows, skipped } = buildHiHandsRows([REAL], NOW);
    expect(skipped).toEqual({});
    expect(rows).toHaveLength(1);
    const b = rows[0];
    expect(b.external_id).toBe("hihands-hiepro-27000952");
    expect(b.title).toBe("WASTEWATER COLLECTION AND SAMPLING FROM NURSING HOMES");
    expect(b.agency).toBe("State of Hawaii, Health");
    expect(b.location).toBe("Oahu, HI");
    // 12:00 PM in Honolulu is 22:00 UTC.
    expect(b.due_date).toBe("2027-01-05T22:00:00.000Z");
    expect(b.solicitation_number).toBe("B27000952");
    expect(b.notice_type).toBe("Services");
    expect(b.source_url).toBe("https://hiepro.ehawaii.gov/public-display-solicitation.html?rfid=27000952");
    expect([b.naics_code, b.psc, b.set_aside]).toEqual([null, null, null]);
    expect(b.description).toContain("B27000952");
    expect(b.description).toContain("State Laboratories Division");
  });

  test("due times: noon, midnight, morning, and anything else is not a date", () => {
    expect(new Date(hiHandsDueMs("01/05/2027 12:00 PM")).toISOString()).toBe("2027-01-05T22:00:00.000Z");
    expect(new Date(hiHandsDueMs("01/05/2027 12:00 AM")).toISOString()).toBe("2027-01-05T10:00:00.000Z");
    expect(new Date(hiHandsDueMs("12/31/2026 4:30 PM")).toISOString()).toBe("2027-01-01T02:30:00.000Z");
    for (const bad of ["", null, "2027-01-05", "13/05/2027 2:00 PM", "01/05/2027 14:00 PM", "TBD"]) expect(Number.isNaN(hiHandsDueMs(bad))).toBe(true);
  });

  test("who is buying and where: the state's branches are the state, a county keeps its name", () => {
    expect(hiHandsAgency("Executive", "Transportation")).toBe("State of Hawaii, Transportation");
    expect(hiHandsAgency("Judiciary", "")).toBe("State of Hawaii");
    expect(hiHandsAgency("City and County of Honolulu", "Budget and Fiscal Services")).toBe("City and County of Honolulu, Budget and Fiscal Services");
    expect(hiHandsAgency("", "")).toBe("State of Hawaii");
    expect(hiHandsLocation("Statewide")).toBe("Hawaii");
    expect(hiHandsLocation("")).toBe("Hawaii");
    expect(hiHandsLocation("Maui")).toBe("Maui, HI");
    expect(hiHandsLocation("Hawaii")).toBe("Hawaii Island, HI");
  });

  test("skips: no id or title, a repeat, an unreadable date, a closed or past one; no link falls back to the public list", () => {
    const { rows, skipped } = buildHiHandsRows(
      [
        REAL,
        { ...REAL },
        { ...REAL, id: 2, title: " " },
        { ...REAL, id: 3, dueDate: "soon" },
        { ...REAL, id: 4, closed: true },
        { ...REAL, id: 5, dueDate: "12/01/2026 2:00 PM" },
        { ...REAL, id: 6, detailsUrl: null, system: "County of Maui" },
      ],
      NOW,
    );
    expect(skipped).toEqual({ duplicate: 1, missing_fields: 1, bad_date: 1, closed: 2 });
    expect(rows.map((r) => r.external_id)).toEqual(["hihands-hiepro-27000952", "hihands-countyofmaui-6"]);
    expect(rows[1].source_url).toBe("https://hands.ehawaii.gov/hands/opportunities");
  });

  test("the request is the page's own default view, with the posted status named", () => {
    expect(HI_HANDS_QUERY.statuses).toEqual(["POSTED"]);
    expect([HI_HANDS_QUERY.showClosed, HI_HANDS_QUERY.showCancelled]).toEqual([false, false]);
  });
});
