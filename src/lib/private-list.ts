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

/** Private plans are never free: completion is not evidence that funds settled. */
export function privateCheckoutPaymentAction(eventType: string, paymentStatus: unknown): "fulfill" | "wait" | "ignore" {
  if (eventType === "checkout.session.completed" || eventType === "checkout.session.async_payment_succeeded") {
    return paymentStatus === "paid" ? "fulfill" : "wait";
  }
  return "ignore";
}

/** Only a currently active, paid subscription can receive ongoing lists. */
export function privateSubscriptionDeliveryStatus(status: string): "active" | "suspended" | "cancelled" {
  if (status === "active") return "active";
  if (status === "canceled" || status === "incomplete_expired") return "cancelled";
  return "suspended";
}

/**
 * The 14-day pass (owner 2026-12-27, "do 1 now": 14 days in place of 7, still $19; owner 2026-12-21: asked about a 7-day trial with the real information gated, was
 * advised a paid pass with the real information instead, and set the price: "how does $19 sound?",
 * "yes"). One market, the full list with names and addresses, $19 one time, no renewal. It keeps
 * "no free ones" and it cannot turn into a refund request, because nothing recurs. PURE.
 */
export const PRIVATE_PASS_CENTS = 1900;
export const PRIVATE_PASS_DAYS = 14;
export const PRIVATE_PASS_NAME = "14-Day Pass";
export const PRIVATE_PASS_PRICE = "$19 one time";
/** Owner 2026-12-27 ("yes"): every pass button says the $19 is a credit, in words that stay true: it comes off only for a buyer who moves to a monthly plan inside the pass. Never "risk-free"; the pass is not refunded. */
export const PASS_CREDIT_TAIL = "$19 credit toward a monthly plan";
export const PASS_CREDIT_TAIL_ES = "crédito de $19 para un plan mensual";
export const PRIVATE_PASS_TERMS = `$19 one time for one market. It does not renew, and it is not refunded. Your list is emailed within minutes of paying, and anything new in the next ${PRIVATE_PASS_DAYS} days follows on Monday.`;
/** Owner 2026-12-21 ("Build it"): a pass buyer who moves to a monthly plan inside the 14 days gets the $19 off the first month. */
export const PRIVATE_PASS_CREDIT_LINE = `Move to a monthly plan within the ${PRIVATE_PASS_DAYS} days using the upgrade link in your pass email for $19 off your first month. If you subscribe separately with the same email, the credit applies to your next monthly charge.`;
/** The link in the pass welcome email; the pass's own payment reference is what earns the credit, once. */
export const passCreditLink = (ref: string): string => `https://www.contrax.company/pricing?pass=${encodeURIComponent(ref)}`;
/**
 * Owner 2026-12-21 ("I don't want to approve refunds at all maybe a credit system"): a pass buyer who
 * takes a monthly plan without using their link is found by their email, and the $19 goes on their
 * account as a credit that Stripe takes off the next month's charge. No refund is ever sent. PURE.
 */
/**
 * Owner 2026-12-23 ("do everything but 2", fix 3 of the buying-path review): three people reached the
 * payment page that week and all three left without a trace. When a payment page is left unfinished,
 * Stripe gives back the email the visitor typed (only if they typed one and agreed to hear from us)
 * and a link that reopens the same page. One note goes out, once, and says so.
 */
/** Owner 2026-12-31 ("stop ... all follow up notes"): off. No reminder goes to anyone who leaves the payment page. */
export const PRIVATE_RECOVERY_ON = false;
/** Minutes a payment page stays open before it counts as left unfinished. Stripe's floor is 30. */
export const PRIVATE_CHECKOUT_MINUTES = 60;
/**
 * Owner 2026-12-26 ("we need real revenue starting now", then "just 3"): four people reached the card
 * form in a week and left, and none could be reached, because the email was only asked for on the
 * payment page. The buy box now asks where to send the list before it opens the payment page, and
 * says plainly that one reminder follows if the payment is not finished. That sentence is what lets
 * the reminder go out; an address that arrives any other way still needs the buyer's own yes.
 */
export const PRIVATE_EMAIL_LABEL = "Where should we send your list?";
export const PRIVATE_EMAIL_NOTE = "Your list goes to this address. If you leave before paying, we send one reminder and nothing else.";
export const PRIVATE_EMAIL_MISSING = "Type the email address your list should go to.";
/** A usable address in lower case, or "" for anything else. */
export function privateBuyerEmail(v: unknown): string {
  const s = typeof v === "string" ? v.trim().toLowerCase() : "";
  return s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : "";
}

