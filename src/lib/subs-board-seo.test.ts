import { describe, expect, test } from "bun:test";
import { faqJsonLd, subsBoardFaq, subsBoardHref, subsBoardSeo, subsStateLinks, SUBS_STATE_PAGE_MIN } from "./subs-board-seo";

describe("Subs Wanted board: one findable page per state", () => {
  test("a state with enough listings gets its own title, count and address", () => {
    const s = subsBoardSeo({ state: "KY", trade: "", total: 40 });
    expect(s.title).toContain("Subcontractor Jobs in Kentucky: 40 Open Now");
    expect(s.description).toContain("40 open subcontracting jobs in Kentucky");
    expect(s.canonicalPath).toBe("/subs-wanted?state=KY");
    expect(s.index).toBe(true);
  });
  test("a thin state stays out of search and promises no number", () => {
    const s = subsBoardSeo({ state: "VA", trade: "", total: SUBS_STATE_PAGE_MIN - 1 });
    expect(s.index).toBe(false);
    expect(s.title).not.toMatch(/\d/);
  });
  test("a trade filter points back to the state page and is not indexed on its own", () => {
    const s = subsBoardSeo({ state: "KY", trade: "hvac", total: 40 });
    expect(s.canonicalPath).toBe("/subs-wanted?state=KY");
    expect(s.index).toBe(false);
  });
  test("the plain board keeps its address; an unknown state falls back to it", () => {
    expect(subsBoardSeo({ state: "", trade: "", total: 154 }).canonicalPath).toBe("/subs-wanted");
    expect(subsBoardSeo({ state: "ZZ", trade: "", total: 5 }).canonicalPath).toBe("/subs-wanted");
    expect(subsBoardHref(null)).toBe("/subs-wanted");
  });
  test("the answers name the state and the count, and say it is free", () => {
    const faq = subsBoardFaq({ state: "CA", total: 33 });
    expect(faq[0].q).toContain("in California");
    expect(faq[0].a).toContain("33 on the Contrax Subs Wanted board");
    expect(faq[1].a).toContain("free to read");
    const ld = faqJsonLd(faq) as { mainEntity: unknown[] };
    expect(ld.mainEntity.length).toBe(faq.length);
  });
  test("state links: only states with enough listings, biggest first", () => {
    const links = subsStateLinks([{ state: "VA", n: 1 }, { state: "CA", n: 33 }, { state: null, n: 5 }, { state: "KY", n: 40 }, { state: "ZZ", n: 9 }]);
    expect(links.map((l) => l.state)).toEqual(["KY", "CA"]);
    expect(links[0].href).toBe("/subs-wanted?state=KY");
  });
});
