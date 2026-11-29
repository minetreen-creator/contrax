import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { closedDoorHref, FREE_DOOR_CLOSED_NOTE, signupDoorOpen, signupPaidPlan } from "./signup-door";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

// Owner 2026-11-29: "close it".
test("a plain or Basic signup link is closed; a paid plan or the nonprofit application is open", () => {
  expect(signupDoorOpen({})).toBe(false);
  expect(signupDoorOpen({ plan: "basic" })).toBe(false);
  expect(signupDoorOpen({ plan: "basic", next: "/radar?first_run=1" })).toBe(false);
  expect(signupDoorOpen({ plan: "starter" })).toBe(true);
  expect(signupDoorOpen({ plan: "basic", next: "/upgrade?plan=professional" })).toBe(true);
  expect(signupDoorOpen({ plan: "basic", source: "nonprofit_apply" })).toBe(true);
  expect(signupDoorOpen({ plan: "basic", next: "/suppliers/join" })).toBe(true);
});

test("a closed link lands on the plan page, keeps the bid, and the page says why", () => {
  expect(closedDoorHref({})).toBe("/upgrade?plan=starter&from=free");
  expect(closedDoorHref({ bid: "2091466" })).toBe("/upgrade?plan=starter&from=free&bid=2091466");
  expect(closedDoorHref({ bid: "x" })).toBe("/upgrade?plan=starter&from=free");
  expect(FREE_DOOR_CLOSED_NOTE).toBe("Free accounts are closed to new signups. Starter opens every bid: $19 a month, or $90 a year.");
  expect(read("../routes/upgrade.tsx")).toContain("{FREE_DOOR_CLOSED_NOTE}");
  expect(read("../routes/upgrade.tsx")).not.toContain("Create my free account");
});

test("an open signup is for a paid plan, and Basic is offered only to a nonprofit applicant", () => {
  expect(signupPaidPlan({ plan: "basic", next: "/upgrade?plan=agency" })).toBe("agency");
  expect(signupPaidPlan({ plan: "professional" })).toBe("professional");
  expect(signupPaidPlan({ plan: "basic" })).toBe("starter");
  const page = read("../routes/signup.tsx");
  expect(page).toContain("if (!signupDoorOpen(search)) throw redirect({ href: closedDoorHref(search), statusCode: 302 });");
  expect(page).toContain('PLAN_OPTIONS.filter((opt) => freeAllowed || opt.slug !== "basic")');
});

test("Google and LinkedIn sign-in and the signup API make no new free account either", () => {
  for (const f of ["../routes/auth/google/callback.tsx", "../routes/auth/linkedin/callback.tsx"]) {
    const src = read(f);
    expect(src).toContain("if (userId === null && !allowNew) throw new Error(FREE_DOOR_CLOSED_ERROR);");
    expect(src).toContain("allowNew: signupDoorOpen({ next, plan })");
    expect(src).toContain("throw redirect({ href: FREE_DOOR_CLOSED_HREF });");
  }
  const api = read("../routes/api/signup.ts");
  expect(api).toContain("if (!signupDoorOpen({ plan: typeof body.plan === \"string\" ? body.plan : null, source: signupSource })) {");
  expect(api).toContain("{ status: 403 }");
});