export function privateRecoveryNote(what: string, url: string, samePage = true): { subject: string; text: string } {
  return {
    subject: `Your ${what} is still here`,
    text: [
      `You started to get the ${what} from Contrax and did not finish.`,
      "",
      samePage ? "If something got in the way, this link opens the same payment page with your choice already filled in:" : "If something got in the way, this link takes you back to the list, where you can pick your city again:",
      url,
      "",
      `${samePage ? "The link works for 30 days. " : ""}If you decided it is not for you, ignore this note. It is the only one we send about it.`,
      "",
      "Nathaniel",
      "Contrax",
      "www.contrax.company",
    ].join("\n"),
  };
}

export function passCreditLaterNote(): { subject: string; text: string } {
  return {
    subject: "Your $19 pass credit is on your account",
    text: [
      "Thank you for moving to a monthly plan.",
      "",
      "You bought a 14-Day Pass with this email in the last two weeks, so the $19 you paid for it is now a credit on your account. It comes off your next monthly charge automatically. There is nothing you need to do.",
      "",
      "Nathaniel",
      "Contrax",
    ].join("\n"),
  };
}
/** A payment reference as Stripe writes one; anything else is ignored. */
export const passRefOk = (v: unknown): v is string => typeof v === "string" && /^cs_[A-Za-z0-9_]{10,120}$/.test(v);
/**
 * The all-markets report (owner 2026-12-22, "2" then "agreed"): every project in every market, once,
 * for one payment of $149. For the buyer who works across cities and will not subscribe. It is a
 * different thing from the $19 pass (one market, fourteen days): one spreadsheet, sent once, nothing after.
 */
export const PRIVATE_REPORT_CENTS = 14900;
export const PRIVATE_REPORT_NAME = "All-Markets Report";
export const PRIVATE_REPORT_PRICE = "$149 one time";
export const PRIVATE_REPORT_TERMS = "$149 one time for every market. It does not renew, and it is not refunded. Your list is emailed within minutes of paying. It is sent once; nothing follows.";
/**
 * What the Stripe payment page says above its Pay button (owner 2026-12-22, "move the refund line"):
 * the no-refund sentence stays on the pricing page at each button and in the email sent after paying,
 * and is no longer the last thing a buyer reads before paying.
 */
export const PRIVATE_REPORT_PAY_NOTE = "One payment of $149. It does not renew. Your list is emailed within minutes of paying.";
export const PRIVATE_PASS_PAY_NOTE = `One payment of $19 for one market. It does not renew. Your list is emailed within minutes of paying.`;
export function privatePlanPayNote(plan: PrivatePlan, yearly = false): string {
  return yearly ? `${privateYearlyPrice(plan)} until you cancel: two months free compared with paying monthly.` : `${plan.price} until you cancel.`;
}
export const PRIVATE_REPORT_GETS: readonly string[] = [
  "Every project in every market, in one spreadsheet",
  "The contractor's and owner's names wherever the record gives them",
  "The address, the cost where the record gives one, and the stage of each job",
  "Sort it by city, value or contractor and work it your way",
];
export const PRIVATE_PASS_GETS: readonly string[] = [
  "Every project in one market, the same list subscribers get",
  "The contractor's name, and a phone number where the record has one",
  "The address, the cost and the stage of each job",
  "A spreadsheet you can sort and call from",
];
/** True while a pass bought at `startedAt` is still inside its days. */
export function passActive(startedAt: string | Date, now: Date): boolean {
  const elapsed = now.getTime() - new Date(startedAt).getTime();
  return elapsed >= 0 && elapsed < PRIVATE_PASS_DAYS * 86400000;
}

