/**
 * Private projects list: the Stripe subscription, its webhook steps and the emails (see
 * private-list.ts). Modelled on the Bid Desk: every event that carries this product is consumed
 * here, so a list subscriber is never treated as a plan member by the plan-tier flow.
 */
import type Stripe from "stripe";
import { Resend } from "resend";
import { getStripe } from "./stripe";
import {
  PRIVATE_LIST_FIRST, PRIVATE_LIST_NAME, PRIVATE_LIST_PATH, PRIVATE_LIST_PRODUCT,
  privateListOwnerNotice, privateListWelcome, privatePlan, privatePlanLine, privatePlanMarkets, privatePlanTerms, privateYearlyCents, type PrivateListMoment,
 privateTrade } from "./private-list";

import { endSubscriber, recordSubscriber } from "./private-delivery.server";

const SITE = "https://www.contrax.company";
const OWNER = "contrax.companyllc@gmail.com";

export async function createPrivateListCheckout(choice: { plan?: unknown; markets?: unknown; yearly?: unknown; trade?: unknown } = {}, stripe: Stripe = getStripe()): Promise<string> {
  const yearly = choice.yearly === true;
  const plan = privatePlan(choice.plan);
  const markets = privatePlanMarkets(plan, choice.markets);
  if (markets == null) throw new Error("Pick your markets");
  // Stripe metadata values are text, so the markets travel as "A; B".
  const metadata: Record<string, string> = { product: PRIVATE_LIST_PRODUCT, plan: plan.id, billing: yearly ? "year" : "month", ...(markets.length ? { markets: markets.join("; ") } : {}), ...(privateTrade(choice.trade) ? { trade: privateTrade(choice.trade) } : {}) };
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    metadata,
    subscription_data: { metadata },
    line_items: [{
      quantity: 1,
      price_data: {
        currency: "usd",
        unit_amount: yearly ? privateYearlyCents(plan) : plan.cents,
        recurring: { interval: yearly ? "year" : "month" },
        product_data: {
          name: `${PRIVATE_LIST_NAME}: ${plan.name}${markets.length ? ` (${markets.join(", ")})` : ""}`,
          description: `${plan.covers}. Private building projects found early, emailed every Monday. First list within ${PRIVATE_LIST_FIRST}.`,
        },
      },
    }],
    custom_text: { submit: { message: privatePlanTerms(plan, yearly) } },
    success_url: `${SITE}${PRIVATE_LIST_PATH}?started=1`,
    cancel_url: `${SITE}${PRIVATE_LIST_PATH}?order=cancelled`,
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

async function tellOwner(moment: PrivateListMoment, ref: string, email: string | null, planLine?: string): Promise<void> {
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
    await tellOwner("started", session.id, email, meta.plan ? privatePlanLine(meta.plan, meta.markets) : undefined);
    if (email) {
      // Remember the plan and markets so the delivery job can send this subscriber's list (2026-12-20).
      try {
        await recordSubscriber({ email, ref: session.id, subscriptionId: typeof session.subscription === "string" ? session.subscription : session.subscription?.id ?? null, plan: meta.plan, markets: meta.markets, trade: meta.trade, billing: meta.billing });
      } catch (e) {
        console.error("[private-list] subscriber not recorded:", (e as Error).message);
      }
      try {
        await send({ to: email, ...privateListWelcome(session.metadata?.plan, session.metadata?.markets), key: `private-list-welcome-${session.id}` });
      } catch (e) {
        console.error("[private-list] welcome email failed:", (e as Error).message);
      }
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
