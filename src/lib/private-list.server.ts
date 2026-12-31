/**
 * Private projects list: the Stripe subscription, its webhook steps and the emails (see
 * private-list.ts). Modelled on the Bid Desk: every event that carries this product is consumed
 * here, so a list subscriber is never treated as a plan member by the plan-tier flow.
 */
import { abandonAlert, saleAlert } from "./sale-alerts";
import { CHECKOUT_IMAGE, checkoutReturnUrls } from "./checkout-return";
import type Stripe from "stripe";
import { Resend } from "resend";
import { getStripe } from "./stripe";
import {
  PRIVATE_LIST_FIRST, PRIVATE_LIST_NAME, PRIVATE_LIST_PRODUCT, PRIVATE_PASS_CENTS, PRIVATE_PASS_DAYS, PRIVATE_PASS_NAME, PRIVATE_REPORT_CENTS, PRIVATE_REPORT_NAME, PRIVATE_REPORT_PAY_NOTE, PRIVATE_PASS_PAY_NOTE, privatePlanPayNote, passRefOk,
  passCreditLaterNote, privateListOwnerNotice, privateListWelcome, privatePlan, privatePlanLine, privatePlanMarkets, privateYearlyCents, type PrivateListMoment,
 privateTrade, PRIVATE_CHECKOUT_MINUTES, PRIVATE_RECOVERY_ON, privateRecoveryNote, privateBuyerEmail } from "./private-list";

import { boughtRecently, endSubscriber, markPassCreditUsed, openPassForEmail, passCreditOpen, recordSubscriber, sendDueLists } from "./private-delivery.server";

const OWNER = "contrax.companyllc@gmail.com";

/**
 * Opens a payment page that Stripe will report if it is left unfinished (see privateRecoveryNote).
 * The extra settings are tried first; if Stripe refuses them for any reason the page is opened
 * exactly as it was before, because a buyer who cannot reach the payment page is the worse outcome.
 */
async function openCheckout(stripe: Stripe, params: Stripe.Checkout.SessionCreateParams): Promise<Stripe.Checkout.Session> {
  try {
    return await openCheckoutOnce(stripe, params);
  } catch (e) {
    // An address Stripe will not take (ours is checked more loosely than theirs) must not cost the sale:
    // the page opens without it and the buyer types the address there, as before 2026-12-26.
    if (!params.customer_email) throw e;
    console.error("[private-list] payment page opened without the typed address:", (e as Error).message);
    const { customer_email: _dropped, ...rest } = params;
    void _dropped;
    return openCheckoutOnce(stripe, rest);
  }
}

async function openCheckoutOnce(stripe: Stripe, params: Stripe.Checkout.SessionCreateParams): Promise<Stripe.Checkout.Session> {
  if (!PRIVATE_RECOVERY_ON) return stripe.checkout.sessions.create(params);
  try {
    return await stripe.checkout.sessions.create({
      ...params,
      expires_at: Math.floor(Date.now() / 1000) + PRIVATE_CHECKOUT_MINUTES * 60,
      after_expiration: { recovery: { enabled: true } },
      consent_collection: { promotions: "auto" },
    });
  } catch (e) {
    console.error("[private-list] payment page opened without the unfinished-page settings:", (e as Error).message);
    return stripe.checkout.sessions.create(params);
  }
}

/**
 * The address typed into the buy box before the payment page opened (PRIVATE_EMAIL_NOTE). It fills
 * the payment page's email line, and the mark on the session says the buyer was told one reminder
 * follows an unfinished payment. Nothing is stored on the site: the address lives on the Stripe session.
 */
/** The buyer's visitor id for the payment's metadata, so the sale can be tied to the visit behind it (owner 2026-12-28). */
function visitorMeta(v: unknown): { visitor?: string } {
  return typeof v === "string" && /^[A-Za-z0-9-]{8,64}$/.test(v) ? { visitor: v } : {};
}

function askedEmail(v: unknown): { params: { customer_email?: string }; meta: { asked_email?: string } } {
  const email = privateBuyerEmail(v);
  return email ? { params: { customer_email: email }, meta: { asked_email: "1" } } : { params: {}, meta: {} };
}

