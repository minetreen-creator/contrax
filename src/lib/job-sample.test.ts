import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { JOB_SAMPLE_BUTTON, JOB_SAMPLE_COUNT, JOB_SAMPLE_SMALL, JOB_SAMPLE_USED, jobSampleEmail, jobSampleHead, jobSampleLine, pickJobSample, type JobSampleRow } from "./job-sample";

// Owner 2026-12-26 ("3 job sample"): three current projects by email, once per address, then the $19 list.
const mk = (i: number, extra: Partial<JobSampleRow> = {}): JobSampleRow => ({ locality: "Atlanta, GA", title: `Job ${i}`, address: null, value: "60000", status: "Issued", applied: "2026-12-20", issued: null, owner: null, contractor: null, phone: null, designer: null, ...extra });

test("the sample is three projects, the ones with someone to call first", () => {
  const rows = [mk(1), mk(2, { contractor: "ACME BUILDERS INC", address: "1 Main St, Atlanta, GA" }), mk(3), mk(4, { contractor: "BETA CONSTRUCTION LLC", phone: "555-0100", address: "2 Main St, Atlanta, GA" }), mk(5, { owner: "GAMMA HOLDINGS LLC" })];
  expect(JOB_SAMPLE_COUNT).toBe(3);
  expect(pickJobSample(rows).map((r) => r.title)).toEqual(["Job 4", "Job 2", "Job 5"]);
});

test("the email shows the names, says how many more there are, and sells the $19 list", () => {
  const rows = [mk(1, { contractor: "ACME BUILDERS INC", phone: "555-0100", owner: "GAMMA HOLDINGS LLC", address: "1 Main St, Atlanta, GA", value: "2400000" }), mk(2), mk(3)];
  const m = jobSampleEmail({ market: "Dallas", trade: "electrical", matched: 2, rows, more: 44, total: 863 });
  expect(m.subject).toBe("Your 3 Dallas–Fort Worth jobs from Contrax");
  expect(m.text).toContain("Contractor: ACME BUILDERS INC, 555-0100 · Owner: GAMMA HOLDINGS LLC");
  expect(m.text).toContain("1 Main St, Atlanta, GA · $2,400,000 · Issued · filed 2026-12-20");
  expect(m.text).toContain("The public record names no company on this one.");
  expect(m.text).toContain("There are 44 more Dallas–Fort Worth projects from the last 30 days on the list, and 863 in all.");
  expect(m.text).toContain("$19, one payment. https://www.contrax.company/projects/dallas?source=job_sample");
  expect(m.text).toContain("your trade is Electrical, so these are picked from the projects that name it");
  expect(m.text).toContain("203 Homestead Dr, Colonial Heights, VA 23834");
  expect(jobSampleEmail({ market: "Dallas", trade: "electrical", matched: 0, rows, more: 0, total: 3 }).text).toContain("No current Dallas–Fort Worth project names it in the scope");
});

test("nothing in the sample says free or cancel anytime, and it is one per address", () => {
  const all = [JOB_SAMPLE_BUTTON, JOB_SAMPLE_SMALL, JOB_SAMPLE_USED, jobSampleHead("Miami"), jobSampleLine("Miami"), jobSampleEmail({ market: "Miami", trade: "", matched: 0, rows: [mk(1)], more: 1, total: 2 }).text].join(" ").toLowerCase();
  expect(all).not.toMatch(/\bfree\b/);
  expect(all).not.toContain("cancel anytime");
  expect(JOB_SAMPLE_SMALL).toContain("One time per email address");
  const server = readFileSync("src/lib/job-sample.server.ts", "utf8");
  expect(server).toContain("email TEXT NOT NULL UNIQUE");
  expect(server).toContain("ON CONFLICT (email) DO NOTHING RETURNING id");
  expect(readFileSync("src/routes/api/job-sample.ts", "utf8")).toContain('checkIpLimit(request, "job_sample_ip", 3, 86400)');
});

test("with no city chosen the box says your city and asks for one (homepage, pricing page)", () => {
  expect(jobSampleHead("")).toBe("See 3 real jobs in your city before you pay");
  expect(jobSampleLine("")).toContain("3 current projects from your city's list");
  for (const f of ["src/components/HomePrivate.tsx", "src/routes/private-projects.tsx", "src/routes/pricing/index.tsx", "src/routes/for.$trade.tsx", "src/routes/projects.$market.tsx", "src/routes/for.$trade_.$market.tsx"]) expect([f, readFileSync(f, "utf8").includes("<JobSample ")]).toEqual([f, true]);
});

// Owner 2026-12-26 (a homepage review he passed along): the $19 box stands alone at the top, its button
// names the city's live count, the hero quotes $19 only, and the sample cards carry a stage badge.
test("homepage review fixes: sample below the look at the list, live count in the button, stage badges", async () => {
  const home = readFileSync("src/components/HomePrivate.tsx", "utf8");
  expect(home.indexOf("<JobSample ")).toBeGreaterThan(home.indexOf('id="home-private-sample"'));
  expect(home.slice(0, home.indexOf('id="home-private-sample"'))).not.toContain("PRIVATE_PLAN_FROM}. A new list every Monday");
  const { passButtonWithCount } = await import("./private-list");
  expect(passButtonWithCount("Dallas", 863)).toBe("See 863 Dallas–Fort Worth jobs for 14 days: $19 (comes off your first month if you stay) →");
  expect(passButtonWithCount("Dallas", null)).toBeNull();
  expect(passButtonWithCount("", 863)).toBeNull();
  expect(readFileSync("src/components/PassQuick.tsx", "utf8")).toContain("passButtonWithCount(market, total) ?? PASS_QUICK_BUTTON");
  const { sampleStage } = await import("./private-samples");
  expect(sampleStage("Issued, permit issued December 8").label).toBe("Permit issued");
  expect(sampleStage("Under review, filed December 3").label).toBe("Permit filed");
  expect(sampleStage("Rezoning approved in November, opening planned for 2028")).toEqual({ label: "Early stage · still on paper", early: true });
  expect(sampleStage("Filed December 3", true).early).toBe(true);
});

import { JOB_FOLLOWUP_AFTER_DAYS, jobFollowupEmail } from "./job-sample";
describe("the one follow-up to a sample (owner 2026-12-26)", () => {
  const base = { market: "Dallas", trade: "painting", month: 120, total: 878, token: "a".repeat(48) };
  test("goes out two days later, with counts, one buy link, an unsubscribe and the address", () => {
    expect(JOB_FOLLOWUP_AFTER_DAYS).toBe(2);
    const m = jobFollowupEmail({ ...base, fresh: 41, freshTrade: 6 });
    expect(m.subject).toBe("41 new Dallas–Fort Worth projects since your 3 jobs");
    expect(m.text).toContain("41 more projects have been added");
    expect(m.text).toContain("$19");
    expect(m.text).toContain("/projects/dallas?source=job_sample_followup");
    expect(m.text).toContain(m.unsubscribe);
    expect(m.text).toContain("Colonial Heights, VA 23834");
  });
  test("with nothing new it gives the list size instead of a made-up number", () => {
    const m = jobFollowupEmail({ ...base, fresh: 0, freshTrade: 0 });
    expect(m.subject).toBe("The rest of the Dallas–Fort Worth list");
    expect(m.text).toContain("878 projects right now");
  });
  test("never says free or cancel anytime", () => {
    const t = jobFollowupEmail({ ...base, fresh: 3, freshTrade: 1 }).text.toLowerCase();
    expect(t).not.toContain("free");
    expect(t).not.toContain("cancel anytime");
  });
});
