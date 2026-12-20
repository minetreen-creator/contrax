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
  PRIVATE_NAMES_CENTS, PRIVATE_NAMES_NAME, PRIVATE_NAMES_WHAT, privateArea, privateListOwnerNotice, privateListWelcome, privateNames, privatePlan, privatePlanLine, privatePlanTerms, type PrivateListMoment,
} from "./private-list";

const SITE = "https://www.contrax.company";
const OWNER = "contrax.companyllc@gmail.com";

export async function createPrivateListCheckout(choice: { plan?: unknown; metro?: unknown; names?: unknown } = {}, stripe: Stripe = getStripe()): Promise<string> {
  const plan = privatePlan(choice.plan);
  // "metro" carries the chosen area for either plan that needs one: a metro area or a state.
  const metro = privateArea(plan, choice.metro);
  if (plan.id !== "all_states" && !metro) throw new Error("Pick an area");
  const names = privateNames(choice.names);
  const metadata: Record<string, string> = { product: PRIVATE_LIST_PRODUCT, plan: plan.id, ...(metro ? { metro } : {}), ...(names ? { names: "1" } : {}) };
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    metadata,
    subscription_data: { metadata },
    line_items: [...(names ? [{
      quantity: 1,
      price_data: {
        currency: "usd",
        unit_amount: PRIVATE_NAMES_CENTS,
        recurring: { interval: "month" as const },
        product_data: { name: `${PRIVATE_LIST_NAME}: ${PRIVATE_NAMES_NAME}`, description: PRIVATE_NAMES_WHAT },
      },
    }] : []), {
      quantity: 1,
      price_data: {
        currency: "usd",
        unit_amount: plan.cents,
        recurring: { interval: "month" },
        product_data: {
          name: `${PRIVATE_LIST_NAME}: ${plan.name}${metro ? ` (${metro})` : ""}`,
          description: `${plan.covers}. Private building projects found early, emailed every Monday. First list within ${PRIVATE_LIST_FIRST}.`,
        },
      },
    }],
    custom_text: { submit: { message: privatePlanTerms(plan, names) } },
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
    await tellOwner("started", session.id, email, meta.plan ? privatePlanLine(meta.plan, meta.metro, meta.names) : undefined);
    if (email) {
      try {
        await send({ to: email, ...privateListWelcome(session.metadata?.plan, session.metadata?.metro, session.metadata?.names), key: `private-list-welcome-${session.id}` });
      } catch (e) {
        console.error("[private-list] welcome email failed:", (e as Error).message);
      }
    }
    return true;
  }
  if (event.type.startsWith("customer.subscription.")) {
    const sub = event.data.object as Stripe.Subscription;
    if (sub.metadata?.product !== PRIVATE_LIST_PRODUCT) return false;
    if (event.type === "customer.subscription.deleted") await tellOwner("cancelled", sub.id, null);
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