export function privateListWelcome(planId?: unknown, markets?: unknown, billing?: unknown, ref?: string): { subject: string; text: string } {
  if (billing === "report") {
    return {
      subject: "Your Contrax All-Markets Report",
      text: [
        "Thank you. Your report is on its way.",
        "",
        "It covers every market on the list, in one spreadsheet, and arrives in a separate email. If it has not arrived within an hour, reply to this email and I will send it by hand.",
        "",
        "Each project comes with what it is, where it is, where it stands and the date that matters. Where the record names the owner or the contractor, the list does too. Some cities do not publish those names or a dollar value, and for those the columns are blank.",
        "",
        "The report is sent once and does not renew. To get new projects as they are filed, All-Access is $249 a month: contrax.company/pricing",
        "",
        "This list comes from public records and published reports. Plans change, get delayed or get cancelled, and it is not a promise of work.",
        "",
        PRIVATE_REPORT_TERMS,
        "",
        "Nathaniel",
        "Contrax",
      ].join("\n"),
    };
  }
  if (billing === "pass") {
    const picked = privatePlanMarkets(privatePlan("one"), markets);
    return {
      subject: "Your Contrax 14-Day Pass",
      text: [
        "Thank you. Your pass is active.",
        "",
        `Your market: ${picked && picked.length ? picked.join(", ") : "the one you picked"}.`,
        "",
        "Your full list is on its way in a separate email, with a spreadsheet attached. If it has not arrived within an hour, reply to this email and I will send it by hand.",
        "",
        "Each project comes with what it is, where it is, where it stands and the next date that matters. Where the record names the owner or the contractor, the list does too, with a phone number where the record gives one.",
        "",
        `The pass runs for ${PRIVATE_PASS_DAYS} days and does not renew. To keep the list coming every Monday, the Single Market plan is $49 a month.`,
        "",
        `${PRIVATE_PASS_CREDIT_LINE} Use this link so the credit is applied: ${passRefOk(ref) ? passCreditLink(ref) : "contrax.company/pricing"}`,
        "",
        "If you sign up another way with this same email, the $19 still counts: it goes on your account and comes off your second month.",
        "",
        "This list comes from public records and published reports. Plans change, get delayed or get cancelled, and it is not a promise of work.",
        "",
        PRIVATE_PASS_TERMS,
        "",
        "Nathaniel",
        "Contrax",
      ].join("\n"),
    };
  }
  const plan = PRIVATE_PLANS.find((p) => p.id === planId) ?? null;
  const picked = plan ? privatePlanMarkets(plan, markets) : null;
  return {
    subject: "You're in: the Contrax Private Projects List",
    text: [
      "Thank you for subscribing.",
      "",
      `Your first list arrives by email within ${PRIVATE_LIST_FIRST}. After that it comes every Monday.`,
      "",
      ...(plan ? [`Your plan: ${plan.name}${plan.id === "all" ? ", every market" : picked && picked.length ? `: ${picked.join(", ")}` : ""}.`, ""] : []),
      "Each project comes with what it is, where it is, where it stands and the next date that matters. Where the record names the owner or the contractor, the list does too, with a phone number where the record gives one.",
      "",
      "One thing that helps: reply and tell me your trade, and I will put the closest matches at the top of yours.",
      "",
      "This list comes from public records and published reports. Plans change, get delayed or get cancelled, and it is not a promise of work.",
      "",
      plan ? privatePlanTerms(plan, billing === "year") : PRIVATE_LIST_TERMS,
      "",
      "Nathaniel",
      "Contrax",
    ].join("\n"),
  };
}

export function privateListOwnerNotice(moment: PrivateListMoment, ref: string, email: string | null, planLine?: string): { subject: string; text: string } {
  const what = moment === "started" ? "A new subscriber paid for" : moment === "cancelled" ? "A subscriber cancelled" : "A payment failed on";
  return {
    subject: moment === "started" ? `Paid: Private Projects List (${planLine ? planLine.replace(/^Plan: /, "").replace(/, (markets:|every market).*$/, "") : PRIVATE_LIST_PRICE})` : `Private Projects List: ${moment.replace("_", " ")}`,
    text: [
      `${what} the Private Projects List.`,
      "",
      `Subscriber: ${email ?? "(no email on the record)"}`,
      `Stripe reference: ${ref}`,
      ...(planLine ? [planLine] : []),
      "",
      moment === "started"
        ? `They were told the first list arrives within ${PRIVATE_LIST_FIRST}, then every Monday. It is sent automatically on the next morning run; nothing for you to do.`
        : "Nothing else was sent to them.",
    ].join("\n"),
  };
}

/**
 * Plans by market (owner 2026-12-20: "you do the new pricing"; then a "Markets" proposal he passed
 * along: one market $49, up to four $129, every market $249). A market is a place the list is
 * actually read today, so the State and Metro split and its half-covered states are gone. This
 * replaces Metro, State and All States from earlier the same morning. Names and phone numbers are
 * in every plan, wherever the record gives them (owner, "yes"). Prices are inline at checkout, so
 * nothing is set up in Stripe.
 */
