/**
 * Get Registered to Bid: Stripe checkout, the webhook step and the paid-order check (see
 * get-registered.ts). The price is inline, so nothing is set up in Stripe.
 */
import type Stripe from "stripe";
import { getStripe } from "~/lib/stripe";
import {
  REGISTER_DELIVERY, REGISTER_NAME, REGISTER_PATH, REGISTER_PRICE_CENTS, REGISTER_PRODUCT,
  paidRegister, registerBuyerEmail, registerOwnerNotice,
} from "~/lib/get-registered";

const SITE = "https://www.contrax.company";

export async function createRegisterCheckout(stripe: Stripe = getStripe()): Promise<string> {
  const metadata: Record<string, string> = { product: REGISTER_PRODUCT };
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    metadata,
    payment_intent_data: { metadata },
    line_items: [{
      quantity: 1,
      price_data: {
        currency: "usd",
        unit_amount: REGISTER_PRICE_CENTS,
        product_data: { name: REGISTER_NAME, description: `One-time purchase. Your state and federal registrations written out, a certification check and a capability statement, emailed within ${REGISTER_DELIVERY} of your answers.` },
      },
    }],
    custom_text: { submit: { message: "One payment, nothing renews. We email you seven questions right after you pay. Registering with the government is free; you are paying us to prepare it." } },
    success_url: `${SITE}${REGISTER_PATH}?session={CHECKOUT_SESSION_ID}`,
    cancel_url: `${SITE}${REGISTER_PATH}?order=cancelled`,
  });
  if (!session.url) throw new Error("Checkout unavailable");
  return session.url;
}

/**
 * Called after the shared Stripe endpoint verifies the signature. Consumes this product's checkout
 * events so they never reach the plan flow, tells the owner and emails the buyer the questions.
 * Returns false for every other event. Emails never throw.
 */
export async function handleRegisterEvent(
  event: Stripe.Event,
  send?: (m: { to: string; subject: string; text: string; key: string }) => Promise<void>,
): Promise<boolean> {
  if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.async_payment_succeeded") return false;
  const session = event.data.object as Stripe.Checkout.Session;
  if (session.metadata?.product !== REGISTER_PRODUCT) return false;
  if (!paidRegister(session)) return true;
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
    await deliver({ to: "contrax.companyllc@gmail.com", ...registerOwnerNotice(session.id, email), key: `get-registered-owner-${session.id}` });
  } catch (e) {
    console.error("[get-registered] owner notice failed:", (e as Error).message);
  }
  if (email) {
    try {
      await deliver({ to: email, ...registerBuyerEmail(), key: `get-registered-buyer-${session.id}` });
    } catch (e) {
      console.error("[get-registered] buyer email failed:", (e as Error).message);
    }
  }
  return true;
}
