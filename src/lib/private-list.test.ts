import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PRIVATE_LIST_CENTS, PRIVATE_LIST_PRICE, PRIVATE_LIST_TERMS, privateListOwnerNotice, privateListWelcome, tradeFirst, privateTrade, privateRenewalNotice } from "./private-list";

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

import { PRIVATE_NEW_STATES_EARLY as NEW_EARLY, PRIVATE_EARLY_COUNT as EARLY, PRIVATE_NAMED_COUNT as NAMED, PRIVATE_SAMPLE as SAMPLE, PRIVATE_STARTING_COUNT as STARTING, PRIVATE_TOTAL_COUNT as TOTAL } from "./private-list-sample";
import { readFileSync as read3 } from "node:fs";

test("the page's counts add up and do not claim a name or a builder decision where the record has none", () => {
  expect(EARLY).toBe(SAMPLE.length + 32 + NEW_EARLY);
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
  expect(EARLY).toBe(SAMPLE.length + 32 + NEW_EARLY);
});

test("private jobs lead the homepage, above the government headline (owner 2026-12-20)", () => {
  const home = read3(new URL("../components/HomeV3.tsx", import.meta.url), "utf8");
  const lead = home.indexOf("<HomePrivateProjects lead />");
  expect(lead).toBeGreaterThan(-1);
  expect(lead).toBeLessThan(home.indexOf('aria-labelledby="home-v3-title"'));
  expect(home).toContain("COMING_SOON_PATH");
});

import { PRIVATE_MARKETS, PRIVATE_MARKETS_LINE, PRIVATE_PLANS, privateMarkets, privatePlan, privatePlanLine, privatePlanMarkets, privatePlanTerms } from "./private-list";

test("plans by market: Single Market $49, Multi-Market $129 (up to four), All-Access $249 (owner 2026-12-20)", () => {
  expect(PRIVATE_PLANS.map((p) => [p.name, p.cents, p.markets])).toEqual([["Single Market", 4900, 1], ["Multi-Market", 12900, 4], ["All-Access", 24900, 0]]);
  expect(privatePlan("nonsense").id).toBe("one");
  expect(PRIVATE_MARKETS.length).toBe(45);
  expect(PRIVATE_MARKETS_LINE).toBe("Pick from: Virginia · Maryland · Washington, DC · New Jersey · New York City · Philadelphia · Raleigh · Miami · Orlando · Boston · Charlotte · Birmingham · Seattle · San Francisco · Los Angeles · San Diego · Sacramento · Portland, OR · Nashville · Louisville · Columbus, OH · Cleveland · Knoxville · Cincinnati · Austin · Dallas–Fort Worth · Houston · Chicago · Detroit · Atlanta · Denver · Chattanooga · Phoenix · Minneapolis · Kansas City · Tucson · Las Vegas · San Jose · South Carolina · Louisiana · Little Rock · Pittsburgh · Sioux Falls · Fargo · Madison");
  expect(privateMarkets(["Miami", "Atlantis", "Virginia", "Miami"])).toEqual(["Virginia", "Miami"]);
  expect(privateMarkets("New York City; New Jersey; Philadelphia")).toEqual(["New Jersey", "New York City", "Philadelphia"]);
  expect(privatePlanMarkets(privatePlan("one"), ["Orlando"])).toEqual(["Orlando"]);
  expect(privatePlanMarkets(privatePlan("one"), ["Orlando", "Miami"])).toBeNull();
  expect(privatePlanMarkets(privatePlan("one"), [])).toBeNull();
  expect(privatePlanMarkets(privatePlan("four"), ["Virginia", "Maryland", "Washington, DC"])?.length).toBe(3);
  expect(privatePlanMarkets(privatePlan("four"), ["Virginia", "Maryland", "Washington, DC", "Raleigh", "Miami"])).toBeNull();
  expect(privatePlanMarkets(privatePlan("all"), ["Virginia"])).toEqual([]);
  expect(privatePlanTerms(privatePlan("four"))).toBe("$129 a month until you cancel. Monthly payments are not refunded.");
  for (const p of PRIVATE_PLANS) {
    expect(p.gets.join(" ")).toContain("owner, contractor and phone number, wherever the record gives them");
    expect(`${p.covers} ${p.gets.join(" ")}`).not.toMatch(/cancel anytime|\bfree\b|guarantee/i);
  }
});