export type PrivatePlanId = "one" | "four" | "all";
export type PrivatePlan = { id: PrivatePlanId; name: string; cents: number; price: string; markets: number; covers: string; gets: readonly string[] };
const NAMES_LINE = "The owner, contractor and phone number, wherever the record gives them";
export const PRIVATE_PLANS: readonly PrivatePlan[] = [
  {
    id: "one", name: "Single Market", cents: 4900, price: "$49 a month", markets: 1,
    covers: "One market of your choice",
    gets: ["Every project on the list in your market", "What it is, where it is and where it stands", NAMES_LINE, "A new list every Monday"],
  },
  {
    id: "four", name: "Multi-Market", cents: 12900, price: "$129 a month", markets: 4,
    covers: "Up to four markets of your choice",
    gets: ["Every project on the list in up to four markets", "Made for work across city and state lines", NAMES_LINE, "A new list every Monday"],
  },
  {
    id: "all", name: "All-Access", cents: 24900, price: "$249 a month", markets: 0,
    covers: "Every market on the list",
    gets: ["Every project on the list, in every market", "New markets as they are added, at the same price", NAMES_LINE, "A new list every Monday, with a spreadsheet file", "New projects by email every morning, not only on Mondays"],
  },
];
/** The pricing page sells these plans and nothing else. Set to false to put the earlier pricing page back. */
export const PRIVATE_PRICING_LIVE = true;
export const PRIVATE_PLAN_DEFAULT: PrivatePlanId = "one";
export const PRIVATE_PLAN_FROM = "From $49 a month";
/** The places the list is read today. Add one only after its first read has come back with projects. */
export const PRIVATE_MARKETS = ["Virginia", "Maryland", "Washington, DC", "New Jersey", "New York City", "Philadelphia", "Raleigh", "Miami", "Orlando", "Boston", "Charlotte", "Birmingham", "Seattle", "San Francisco", "Los Angeles", "San Diego", "Sacramento", "Portland, OR", "Nashville", "Louisville", "Columbus, OH", "Cleveland", "Knoxville", "Cincinnati", "Austin", "Dallas", "Houston", "Chicago", "Detroit", "Atlanta", "Denver", "Chattanooga", "Phoenix", "Minneapolis", "Kansas City", "Tucson", "Henderson, NV", "San Jose", "South Carolina", "New Orleans", "Little Rock", "Pittsburgh", "Sioux Falls", "Fargo", "Madison"] as const;
/**
 * Owner 2026-12-23 ("yes"): the Dallas market also carries Fort Worth, so visitors see it as
 * "Dallas–Fort Worth". The stored market name, the checkout value and the page address stay
 * "Dallas", so existing links and subscriptions are untouched.
 */
export const MARKET_LABELS: Record<string, string> = { Dallas: "Dallas–Fort Worth", "Henderson, NV": "Las Vegas", "New Orleans": "Louisiana" };
export const marketLabel = (market: string): string => MARKET_LABELS[market] ?? market;
/** With the city chosen and its live count in hand, the $19 button says how many jobs it opens (owner 2026-12-26, a review he passed along). Null until both are known. */
export const passButtonWithCount = (market: string, total: number | null | undefined): string | null =>
  market && total && total > 0 ? `See ${total.toLocaleString("en-US")} ${marketLabel(market)} jobs for ${PRIVATE_PASS_DAYS} days: $19 (${PASS_CREDIT_TAIL}) →` : null;
