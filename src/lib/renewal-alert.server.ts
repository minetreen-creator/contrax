/**
 * Sends the owner a push and an email when a subscription payment comes in after the first one
 * (rules and wording in renewal-alert.ts). Called from the plan-tier webhook handler once the
 * payment is tied to a Contrax account. Stripe can deliver both invoice.paid and
 * invoice_payment.paid for one payment, so the invoice id is claimed once in renewal_alerts.
 * Never throws, and never logs who paid.
 */
import type Stripe from "stripe";
import { Resend } from "resend";
import { sql } from "~/db";
import { renewalOwnerAlert, renewalWorthAlert } from "~/lib/renewal-alert";

const OWNER_EMAIL = "contrax.companyllc@gmail.com";

function idOf(v: unknown): string | null {
  if (typeof v === "string" && v) return v;
  if (v && typeof v === "object" && typeof (v as { id?: unknown }).id === "string") return (v as { id: string }).id;
  return null;
}

export async function alertOwnerOfRenewal(
  object: Record<string, unknown>,
  userId: number,
  loadStripe: () => Promise<Stripe | undefined>,
): Promise<void> {
  try {
    let invoice: Record<string, unknown> | null = null;
    if (object.object === "invoice") invoice = object;
    else if (object.invoice && typeof object.invoice === "object") invoice = object.invoice as Record<string, unknown>;
    else {
      const invoiceId = idOf(object.invoice);
      const stripe = invoiceId ? await loadStripe() : undefined;
      if (invoiceId && stripe) invoice = (await stripe.invoices.retrieve(invoiceId)) as unknown as Record<string, unknown>;
    }
    const invoiceId = idOf(invoice);
    if (!invoice || !invoiceId) return;
    const cents = Number(invoice.amount_paid);
    if (!renewalWorthAlert(invoice.billing_reason, cents)) return;

    await sql()`CREATE TABLE IF NOT EXISTS renewal_alerts (invoice_id TEXT PRIMARY KEY, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
    const claimed = (await sql()`INSERT INTO renewal_alerts (invoice_id) VALUES (${invoiceId}) ON CONFLICT DO NOTHING RETURNING invoice_id`) as unknown[];
    if (!claimed.length) return;

    const who = (await sql()`SELECT email FROM users WHERE id = ${userId} LIMIT 1`) as { email: string }[];
    const alert = renewalOwnerAlert(who[0]?.email ?? null, cents);
    try {
      const { alertOwner } = await import("~/lib/live-push.server");
      await alertOwner(alert.push);
    } catch (e) {
      console.error("[renewal-alert] owner push failed:", (e as Error).message);
    }
    if (!process.env.RESEND_API_KEY) return;
    await new Resend(process.env.RESEND_API_KEY).emails.send({ from: "Contrax <hello@contrax.company>", to: OWNER_EMAIL, subject: alert.subject, text: alert.text });
  } catch (e) {
    console.error("[renewal-alert] failed (non-fatal):", (e as Error).message);
  }
}