test("the owner's notice and the welcome say which plan and markets", () => {
  expect(privatePlanLine("one", "Orlando")).toBe("Plan: Single Market ($49 a month), markets: Orlando");
  expect(privatePlanLine("four", "Virginia; Maryland; Washington, DC")).toBe("Plan: Multi-Market ($129 a month), markets: Virginia, Maryland, Washington, DC");
  expect(privatePlanLine("one", null)).toContain("not chosen");
  expect(privatePlanLine("all", null)).toBe("Plan: All-Access ($249 a month), every market");
  expect(privateListOwnerNotice("started", "cs_1", "a@b.co", privatePlanLine("four", "Virginia; Maryland")).subject).toBe("Paid: Private Projects List (Multi-Market ($129 a month))");
  expect(privateListWelcome("one", "Orlando").text).toContain("Your plan: Single Market: Orlando.");
  expect(privateListWelcome("all").text).toContain("Your plan: All-Access, every market.");
  expect(privateListWelcome("four", "Virginia; Maryland").text).toContain("$129 a month until you cancel");
  expect(privateListWelcome("one", "Orlando").text).toContain("Where the record names the owner or the contractor, the list does too");
});

test("the pricing page sells the three plans and the checkout takes the plan", () => {
  const pricing = readFileSync("src/routes/pricing/index.tsx", "utf8");
  expect(pricing).toContain("if (PRIVATE_PRICING_LIVE) {");
  expect(pricing).toContain('<PrivatePlans where="pricing" />');
  expect(readFileSync("src/routes/api/private-list/checkout.ts", "utf8")).toContain("plan: body?.plan");
  // Owner 2026-12-20: the same plan can be paid yearly at ten months' price.
  expect(readFileSync("src/lib/private-list.server.ts", "utf8")).toContain("unit_amount: yearly ? privateYearlyCents(plan) : plan.cents");
  // Owner 2026-12-23 ("yes"): the city list no longer repeats in the cards; the pickers show it, and the four-market picker opens on a tap.
  expect(readFileSync("src/components/PrivatePlans.tsx", "utf8")).not.toContain("{PRIVATE_MARKETS_LINE}");
  expect(readFileSync("src/components/PrivatePlans.tsx", "utf8")).toContain("{fourPickerLabel(four)}");
  expect(readFileSync("src/routes/api/private-list/checkout.ts", "utf8")).toContain("markets: body?.markets");
});

import { PRIVATE_LIVE_STATES, PRIVATE_SEABOARD_LINE } from "./private-list";