/** The all-markets report: every market, one payment of $149, sent once (owner 2026-12-22). */
export async function createPrivateReportCheckout(choice: { trade?: unknown; email?: unknown; visitor?: unknown } = {}, stripe: Stripe = getStripe()): Promise<string> {
  const metadata: Record<string, string> = { product: PRIVATE_LIST_PRODUCT, plan: "all", billing: "report", ...(privateTrade(choice.trade) ? { trade: privateTrade(choice.trade) } : {}), ...askedEmail(choice.email).meta, ...visitorMeta(choice.visitor) };
  const session = await openCheckout(stripe, {
    mode: "payment",
    ...askedEmail(choice.email).params,
    metadata,
    payment_intent_data: { metadata },
    line_items: [{
      quantity: 1,
      price_data: {
        currency: "usd",
        unit_amount: PRIVATE_REPORT_CENTS,
        product_data: {
          images: [CHECKOUT_IMAGE],
          name: `${PRIVATE_LIST_NAME}: ${PRIVATE_REPORT_NAME}`,
          description: "Every private project in every market on the list, with the names the records give, emailed once as a spreadsheet. One payment, no renewal.",
        },
      },
    }],
    custom_text: { submit: { message: PRIVATE_REPORT_PAY_NOTE } },
    success_url: checkoutReturnUrls("report").success,
    cancel_url: checkoutReturnUrls("report").cancel,
  });
  if (!session.url) throw new Error("Checkout unavailable");
  return session.url;
}

/** The 14-day pass: one market, one payment of $19, nothing recurring (owner 2026-12-21). */
export async function createPrivatePassCheckout(choice: { markets?: unknown; trade?: unknown; email?: unknown; visitor?: unknown } = {}, stripe: Stripe = getStripe()): Promise<string> {
  const plan = privatePlan("one");
  const markets = privatePlanMarkets(plan, choice.markets);
  if (markets == null || markets.length !== 1) throw new Error("Pick your market");
  const metadata: Record<string, string> = { product: PRIVATE_LIST_PRODUCT, plan: plan.id, billing: "pass", markets: markets[0], ...(privateTrade(choice.trade) ? { trade: privateTrade(choice.trade) } : {}), ...askedEmail(choice.email).meta, ...visitorMeta(choice.visitor) };
  const session = await openCheckout(stripe, {
    mode: "payment",
    ...askedEmail(choice.email).params,
    metadata,
    payment_intent_data: { metadata },
    line_items: [{
      quantity: 1,
      price_data: {
        currency: "usd",
        unit_amount: PRIVATE_PASS_CENTS,
        product_data: {
          images: [CHECKOUT_IMAGE],
          name: `${PRIVATE_LIST_NAME}: ${PRIVATE_PASS_NAME} (${markets[0]})`,
          description: `Every private project in ${markets[0]} with the names the records give, emailed with a spreadsheet. ${PRIVATE_PASS_DAYS} days, one payment, no renewal.`,
        },
      },
    }],
    custom_text: { submit: { message: PRIVATE_PASS_PAY_NOTE } },
    success_url: checkoutReturnUrls("pass", markets).success,
    cancel_url: checkoutReturnUrls("pass", markets).cancel,
  });
  if (!session.url) throw new Error("Checkout unavailable");
  return session.url;
}

