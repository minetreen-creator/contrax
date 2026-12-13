/**
 * Contrax Bid Desk: the Stripe subscription, its webhook steps and the emails (see bid-desk.ts).
 * Modelled on Contrax Managed: every event that carries this product is consumed here, so a Bid
 * Desk client is never treated as a plan member by the plan-tier flow.
 */
import type Stripe from "stripe";
import { Resend } from "resend";
import { getStripe } from "./stripe";
import {
  BID_DESK_FIRST_LIST, BID_DESK_NAME, BID_DESK_PATH, BID_DESK_PRICE_CENTS, BID_DESK_PRODUCT,
  bidDeskFromMetadata, bidDeskMetadata, bidDeskNotice, bidDeskWelcome, type BidDeskMoment, type BidDeskOrder,
} from "./bid-desk";

const SITE = "https://www.contrax.company";
const OWNER = "contrax.companyllc@gmail.com";

export async function createBidDeskCheckout(order: BidDeskOrder, stripe: Stripe = getStripe()): Promise<string> {
  const metadata = bidDeskMetadata(order);
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer_email: order.email,
    metadata,
    subscription_data: { metadata },
    line_items: [{
      quantity: 1,
      price_data: {
        currency: "usd",
        unit_amount: BID_DESK_PRICE_CENTS,
        recurring: { interval: "month" },
        product_data: {
          name: BID_DESK_NAME,
          description: `Public jobs for ${order.trade} in ${order.area}, found and checked every week, with one bid prepared each month. First list within ${BID_DESK_FIRST_LIST}.`.slice(0, 250),
        },
      },
    }],
    success_url: `${SITE}${BID_DESK_PATH}?started=1`,
    cancel_url: `${SITE}${BID_DESK_PATH}?order=cancelled`,
  });
  if (!session.url) throw new Error("Checkout unavailable");
  return session.url;
}

async function send(m: { to: string; replyTo: string; subject: string; text: string; key: string }): Promise<void> {
  if (!process.env.RESEND_API_KEY) throw new Error("Email service unavailable");
  const result = await new Resend(process.env.RESEND_API_KEY).emails.send(
    { from: "Nathaniel at Contrax <hello@contrax.company>", to: [m.to], replyTo: m.replyTo, subject: m.subject, text: m.text },
    { idempotencyKey: m.key },
  );
  if (result.error) throw result.error;
}

async function tell(order: BidDeskOrder, moment: BidDeskMoment, ref: string): Promise<void> {
  const notice = bidDeskNotice(order, moment, ref);
  try {
    const { alertReportOrder } = await import("./live-push.server");
    await alertReportOrder({ title: notice.title, body: notice.body, tag: notice.tag, url: "/admin/live" });
  } catch (e) {
    console.error("[bid-desk] push failed:", (e as Error).message);
  }
  await send({ to: OWNER, replyTo: order.email, subject: notice.subject, text: notice.text, key: `bid-desk-owner-${moment}-${ref}` });
}

/** Called after the shared Stripe endpoint verifies the signature. True when the event was ours. */
export async function handleBidDeskEvent(event: Stripe.Event): Promise<boolean> {
  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    if (session.metadata?.product !== BID_DESK_PRODUCT) return false;
    const order = bidDeskFromMetadata(session.metadata);
    if (!order) throw new Error("Invalid Bid Desk metadata");
    await tell(order, "started", session.id);
    try {
      await send({ to: order.email, replyTo: OWNER, ...bidDeskWelcome(order), key: `bid-desk-welcome-${session.id}` });
    } catch (e) {
      console.error("[bid-desk] welcome email failed:", (e as Error).message);
    }
    return true;
  }
  if (event.type.startsWith("customer.subscription.")) {
    const sub = event.data.object as Stripe.Subscription;
    if (sub.metadata?.product !== BID_DESK_PRODUCT) return false;
    if (event.type === "customer.subscription.deleted") {
      const order = bidDeskFromMetadata(sub.metadata);
      if (order) await tell(order, "cancelled", sub.id);
    }
    return true;
  }
  if (event.type === "invoice.paid" || event.type === "invoice.payment_failed" || event.type === "invoice.payment_succeeded") {
    const invoice = event.data.object as unknown as {
      id: string;
      subscription_details?: { metadata?: Record<string, string> | null } | null;
      parent?: { subscription_details?: { metadata?: Record<string, string> | null } | null } | null;
    };
    const meta = invoice.subscription_details?.metadata ?? invoice.parent?.subscription_details?.metadata ?? null;
    if (meta?.product !== BID_DESK_PRODUCT) return false;
    if (event.type === "invoice.payment_failed") {
      const order = bidDeskFromMetadata(meta);
      if (order) await tell(order, "payment_failed", invoice.id);
    }
    return true;
  }
  return false;
}