/** Owner 2026-12-23 ("yes" to tightening the pricing page): the one line that stands in for the full market list until it is opened, and the Multi-Market picker's closed label. */
export const PRICING_MARKETS_SUMMARY = `${PRIVATE_MARKETS.length} markets coast to coast. See them all`;
export function fourPickerLabel(picked: readonly string[]): string {
  return picked.length === 0 ? "Pick up to four markets" : `${picked.length} of 4 picked: ${picked.map(marketLabel).join(", ")}`;
}
/** Owner 2026-12-23 ("yes" to the $19 box on the sign-in page): the line above the $19 pass on the sign-in page, for buyers who think they must sign in before they can pay. */
export const LOGIN_NO_ACCOUNT_LINE = "You do not need an account to buy. Pick your city, pay $19, and see its full list for 14 days.";
export const PRIVATE_MARKETS_LINE = `Pick from: ${PRIVATE_MARKETS.map(marketLabel).join(" · ")}`;
/** Places read but too small to sell alone yet (owner 2026-12-20: keep them as All-Access extras). Must match ALL_ACCESS_EXTRA in private-delivery. */
export const PRIVATE_ALL_ACCESS_EXTRA_LINE = "Also includes Buffalo, NY, Hartford, CT, DeKalb County, GA (metro Atlanta), state-registered projects across the rest of Texas (San Antonio, El Paso and beyond), planning projects in Boise, ID, approved development plans across Delaware, and planning and review board projects read weekly in Portland, ME, Manchester, NH, Providence, RI, Long Island, NY, Atlanta, GA, Charlotte, NC, and Tampa, Jacksonville and Fort Lauderdale, FL.";

export function privatePlan(id: unknown): PrivatePlan {
  return PRIVATE_PLANS.find((p) => p.id === id) ?? PRIVATE_PLANS.find((p) => p.id === PRIVATE_PLAN_DEFAULT)!;
}
/** The markets from a request that are ours, in our order, with no repeats. Accepts a list or one "A; B" string. */
export function privateMarkets(v: unknown): string[] {
  const asked = Array.isArray(v) ? v : typeof v === "string" ? v.split(";") : [];
  const want = new Set(asked.filter((x): x is string => typeof x === "string").map((x) => x.trim()));
  return (PRIVATE_MARKETS as readonly string[]).filter((m) => want.has(m));
}
/** The markets a plan may be bought with, or null when the choice does not fit the plan. All-Access takes none. */
export function privatePlanMarkets(plan: PrivatePlan, v: unknown): string[] | null {
  if (plan.id === "all") return [];
  const picked = privateMarkets(v);
  return picked.length >= 1 && picked.length <= plan.markets ? picked : null;
}
/**
 * Owner 2026-12-20 ("1,5"): a yearly plan at ten times the monthly price, so a year costs what ten
 * months do. Same list, same markets; only the billing differs.
 */
export const PRIVATE_YEARLY_MONTHS = 10;
export function privateYearlyCents(plan: PrivatePlan): number {
  return plan.cents * PRIVATE_YEARLY_MONTHS;
}
export function privateYearlyPrice(plan: PrivatePlan): string {
  return `$${(privateYearlyCents(plan) / 100).toLocaleString("en-US")} a year`;
}
export function privatePlanTerms(plan: PrivatePlan, yearly = false): string {
  return yearly
    ? `${privateYearlyPrice(plan)} until you cancel: two months free compared with paying monthly. Yearly payments are not refunded.`
    : `${plan.price} until you cancel. Monthly payments are not refunded.`;
}
/** The line for the owner's notice, so the right list is sent. */
export function privatePlanLine(planId: unknown, markets: unknown): string {
  const plan = privatePlan(planId);
  const picked = privatePlanMarkets(plan, markets);
  return `Plan: ${plan.name} (${plan.price})${plan.id === "all" ? ", every market" : `, markets: ${picked ? picked.join(", ") : "not chosen, ask them"}`}`;
}

/**
 * Owner 2026-12-20: "Might as well add the entire eastern seaboard"; "might as well say the entire
 * eastern seaboard". The site says where the list is going and, in the same breath, where it is
 * live today, so nobody pays for a state that has no projects yet. Update PRIVATE_LIVE_STATES as
 * each new state's first read comes back with projects.
 */
// Owner 2026-12-21 (a review he passed along: the market paragraph was "slightly dense to read on a
// single glance"): the live places are grouped by region so the line can be scanned.
export const PRIVATE_LIVE_REGIONS: readonly { region: string; places: string }[] = [
  { region: "East Coast", places: "Virginia, Maryland, Washington, DC, New Jersey, New York City, Philadelphia, Pittsburgh, Boston, Raleigh, Charlotte, South Carolina, Miami, Orlando" },
  { region: "South and Midwest", places: "Birmingham, AL, Nashville, Knoxville, Louisville, Columbus, OH, Cleveland, Cincinnati, Chicago, Madison, Detroit, Minneapolis, Kansas City, Sioux Falls, Fargo, Atlanta, Chattanooga, Louisiana (New Orleans and Baton Rouge), Little Rock" },
  { region: "Texas", places: "Austin, Dallas–Fort Worth (with Plano, Frisco, McKinney and Arlington), Houston" },
  { region: "Mountain West", places: "Denver, Phoenix, Tucson, Las Vegas" },
  { region: "West Coast", places: "Seattle, Portland, OR, San Francisco, San Jose, Sacramento, Los Angeles, San Diego" },
];
export const PRIVATE_LIVE_STATES = PRIVATE_LIVE_REGIONS.map((g) => `${g.region}: ${g.places}`).join(" | ");
export const PRIVATE_SEABOARD_LINE = `Coast to coast, ${PRIVATE_MARKETS.length} markets. Live today: ${PRIVATE_LIVE_STATES}.`;

