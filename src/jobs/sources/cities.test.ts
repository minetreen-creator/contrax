import { describe, expect, test } from "bun:test";
import { fetchBids, resolveVagueLocation } from "./cities";

describe("cities: a notice with no state in its summary", () => {
  test("a location that already names a state is left alone and nothing is fetched", async () => {
    let calls = 0;
    const out = await resolveVagueLocation("Richmond, VA", "Restroom Renovation", "abc", async () => { calls++; return "Dallas, TX"; });
    expect(out).toBe("Richmond, VA");
    expect(calls).toBe(0);
  });
  test("takes the notice's place of performance when the title names no place", async () => {
    const out = await resolveVagueLocation("United States", "B201 Restroom C117 and C121 Renovation", "abc", async () => "Richmond, VA");
    expect(out).toBe("Richmond, VA");
  });
  test("stays as it was when the notice names no state, the fetch fails, or there is no id", async () => {
    expect(await resolveVagueLocation("United States", "Restroom Renovation", "abc", async () => null)).toBe("United States");
    expect(await resolveVagueLocation("United States", "Restroom Renovation", "abc", async () => { throw new Error("down"); })).toBe("United States");
    expect(await resolveVagueLocation("United States", "Restroom Renovation", null, async () => "Richmond, VA")).toBe("United States");
    expect(await resolveVagueLocation("United States", "Restroom Renovation", "abc", null)).toBe("United States");
  });
  test("the keyword pass files a vague notice under its place of performance", async () => {
    const page = { _embedded: { results: [{ _id: "n1", title: "B201 Restroom C117 and C121 Renovation", descriptions: [{ content: "Renovate two restrooms." }], organizationHierarchy: [{ name: "DEPT OF DEFENSE" }], responseDate: "2027-01-04T22:00:00Z" }] } };
    const asked: string[] = [];
    const rows = await fetchBids({ fetchJson: async () => page, delayMs: 0, placeFetcher: async (id) => { asked.push(id); return "Richmond, VA"; } });
    expect(rows.length).toBe(3);
    expect(rows.every((r) => r.location === "Richmond, VA")).toBe(true);
    expect(asked).toEqual(["n1", "n1", "n1"]);
  });
  test("a test page fetcher with no place fetcher makes no detail request and keeps the summary's location", async () => {
    const page = { _embedded: { results: [{ _id: "n1", title: "Restroom Renovation", descriptions: [{ content: "x" }], organizationHierarchy: [] }] } };
    const rows = await fetchBids({ fetchJson: async () => page, delayMs: 0 });
    expect(rows[0].location).toBe("United States");
  });
});
