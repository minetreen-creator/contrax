/**
 * Private projects list (owner 2026-12-17: "$99"; "lets put this on the homepage"; "lets sell" it):
 * a weekly list of private building projects in Virginia found early in county records and
 * published reports, $99 a month. Prices are inline at checkout, so nothing is set up in Stripe.
 * No account is needed: Stripe collects the email and the list is sent by email.
 * No freebies: the page describes each project without naming who is behind it.
 * Pure and client-safe: the price, the wording and the emails.
 */
export const PRIVATE_LIST_PRODUCT = "private_projects_list";
export const PRIVATE_LIST_NAME = "Contrax Private Projects List";
export const PRIVATE_LIST_PATH = "/private-projects";
export const PRIVATE_LIST_CENTS = 9900;
export const PRIVATE_LIST_PRICE = "$99 a month";
export const PRIVATE_LIST_FIRST = "one business day";
/** Monthly payments are not refunded (owner rule); the wording never says "cancel anytime". */
export const PRIVATE_LIST_TERMS = "$99 a month until you cancel. Monthly payments are not refunded.";

export type PrivateListMoment = "started" | "cancelled" | "payment_failed";

export function privateListWelcome(): { subject: string; text: string } {
  return {
    subject: "You're in: the Contrax Private Projects List",
    text: [
      "Thank you for subscribing.",
      "",
      `Your first list arrives by email within ${PRIVATE_LIST_FIRST}. After that it comes every Monday.`,
      "",
      "Each project comes with what it is, where it is, who is behind it, where it stands and the next date that matters. Where a builder already looks to be chosen, the list says so.",
      "",
      "One thing that helps: reply and tell me your trade and which parts of Virginia, Maryland or DC you work in, and I will put the closest matches at the top of yours.",
      "",
      "This list comes from public records and published reports. Plans change, get delayed or get cancelled, and it is not a promise of work.",
      "",
      PRIVATE_LIST_TERMS,
      "",
      "Nathaniel",
      "Contrax",
    ].join("\n"),
  };
}

export function privateListOwnerNotice(moment: PrivateListMoment, ref: string, email: string | null): { subject: string; text: string } {
  const what = moment === "started" ? "A new subscriber paid for" : moment === "cancelled" ? "A subscriber cancelled" : "A payment failed on";
  return {
    subject: moment === "started" ? `Paid: Private Projects List (${PRIVATE_LIST_PRICE})` : `Private Projects List: ${moment.replace("_", " ")}`,
    text: [
      `${what} the Private Projects List.`,
      "",
      `Subscriber: ${email ?? "(no email on the record)"}`,
      `Stripe reference: ${ref}`,
      "",
      moment === "started"
        ? `They were told the first list arrives within ${PRIVATE_LIST_FIRST}, then every Monday. Ask Claude to send it.`
        : "Nothing else was sent to them.",
    ].join("\n"),
  };
}
