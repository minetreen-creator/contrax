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

export function privateListWelcome(planId?: unknown, metro?: unknown, names?: unknown): { subject: string; text: string } {
  const plan = PRIVATE_PLANS.find((p) => p.id === planId) ?? null;
  const area = typeof metro === "string" && metro ? metro : null;
  const withNames = PRIVATE_NAMES_INCLUDED || names === true || names === "1" || names === "true";
  const each = plan && !withNames
    ? "Each project comes with what it is, where it is, where it stands and the next date that matters."
    : "Each project comes with what it is, where it is, where it stands and the next date that matters. Where the record names the owner or the contractor, the list does too, with a phone number where the record gives one.";
  return {
    subject: "You're in: the Contrax Private Projects List",
    text: [
      "Thank you for subscribing.",
      "",
      `Your first list arrives by email within ${PRIVATE_LIST_FIRST}. After that it comes every Monday.`,
      "",
      ...(plan ? [`Your plan: ${plan.name}${plan.id !== "all_states" && area ? `, ${area}` : ""}${withNames && !PRIVATE_NAMES_INCLUDED ? ", with names and phone numbers" : ""}.`, ""] : []),
      each,
      "",
      plan
        ? "One thing that helps: reply and tell me your trade, and I will put the closest matches at the top of yours."
        : "One thing that helps: reply and tell me your trade and where you work, and I will put the closest matches at the top of yours.",
      "",
      "This list comes from public records and published reports. Plans change, get delayed or get cancelled, and it is not a promise of work.",
      "",
      plan ? privatePlanTerms(plan, privateNames(names)) : PRIVATE_LIST_TERMS,
      "",
      "Nathaniel",
      "Contrax",
    ].join("\n"),
  };
}

export function privateListOwnerNotice(moment: PrivateListMoment, ref: string, email: string | null, planLine?: string): { subject: string; text: string } {
  const what = moment === "started" ? "A new subscriber paid for" : moment === "cancelled" ? "A subscriber cancelled" : "A payment failed on";
  return {
    subject: moment === "started" ? `Paid: Private Projects List (${planLine ? planLine.replace(/^Plan: /, "").replace(/, (metro area|state|with names).*$/, "") : PRIVATE_LIST_PRICE})` : `Private Projects List: ${moment.replace("_", " ")}`,
    text: [
      `${what} the Private Projects List.`,
      "",
      `Subscriber: ${email ?? "(no email on the record)"}`,
      `Stripe reference: ${ref}`,
      ...(planLine ? [planLine] : []),
      "",
      moment === "started"
        ? `They were told the first list arrives within ${PRIVATE_LIST_FIRST}, then every Monday. Ask Claude to send it.`
        : "Nothing else was sent to them.",
    ].join("\n"),
  };
}

/**
 * Plans by size (owner 2026-12-20: "you do the new pricing"; "maybe add a whole state package at a
 * more expensive price tag"; "do 1 and 2" to Metro $49, State $99, All States $249 and names for
 * $100 more). This replaces the Region and Region Plus plans that were live for a few minutes the
 * same morning. Prices are inline at checkout, so nothing is set up in Stripe.
 */
export type PrivatePlanId = "metro" | "state" | "all_states";
export type PrivatePlan = { id: PrivatePlanId; name: string; cents: number; price: string; covers: string; gets: readonly string[] };
export const PRIVATE_PLANS: readonly PrivatePlan[] = [
  {
    id: "metro", name: "Metro", cents: 4900, price: "$49 a month",
    covers: "One metro area of your choice",
    gets: ["Every project on the list in your metro area", "What it is, where it is and where it stands", "The owner, contractor and phone number, wherever the record gives them", "A new list every Monday"],
  },
  {
    id: "state", name: "State", cents: 9900, price: "$99 a month",
    covers: "One whole state of your choice",
    gets: ["Every project on the list in your state", "What it is, where it is and where it stands", "The owner, contractor and phone number, wherever the record gives them", "A new list every Monday"],
  },
  {
    id: "all_states", name: "All States", cents: 24900, price: "$249 a month",
    covers: "Every state on the list",
    gets: ["Every project on the list, in every state", "New states as they are added, at the same price", "The owner, contractor and phone number, wherever the record gives them", "A new list every Monday"],
  },
];
/** The pricing page sells these plans and nothing else. Set to false to put the earlier pricing page back. */
export const PRIVATE_PRICING_LIVE = true;
export const PRIVATE_PLAN_DEFAULT: PrivatePlanId = "state";
export const PRIVATE_PLAN_FROM = "From $49 a month";
export const PRIVATE_METROS = ["Richmond area", "Hampton Roads", "Northern Virginia", "Western and Southern Virginia", "Baltimore area", "Maryland suburbs of DC", "Washington, DC", "Raleigh and Cary", "Philadelphia", "New York City", "Miami", "Orlando"] as const;
/**
 * Maryland and Washington, DC are sold as one. A state that is read in only some places says which,
 * so nobody buys a whole state and finds two cities (added 2026-12-20 as each first read came back).
 */