export async function createPrivateListCheckout(choice: { plan?: unknown; markets?: unknown; yearly?: unknown; trade?: unknown; passRef?: unknown; email?: unknown; visitor?: unknown } = {}, stripe: Stripe = getStripe()): Promise<string> {
  const yearly = choice.yearly === true;
  // The 14-day pass credit (owner 2026-12-21): $19 off the first month, once, for a pass still inside its days.
  // Monthly plans only. A reference that is unknown, used or past its days simply earns nothing.
  let credit: string | null = null;
  if (!yearly && passRefOk(choice.passRef)) {
    try {
      if (await passCreditOpen(choice.passRef, new Date())) {
        const coupon = await stripe.coupons.create({ amount_off: PRIVATE_PASS_CENTS, currency: "usd", duration: "once", max_redemptions: 1, name: "14-Day Pass credit" });
        credit = coupon.id;
      }
    } catch (e) {
      console.error("[private-list] pass credit not applied:", (e as Error).message);
    }
  }
  const plan = privatePlan(choice.plan);
  const markets = privatePlanMarkets(plan, choice.markets);
  if (markets == null) throw new Error("Pick your markets");
  // Stripe metadata values are text, so the markets travel as "A; B".
  const metadata: Record<string, string> = { product: PRIVATE_LIST_PRODUCT, ...(credit && passRefOk(choice.passRef) ? { pass_credit: choice.passRef } : {}), plan: plan.id, billing: yearly ? "year" : "month", ...(markets.length ? { markets: markets.join("; ") } : {}), ...(privateTrade(choice.trade) ? { trade: privateTrade(choice.trade) } : {}), ...visitorMeta(choice.visitor) };
  if (askedEmail(choice.email).meta.asked_email) metadata.asked_email = "1";
  const session = await openCheckout(stripe, {
    mode: "subscription",
    ...askedEmail(choice.email).params,
    metadata,
    subscription_data: { metadata },
    ...(credit ? { discounts: [{ coupon: credit }] } : {}),
    line_items: [{
      quantity: 1,
      price_data: {
        currency: "usd",
        unit_amount: yearly ? privateYearlyCents(plan) : plan.cents,
        recurring: { interval: yearly ? "year" : "month" },
        product_data: {
          images: [CHECKOUT_IMAGE],
          name: `${PRIVATE_LIST_NAME}: ${plan.name}${markets.length ? ` (${markets.join(", ")})` : ""}`,
          description: `${plan.covers}. Private building projects found early, emailed every Monday. First list within ${PRIVATE_LIST_FIRST}.`,
        },
      },
    }],
    custom_text: { submit: { message: privatePlanPayNote(plan, yearly) } },
    success_url: checkoutReturnUrls("plan", markets).success,
    cancel_url: checkoutReturnUrls("plan", markets).cancel,
  });
  if (!session.url) throw new Error("Checkout unavailable");
  return session.url;
}

async function send(m: { to: string; subject: string; text: string; key: string }): Promise<void> {
  if (!process.env.RESEND_API_KEY) throw new Error("Email service unavailable");
  const result = await new Resend(process.env.RESEND_API_KEY).emails.send(
    { from: "Nathaniel at Contrax <hello@contrax.company>", to: [m.to], replyTo: OWNER, subject: m.subject, text: m.text },
    { idempotencyKey: m.key },
  );
  if (result.error) throw result.error;
}

/**
 * Owner 2026-12-31 ("1"): a follow-up note to people who gave an email at the payment page and did
 * not pay. The Stripe message that should trigger the note at the moment the page expires did not
 * send one on 2026-12-27 (the page was counted as left with an email and no note), so this sweep
 * runs from the three-hourly cron as the backstop: every private-list payment page that expired in
 * the last ten days with an email on it gets the one note, once, unless that person has bought.
 * `private_recovery_notes` remembers which pages were handled, so no one is written twice.
 */
