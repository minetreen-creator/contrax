import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PRIVATE_LIST_CENTS, PRIVATE_LIST_PRICE, PRIVATE_LIST_TERMS, privateListOwnerNotice, privateListWelcome } from "./private-list";

test("the private projects list is $99 a month and never says cancel anytime", () => {
  expect(PRIVATE_LIST_CENTS).toBe(9900);
  expect(PRIVATE_LIST_PRICE).toBe("$99 a month");
  const all = [PRIVATE_LIST_TERMS, privateListWelcome().text, readFileSync("src/routes/private-projects.tsx", "utf8")].join("\n");
  expect(all.toLowerCase()).not.toContain("cancel anytime");
  expect(PRIVATE_LIST_TERMS).toContain("not refunded");
});

test("the page gives nothing away and names no price but the list's", () => {
  const page = readFileSync("src/routes/private-projects.tsx", "utf8");
  expect(page).not.toMatch(/\bfree\b/i);
  expect(page).not.toContain("$149");
});

test("the owner hears about a new subscriber, a cancellation and a failed payment", () => {
  expect(privateListOwnerNotice("started", "cs_1", "a@b.co").subject).toContain("Paid");
  expect(privateListOwnerNotice("cancelled", "sub_1", null).text).toContain("cancelled");
  expect(privateListOwnerNotice("payment_failed", "in_1", null).text).toContain("payment failed");
});

test("the webhook hands this product's events to its own step before the plan flow", () => {
  expect(readFileSync("src/lib/stripe.ts", "utf8")).toContain("handlePrivateListEvent(event)");
});

import { PRIVATE_EARLY_COUNT as EARLY, PRIVATE_NAMED_COUNT as NAMED, PRIVATE_SAMPLE as SAMPLE, PRIVATE_STARTING_COUNT as STARTING, PRIVATE_TOTAL_COUNT as TOTAL } from "./private-list-sample";
import { readFileSync as read3 } from "node:fs";

test("the page's counts add up and do not claim a name or a builder decision where the record has none", () => {
  expect(EARLY).toBe(SAMPLE.length + 32);
  expect(TOTAL).toBe(EARLY + STARTING);
  expect(NAMED).toBeLessThan(STARTING);
  const page = read3(new URL("../routes/private-projects.tsx", import.meta.url), "utf8");
  const card = read3(new URL("../components/HomePrivateProjects.tsx", import.meta.url), "utf8");
  for (const src of [page, card]) {
    expect(src).not.toMatch(/who to call on each|Most have not picked|before the contractors are picked/);
    expect(src).toContain("PRIVATE_NAMED_COUNT");
  }
  expect(page).toContain("PRIVATE_COUNTS_AS_OF");
});

import { PRIVATE_STARTING_SAMPLE as STARTING_SAMPLE } from "./private-list-sample";

test("the Northern Virginia site filings on the page are described, not named, and are not counted twice", () => {
  expect(STARTING_SAMPLE.length).toBeGreaterThan(8);
  for (const r of STARTING_SAMPLE) {
    expect(`${r.what} ${r.where} ${r.stage}`).not.toMatch(/\bLLC\b|\bInc\b|Homes?,|\(\d{3}\)|\d{3}-\d{4}/);
    expect(r.where).not.toMatch(/\d/);
  }
  expect(EARLY).toBe(SAMPLE.length + 32);
});

test("private jobs lead the homepage, above the government headline (owner 2026-12-20)", () => {
  const home = read3(new URL("../components/HomeV3.tsx", import.meta.url), "utf8");
  const lead = home.indexOf("<HomePrivateProjects lead />");
  expect(lead).toBeGreaterThan(-1);
  expect(lead).toBeLessThan(home.indexOf('aria-labelledby="home-v3-title"'));
  expect(home).toContain("COMING_SOON_PATH");
});

import { PRIVATE_PLANS, privateArea, privateMetro, privatePlan, privatePlanLine, privatePlanTerms, privateState } from "./private-list";