export const PRIVATE_STATES = ["Virginia", "Maryland and Washington, DC", "New Jersey", "New York (New York City)", "Pennsylvania (Philadelphia)", "North Carolina (Raleigh and Cary)", "Florida (Miami and Orlando)"] as const;
/**
 * Names and phone numbers are in every plan (owner 2026-12-20: "Should we add names and phone number
 * to all plans, as thats what people want?"; "yes"). The $100 add-on that was live for a few minutes
 * is no longer offered; PRIVATE_NAMES_INCLUDED turns it off at the page and at checkout.
 */
export const PRIVATE_NAMES_INCLUDED: boolean = true;
export const PRIVATE_NAMES_CENTS = 10000;
export const PRIVATE_NAMES_PRICE = "$100 a month";
export const PRIVATE_NAMES_NAME = "Names and phone numbers";
export const PRIVATE_NAMES_WHAT = "The owner and the contractor on each project where the record names them, and a phone number where the record gives one.";

export function privatePlan(id: unknown): PrivatePlan {
  return PRIVATE_PLANS.find((p) => p.id === id) ?? PRIVATE_PLANS.find((p) => p.id === PRIVATE_PLAN_DEFAULT)!;
}
/** A metro area from a request, or null when it is not one of ours. */
export function privateMetro(v: unknown): string | null {
  return typeof v === "string" && (PRIVATE_METROS as readonly string[]).includes(v) ? v : null;
}
/** A state from a request, or null when it is not one of ours. */
export function privateState(v: unknown): string | null {
  return typeof v === "string" && (PRIVATE_STATES as readonly string[]).includes(v) ? v : null;
}
/** The area a plan needs chosen before checkout: a metro, a state, or nothing for All States. */
export function privateArea(plan: PrivatePlan, v: unknown): string | null {
  return plan.id === "metro" ? privateMetro(v) : plan.id === "state" ? privateState(v) : null;
}
/** Whether a checkout carries the paid names add-on: never while names are in every plan. */
export const privateNames = (v: unknown): boolean => !PRIVATE_NAMES_INCLUDED && (v === true || v === "1" || v === "true");
export function privatePlanTerms(plan: PrivatePlan, names = false): string {
  const total = (plan.cents + (names ? PRIVATE_NAMES_CENTS : 0)) / 100;
  return `$${total} a month until you cancel. Monthly payments are not refunded.`;
}
/** The line for the owner's notice, so the right list is sent. */
export function privatePlanLine(planId: unknown, area: unknown, names: unknown = false): string {
  const plan = privatePlan(planId);
  const where = plan.id === "all_states" ? "" : `, ${plan.id === "metro" ? "metro area" : "state"}: ${privateArea(plan, area) ?? "not chosen, ask them"}`;
  return `Plan: ${plan.name} (${plan.price})${where}${privateNames(names) ? `, with names and phone numbers (+${PRIVATE_NAMES_PRICE})` : ""}`;
}

/**
 * Owner 2026-12-20: "Might as well add the entire eastern seaboard"; "might as well say the entire
 * eastern seaboard". The site says where the list is going and, in the same breath, where it is
 * live today, so nobody pays for a state that has no projects yet. Update PRIVATE_LIVE_STATES as
 * each new state's first read comes back with projects.
 */
export const PRIVATE_LIVE_STATES = "Virginia, Maryland, Washington, DC, New Jersey, New York City, Philadelphia, Raleigh, Miami and Orlando";
export const PRIVATE_SEABOARD_LINE = `Expanding across the entire Eastern Seaboard, Maine to Florida. Live today: ${PRIVATE_LIVE_STATES}.`;
