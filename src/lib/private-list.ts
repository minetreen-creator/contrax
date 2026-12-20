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

export function privateListWelcome(planId?: unknown, metro?: unknown): { subject: string; text: string } {
  const plan = PRIVATE_PLANS.find((p) => p.id === planId) ?? null;
  const area = typeof metro === "string" && metro ? metro : null;
  const each = plan && plan.id !== "region_plus"
    ? "Each project comes with what it is, where it is, where it stands and the next date that matters."
    : "Each project comes with what it is, where it is, who is behind it, where it stands and the next date that matters. Where a builder already looks to be chosen, the list says so.";
  return {
    subject: "You're in: the Contrax Private Projects List",
    text: [
      "Thank you for subscribing.",
      "",
      `Your first list arrives by email within ${PRIVATE_LIST_FIRST}. After that it comes every Monday.`,
      "",
      ...(plan ? [`Your plan: ${plan.name}${plan.id === "metro" && area ? `, ${area}` : ""}.`, ""] : []),
      each,
      "",
      plan?.id === "metro"
        ? "One thing that helps: reply and tell me your trade, and I will put the closest matches at the top of yours."
        : "One thing that helps: reply and tell me your trade and which parts of Virginia, Maryland or DC you work in, and I will put the closest matches at the top of yours.",
      "",
      "This list comes from public records and published reports. Plans change, get delayed or get cancelled, and it is not a promise of work.",
      "",
      plan ? privatePlanTerms(plan) : PRIVATE_LIST_TERMS,
      "",
      "Nathaniel",
      "Contrax",
    ].join("\n"),
  };
}

export function privateListOwnerNotice(moment: PrivateListMoment, ref: string, email: string | null, planLine?: string): { subject: string; text: string } {
  const what = moment === "started" ? "A new subscriber paid for" : moment === "cancelled" ? "A subscriber cancelled" : "A payment failed on";
  return {
    subject: moment === "started" ? `Paid: Private Projects List (${planLine ? planLine.replace(/^Plan: /, "").replace(/, metro area.*$/, "") : PRIVATE_LIST_PRICE})` : `Private Projects List: ${moment.replace("_", " ")}`,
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
 * Three plans (owner 2026-12-20: "we have multiple pricing plans, lets change their names to
 * something relevant and you do the new pricing"; "do number 2" to Metro, Region and Region Plus at
 * $49, $99 and $199). Region is the list as it was sold from 2026-12-17, at the same price. Prices
 * are inline at checkout, so nothing is set up in Stripe.
 */
export type PrivatePlanId = "metro" | "region" | "region_plus";
export type PrivatePlan = { id: PrivatePlanId; name: string; cents: number; price: string; covers: string; gets: readonly string[] };
export const PRIVATE_PLANS: readonly PrivatePlan[] = [
  {
    id: "metro", name: "Metro", cents: 4900, price: "$49 a month",
    covers: "One metro area of your choice",
    gets: ["Every project on the list in your metro area", "What it is, where it is and where it stands", "The next date that matters on each one", "A new list every Monday"],
  },
  {
    id: "region", name: "Region", cents: 9900, price: "$99 a month",
    covers: "All of Virginia, Maryland and Washington, DC",
    gets: ["Every project on the list, in every area", "What it is, where it is and where it stands", "The next date that matters on each one", "A new list every Monday"],
  },
  {
    id: "region_plus", name: "Region Plus", cents: 19900, price: "$199 a month",
    covers: "All of Virginia, Maryland and Washington, DC, with the names",
    gets: ["Everything in Region", "The owner and the contractor, where the record names them", "A phone number, where the record gives one", "Your list sorted to your trade"],
  },
];
/** The pricing page sells these three plans and nothing else. Set to false to put the earlier pricing page back. */
export const PRIVATE_PRICING_LIVE = true;
export const PRIVATE_PLAN_DEFAULT: PrivatePlanId = "region";
export const PRIVATE_PLAN_FROM = "From $49 a month";
export const PRIVATE_METROS = ["Richmond area", "Hampton Roads", "Northern Virginia", "Western and Southern Virginia", "Baltimore area", "Maryland suburbs of DC", "Washington, DC"] as const;

/** The plan for an id from a request; anything unknown is Region, the plan the page sold before there were three. */
export function privatePlan(id: unknown): PrivatePlan {
  return PRIVATE_PLANS.find((p) => p.id === id) ?? PRIVATE_PLANS.find((p) => p.id === PRIVATE_PLAN_DEFAULT)!;
}
/** A metro area from a request, or null when it is not one of ours. */
export function privateMetro(v: unknown): string | null {
  return typeof v === "string" && (PRIVATE_METROS as readonly string[]).includes(v) ? v : null;
}
export function privatePlanTerms(plan: PrivatePlan): string {
  return `${plan.price} until you cancel. Monthly payments are not refunded.`;
}
/** The line for the owner's notice, so the right list is sent. */
export function privatePlanLine(planId: unknown, metro: unknown): string {
  const plan = privatePlan(planId);
  const m = privateMetro(metro);
  return `Plan: ${plan.name} (${plan.price})${plan.id === "metro" ? `, metro area: ${m ?? "not chosen, ask them"}` : ""}`;
}
