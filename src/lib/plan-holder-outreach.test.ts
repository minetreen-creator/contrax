import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PLAN_HOLDER_SUBJECT, isSundayEastern, planHolderBody, planHolderFloor } from "./plan-holder-outreach";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("plan-holder email", () => {
  test("the count is rounded down so it stays true", () => {
    expect(planHolderFloor(274)).toBe(270);
    expect(planHolderFloor(270)).toBe(270);
    expect(planHolderFloor(9)).toBe(0);
  });
  test("it says how we got the name, links the list and states the price; no pressure wording", () => {
    const body = planHolderBody({ county: "Loudoun County", floor: 270, listUrl: "https://www.contrax.company/contracts-in/virginia/construction?oc=1", price: 19 }).join("\n");
    expect(PLAN_HOLDER_SUBJECT).toBe("More Virginia public jobs like the one you pulled plans for");
    expect(body).toContain("on Loudoun County's plan holders list");
    expect(body).toContain("more than 270 open construction bids in Virginia");
    expect(body).toContain("https://www.contrax.company/contracts-in/virginia/construction?oc=1");
    expect(body).toContain("It's $19 a month to open the documents");
    expect(body).not.toMatch(/cancel anytime|free|guarantee|last chance|act now/i);
  });
  test("nothing is queued on a Sunday, Eastern time", () => {
    expect(isSundayEastern(Date.parse("2026-12-13T12:00:00Z"))).toBe(true);
    expect(isSundayEastern(Date.parse("2026-12-14T04:30:00Z"))).toBe(true); // Sunday 11:30 PM Eastern
    expect(isSundayEastern(Date.parse("2026-12-14T12:30:00Z"))).toBe(false);
  });
  test("the job counts by default, refuses Sundays and never prints an address", () => {
    const job = read("../jobs/plan-holder-outreach.ts");
    expect(job).toContain('process.env.APPLY === "1"');
    expect(job.indexOf("isSundayEastern(Date.now())")).toBeLessThan(job.indexOf("queuePlanHolder({"));
    expect(job).not.toMatch(/console\.log\([^)]*\$\{email\}/);
    const wf = read("../../.github/workflows/plan-holder-outreach.yml");
    expect(wf).toContain('cron: "30 12 14 12 *"');
    expect(read("./outreach.ts")).toContain('i.kind === "planholder"');
  });
});
