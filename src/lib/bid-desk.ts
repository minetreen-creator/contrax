/**
 * Contrax Bid Desk (owner 2026-12-13: "and make a card on the homepage"). $249 a month (owner the same day: "what about making bid desk $249 a month"). For a
 * contractor who wants public work and does not want to search for it: every week we send the open
 * jobs inside their area in their trade, each already checked for set-asides, prequalification and
 * size, and we prepare the paperwork for one bid a month. It is the service the owner gave one local
 * contractor by hand. A Stripe subscription with an inline price, so nothing is set up in Stripe.
 * Pure and client-safe: price, wording, the order shape and the notices.
 */
export const BID_DESK_PRICE = "$249";
export const BID_DESK_PRICE_CENTS = 24900;
export const BID_DESK_PRODUCT = "contrax_bid_desk";
export const BID_DESK_NAME = "Contrax Bid Desk";
export const BID_DESK_PATH = "/bid-desk";
export const BID_DESK_FIRST_LIST = "2 business days";

/** What we do after a bid we prepared is opened. Email and public postings only; never a promise of an answer by a date. */
export const BID_DESK_FOLLOW_UP = "On a bid we prepared, we look for the result and the bid tabulation, the public sheet of every bidder and price. If it is not posted we ask the purchasing office for it by email. You get who won, at what price and where your number landed.";
export const BID_DESK_FOLLOW_UP_LIMIT = "Some agencies take weeks to award, and some never publish a tabulation. We chase it and tell you what we find.";

export const BID_DESK_INCLUDES: readonly { name: string; what: string }[] = [
  { name: "Your jobs, found for you", what: "Every Monday: the open city, county, school, state and federal jobs in your trade inside the distance you set." },
  { name: "Checked before you see them", what: "Each job is read for set-asides, prequalification rules and size, so you are not sent work you cannot bid." },
  { name: "One bid prepared each month", what: "Pick a state or local job from your list and we prepare the bid paperwork. You set your price and submit. More state or local bids are $199 each; federal bids start at $495." },
  // Owner 2026-12-13 ("yes"): the paperwork only helps if someone owns what happens after the opening.
  { name: "We follow up after the opening", what: BID_DESK_FOLLOW_UP },
  { name: "Every bid's documents", what: "A login that opens the official notice and documents on every bid on Contrax." },
];

export const BID_DESK_LIMITS = "We find the jobs, check them and prepare the paperwork. You set your price and submit the bid. We cannot promise you will win work.";
export const BID_DESK_BILLING = "Billed monthly.";

export interface BidDeskOrder {
  email: string;
  company: string;
  trade: string;
  /** The buyer's own words: "Chester, VA, within 50 miles". */
  area: string;
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** A usable order, or null. */
export function cleanBidDeskOrder(input: unknown): BidDeskOrder | null {
  if (!input || typeof input !== "object") return null;
  const o = input as Record<string, unknown>;
  const email = text(o.email, 254).toLowerCase();
  const company = text(o.company, 150);
  const trade = text(o.trade, 150);
  const area = text(o.area, 200);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  if (company.length < 2 || trade.length < 2 || area.length < 2) return null;
  return { email, company, trade, area };
}

export function bidDeskMetadata(o: BidDeskOrder): Record<string, string> {
  return { product: BID_DESK_PRODUCT, desk_company: o.company, desk_trade: o.trade, desk_area: o.area, desk_email: o.email };
}

export function bidDeskFromMetadata(m: Record<string, string> | null | undefined): BidDeskOrder | null {
  if (m?.product !== BID_DESK_PRODUCT) return null;
  return cleanBidDeskOrder({ email: m.desk_email, company: m.desk_company, trade: m.desk_trade, area: m.desk_area });
}

export type BidDeskMoment = "started" | "cancelled" | "payment_failed";

/** The email the owner gets for each moment in a subscription's life. */
export function bidDeskNotice(o: BidDeskOrder, moment: BidDeskMoment, ref: string): { subject: string; text: string; title: string; body: string; tag: string } {
  const what = `${o.company}: ${o.trade}, ${o.area}`;
  if (moment === "started") {
    return {
      subject: `NEW CLIENT: ${BID_DESK_NAME}, ${o.company}`,
      text: [
        `A ${BID_DESK_NAME} subscription started (${BID_DESK_PRICE} a month).`,
        `Company: ${o.company}`,
        `Send lists to: ${o.email}`,
        `Trade: ${o.trade}`,
        `Area: ${o.area}`,
        `First list promised within ${BID_DESK_FIRST_LIST}, then every Monday. Ask Claude to prepare it.`,
        "Also owed: a login that opens every bid, and one prepared bid a month when they pick a job.",
        "After each prepared bid is opened: find the result and the bid tabulation (ask the purchasing office by email if it is not posted) and send the client who won, the price and where their number landed.",
        `Stripe: ${ref}`,
      ].join("\n\n"),
      title: `💰 ${BID_DESK_NAME} started: ${BID_DESK_PRICE} a month`,
      body: `${what}. First list due within ${BID_DESK_FIRST_LIST}. Send to ${o.email}.`.slice(0, 220),
      tag: `bid-desk-${ref}`.slice(0, 64),
    };
  }
  const label = moment === "cancelled" ? "cancelled" : "payment failed";
  return {
    subject: `${BID_DESK_NAME} ${label}: ${o.company}`,
    text: [`${BID_DESK_NAME} ${label}.`, `Company: ${o.company}`, `Contact: ${o.email}`, `Stripe: ${ref}`].join("\n\n"),
    title: moment === "cancelled" ? `${BID_DESK_NAME} cancelled` : `⚠️ ${BID_DESK_NAME} payment failed`,
    body: `${what} (${o.email}).`.slice(0, 220),
    tag: `bid-desk-${moment}-${ref}`.slice(0, 64),
  };
}

/** The buyer's welcome email. */
export function bidDeskWelcome(o: BidDeskOrder): { subject: string; text: string } {
  return {
    subject: `Welcome to the ${BID_DESK_NAME}`,
    text: [
      `Thank you. Your ${BID_DESK_NAME} is set up for ${o.company}: ${o.trade}, ${o.area}.`,
      "",
      `Your first list arrives within ${BID_DESK_FIRST_LIST}, and a new one every Monday after that.`,
      "",
      "Three answers will make the lists sharper. Just reply to this email:",
      "1. The largest job, in dollars, you would bid on.",
      "2. Any kind of work you do not want to see.",
      "3. Whether you are bonded, and any licenses or certifications you hold.",
      "",
      "When you see a job you want, reply with it and I will prepare the bid paperwork. One prepared bid is included each month.",
      "",
      `After you submit, tell me. ${BID_DESK_FOLLOW_UP} ${BID_DESK_FOLLOW_UP_LIMIT}`,
      "",
      BID_DESK_LIMITS,
      "",
      "Nathaniel",
      "Contrax",
    ].join("\n"),
  };
}
