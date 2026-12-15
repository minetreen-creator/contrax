/**
 * Done-for-you services: Stripe checkout and the webhook step (see services.ts). Prices are
 * inline, so nothing is set up in Stripe.
 */
import type Stripe from "stripe";
import { getStripe } from "~/lib/stripe";
import {
  SERVICE_FINAL_SALE_NOTE, paidService, serviceBuyerEmail, serviceByProduct, serviceOwnerNotice, servicePath, type Service,
} from "~/lib/services";

const SITE = "https://www.contrax.company";

export async function createServiceCheckout(s: Service, stripe: Stripe = getStripe()): Promise<string> {
  const metadata: Record<string, string> = { product: s.product };
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    metadata,
    payment_intent_data: { metadata },
    line_items: [{
      quantity: 1,
      price_data: {
        currency: "usd",
        unit_amount: s.cents,
        product_data: { name: `Contrax ${s.name}`, description: `One-time purchase. ${s.short}, emailed within ${s.delivery} of your answers.` },
      },
    }],
    custom_text: { submit: { message: `${SERVICE_FINAL_SALE_NOTE} We email you a few questions right after you pay.` } },
    success_url: `${SITE}${servicePath(s)}?session={CHECKOUT_SESSION_ID}`,
    cancel_url: `${SITE}${servicePath(s)}?order=cancelled`,
  });
  if (!session.url) throw new Error("Checkout unavailable");
  return session.url;
}

/**
 * Called after the shared Stripe endpoint verifies the signature. Consumes these products' checkout
 * events so they never reach the plan flow, tells the owner and emails the buyer the questions.
 * Returns false for every other event. Emails never throw.
 */
export async function handleServiceEvent(
  event: Stripe.Event,
  send?: (m: { to: string; subject: string; text: string; key: string }) => Promise<void>,
): Promise<boolean> {
  if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.async_payment_succeeded") return false;
  const session = event.data.object as Stripe.Checkout.Session;
  if (!serviceByProduct(session.metadata?.product)) return false;
  const s = paidService(session);
  if (!s) return true;
  const deliver = send ?? (async (m) => {
    if (!process.env.RESEND_API_KEY) return;
    const { Resend } = await import("resend");
    const result = await new Resend(process.env.RESEND_API_KEY).emails.send(
      { from: "Nathaniel at Contrax <hello@contrax.company>", to: [m.to], replyTo: "contrax.companyllc@gmail.com", subject: m.subject, text: m.text },
      { idempotencyKey: m.key },
    );
    if (result.error) throw result.error;
  });
  const email = session.customer_details?.email ?? null;
  try {
    await deliver({ to: "contrax.companyllc@gmail.com", ...serviceOwnerNotice(s, session.id, email), key: `service-owner-${session.id}` });
  } catch (e) {
    console.error("[services] owner notice failed:", (e as Error).message);
  }
  if (email) {
    try {
      await deliver({ to: email, ...serviceBuyerEmail(s), key: `service-buyer-${session.id}` });
    } catch (e) {
      console.error("[services] buyer email failed:", (e as Error).message);
    }
  }
  return true;
}