test("the coast-to-coast line (owner 2026-12-21: West Coast added) says where the list is going and where it is live today (owner 2026-12-20)", () => {
  expect(PRIVATE_SEABOARD_LINE).toContain("Coast to coast");
  // Owner 2026-12-21: the old government pages send a visitor with no account to the private list.
  for (const f of ["copilot.tsx", "score.tsx", "radar.tsx", "demo/index.tsx", "contracts-ending/$state.$trade.tsx", "contracts-ending/index.tsx"]) expect([f, readFileSync(`src/routes/${f}`, "utf8").includes("beforeLoad: () => sendVisitorsToList(),")]).toEqual([f, true]);
  // Owner 2026-12-21: a visitor with no account never sees the dropped government plans on /upgrade.
  expect(readFileSync("src/routes/upgrade.tsx", "utf8")).toContain("if (!base.signedIn) throw redirect({ href: PRIVATE_LIST_PATH, statusCode: 302 });");
  expect(PRIVATE_SEABOARD_LINE).toContain(`${PRIVATE_MARKETS.length} markets`);
  for (const region of ["East Coast: ", " | South and Midwest: ", " | Texas: ", " | West Coast: "]) expect(PRIVATE_LIVE_STATES).toContain(region);
  for (const market of PRIVATE_MARKETS) expect(PRIVATE_LIVE_STATES).toContain(market === "Birmingham" ? "Birmingham, AL" : market === "Henderson, NV" ? "Las Vegas" : market === "New Orleans" ? "Louisiana" : market);
  expect(PRIVATE_SEABOARD_LINE).toContain(`Live today: ${PRIVATE_LIVE_STATES}.`);
  for (const place of ["New Jersey", "New York City", "Philadelphia", "Miami", "Orlando", "Boston", "Seattle", "San Francisco", "Los Angeles", "San Diego"]) expect(PRIVATE_LIVE_STATES).toContain(place);
  for (const f of ["src/components/HomePrivate.tsx", "src/routes/private-projects.tsx", "src/routes/pricing/index.tsx"]) expect(readFileSync(f, "utf8")).toContain("<SeaboardLine />");
});

import { PRIVATE_PLANS as YEAR_PLANS, privatePlanTerms as yearTerms, privateYearlyCents, privateYearlyPrice } from "./private-list";

test("the yearly plan costs ten months and says so (owner 2026-12-20)", () => {
  expect(YEAR_PLANS.map(privateYearlyCents)).toEqual([49000, 129000, 249000]);
  expect(YEAR_PLANS.map(privateYearlyPrice)).toEqual(["$490 a year", "$1,290 a year", "$2,490 a year"]);
  expect(yearTerms(YEAR_PLANS[0], true)).toBe("$490 a year until you cancel: two months free compared with paying monthly. Yearly payments are not refunded.");
  expect(yearTerms(YEAR_PLANS[0])).toBe("$49 a month until you cancel. Monthly payments are not refunded.");
});

// Owner 2026-12-20, from the competitor review: trade matching and a renewal warning.
test("a picked trade puts the projects that name it first, and an unknown trade changes nothing", () => {
  const rows = [{ title: "Alteration · Office fit-out" }, { title: "New roof on warehouse" }, { title: "Retail shell" }, { title: "Re-roof and gutters" }];
  const r = tradeFirst(rows, "roofing");
  expect(r.matched).toBe(2);
  expect(r.rows.map((x) => x.title)).toEqual(["New roof on warehouse", "Re-roof and gutters", "Alteration · Office fit-out", "Retail shell"]);
  expect(tradeFirst(rows, "underwater-basket-weaving")).toEqual({ rows, matched: 0 });
  expect(privateTrade("hvac")).toBe("hvac");
  expect(privateTrade("<script>")).toBe("");
});

test("the renewal note names the date and the price, says how to stop it, and never says cancel anytime", () => {
  const n = privateRenewalNotice("one", "November 28, 2027");
  expect(n.subject).toBe("Your Contrax yearly plan renews on November 28, 2027");
  expect(n.text).toContain("$490 a year");
  expect(n.text).toContain("reply to this email before November 28, 2027");
  expect(n.text.toLowerCase()).not.toContain("cancel anytime");
});

