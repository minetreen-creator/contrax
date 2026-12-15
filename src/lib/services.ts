/**
 * Done-for-you services (owner 2026-12-15: "do all 5 of those and make sure they are also in
 * stripe"). Four one-time orders, each prepared by us and delivered by email: SAM renewal,
 * capability statement, certification application and a bid result report. (The fifth idea, Award
 * Leads, already sells on /leads.) Same rules as Get Registered to Bid: the buyer submits anything
 * that goes to a government site, we never ask for a tax ID, bank details or a Social Security
 * number, and no page promises an approval or a win. The order lives in the Stripe session, so
 * there is no table; the buyer's answers arrive by email reply.
 * Pure and client-safe: prices, wording and the checks.
 */
export const SERVICES_PATH = "/services";
export const SERVICE_NOT_GOV_NOTE = "Contrax is a private company. We are not a government agency and we are not affiliated with SAM.gov, the SBA or any state.";
export const SERVICE_NO_PRIVATE_NOTE = "You submit everything yourself, so your tax ID, bank details and logins never pass through us. Do not send them to us.";
export const SERVICE_FINAL_SALE_NOTE = "One payment. Nothing renews.";

export interface Service {
  slug: string;
  /** Stripe metadata.product; also how the webhook recognises the order. */
  product: string;
  name: string;
  price: string;
  cents: number;
  delivery: string;
  /** Small line over the headline: who it is for. */
  forWho: string;
  intro: string;
  /** One line for the menu, the list page and Stripe. */
  short: string;
  includes: readonly { name: string; what: string }[];
  questions: readonly string[];
  /** The honest limits of this service, shown in a box near the top. */
  readFirst: string;
  /** What we cannot promise. */
  noPromise: string;
}

export const SERVICES: readonly Service[] = [
  {
    slug: "sam-renewal",
    product: "service_sam_renewal",
    name: "SAM Renewal, Prepared",
    price: "$99",
    cents: 9900,
    delivery: "2 business days",
    forWho: "For businesses already registered in SAM.gov",
    intro:
      "A SAM.gov registration lasts one year. If it lapses, a federal agency cannot award you a contract and cannot pay you on one you hold. Tell us about your company and we prepare the whole renewal: you sign in, copy the answers and press submit.",
    short: "Your yearly SAM.gov renewal written out, ready to submit",
    includes: [
      { name: "Every renewal screen, written out", what: "Each step SAM.gov asks you to review, in order, with the answer for your company beside it." },
      { name: "What changed since last year", what: "We compare your public SAM record with your website and what you tell us, and list what to update: address, contacts, the work you do." },
      { name: "Your industry codes, checked", what: "The NAICS and product codes on your record against the work you do now, with the ones to add or drop." },
      { name: "Your size and ownership answers", what: "The small-business and ownership questions explained in plain words, with the answer that fits what you told us." },
      { name: "Your date, and next year's", what: "The day your registration ends and when to start next year, so it never lapses." },
    ],
    questions: [
      "Company legal name, and the city and state it is in",
      "Your UEI (the 12-character ID on your SAM record), if you have it handy",
      "The date your registration expires, if you know it",
      "Anything that changed this year: address, owners, contacts, the work you do",
      "Your website, if you have one",
    ],
    readFirst:
      "Renewing in SAM.gov is free, and you can do all of it yourself on the government's own site. Only you can sign in and submit it. You are paying us to do the reading and write out the answers so it takes you minutes.",
    noPromise: "SAM.gov decides when a renewal is active, and its checks can take days. Start before your expiration date. We cannot speed up the government's side.",
  },
  {
    slug: "capability-statement",
    product: "service_capability_statement",
    name: "Capability Statement",
    price: "$99",
    cents: 9900,
    delivery: "2 business days",
    forWho: "For contractors asked \"send me your capability statement\"",
    intro:
      "A capability statement is the one-page summary of your company that purchasing officers and prime contractors ask for before they take a call. We write yours from your website, your public contract history and a few answers from you.",
    short: "The one-page company summary buyers and primes ask for",
    includes: [
      { name: "One page, written for you", what: "What you do, what sets you apart, past work, and your company facts, in the layout buyers expect." },
      { name: "Your codes and IDs in place", what: "NAICS codes, UEI and CAGE if you have them, certifications and service area, where a buyer looks for them." },
      { name: "Past work, from the record", what: "If your company has public contract awards, we pull them so your past performance is accurate." },
      { name: "A PDF and an editable copy", what: "A PDF to send and a Word file you can change yourself later." },
      { name: "One round of changes", what: "Tell us what to fix and we send it back once more." },
    ],
    questions: [
      "Company legal name, and the city and state it is in",
      "What work you do, in a sentence or two",
      "Three jobs you are proud of: who it was for, what you did, roughly when",
      "Your website, if you have one",
      "Any license, certification, UEI or CAGE code you hold",
      "The name, phone and email a buyer should contact",
    ],
    readFirst:
      "We write only what is true about your company: your real work, your real customers. We do not invent past performance. If you are new to public work, we write it around your commercial jobs.",
    noPromise: "A capability statement gets you considered. It cannot promise a contract.",
  },
  {
    slug: "certification-prep",
    product: "service_certification_prep",
    name: "Certification Application, Prepared",
    price: "$199",
    cents: 19900,
    delivery: "5 business days",
    forWho: "For small, woman-owned, minority-owned and veteran-owned businesses",
    intro:
      "Certified businesses can bid on work set aside for them, where far fewer companies compete. The applications are free, and they are heavy on paperwork. Pick one certification and we prepare the application: you upload the documents and submit.",
    short: "One small-business certification application prepared for you",
    includes: [
      { name: "An eligibility check first", what: "We check the program's rules against your answers before any writing. If you do not look eligible, we tell you why and which program fits better." },
      { name: "Your document checklist", what: "Every document the program asks for, by name, and where each one comes from." },
      { name: "The application, written out", what: "Each question on the application with your answer written, including the narrative sections." },
      { name: "One certification per order", what: "For example Virginia SWaM, a state small or minority business program, or the SBA's veteran-owned or woman-owned programs." },
      { name: "The bids it opens up", what: "The set-aside bids open now in your state and trade that the certification would let you bid on." },
    ],
    questions: [
      "Company legal name, and the city and state it is in",
      "Which certification you want, or tell us about the owners and we will say which ones fit",
      "Who owns the company and what share each person holds",
      "What work you do, and how long you have been in business",
      "About how many people work for you",
      "Any certification you already hold",
    ],
    readFirst:
      "Applying for these certifications is free, and you can do all of it yourself on the agency's own site. You are paying us to check the rules, build the checklist and write the application so you are not starting from a blank form.",
    noPromise: "The certifying agency makes the decision. We cannot promise an application will be approved, and approval can take weeks or months.",
  },
  {
    slug: "bid-result",
    product: "service_bid_result",
    name: "Bid Result Report",
    price: "$49",
    cents: 4900,
    delivery: "3 business days",
    forWho: "For contractors who bid on a public job and never heard back",
    intro:
      "You priced a public job and it went to someone else. Give us the job and we find out who won it and at what price, from the agency's own public record, so your next number is closer.",
    short: "Who won the job you bid on, and at what price",
    includes: [
      { name: "Who won", what: "The company the contract went to, from the agency's award notice or bid tabulation." },
      { name: "The winning price", what: "The award amount, and every bidder's price when the agency publishes a bid tabulation." },
      { name: "Where your price sat", what: "If you tell us your number, how far it was from the winner and from the rest." },
      { name: "The public record", what: "A link to the award notice or tabulation so you can check it yourself." },
      { name: "What is open next", what: "Open bids like it in your state, so the lesson gets used." },
    ],
    questions: [
      "The job: its name or number, and the agency that put it out",
      "A link to the bid notice, if you have one",
      "About when bids were due",
      "Optional: the price you bid",
    ],
    readFirst:
      "Bid results are public records, and you can look them up or ask the agency yourself for free. Not every agency posts them. If the agency has not published who won your job, we tell you and return your $49.",
    noPromise: "We report what the agency published. We cannot tell you why the agency chose the winner unless its record says so.",
  },
];

