import { describe, expect, test } from "bun:test";
import { lockForecast, lockForecasts, type ForecastCard } from "./forecast-lock";

const federal: ForecastCard = {
  id: "dhs_apfs:F2027061234", title: "Facility maintenance services", description: "Full planned scope text.", fiscalYear: 2027, fiscalQuarter: "2nd",
  agency: "Example Component", naics: "561210", city: "Norfolk", state: "VA", country: "USA",
  valueRange: "$1M to $2M", setAside: "Small Business", strategy: "Full and open", dateFlags: ["modified_after_snapshot"],
};
const letting: ForecastCard = {
  ...federal, id: "ga_gdot_lettings:0012345", title: "Bridge replacement", state: "GA", city: "Fulton County", kind: "dot-letting",
  letLabel: "March 2027", workType: "Bridges", letBy: "GDOT", projectId: "0012345", sourceUrl: "https://example.gov/lettings", processedOn: "2026-12-01",
};

describe("planned contracts without a paid plan", () => {
  test("title, state and expected timing stay; everything else is held back", () => {
    const out = lockForecast(federal, 0);
    expect(out).toEqual({
      id: "planned-1", title: "Facility maintenance services", description: "", fiscalYear: 2027, fiscalQuarter: "2nd",
      agency: "", naics: "", city: "", state: "VA", country: "", valueRange: "", setAside: "", strategy: "", dateFlags: [], locked: true,
    });
  });
  test("a planned letting keeps its month but not its project number, cost, work type or link", () => {
    const out = lockForecast(letting, 4);
    expect(out.id).toBe("planned-5");
    expect(out.kind).toBe("dot-letting");
    expect(out.letLabel).toBe("March 2027");
    const sent = JSON.stringify(out);
    for (const secret of ["0012345", "Bridges", "example.gov", "Fulton", "$1M", "Example Component", "Full planned scope", "561210", "Small Business"]) {
      expect(sent).not.toContain(secret);
    }
  });
  test("a paid member gets the cards untouched", () => {
    expect(lockForecasts([federal, letting], true)).toEqual([federal, letting]);
    expect(lockForecasts([federal, letting], false).every((c) => c.locked)).toBe(true);
  });
});