test("the 14-day pass: $19 one time, one market, real names, no renewal (owner 2026-12-21)", async () => {
  const m = await import("./private-list");
  expect([m.PRIVATE_PASS_CENTS, m.PRIVATE_PASS_DAYS]).toEqual([1900, 14]); // owner 2026-12-27 ("do 1 now"): 14 days, still $19
  expect(m.PRIVATE_PASS_TERMS).toContain("does not renew");
  expect(m.PRIVATE_PASS_TERMS).not.toMatch(/cancel anytime|free/i);
  expect(m.passActive("2026-12-21T12:00:00Z", new Date("2027-01-04T11:00:00Z"))).toBe(true);
  expect(m.passActive("2026-12-21T12:00:00Z", new Date("2027-01-04T13:00:00Z"))).toBe(false);
  const w = m.privateListWelcome("one", "Chicago", "pass");
  expect(w.subject).toBe("Your Contrax 14-Day Pass");
  expect(w.text).toContain("Your market: Chicago.");
  expect(w.text).toContain("does not renew");
  expect(m.privateListWelcome("one", "Chicago").text).toContain("Your plan: Single Market: Chicago.");
  const server = readFileSync("src/lib/private-list.server.ts", "utf8");
  expect(server).toContain('mode: "payment"');
  expect(server).toContain("unit_amount: PRIVATE_PASS_CENTS");
  expect(server).toContain("await sendDueLists(new Date(), false, session.id);");
  const send = readFileSync("src/lib/private-delivery.server.ts", "utf8");
  expect(send).toContain(`s.billing === "pass" && s.last_sent_at != null && !passActive(s.started_at, now)`);
  expect(readFileSync("src/components/PrivatePlans.tsx", "utf8")).toContain("body: JSON.stringify({ pass: true, markets: [passMarket], trade })");
  expect(readFileSync("src/routes/api/admin/private-board.ts", "utf8")).toContain("CASE WHEN billing = 'pass' THEN 'pass' ELSE plan END AS plan");
});

test("the pass credit: $19 off the first month of a monthly plan, once, inside the 14 days (owner 2026-12-21, \"Build it\")", async () => {
  const m = await import("./private-list");
  expect(m.PRIVATE_PASS_CREDIT_LINE).toContain("using the upgrade link in your pass email for $19 off your first month");
  expect(m.PRIVATE_PASS_CREDIT_LINE).toContain("credit applies to your next monthly charge");
  expect(m.passRefOk("cs_live_a1B2c3D4e5F6")).toBe(true);
  for (const bad of ["", "cs_", "x", "cs_live_a b", "cs_live_<script>", null, 7]) expect(m.passRefOk(bad)).toBe(false);
  expect(m.privateListWelcome("one", "Chicago", "pass", "cs_live_a1B2c3D4e5F6").text).toContain("https://www.contrax.company/pricing?pass=cs_live_a1B2c3D4e5F6");
  expect(m.privateListWelcome("one", "Chicago", "pass").text).toContain("contrax.company/pricing");
  const server = readFileSync("src/lib/private-list.server.ts", "utf8");
  expect(server).toContain("if (!yearly && passRefOk(choice.passRef)) {");
  expect(server).toContain('amount_off: PRIVATE_PASS_CENTS, currency: "usd", duration: "once", max_redemptions: 1');
  expect(server).toContain("await markPassCreditUsed(meta.pass_credit);");
  const store = readFileSync("src/lib/private-delivery.server.ts", "utf8");
  expect(store).toContain("billing = 'pass' AND credit_used_at IS NULL");
  expect(readFileSync("src/components/PrivatePlans.tsx", "utf8")).toContain("...(passRef ? { passRef } : {})");
});

test("the pass credit also finds the buyer by email and goes on the account; no refund is ever sent (owner 2026-12-21)", async () => {
  const m = await import("./private-list");
  const note = m.passCreditLaterNote();
  expect(note.text).toContain("comes off your next monthly charge automatically");
  expect(note.text).not.toMatch(/refund/i);
  expect(m.privateListWelcome("one", "Chicago", "pass", "cs_live_a1B2c3D4e5F6").text).toContain("comes off your second month");
  const server = readFileSync("src/lib/private-list.server.ts", "utf8");
  expect(server).toContain('createBalanceTransaction(customer, { amount: -PRIVATE_PASS_CENTS, currency: "usd", description: "14-Day Pass credit" }');
  expect(server.indexOf("await markPassCreditUsed(ref);")).toBeGreaterThan(server.indexOf("createBalanceTransaction(customer"));
  expect(server).toContain("private-pass-balance-${ref}");
  expect(server).not.toMatch(/refunds\.create/);
  expect(readFileSync("src/lib/private-delivery.server.ts", "utf8")).toContain("export async function openPassForEmail(email: string, now: Date)");
});

