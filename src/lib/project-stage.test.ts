import { expect, test } from "bun:test";
import { STAGES, standardStage, ROLES_NOTE } from "./project-stage";
import { LIST_CSV_HEAD, listCsv, listEmail, weekSummary, type ListRow } from "./private-delivery";

test("every project gets one of the seven fixed stage names", () => {
  const cases: [Parameters<typeof standardStage>[0], string][] = [
    [{ kind: "plan", status: "Registered with the state; work starts 3/1/2027" }, "Early planning"],
    [{ kind: "plan", status: "Under Review" }, "Approval pending"],
    [{ kind: "plan", status: "Final site plan under review" }, "Approval pending"],
    [{ kind: "plan", status: "Approved" }, "Approved"],
    [{ kind: "plan", status: "Approval pending" }, "Approval pending"],
    [{ kind: "plan", status: "Withdrawn" }, "Completed or inactive"],
    [{ kind: "permit", status: "Routed for Review", issued: null }, "Permit filed"],
    [{ kind: "permit", status: "Permit issued", issued: "2026-12-18" }, "Permit issued"],
    [{ kind: "permit", status: null, issued: "2026-12-18" }, "Permit issued"],
    [{ kind: "permit", status: "Inspections in progress", issued: "2026-10-01" }, "Under construction"],
    [{ kind: "permit", status: "Finaled", issued: "2026-10-01" }, "Completed or inactive"],
    [{ kind: "permit", status: "Expired", issued: null }, "Completed or inactive"],
    [{ status: null, issued: null }, "Permit filed"],
  ];
  for (const [row, want] of cases) expect(standardStage(row)).toBe(want as never);
  for (const [row] of cases) expect(STAGES).toContain(standardStage(row));
});

test("the spreadsheet has a stage column and the list email says who is who", () => {
  const row: ListRow = { locality: "Raleigh, NC", title: "Office fit-out", address: "1 Main St", value: null, sqft: null, status: "Routed for Review", applied: "2026-11-01", issued: null, owner: null, contractor: "Acme Builders", phone: null, designer: null, kind: "permit" };
  expect(LIST_CSV_HEAD.split(",")).toContain("stage");
  expect(listCsv([row]).split("\r\n")[1]).toContain(",Permit filed,Routed for Review,");
  const mail = listEmail({ first: true, planName: "Single Market", markets: "Raleigh", rows: [row], shown: 1, builders: [] });
  expect(mail.text).toContain(ROLES_NOTE);
  expect(mail.text).toContain("Stage: Permit filed");
  expect(ROLES_NOTE).toContain("not always the company that hires subcontractors");
});

test("the Monday email opens with what changed, and the first and daily emails do not", () => {
  const row: ListRow = { locality: "Orlando, FL", title: "Tenant build-out", address: "1 Main St", value: null, sqft: null, status: "In Review", applied: "2026-12-20", issued: null, owner: null, contractor: "Acme Builders LLC", phone: null, designer: null, kind: "permit" };
  expect(weekSummary(18, 7, 4)).toBe("THIS WEEK AT A GLANCE: 18 new projects · 7 changed stage · 4 now name a contractor");
  expect(weekSummary(1, 1, 1)).toBe("THIS WEEK AT A GLANCE: 1 new project · 1 changed stage · 1 now names a contractor");
  const base = { planName: "Single Market", markets: "Orlando", rows: [row], shown: 1, builders: [] };
  const monday = listEmail({ ...base, first: false, moved: [row], named: [row] }).text;
  expect(monday).toContain("THIS WEEK AT A GLANCE: 1 new project · 1 changed stage · 1 now names a contractor");
  expect(monday).toContain("BUILDER NOW NAMED");
  expect(monday.indexOf("THIS WEEK AT A GLANCE")).toBeLessThan(monday.indexOf("Your plan:"));
  expect(listEmail({ ...base, first: true }).text).not.toContain("THIS WEEK AT A GLANCE");
  expect(listEmail({ ...base, first: false, daily: true }).text).not.toContain("THIS WEEK AT A GLANCE");
});
