import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { clearCheckoutStarted, rememberCheckoutStarted, RESUME_WINDOW_MS, startedCheckoutPlan } from "./checkout-resume";

// Owner 2026-11-08: someone who opened the $5 checkout, backed out and signed up should be offered it again.
function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}

describe("resuming a started checkout", () => {
  test("remembered for 48 hours, then forgotten; cleared on purpose", () => {
    const s = memory();
    const t = Date.parse("2026-11-08T14:57:00Z");
    rememberCheckoutStarted("starter", t, s);
    expect(startedCheckoutPlan(t + 60_000, s)).toBe("starter");
    expect(startedCheckoutPlan(t + RESUME_WINDOW_MS + 1, s)).toBeNull();
    clearCheckoutStarted(s);
    expect(startedCheckoutPlan(t + 60_000, s)).toBeNull();
  });

  test("bad or missing storage never throws", () => {
    const s = memory();
    s.setItem("contrax_checkout_started", "{not json");
    expect(startedCheckoutPlan(Date.now(), s)).toBeNull();
    expect(startedCheckoutPlan(Date.now(), null)).toBeNull();
  });

  test("checkout remembers the plan; the Basic bar offers one-tap resume; success clears it", () => {
    expect(readFileSync(new URL("./checkout.ts", import.meta.url), "utf8")).toContain("rememberCheckoutStarted(planTier)");
    const bar = readFileSync(new URL("../components/BasicUpgradeBar.tsx", import.meta.url), "utf8");
    expect(bar).toContain("Your account is ready. Finish your $");
    expect(bar).toContain('redirectToCheckout("starter")');
  });
});

describe("back to the list after paying (owner 2026-12-03)", () => {
  const mem = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  };
  test("a list page is remembered for six hours and then forgotten", async () => {
    const { rememberListPage, checkoutListToOpen, clearCheckoutList } = await import("./checkout-resume");
    const s = mem();
    rememberListPage("/contracts-in/california/construction", 1_000, s);
    expect(checkoutListToOpen(1_000 + 60_000, s)).toBe("/contracts-in/california/construction");
    expect(checkoutListToOpen(1_000 + 7 * 3_600_000, s)).toBeNull();
    clearCheckoutList(s);
    expect(checkoutListToOpen(2_000, s)).toBeNull();
  });
  test("only our own list pages are stored or opened", async () => {
    const { rememberListPage, checkoutListToOpen } = await import("./checkout-resume");
    const s = mem();
    for (const bad of ["https://evil.example/contracts-in/x", "//evil.example", "/contracts-in/../admin", "/upgrade", "/contracts-in/texas/hvac?next=//x"]) {
      rememberListPage(bad, 1_000, s);
      expect(checkoutListToOpen(1_500, s)).toBeNull();
    }
    s.setItem("contrax.checkoutList", JSON.stringify({ path: "https://evil.example", at: 1_000 }));
    expect(checkoutListToOpen(1_500, s)).toBeNull();
    rememberListPage("/contracts-in/south-carolina", 1_000, s);
    expect(checkoutListToOpen(1_500, s)).toBe("/contracts-in/south-carolina");
  });
  test("the paid page prefers the bid, then the list, then the dashboard", () => {
    const page = require("node:fs").readFileSync(new URL("../routes/post-checkout.tsx", import.meta.url), "utf8") as string;
    expect(page.indexOf("if (bidToOpen)")).toBeLessThan(page.indexOf("checkoutListToOpen()"));
    expect(page.indexOf("checkoutListToOpen()")).toBeLessThan(page.indexOf("navigate({ to: getRedirectTarget(result.plan) })"));
  });
});