export async function sweepPrivateRecovery(stripe: Stripe = getStripe(), nowMs: number = Date.now()): Promise<{ seen: number; withEmail: number; sent: number; failed: number }> {
  const out = { seen: 0, withEmail: 0, sent: 0, failed: 0 };
  // Owner 2026-12-31: all follow-up notes are stopped.
  if (!PRIVATE_RECOVERY_ON) return out;
  const { sql } = await import("~/db");
  await sql()`CREATE TABLE IF NOT EXISTS private_recovery_notes (session_id TEXT PRIMARY KEY, sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
  const gte = Math.floor(nowMs / 1000) - 10 * 86400;
  for await (const s of stripe.checkout.sessions.list({ created: { gte }, status: "expired", limit: 100 })) {
    if (s.metadata?.product !== PRIVATE_LIST_PRODUCT) continue;
    out.seen++;
    const email = privateBuyerEmail(s.customer_details?.email ?? s.customer_email ?? null);
    if (!email) continue;
    out.withEmail++;
    const done = (await sql()`SELECT 1 FROM private_recovery_notes WHERE session_id = ${s.id} LIMIT 1`) as unknown[];
    if (done.length) continue;
    const bought = (await sql()`SELECT 1 FROM private_subscribers WHERE email = ${email.trim().toLowerCase()} LIMIT 1`) as unknown[];
    if (bought.length) continue;
    const meta = s.metadata ?? {};
    const what = meta.billing === "report" ? PRIVATE_REPORT_NAME : meta.billing === "pass" ? `${meta.markets ?? ""} ${PRIVATE_PASS_NAME}`.trim() : `${privatePlan(meta.plan).name} plan`;
    // A page opened before the pass became 14 days (2026-12-27) would reopen under its old name, so those get the list page instead.
    const current = s.created * 1000 >= Date.parse("2026-12-27T16:00:00Z");
    const link = (current ? s.after_expiration?.recovery?.url : null) ?? "https://www.contrax.company/private-projects";
    try {
      await sql()`INSERT INTO private_recovery_notes (session_id) VALUES (${s.id}) ON CONFLICT DO NOTHING`;
      await send({ to: email, ...privateRecoveryNote(what, link, link.includes("stripe.com")), key: `private-list-recovery-${s.id}` });
      out.sent++;
      await sql()`INSERT INTO funnel_events (event_name, label, path) VALUES ('private_recovery_sent', ${meta.billing === "report" ? "report" : meta.billing === "pass" ? "pass" : meta.plan ?? "plan"}, '/pricing')`;
    } catch (e) {
      out.failed++;
      console.error("[private-list] recovery sweep note not sent:", (e as Error).message);
    }
  }
  if (out.sent || out.failed) await sql()`INSERT INTO funnel_events (event_name, label, path) VALUES ('private_recovery_sweep', ${`seen ${out.seen}; with email ${out.withEmail}; sent ${out.sent}; failed ${out.failed}`}, '/pricing')`;
  return out;
}

async function tellOwner(moment: PrivateListMoment, ref: string, email: string | null, planLine?: string): Promise<void> {
  // Owner 2026-12-23: a paid order also rings his phone, at once, with the plan, the city and the buyer's email.
  if (moment === "started") {
    try {
      const { alertOwner } = await import("./live-push.server");
      await alertOwner(saleAlert({ planLine: planLine ?? null, email, ref }));
    } catch (e) {
      console.error("[private-list] sale alert failed:", (e as Error).message);
    }
  }
  try {
    await send({ to: OWNER, ...privateListOwnerNotice(moment, ref, email, planLine), key: `private-list-owner-${moment}-${ref}` });
  } catch (e) {
    console.error("[private-list] owner notice failed:", (e as Error).message);
  }
}

/** Called after the shared Stripe endpoint verifies the signature. True when the event was ours. */
export async function handlePrivateListEvent(event: Stripe.Event): Promise<boolean> {
  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    if (session.metadata?.product !== PRIVATE_LIST_PRODUCT) return false;
    const email = session.customer_details?.email ?? null;
    const meta = session.metadata ?? {};
    const pass = meta.billing === "pass";
    // The all-markets report is a single payment like the pass: no credit applies to it and its list is sent at once.
    const report = meta.billing === "report";
    // A monthly plan bought with a pass's credit: the credit is spent and the pass ends, so one buyer is not sent two lists.
    if (!pass && !report && passRefOk(meta.pass_credit)) {
      try {
        await markPassCreditUsed(meta.pass_credit);
      } catch (e) {
        console.error("[private-list] pass credit not marked used:", (e as Error).message);
      }
    }
    // No link used: the same email bought a pass this week, so the $19 goes on the account as a credit and
    // Stripe takes it off the next month's charge. The credit is marked used first, so it can never be given twice.
    if (!pass && !report && !passRefOk(meta.pass_credit) && email && meta.billing !== "year") {
      try {
        const customer = typeof session.customer === "string" ? session.customer : session.customer?.id ?? null;
        const ref = customer ? await openPassForEmail(email, new Date()) : null;
        if (ref && customer) {
          await markPassCreditUsed(ref);
          await getStripe().customers.createBalanceTransaction(customer, { amount: -PRIVATE_PASS_CENTS, currency: "usd", description: "14-Day Pass credit" });
          await send({ to: email, ...passCreditLaterNote(), key: `private-list-pass-credit-${ref}` });
        }
      } catch (e) {
        console.error("[private-list] pass credit by email not applied:", (e as Error).message);
      }
    }
    await tellOwner("started", session.id, email, report ? `${PRIVATE_REPORT_NAME} ($149 one time)` : pass ? `${PRIVATE_PASS_NAME} ($19 one time): ${meta.markets ?? ""}` : meta.plan ? privatePlanLine(meta.plan, meta.markets) : undefined);
    if (email) {
      // Remember the plan and markets so the delivery job can send this subscriber's list (2026-12-20).
      try {
        await recordSubscriber({ email, ref: session.id, subscriptionId: typeof session.subscription === "string" ? session.subscription : session.subscription?.id ?? null, plan: meta.plan, markets: meta.markets, trade: meta.trade, billing: meta.billing, visitor: meta.visitor });
      } catch (e) {
        console.error("[private-list] subscriber not recorded:", (e as Error).message);
      }
      try {
        await send({ to: email, ...privateListWelcome(session.metadata?.plan, session.metadata?.markets, session.metadata?.billing, session.id), key: `private-list-welcome-${session.id}` });
      } catch (e) {
        console.error("[private-list] welcome email failed:", (e as Error).message);
      }
      // A pass buyer paid to see the list now, so it is sent on the spot; the daily job is the fallback.
      if (pass || report) {
        try {
          await sendDueLists(new Date(), false, session.id);
        } catch (e) {
          console.error("[private-list] pass list not sent at once:", (e as Error).message);
        }
      }
    }
    return true;
  }
  if (event.type === "checkout.session.expired") {
    const session = event.data.object as Stripe.Checkout.Session;
    if (session.metadata?.product !== PRIVATE_LIST_PRODUCT) return false;
    const meta = session.metadata ?? {};
    const what = meta.billing === "report" ? PRIVATE_REPORT_NAME : meta.billing === "pass" ? `${meta.markets ?? ""} ${PRIVATE_PASS_NAME}`.trim() : `${privatePlan(meta.plan).name} plan`;
    const email = session.customer_details?.email ?? session.customer_email ?? null;
    // Told in the buy box that one reminder follows (asked_email), or ticked the payment page's own box.
    const agreed = meta.asked_email === "1" || session.consent?.promotions === "opt_in";
    const link = session.after_expiration?.recovery?.url ?? null;
    let followUp = false;
    // One note, and only to someone who gave an email, was told or agreed that a reminder follows, and has not bought since.
    if (PRIVATE_RECOVERY_ON && email && link && agreed) {
      try {
        if (!(await boughtRecently(email))) {
          await send({ to: email, ...privateRecoveryNote(what, link), key: `private-list-recovery-${session.id}` });
          followUp = true;
          try {
            const { sql } = await import("~/db");
            await sql()`CREATE TABLE IF NOT EXISTS private_recovery_notes (session_id TEXT PRIMARY KEY, sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
            await sql()`INSERT INTO private_recovery_notes (session_id) VALUES (${session.id}) ON CONFLICT DO NOTHING`;
          } catch { /* the sweep's same-key send is refused by the mailer within a day */ }
        }
      } catch (e) {
        console.error("[private-list] unfinished-page note not sent:", (e as Error).message);
      }
    }
    try {
      const { sql } = await import("~/db");
      await sql()`INSERT INTO funnel_events (event_name, label, path) VALUES ('private_checkout_left', ${`${meta.billing === "report" ? "report" : meta.billing === "pass" ? "pass" : meta.plan ?? "plan"}${email ? ":email" : ""}${followUp ? ":note" : ""}`}, '/pricing')`;
    } catch (e) {
      console.error("[private-list] unfinished page not counted:", (e as Error).message);
    }
    try {
      const { alertOwner } = await import("~/lib/live-push.server");
      await alertOwner(abandonAlert({ what, typedEmail: Boolean(email), followUp, ref: session.id }));
    } catch (e) {
      console.error("[private-list] unfinished-page alert not sent:", (e as Error).message);
    }
    return true;
  }
  if (event.type.startsWith("customer.subscription.")) {
    const sub = event.data.object as Stripe.Subscription;
    if (sub.metadata?.product !== PRIVATE_LIST_PRODUCT) return false;
    if (event.type === "customer.subscription.deleted") {
      await tellOwner("cancelled", sub.id, null);
      try {
        await endSubscriber(sub.id);
      } catch (e) {
        console.error("[private-list] subscriber not ended:", (e as Error).message);
      }
    }
    return true;
  }
  if (event.type === "invoice.paid" || event.type === "invoice.payment_failed" || event.type === "invoice.payment_succeeded") {
    const invoice = event.data.object as unknown as {
      id: string;
      customer_email?: string | null;
      subscription_details?: { metadata?: Record<string, string> | null } | null;
      parent?: { subscription_details?: { metadata?: Record<string, string> | null } | null } | null;
    };
    const meta = invoice.subscription_details?.metadata ?? invoice.parent?.subscription_details?.metadata ?? null;
    if (meta?.product !== PRIVATE_LIST_PRODUCT) return false;
    if (event.type === "invoice.payment_failed") await tellOwner("payment_failed", invoice.id, invoice.customer_email ?? null);
    return true;
  }
  return false;
}