test("plans by size: Metro $49, State $99, All States $249, names for $100 more (owner 2026-12-20)", () => {
  expect(PRIVATE_PLANS.map((p) => [p.name, p.cents])).toEqual([["Metro", 4900], ["State", 9900], ["All States", 24900]]);
  expect(privatePlan("metro").price).toBe("$49 a month");
  expect(privatePlan("nonsense").id).toBe("state");
  expect(privateMetro("Richmond area")).toBe("Richmond area");
  expect(privateMetro("Atlantis")).toBeNull();
  expect(privateState("New Jersey")).toBe("New Jersey");
  expect(privateState("Florida (Miami and Orlando)")).toBe("Florida (Miami and Orlando)");
  expect(privateState("Florida")).toBeNull();
  expect(privateArea(privatePlan("state"), "Richmond area")).toBeNull();
  expect(privateArea(privatePlan("all_states"), "Virginia")).toBeNull();
  expect(privatePlanTerms(privatePlan("state"))).toBe("$99 a month until you cancel. Monthly payments are not refunded.");
  // Names and phone numbers are in every plan (owner 2026-12-20, "yes"); the add-on is not sold.
  for (const p of PRIVATE_PLANS) expect(p.gets.join(" ")).toContain("owner, contractor and phone number, wherever the record gives them");
  for (const p of PRIVATE_PLANS) expect(`${p.covers} ${p.gets.join(" ")}`).not.toMatch(/cancel anytime|\bfree\b|guarantee/i);
});

test("the owner's notice says which plan and area; every buyer is told the names come where the record has them", () => {
  expect(privatePlanLine("metro", "Hampton Roads")).toBe("Plan: Metro ($49 a month), metro area: Hampton Roads");
  expect(privatePlanLine("state", "Virginia", "1")).toBe("Plan: State ($99 a month), state: Virginia");
  expect(privatePlanLine("state", null)).toContain("not chosen");
  expect(privatePlanLine("all_states", null)).toBe("Plan: All States ($249 a month)");
  expect(privateListOwnerNotice("started", "cs_1", "a@b.co", privatePlanLine("state", "Virginia", "1")).subject).toBe("Paid: Private Projects List (State ($99 a month))");
  expect(privateListWelcome("metro", "Hampton Roads").text).toContain("Your plan: Metro, Hampton Roads.");
  expect(privateListWelcome("state", "Virginia").text).toContain("Where the record names the owner or the contractor, the list does too");
  expect(privateListWelcome("state", "Virginia").text).toContain("$99 a month until you cancel");
  expect(privateListWelcome("state", "Virginia").text).toContain("Your plan: State, Virginia.");
});

test("the pricing page sells the three plans and the checkout takes the plan", () => {
  const pricing = readFileSync("src/routes/pricing/index.tsx", "utf8");
  expect(pricing).toContain("if (PRIVATE_PRICING_LIVE) {");
  expect(pricing).toContain('<PrivatePlans where="pricing" />');
  expect(readFileSync("src/routes/api/private-list/checkout.ts", "utf8")).toContain("plan: body?.plan");
  expect(readFileSync("src/lib/private-list.server.ts", "utf8")).toContain("unit_amount: plan.cents");
  expect(readFileSync("src/lib/private-list.server.ts", "utf8")).toContain("unit_amount: PRIVATE_NAMES_CENTS");
  expect(readFileSync("src/components/PrivatePlans.tsx", "utf8")).toContain("PRIVATE_STATES");
});

import { PRIVATE_LIVE_STATES, PRIVATE_SEABOARD_LINE } from "./private-list";

test("the Eastern Seaboard line says where the list is going and where it is live today (owner 2026-12-20)", () => {
  expect(PRIVATE_SEABOARD_LINE).toContain("entire Eastern Seaboard");
  expect(PRIVATE_SEABOARD_LINE).toContain(`Live today: ${PRIVATE_LIVE_STATES}.`);
  for (const place of ["New Jersey", "New York City", "Philadelphia", "Miami", "Orlando"]) expect(PRIVATE_LIVE_STATES).toContain(place);
  for (const f of ["src/components/HomePrivate.tsx", "src/routes/private-projects.tsx", "src/routes/pricing/index.tsx"]) expect(readFileSync(f, "utf8")).toContain("{PRIVATE_SEABOARD_LINE}");
});