export function serviceBySlug(slug: string | null | undefined): Service | null {
  return SERVICES.find((s) => s.slug === slug) ?? null;
}
export function serviceByProduct(product: string | null | undefined): Service | null {
  return SERVICES.find((s) => s.product === product) ?? null;
}
export function servicePath(s: Service): string {
  return `${SERVICES_PATH}/${s.slug}`;
}

export const SERVICE_SESSION_RE = /^cs_[A-Za-z0-9_]{10,200}$/;

/** The fields of a Stripe checkout session these products read. */
export interface ServiceSession {
  mode?: string | null;
  payment_status?: string | null;
  amount_total?: number | null;
  currency?: string | null;
  metadata?: Record<string, string> | null;
}

/** The service a session paid for, or null: one-time, paid, in dollars, at that service's price. */
export function paidService(session: ServiceSession | null | undefined): Service | null {
  const s = serviceByProduct(session?.metadata?.product);
  if (!s || !session) return null;
  if (session.mode !== "payment" || session.payment_status !== "paid") return null;
  return session.amount_total === s.cents && session.currency === "usd" ? s : null;
}

export function serviceBuyerEmail(s: Service): { subject: string; text: string } {
  return {
    subject: `Your ${s.name} order: a few quick questions`,
    text: [
      "Thank you for your order. To get started I need a few things from you. Just reply to this email with your answers:",
      "",
      ...s.questions.map((q, i) => `${i + 1}. ${q}`),
      "",
      `Your order arrives by email within ${s.delivery} of your reply. It has:`,
      ...s.includes.map((f) => `- ${f.name}`),
      "",
      SERVICE_NO_PRIVATE_NOTE,
      "",
      "If anything is unclear, reply and ask.",
      "",
      "Nathaniel",
      "Contrax",
    ].join("\n"),
  };
}

export function serviceOwnerNotice(s: Service, sessionId: string, email: string | null): { subject: string; text: string } {
  return {
    subject: `Paid: ${s.name} (${s.price})`,
    text: [
      `A ${s.name} order was paid for.`,
      "",
      `Buyer: ${email ?? "(no email on the session)"}`,
      `Stripe session: ${sessionId}`,
      "",
      `The buyer was emailed the questions and will reply to this inbox. The order is due within ${s.delivery} of that reply. Ask Claude to prepare it when the answers arrive.`,
    ].join("\n"),
  };
}