test("the all-markets report: $149 once, every market, sent once, no credit and no renewal (owner 2026-12-22)", async () => {
  const m = await import("./private-list");
  expect([m.PRIVATE_REPORT_CENTS, m.PRIVATE_REPORT_NAME]).toEqual([14900, "All-Markets Report"]);
  expect(m.PRIVATE_REPORT_TERMS).toMatch(/not refunded/);
  expect(m.PRIVATE_REPORT_TERMS).not.toMatch(/free|cancel anytime/i);
  const w = m.privateListWelcome("all", "", "report", "cs_test_1");
  expect(w.subject).toBe("Your Contrax All-Markets Report");
  expect(w.text).toContain("sent once and does not renew");
  expect(w.text).not.toContain("14-Day Pass");
  const fs = await import("node:fs");
  const server = fs.readFileSync("src/lib/private-list.server.ts", "utf8");
  expect(server).toContain("unit_amount: PRIVATE_REPORT_CENTS");
  expect(server).toContain("if (pass || report)");
  const delivery = fs.readFileSync("src/lib/private-delivery.server.ts", "utf8");
  expect(delivery).toContain(`s.billing === "report" && s.last_sent_at != null`);
  expect(fs.readFileSync("src/components/PrivatePlans.tsx", "utf8")).toContain("Get every market for $149");
});

