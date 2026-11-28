import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { planBoughtOwnerAlert } from "./starter-pass";

// Owner 2026-11-28: a yearly Starter sold at 1 AM and nothing told him.
test("any other paid plan alerts the owner, with the plan and the amount", () => {
  const a = planBoughtOwnerAlert("buyer@example.com", { tier: "starter", interval: "year", amountCents: 9000 });
  expect(a.subject).toBe("💰 New Starter yearly: $90: buyer@example.com");
  expect(a.push.title).toBe("💰 New Starter yearly: $90");
  expect(a.push.body).toBe("buyer@example.com just bought Starter yearly for $90.");
  expect(a.push.url).toBe("/admin/live");
  const b = planBoughtOwnerAlert(null, { tier: "professional", interval: "month", amountCents: 7950 });
  expect(b.subject).toBe("💰 New Professional monthly: $79.50: (no email on the checkout)");
  expect(planBoughtOwnerAlert("x@y.z", {}).push.title).toBe("💰 New Plan");
});

test("the alert fires once per checkout, from the branch that used to stay silent", () => {
  const server = readFileSync(new URL("./starter-pass.server.ts", import.meta.url), "utf8");
  expect(server).toContain("await alertOwnerOfPlan(userId, session);");
  expect(server).toContain("INSERT INTO plan_purchase_alerts (session_id) VALUES (${session.id}) ON CONFLICT DO NOTHING RETURNING session_id");
  expect(server.indexOf("if (!claimed.length) return;")).toBeLessThan(server.indexOf("await sendOwnerAlert(planBoughtOwnerAlert("));
});
