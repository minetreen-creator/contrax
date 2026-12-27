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
    expect(box).not.toContain("/api/job-sample");
    expect(box).toContain('href="/pricing#pass"');
    expect(PASS_PUSH_BUTTON).toContain("$19");
    expect(passPushHead("Dallas–Fort Worth")).toContain("Dallas–Fort Worth");
    expect(`${PASS_PUSH_BUTTON} ${passPushHead("")}`.toLowerCase()).not.toContain("free");
  });
});
