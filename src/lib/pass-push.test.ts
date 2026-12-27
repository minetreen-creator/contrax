import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { JOB_SAMPLE_OFF, PASS_PUSH_BUTTON, passPushHead } from "./job-sample";

describe("the $19 pass box replaces the three-job sample (owner 2026-12-26)", () => {
  test("the sample is off and the endpoint refuses before sending", () => {
    expect(JOB_SAMPLE_OFF).toBe(true);
    const api = readFileSync("src/routes/api/job-sample.ts", "utf8");
    expect(api.indexOf("JOB_SAMPLE_OFF) return")).toBeGreaterThan(-1);
    expect(api.indexOf("JOB_SAMPLE_OFF) return")).toBeLessThan(api.indexOf("sendJobSample"));
  });
  test("the box has no form and points at the pass", () => {
    const box = readFileSync("src/components/JobSample.tsx", "utf8");
    expect(box).not.toContain("<form");
    expect(box).not.toContain("fetch(");
    expect(box).toContain('href="/pricing#pass"');
    expect(PASS_PUSH_BUTTON).toContain("$19");
    expect(passPushHead("Dallas–Fort Worth")).toContain("Dallas–Fort Worth");
    expect(`${PASS_PUSH_BUTTON} ${passPushHead("")}`.toLowerCase()).not.toContain("free");
  });
});

describe("the pass buttons say the $19 is a credit, honestly (owner 2026-12-27)", () => {
  test("the credit is in the buttons and no page calls the pass risk-free or promises bid documents", async () => {
    const { PASS_CREDIT_TAIL } = await import("./private-list");
    const { projectPassCta } = await import("./project-pages");
    expect(PASS_PUSH_BUTTON).toContain(PASS_CREDIT_TAIL);
    expect(projectPassCta("Raleigh")).toBe("Unlock this project: the full Raleigh list for 14 days, $19 (comes off your first month if you stay)");
    const page = readFileSync("src/routes/projects.$market_.$project.tsx", "utf8");
    expect(page).toContain("{projectPassCta(data.market)}");
    for (const f of ["src/lib/private-list.ts", "src/lib/project-pages.ts", "src/lib/job-sample.ts", "src/lib/market-pages.ts", "src/components/PrivatePlans.tsx"]) {
      const text = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "").toLowerCase();
      expect(text).not.toContain("risk-free");
      expect(text).not.toContain("bid documents");
    }
  });
});
