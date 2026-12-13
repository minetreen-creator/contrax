/**
 * Get Registered to Bid (owner 2026-12-13: "do that and make sure its set up on stripe"). $99, one
 * time. For the contractor who cannot bid on anything yet because the business is not registered
 * with its state's purchasing system or the federal one. We prepare everything; the buyer submits
 * it. Nobody tapped the $199 Bid Prep button in a week: Bid Prep is for someone bidding on Monday,
 * and most visitors are a step before that.
 *
 * Two rules the page and the emails keep (registering is free and we are not the government), and
 * one about data: we never ask for a tax ID, bank details or a Social Security number. The order
 * lives in the Stripe session, so there is no table; the buyer's answers arrive by email reply.
 * Pure and client-safe: price, wording and the checks.
 */
export const REGISTER_PRICE = "$99";
export const REGISTER_PRICE_CENTS = 9900;
export const REGISTER_PRODUCT = "get_registered_to_bid";
export const REGISTER_NAME = "Get Registered to Bid";
export const REGISTER_PATH = "/get-registered";
export const REGISTER_DELIVERY = "3 business days";

/** Exactly what the buyer gets. */
export const REGISTER_INCLUDES: readonly { name: string; what: string }[] = [
  { name: "Your state registration, written out", what: "Every screen of your state's vendor registration with your answers filled in, including the commodity codes for your trade. You copy them in and submit." },
  { name: "Your federal registration, written out", what: "The same for SAM.gov, the federal system: what each step asks, your answers and the industry codes that fit your work." },
  { name: "A certification check", what: "Which small-business certifications your company looks eligible for in your state, and the documents each one asks for." },
  { name: "A one-page capability statement", what: "Written for your company from what you tell us, ready to send to a buyer or a prime contractor." },
  { name: "Where your work is posted", what: "The purchasing offices and bid sites that post jobs in your trade near you, so you know where to register next." },
];

/** What we need from the buyer. Nothing here is a tax, bank or Social Security number. */
export const REGISTER_QUESTIONS: readonly string[] = [
  "Company legal name, and the city and state it is in",
  "What work you do, in a sentence or two",
  "How long you have been in business and about how many people work for you",
  "The counties or cities you want to work in",
  "Your website, if you have one",
  "Any license or certification you already hold",
  "Optional: whether the business is woman-owned, minority-owned or veteran-owned, if you want those certifications checked",
];

export const REGISTER_FREE_NOTE = "Registering with your state and with SAM.gov is free, and you can do all of it yourself on the government's own sites. You are paying us to do the reading, pick the codes and write it out so it takes you minutes instead of days.";
export const REGISTER_NOT_GOV_NOTE = "Contrax is a private company. We are not a government agency and we are not affiliated with SAM.gov or any state.";
export const REGISTER_YOU_SUBMIT_NOTE = "You submit the registrations yourself, so your tax ID and bank details never pass through us. Do not send them to us.";
export const REGISTER_NO_PROMISE = "We cannot promise a certification will be approved or that you will win work. Those decisions belong to the agencies.";

export const REGISTER_SESSION_RE = /^cs_[A-Za-z0-9_]{10,200}$/;

/** The fields of a Stripe checkout session this product reads. */
export interface RegisterSession {
  mode?: string | null;
  payment_status?: string | null;
  amount_total?: number | null;
  currency?: string | null;
  metadata?: Record<string, string> | null;
}

/** True only for a paid session for this product at this price. */
export function paidRegister(session: RegisterSession | null | undefined): boolean {
  if (!session || session.metadata?.product !== REGISTER_PRODUCT) return false;
  if (session.mode !== "payment" || session.payment_status !== "paid") return false;
  return session.amount_total === REGISTER_PRICE_CENTS && session.currency === "usd";
}

export function registerBuyerEmail(): { subject: string; text: string } {
  return {
    subject: `Your ${REGISTER_NAME} order: seven quick questions`,
    text: [
      "Thank you for your order. To get started I need a few things from you. Just reply to this email with your answers:",
      "",
      ...REGISTER_QUESTIONS.map((q, i) => `${i + 1}. ${q}`),
      "",
      `Your package arrives by email within ${REGISTER_DELIVERY} of your reply. It has:`,
      ...REGISTER_INCLUDES.map((f) => `- ${f.name}`),
      "",
      REGISTER_YOU_SUBMIT_NOTE,
      "",
      "If anything is unclear, reply and ask.",
      "",
      "Nathaniel",
      "Contrax",
    ].join("\n"),
  };
}

export function registerOwnerNotice(sessionId: string, email: string | null): { subject: string; text: string } {
  return {
    subject: `Paid: ${REGISTER_NAME} (${REGISTER_PRICE})`,
    text: [
      `A ${REGISTER_NAME} order was paid for.`,
      "",
      `Buyer: ${email ?? "(no email on the session)"}`,
      `Stripe session: ${sessionId}`,
      "",
      `The buyer was emailed the seven questions and will reply to this inbox. The package is due within ${REGISTER_DELIVERY} of that reply. Ask Claude to prepare it when the answers arrive.`,
    ].join("\n"),
  };
}
