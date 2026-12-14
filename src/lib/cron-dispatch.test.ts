import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { DAILY_EMAILS_WORKFLOW, dispatchWorkflow, isAuthorizedCron, safeEqual } from "~/lib/cron-dispatch";

const req = (auth?: string) =>
  new Request("https://www.contrax.company/api/cron/daily-emails?slot=10", auth ? { headers: { authorization: auth } } : {});

describe("cron auth", () => {
  test("accepts only the exact Bearer secret", () => {
    expect(isAuthorizedCron(req("Bearer s3cret"), "s3cret")).toBe(true);
    expect(isAuthorizedCron(req("Bearer wrong!"), "s3cret")).toBe(false);
    expect(isAuthorizedCron(req("s3cret"), "s3cret")).toBe(false);
    expect(isAuthorizedCron(req(), "s3cret")).toBe(false);
  });
  test("fails closed when the secret is unset or empty", () => {
    expect(isAuthorizedCron(req("Bearer "), "")).toBe(false);
    expect(isAuthorizedCron(req("Bearer x"), undefined)).toBe(false);
  });
  test("a query-string token is never accepted", () => {
    const r = new Request("https://www.contrax.company/api/cron/daily-emails?token=s3cret");
    expect(isAuthorizedCron(r, "s3cret")).toBe(false);
  });
  test("safeEqual", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
});

describe("dispatchWorkflow", () => {
  test("POSTs the dispatch with ref, inputs and the token", async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const fake = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response(null, { status: 204 });
    }) as unknown as typeof fetch;
    const r = await dispatchWorkflow({ token: "tok", repo: "o/r", workflow: DAILY_EMAILS_WORKFLOW, inputs: { gated: "true" }, fetchImpl: fake });
    expect(r).toEqual({ ok: true, status: 204, detail: "dispatched" });
    expect(seen!.url).toBe("https://api.github.com/repos/o/r/actions/workflows/daily-emails.yml/dispatches");
    expect(seen!.init.method).toBe("POST");
    expect((seen!.init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    expect(JSON.parse(String(seen!.init.body))).toEqual({ ref: "main", inputs: { gated: "true" } });
  });
  test("reports GitHub errors and network failures without throwing", async () => {
    const denied = (async () => new Response("Bad credentials", { status: 401 })) as unknown as typeof fetch;
    expect(await dispatchWorkflow({ token: "x", repo: "o/r", workflow: "w.yml", fetchImpl: denied })).toEqual({ ok: false, status: 401, detail: "Bad credentials" });
    const down = (async () => { throw new Error("ECONNRESET"); }) as unknown as typeof fetch;
    expect(await dispatchWorkflow({ token: "x", repo: "o/r", workflow: "w.yml", fetchImpl: down })).toEqual({ ok: false, status: 0, detail: "ECONNRESET" });
  });
});

describe("wiring", () => {
  test("the build registers the morning email, bid sync, SAM import, checkout follow-up, Starter pass and Auto-Pilot crons", () => {
    const sh = readFileSync("build-vercel.sh", "utf8");
    const json = sh.slice(sh.indexOf("cat > .vercel/output/config.json <<'JSON'") + "cat > .vercel/output/config.json <<'JSON'".length);
    const cfg = JSON.parse(json.slice(0, json.indexOf("\nJSON")));
    expect(cfg.crons).toEqual([
      { path: "/api/cron/daily-emails", schedule: "*/30 10-15 * * *" },
      { path: "/api/cron/sync-bids?slot=weekday", schedule: "0 */4 * * 1-5" },
      { path: "/api/cron/sync-bids?slot=weekend", schedule: "0 15 * * 0,6" },
      { path: "/api/cron/sam-csv", schedule: "17 5 * * *" },
      { path: "/api/cron/checkout-followup", schedule: "23 */3 * * *" },
      { path: "/api/cron/starter-pass", schedule: "41 14 * * *" },
      { path: "/api/cron/autopilot", schedule: "*/30 8-10 * * *" },
      // Owner 2026-12-14: GitHub's schedule ran the outreach sender 12 to 17 hours late.
      { path: "/api/cron/outreach-send", schedule: "7 14 * * 1-5" },
    ]);
  });
  test("the GitHub workflow is a backup that runs the same once-a-day runner", () => {
    // Owner 2026-11-09: the emails are sent from Vercel; GitHub calls the same claimed runner.
    const wf = readFileSync(".github/workflows/daily-emails.yml", "utf8");
    expect(wf).toContain("run: bun run daily-emails");
    expect(wf).not.toContain("daily-emails-gate.sh");
  });
  test("Sync Bids is gated and the sync job waits on the gate", () => {
    const wf = readFileSync(".github/workflows/sync-bids.yml", "utf8");
    expect(wf).toContain("GATED: ${{ inputs.gated && 'true' || 'false' }}");
    expect(wf).toContain("needs: gate");
    expect(wf).toContain("if: needs.gate.outputs.run == 'true'");
    // The sync job keeps its name: the gate script looks it up by name.
    expect(wf).toContain("name: Run bid sync");
  });
});

describe("the outreach sender runs on time and never in the night (owner 2026-12-14)", () => {
  const { outreachSendAllowed, outreachSendHourOk } = require("./cron-dispatch");
  const at = (iso: string) => Date.parse(iso);
  test("working hours are 8 AM to 6 PM Eastern on weekdays", () => {
    expect(outreachSendHourOk(at("2026-12-14T14:07:00Z"))).toBe(true); // Monday 9:07 AM
    expect(outreachSendHourOk(at("2026-12-15T07:00:00Z"))).toBe(false); // Tuesday 2 AM
    expect(outreachSendHourOk(at("2026-12-14T22:59:00Z"))).toBe(true); // Monday 5:59 PM
    expect(outreachSendHourOk(at("2026-12-14T23:00:00Z"))).toBe(false); // Monday 6 PM
    expect(outreachSendHourOk(at("2026-12-12T15:00:00Z"))).toBe(false); // Saturday 10 AM
    expect(outreachSendHourOk(at("2026-07-06T12:30:00Z"))).toBe(true); // a summer Monday 8:30 AM
  });
  test("only GitHub's own late schedule is held back; the site's timer and a hand start always send", () => {
    const night = at("2026-12-15T07:00:00Z");
    expect(outreachSendAllowed("schedule", night)).toBe(false);
    expect(outreachSendAllowed("workflow_dispatch", night)).toBe(true);
    expect(outreachSendAllowed(undefined, night)).toBe(true);
    expect(outreachSendAllowed("schedule", at("2026-12-14T14:07:00Z"))).toBe(true);
  });
  test("the job checks before it sends, and the site starts the workflow", () => {
    const job = readFileSync("src/jobs/outreach-send.ts", "utf8");
    expect(job.indexOf("outreachSendAllowed(process.env.GITHUB_EVENT_NAME)")).toBeGreaterThan(0);
    expect(job.indexOf("outreachSendAllowed(process.env.GITHUB_EVENT_NAME)")).toBeLessThan(job.indexOf("issueSendTicket()"));
    expect(readFileSync("src/routes/api/cron/outreach-send.ts", "utf8")).toContain("OUTREACH_SEND_WORKFLOW");
  });
});
