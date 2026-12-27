import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { featuredMegaprojects, MEGA_SECTORS, megaMoney, megaStateCounts, megaTotals, sortMegaprojects, type Megaproject } from "./megaprojects";
import { US_STATES } from "./states";

const base: Megaproject = {
  slug: "x",
  company: "X",
  project: "Plant",
  city: "Town",
  state: "TX",
  sector: "manufacturing",
  amount: null,
  amountNote: null,
  jobs: null,
  jobsNote: null,
  status: "announced",
  summary: "A plant.",
  generalContractor: null,
  supplierUrl: null,
  source: { name: "Source", url: "https://example.com" },
  checked: "2026-10-25",
};

describe("megaprojects helpers", () => {
  test("money", () => {
    expect(megaMoney(165e9)).toBe("$165 billion");
    expect(megaMoney(1.55e9)).toBe("$1.6 billion");
    expect(megaMoney(600e6)).toBe("$600 million");
    expect(megaMoney(225e6)).toBe("$225 million");
    expect(megaMoney(null)).toBeNull();
    expect(megaMoney(0)).toBeNull();
  });
  test("sort, state counts and totals", () => {
    const list = [
      { ...base, slug: "a", company: "B", amount: null, state: "AL" },
      { ...base, slug: "b", company: "A", amount: 600e6, jobs: 1500 },
      { ...base, slug: "c", company: "C", amount: 5e9, jobs: 7500, state: "GA" },
    ];
    expect(sortMegaprojects(list).map((p) => p.slug)).toEqual(["c", "b", "a"]);
    expect(megaStateCounts(list)).toEqual([
      { code: "AL", count: 1 },
      { code: "GA", count: 1 },
      { code: "TX", count: 1 },
    ]);
    expect(megaTotals(list)).toEqual({ projects: 3, amount: 5.6e9, jobs: 9000 });
  });
});

// The list the page loads (src/data/megaprojects.json).
const MEGAPROJECTS: Megaproject[] = JSON.parse(readFileSync(new URL("../data/megaprojects.json", import.meta.url), "utf8"));

