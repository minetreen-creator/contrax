/**
 * Owner alert for a subscription payment after the first one (owner 2026-11-30: "no money
 * incoming alerts"). A new purchase already alerts through starter-pass.server.ts; renewals and
 * the first charge after a pass or trial did not. Pure wording and rules; sending is in
 * renewal-alert.server.ts.
 */

/** Stripe's reason for the first invoice of a subscription; the purchase alert covers that one. */
export const FIRST_INVOICE_REASON = "subscription_create";

/** Alert only for real money on an invoice that is not the purchase itself. */
export function renewalWorthAlert(billingReason: unknown, amountCents: unknown): boolean {
  const cents = Number(amountCents);
  if (!Number.isFinite(cents) || cents <= 0) return false;
  return billingReason !== FIRST_INVOICE_REASON;
}

export function dollars(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
}

export function renewalOwnerAlert(
  payerEmail: string | null,
  amountCents: number,
): { subject: string; text: string; push: { title: string; body: string; tag: string; url: string } } {
  const who = payerEmail?.trim() || "(account email not found)";
  const paid = dollars(amountCents);
  return {
    subject: `💵 Payment received: ${paid} from ${who}`,
    text: [`A subscription payment of ${paid} just came in.`, `From: ${who}`, "Live view: https://www.contrax.company/admin/live"].join("\n\n"),
    push: {
      title: `💵 Payment received: ${paid}`,
      body: `${who} paid ${paid} on their subscription.`,
      tag: `renewal-${who}`.slice(0, 64),
      url: "/admin/live",
    },
  };
}