/**
 * Trades a subscriber can pick at checkout (owner 2026-12-20, from the competitor review: match
 * projects to the sub's trade). The words are what a permit or plan title says when the trade is
 * named in the scope. A project that names no trade still goes on the list, below the matches.
 */
export const PRIVATE_TRADES: readonly { id: string; name: string; words: RegExp }[] = [
  { id: "electrical", name: "Electrical", words: /\b(electric(al)?|lighting|generator|switchgear|ev charg\w*|low voltage)\b/i },
  { id: "plumbing", name: "Plumbing", words: /\b(plumb\w*|sewer|water (line|service|heater)|sprinkler|backflow)\b/i },
  { id: "hvac", name: "HVAC and mechanical", words: /\b(hvac|mechanical|air condition\w*|heat pump|boiler|chiller|duct\w*|rooftop unit|rtu)\b/i },
  { id: "roofing", name: "Roofing", words: /\b(re-?roof\w*|roof\w*)\b/i },
  { id: "concrete", name: "Concrete and masonry", words: /\b(concrete|foundation|slab|masonry|brick|block wall|footing\w*)\b/i },
  { id: "framing", name: "Framing, drywall and interiors", words: /\b(fram(e|ing)|drywall|partition\w*|interior (renovation|alteration|fit|build)\w*|fit-?out|build-?out|tenant (improvement|fit|build)\w*)\b/i },
  { id: "painting", name: "Painting and finishes", words: /\b(paint\w*|finish(es)?|flooring|floor covering|carpet|tile)\b/i },
  { id: "sitework", name: "Site work and paving", words: /\b(site ?work|grading|excavat\w*|paving|parking lot|storm ?water|land disturb\w*|demoli\w*|utilities)\b/i },
  { id: "supplier", name: "Supplier or equipment rental", words: /\b(new (construction|building)|erect\w*|addition|shell|ground-?up)\b/i },
  { id: "cleaning", name: "Cleaning and janitorial", words: /\b(new (construction|building)|office|retail|medical|clinic|restaurant|school|tenant)\b/i },
];
export function privateTrade(v: unknown): string {
  return typeof v === "string" && PRIVATE_TRADES.some((t) => t.id === v) ? v : "";
}
export const privateTradeName = (id: string): string => PRIVATE_TRADES.find((t) => t.id === id)?.name ?? "";
/** The rows whose title names the trade first, in their given order, then the rest. Returns how many matched. */
export function tradeFirst<T extends { title: string }>(rows: T[], trade: string): { rows: T[]; matched: number } {
  const t = PRIVATE_TRADES.find((x) => x.id === trade);
  if (!t) return { rows, matched: 0 };
  const hit = rows.filter((r) => t.words.test(r.title));
  return { rows: [...hit, ...rows.filter((r) => !t.words.test(r.title))], matched: hit.length };
}

/**
 * The note a yearly subscriber gets two weeks before the plan renews (owner 2026-12-20, from the
 * competitor review: their loudest complaint is a renewal charge nobody was warned about).
 */
export const PRIVATE_RENEWAL_NOTICE_DAYS = 14;
export function privateRenewalNotice(planId: unknown, renewsOn: string): { subject: string; text: string } {
  const plan = privatePlan(planId);
  return {
    subject: `Your Contrax yearly plan renews on ${renewsOn}`,
    text: [
      `A heads-up so there are no surprises: your Private Projects List yearly plan (${plan.name}) renews on ${renewsOn} for ${privateYearlyPrice(plan)}.`,
      "",
      "If you want to keep getting the list, there is nothing to do.",
      "",
      `If you would rather not renew, reply to this email before ${renewsOn} and I will stop the renewal.`,
      "",
      "Nathaniel",
      "Contrax",
    ].join("\n"),
  };
}