describe("megaprojects data", () => {
  test("no duplicates (owner 2026-10-25): one card per company + site", () => {
    const norm = (x: string) => x.toLowerCase().replace(/\b(inc|corp|corporation|co|llc|technology|the)\b/g, "").replace(/[^a-z0-9]/g, "");
    const seen = new Map<string, Megaproject>();
    for (const p of MEGAPROJECTS) {
      const site = `${norm(p.company)}|${norm(p.city)}|${p.state}`;
      const prior = seen.get(site);
      // Two projects at one site are allowed only when they're plainly different
      // (different name AND different amount), e.g. U.S. Steel's mill and iron plant.
      if (prior) {
        expect(norm(prior.project)).not.toBe(norm(p.project));
        expect(prior.amount).not.toBe(p.amount);
      }
      seen.set(site, p);
    }
    expect(MEGAPROJECTS.length).toBeGreaterThan(20);
  });
  test("every entry is complete and sourced", () => {
    const slugs = new Set<string>();
    for (const p of MEGAPROJECTS) {
      expect(slugs.has(p.slug)).toBe(false);
      slugs.add(p.slug);
      expect(p.slug).toMatch(/^[a-z0-9-]+$/);
      expect((US_STATES as readonly string[]).includes(p.state)).toBe(true);
      expect(MEGA_SECTORS[p.sector]).toBeTruthy();
      expect(p.source.url).toMatch(/^https:\/\//);
      if (p.supplierUrl) expect(p.supplierUrl.url).toMatch(/^https:\/\//);
      if (p.generalContractor?.url) expect(p.generalContractor.url).toMatch(/^https:\/\//);
      expect(p.checked).toMatch(/^2026-\d\d-\d\d$/);
      expect(p.summary.length).toBeGreaterThan(20);
      if (p.amount != null) expect(p.amount).toBeGreaterThan(1e6);
    }
  });
});

describe("homepage highlight and the 2026-11-07 additions", () => {
  test("newest entries lead the highlight; the 2026-11-07 projects are listed with their sources", () => {
    const top = featuredMegaprojects(MEGAPROJECTS, 4);
    expect(top).toHaveLength(4);
    const slugs = top.map((p) => p.slug);
    // Owner 2026-12-04 ("add this to megaprojects"): Andover Commons is the newest entry, so it leads,
    // ahead of the Petersburg casino added the day before.
    // Owner 2026-12-04 (WRIC link): the Richmond airport program, checked the same day and larger, leads.
    // Owner 2026-12-11 ("yes"): the RDU Terminal 2 expansion is the newest entry, so it leads.
    // 2026-12-13: three entries were re-checked against new reports (Lilly broke ground, the Lexington
    // incentives passed, Valero closed its purchase), so they are the most recently checked, largest first.
    // Owner 2026-12-15 ("yes"): LS Cable's two Chesapeake plants are the newest entries, so they lead.
    // Owner 2026-12-18 ("Yes"): the National Harbor Sphere was re-checked and its job counts added, so it leads.
    // Owner 2026-12-20 (Charlotte Business Journal post): Project RA in Gastonia is the newest entry, so it leads.
    // Owner 2026-12-20 (Newark Airport post): checked the same day as Project RA and smaller, so it is second.
    // Owner 2026-12-22 (GE Aerospace post): the Washington Court House engine plant is the newest entry, so it leads.
    // Owner 2026-12-23 (Triangle Business Journal post): the Raleigh Convention Center expansion is the newest entry, so it leads.
    // Owner 2026-12-26 (American Trades Index post): the Hawesville, KY data campus is the newest entry, so it leads.
    // Owner 2026-12-26 (Nashville To Do post): the Nashville East Bank arts center was added the same day; both lead.
    // Owner 2026-12-27 (Triangle Business Journal post, "yes"): Downtown South in Raleigh is the newest entry, so it leads.
    expect(slugs[0]).toBe("downtown-south-raleigh-nc");
    expect(slugs.slice(1, 3).sort()).toEqual(["terawulf-justified-data-campus-hawesville-ky", "tpac-east-bank-performing-arts-center-nashville-tn"]);
    // Owner 2026-12-23 (South Florida Business Journal post): Sunset Place, checked the same day with no dollar figure, is second.
    expect(slugs[3]).toBe("raleigh-convention-center-expansion-nc");
    // Sunset Place left the top four when Downtown South was added (2026-12-27).
    expect(slugs).not.toContain("sunset-place-redevelopment-south-miami-fl");
    // GE Aerospace left the top four when the Nashville arts center was added (2026-12-26).
    expect(slugs).not.toContain("ge-aerospace-edison-works-washington-court-house-oh");
    // Union Pacific's Rosenberg park left the top four when the Hawesville campus was added (2026-12-26).
    expect(slugs).not.toContain("union-pacific-mainline-texas-industrial-park-rosenberg-tx");
    // Project RA left the top four when Sunset Place was added.
    expect(slugs).not.toContain("project-ra-gastonia-nc");
    // The Von Braun Center left the top four when the Raleigh expansion was added.
    expect(slugs).not.toContain("von-braun-center-expansion-huntsville-al");
    // The Newark terminal left the top four when the Union Pacific park was added.
    expect(slugs).not.toContain("newark-airport-terminal-b-nj");
    // Owner 2026-12-20 (I-81 post): checked the same day, next by size; it left the top four when the GE plant was added.
    expect(slugs).not.toContain("i-81-ironto-south-widening-va");
    // The National Harbor Sphere left the top four when the Von Braun Center was added; it is still listed (checked below).
    expect(slugs).not.toContain("sphere-national-harbor-md");
    const sphere = MEGAPROJECTS.find((p) => p.slug === "sphere-national-harbor-md")!;
    expect([sphere.amount, sphere.jobs, sphere.state, sphere.generalContractor]).toEqual([1400000000, 4750, "MD", null]);
    // The I-70 project left the top four when the casino was added; it is still listed (checked below).
    expect(slugs).not.toContain("modot-improve-i70-kingdom-city-warrenton-mo");
    const i70 = MEGAPROJECTS.find((p) => p.slug === "modot-improve-i70-kingdom-city-warrenton-mo")!;
    expect([i70.amount, i70.sector, i70.source.url]).toEqual([583000000, "infrastructure", "https://www.modot.org/node/99519"]);
    expect(MEGA_SECTORS.infrastructure.label).toBe("Highways & infrastructure");
    const xom = MEGAPROJECTS.find((p) => p.slug === "exxonmobil-project-holly-port-allen-la")!;
    expect([xom.amount, xom.jobs, xom.state]).toEqual([250000000, 45, "LA"]);
  });

  test("Honda's Ohio hybrid assembly plant (announced 2026-11-09) is listed with its source", () => {
    const h = MEGAPROJECTS.find((p) => p.slug === "honda-ohio-assembly-oh")!;
    expect([h.company, h.state, h.sector, h.amount, h.jobs]).toEqual(["Honda", "OH", "automotive", 3000000000, 2000]);
    expect(h.source.url).toBe("https://www.cnbc.com/2026/11/09/honda-to-invest-3-billion-in-new-vehicle-assembly-plant-in-ohio.html");
  });

  test("LS Cable's two Chesapeake plants (owner 2026-12-15) are listed with their sources and no builder", () => {
    const m = MEGAPROJECTS.find((p) => p.slug === "ls-cable-advanced-materials-chesapeake-va")!;
    expect([m.amount, m.jobs, m.city, m.state, m.generalContractor]).toEqual([689000000, 430, "Chesapeake", "VA", null]);
    expect(m.source.url).toBe("https://www.wtkr.com/news/in-the-community/chesapeake/ls-cable-system-closes-on-86-acre-greenbrier-property-for-689m-chesapeake-manufacturing-complex");
    const g = MEGAPROJECTS.find((p) => p.slug === "ls-greenlink-submarine-cable-chesapeake-va")!;
    expect([g.amount, g.jobs, g.jobsNote, g.generalContractor]).toEqual([681000000, 330, "more than", null]);
    expect(g.source.url).toContain("businesswire.com/news/home/20240709376603");
  });
  test("Live! Casino & Hotel Virginia in Petersburg (owner 2026-12-03) is listed with its source", () => {
    const c = MEGAPROJECTS.find((p) => p.slug === "live-casino-hotel-petersburg-va")!;
    expect([c.city, c.state, c.sector, c.amount, c.jobs]).toEqual(["Petersburg", "VA", "entertainment", 1400000000, null]);
    expect(c.generalContractor?.name).toBe("AnderCorp");
    expect(c.source.url).toBe("https://richmondbizsense.com/2026/10/09/petersburg-casino-places-final-beam-announces-new-restaurants-for-1-4b-project");
  });

  test("RDU's Terminal 2 expansion (owner 2026-12-11) is listed with its source and who is building it", () => {
    const r = MEGAPROJECTS.find((p) => p.slug === "rdu-terminal-2-expansion-nc")!;
    expect([r.city, r.state, r.sector, r.amount, r.jobs]).toEqual(["Morrisville", "NC", "infrastructure", 138800000, null]);
    expect(r.generalContractor?.name).toBe("Balfour Beatty / Metcon");
    expect(r.amountNote).toContain("preliminarily approved");
    expect(r.source.url).toBe("https://amp.newsobserver.com/news/local/article318495370.html");
  });

  test("Andover Commons in Lexington (owner 2026-12-04) is listed with its source", () => {
    const a = MEGAPROJECTS.find((p) => p.slug === "andover-commons-lexington-ky")!;
    expect([a.company, a.city, a.state, a.sector, a.amount, a.jobs]).toEqual(["Anderson Communities", "Lexington", "KY", "housing", 420000000, null]);
    expect(a.generalContractor).toBeNull();
    expect(MEGA_SECTORS.housing.label).toBe("Housing & mixed-use");
  });
});

describe("lockMegaproject (owner 2026-12-04: the contractor and the sign-up link are for members)", () => {
  const { lockMegaproject } = require("./megaprojects");
  const withGc = MEGAPROJECTS.find((p) => p.generalContractor && p.supplierUrl) ?? MEGAPROJECTS.find((p) => p.generalContractor)!;
  test("a free visitor's copy has no contractor and no sign-up link, and says they exist", () => {
    const l = lockMegaproject(withGc);
    expect(l.generalContractor).toBeNull();
    expect(l.supplierUrl).toBeNull();
    expect(l.accessLocked).toBe(true);
    expect(l.contractorNamed).toBe(true);
    expect(l.signupLinked).toBe(!!withGc.supplierUrl);
    // The project, the money, the place and the news source stay public.
    expect([l.company, l.project, l.city, l.state, l.amount]).toEqual([withGc.company, withGc.project, withGc.city, withGc.state, withGc.amount]);
    expect(l.source).toEqual(withGc.source);
  });
  test("no locked entry repeats its contractor's name anywhere in its text", () => {
    for (const p of MEGAPROJECTS) {
      if (!p.generalContractor) continue;
      const l = lockMegaproject(p);
      const text = [l.summary, l.status, l.amountNote, l.jobsNote].join(" ");
      expect(text.includes(p.generalContractor.name)).toBe(false);
    }
  });
  test("a summary sentence that names the contractor is dropped whole, partners included", () => {
    const casino = MEGAPROJECTS.find((p) => p.slug === "live-casino-hotel-petersburg-va")!;
    const l = lockMegaproject(casino);
    expect(l.summary).not.toContain("the general contractor");
    expect(l.summary).not.toContain("Davis Brothers");
    expect(l.summary.length).toBeGreaterThan(40);
    expect(l.summary).not.toContain("are building it");
    expect(l.summary).toContain("Local Contractor & Vendor Fair");
  });
  test("a project with no announced contractor stays honest about it", () => {
    const none = MEGAPROJECTS.find((p) => !p.generalContractor)!;
    expect(lockMegaproject(none).contractorNamed).toBe(false);
  });
  test("the list is not a public file any more", () => {
    expect(existsSync(new URL("../../public/data/megaprojects.json", import.meta.url))).toBe(false);
  });
});