test("the payment page no longer carries the no-refund sentence; the pricing page and the emails still do (owner 2026-12-22)", async () => {
  const m = await import("./private-list");
  const plan = m.PRIVATE_PLANS[0];
  for (const note of [m.PRIVATE_PASS_PAY_NOTE, m.PRIVATE_REPORT_PAY_NOTE, m.privatePlanPayNote(plan), m.privatePlanPayNote(plan, true)]) expect(note).not.toMatch(/refund/i);
  expect(m.PRIVATE_PASS_TERMS).toMatch(/not refunded/);
  expect(m.PRIVATE_REPORT_TERMS).toMatch(/not refunded/);
  expect(m.privatePlanTerms(plan)).toMatch(/not refunded/);
  expect(m.privateListWelcome("one", "Denver", "pass", "cs_test_1").text).toMatch(/not refunded/);
  const fs = await import("node:fs");
  const server = fs.readFileSync("src/lib/private-list.server.ts", "utf8");
  expect(server).not.toMatch(/custom_text: \{ submit: \{ message: (PRIVATE_PASS_TERMS|PRIVATE_REPORT_TERMS|privatePlanTerms)/);
  const box = fs.readFileSync("src/components/PrivatePlans.tsx", "utf8");
  expect(box).toContain("{PRIVATE_PASS_TERMS}");
  expect(box).toContain("{PRIVATE_REPORT_TERMS}");
});
test("the console names the plan each trip to checkout picked (owner 2026-12-22)", async () => {
  const b = await import("./private-board");
  expect(b.checkoutPicks([{ label: "one", n: 1 }, { label: "pass", n: 2 }, { label: null, n: 1 }])).toBe("2 × 14-Day Pass $19 · 1 × Single Market $49 · 1 × plan not recorded");
  expect(b.checkoutPicks([])).toBe("");
});

test("Dallas shows as Dallas–Fort Worth while its stored name and page address stay Dallas (owner 2026-12-23)", async () => {
  const l = await import("./private-list");
  const m = await import("./market-pages");
  expect(l.marketLabel("Dallas")).toBe("Dallas–Fort Worth");
  expect(l.marketLabel("Chicago")).toBe("Chicago");
  expect((l.PRIVATE_MARKETS as readonly string[]).includes("Dallas")).toBe(true);
  expect(m.marketHeading("Dallas")).toContain("Dallas–Fort Worth");
  expect(m.marketSlug("Dallas")).toBe("dallas");
  expect(m.marketPassHref("Dallas")).toContain("market=Dallas&");
});

test("the sign-in page offers the $19 pass with no account, above the form (owner 2026-12-23)", async () => {
  const { readFileSync } = await import("node:fs");
  const m = await import("./private-list");
  const page = readFileSync("src/routes/login.tsx", "utf8");
  expect(m.LOGIN_NO_ACCOUNT_LINE).toContain("do not need an account");
  expect(m.LOGIN_NO_ACCOUNT_LINE).toContain("$19");
  expect(m.LOGIN_NO_ACCOUNT_LINE).not.toMatch(/\bfree\b|cancel anytime/i);
  expect(page).toContain('<PassQuick where="login" />');
  expect(page.indexOf('<PassQuick where="login" />')).toBeLessThan(page.indexOf("Continue with Google"));
});

test("pricing page layout: one-line market summary and a closed four-market picker that names the picks (owner 2026-12-23)", async () => {
  const m = await import("./private-list");
  expect(m.PRICING_MARKETS_SUMMARY).toBe(`${m.PRIVATE_MARKETS.length} markets coast to coast. See them all`);
  expect(m.fourPickerLabel([])).toBe("Pick up to four markets");
  expect(m.fourPickerLabel(["Dallas", "New Orleans"])).toBe("2 of 4 picked: Dallas–Fort Worth, Louisiana");
  const { readFileSync } = await import("node:fs");
  expect(readFileSync("src/routes/pricing/index.tsx", "utf8")).toContain("{PRICING_MARKETS_SUMMARY}");
});

test("private checkout fulfills only settled payments and consumes deferred events", async () => {
  const { privateCheckoutPaymentAction } = await import("./private-list");
  expect(privateCheckoutPaymentAction("checkout.session.completed", "paid")).toBe("fulfill");
  expect(privateCheckoutPaymentAction("checkout.session.completed", "unpaid")).toBe("wait");
  expect(privateCheckoutPaymentAction("checkout.session.completed", "no_payment_required")).toBe("wait");
  expect(privateCheckoutPaymentAction("checkout.session.async_payment_succeeded", "paid")).toBe("fulfill");
  expect(privateCheckoutPaymentAction("checkout.session.async_payment_failed", "unpaid")).toBe("ignore");
  const server = readFileSync("src/lib/private-list.server.ts", "utf8");
  const handler = server.slice(server.indexOf("export async function handlePrivateListEvent"));
  expect(handler.indexOf("privateCheckoutPaymentAction(event.type, session.payment_status)")).toBeLessThan(handler.indexOf("await recordSubscriber("));
  expect(handler.indexOf("await recordSubscriber(")).toBeLessThan(handler.indexOf('await tellOwner("started"'));
  expect(handler).not.toContain("subscriber not recorded");
});

test("private subscriptions suspend when payment is overdue and resume only while active", async () => {
  const { privateSubscriptionDeliveryStatus } = await import("./private-list");
  expect(privateSubscriptionDeliveryStatus("active")).toBe("active");
  for (const status of ["past_due", "unpaid", "paused", "incomplete", "trialing"]) {
    expect(privateSubscriptionDeliveryStatus(status)).toBe("suspended");
  }
  expect(privateSubscriptionDeliveryStatus("canceled")).toBe("cancelled");
  expect(privateSubscriptionDeliveryStatus("incomplete_expired")).toBe("cancelled");
  const server = readFileSync("src/lib/private-list.server.ts", "utf8");
  expect(server).toContain("subscriptions.retrieve(subscriptionId)");
  expect(server).toContain("setPrivateSubscriberStatus(subscriptionId, privateSubscriptionDeliveryStatus(current.status))");
  expect(readFileSync("src/lib/private-delivery.server.ts", "utf8")).toContain("AND status IN ('active', 'suspended')");
});
