import type Stripe from "stripe";
import { Resend } from "resend";
import { getStripe } from "./stripe";
import { SPONSOR_PATH, SPONSOR_PRICE_CENTS, SPONSOR_PRODUCT, sponsorFromMetadata, sponsorMetadata, sponsorNotice, type SponsorMoment, type SponsorOrder } from "./sponsor";

const SITE = "https://www.contrax.company";

/** A Stripe Checkout page for the monthly sponsor spot. The price is inline, so nothing is set up in Stripe. */
export async function createSponsorCheckout(order: SponsorOrder, stripe: Stripe = getStripe()): Promise<string> {
  const metadata = sponsorMetadata(order);
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer_email: order.email,
    metadata,
    subscription_data: { metadata },
    line_items: [{
      quantity: 1,
      price_data: {
        currency: "usd",
        unit_amount: SPONSOR_PRICE_CENTS,
        recurring: { interval: "month" },
        product_data: { name: "Contrax sitewide sponsor", description: "Your business name, one line and a link at the foot of the pages of contrax.company. One sponsor at a time." },
      },
    }],
    custom_text: { submit: { message: "$99 today and $99 each month until you cancel. We email you within one business day for your line and link." } },
    success_url: `${SITE}${SPONSOR_PATH}?paid=1`,
    cancel_url: `${SITE}${SPONSOR_PATH}?paid=cancelled`,
  });
  if (!session.url) throw new Error("Checkout unavailable");
  return session.url;
}

async function tell(order: SponsorOrder, moment: SponsorMoment, ref: string): Promise<void> {
  const notice = sponsorNotice(order, moment, ref);
  const { alertReportOrder } = await import("./live-push.server");
  await alertReportOrder({ title: notice.title, body: notice.body, tag: notice.tag, url: "/admin/live" });
  if (!process.env.RESEND_API_KEY) throw new Error("Email service unavailable");
  const result = await new Resend(process.env.RESEND_API_KEY).emails.send({
    from: "Contrax <hello@contrax.company>",
    to: ["contrax.companyllc@gmail.com"],
    replyTo: order.email,
    subject: notice.subject,
    text: notice.text,
  });
  if (result.error) throw result.error;
}

/**
 * Called after the shared Stripe endpoint verifies the signature. Owns every event that carries
 * product "sitewide_sponsor" so none reaches the plan-tier flow. Returns true when the event was ours.
 */
export async function handleSponsorEvent(event: Stripe.Event): Promise<boolean> {
  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    if (session.metadata?.product !== SPONSOR_PRODUCT) return false;
    const order = sponsorFromMetadata(session.metadata);
    if (!order) throw new Error("Invalid sponsor metadata");
    await tell(order, "started", session.id);
    return true;
  }
  if (event.type.startsWith("customer.subscription.")) {
    const sub = event.data.object as Stripe.Subscription;
    if (sub.metadata?.product !== SPONSOR_PRODUCT) return false;
    if (event.type === "customer.subscription.deleted") {
      const order = sponsorFromMetadata(sub.metadata);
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
    if (meta?.product !== SPONSOR_PRODUCT) return false;
    if (event.type === "invoice.payment_failed") {
      const order = sponsorFromMetadata(meta);
      if (order) await tell(order, "payment_failed", invoice.id);
    }
    return true;
  }
  return false;
}
