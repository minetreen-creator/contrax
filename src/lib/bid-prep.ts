/**
 * Bid Prep (owner 2026-11-17, choosing "we prepare this bid for you" at about $199): the one-time
 * service sold on a bid page. Small contractors get stuck on the paperwork, not on finding the bid,
 * so the offer sits on the bid they are reading. Pure and client-safe: the price, what is promised,
 * the order shape and the notices. The order lives in the Stripe session's metadata.
 */
import { BOARD_ONLY_SOURCES } from "./board-only-sources";
export const BID_PREP_PRICE = "$199";
export const BID_PREP_PRICE_CENTS = 19900;
export const BID_PREP_PRODUCT = "bid_prep";
/** Promised on the page and in the confirmation. */
export const BID_PREP_DELIVERY = "2 business days";
/** A bid closer than this is not offered: there would be no time to prepare it and for the buyer to review, price and submit. */
export const BID_PREP_MIN_DAYS = 7;
/** The clock starts with the buyer's answers (owner 2026-11-17): a late intake must not become a missed deadline blamed on us. */
export const BID_PREP_GUARANTEE = `The ${BID_PREP_DELIVERY} start when you send your company details. Send them within one day of paying, and if we do not deliver before the deadline you get a full refund.`;

/** Exactly what the buyer gets. Nothing here is promised that cannot be done from the solicitation and the buyer's answers. */
export const BID_PREP_INCLUDES = [
  "We read the whole solicitation and every attachment for you",
  "A checklist of every form, certificate and attachment the agency requires, in the order to submit them",
  "The required forms filled in with your company details, ready for you to review and sign",
  "A cover letter and your company qualifications, written up in the format the agency asks for",
  "The price sheet laid out the way the solicitation wants it, ready for your numbers",
  // Owner 2026-11-18 ("do it"): a check of the arithmetic and completeness, never a suggested price.
  "A check of your finished price sheet before you sign: every line filled in, the math right, totals matching. Where the agency has published what the work went for last time, we show you that number",
  "Everything assembled into one packet in the order the agency wants",
  "Step-by-step submission instructions: where it goes, how, and by when",
];
/** What stays with the buyer, said plainly so nobody takes bid preparation for pricing or engineering. */
export const BID_PREP_YOU_PROVIDE = [
  "Your prices for labor and materials. We do not price the job, do engineering or write technical proposals",
  "Any bond, insurance certificate or license the agency asks for. We tell you exactly which ones",
  "Your signature, and sending the bid in",
];
export const BID_PREP_NO_PROMISE = "We cannot promise you will win.";
/** The owner's own experience of bid paperwork (owner 2026-12-09, "do it"). Shown under the offer on the home page. */
export const BID_PREP_FOUNDER_NOTE =
  "I have watched contractors struggle with a federal bid with three weeks to go, and I know of one bid that was rejected over a missing signature or one wrong detail. Doing a federal package yourself takes at least a month. Whatever you bid on, start early and get every form right, or let us prepare it for you.";
export const BID_PREP_YOUR_PART = `${BID_PREP_YOU_PROVIDE.join(". ")}. ${BID_PREP_NO_PROMISE}`;

/**
 * State, county, city and school bids only (owner 2026-11-17: "keeping it strictly for simpler state,
 * county, and municipal IFBs/RFQs"). A federal solicitation can run to 150 pages with technical
 * volumes, which is not administrative preparation and is not what $199 buys. Federal sources are
 * the SAM.gov feeds, all named sam_*.
 */
export function bidPrepSource(source: unknown): boolean {
  const s = String(source ?? "").toLowerCase();
  return s !== "" && !s.startsWith("sam") && !BOARD_ONLY_SOURCES.includes(s);
}

/**
 * Shown to a member the moment they open a bid's official notice (owner 2026-12-10: "do 3 now").
 * That click is when a contractor has decided the bid is worth a look and is about to meet the
 * paperwork. The words name the price and the delivery time of the tier the bid falls under. PURE.
 */
export function prepAfterNotice(tier: BidPrepTier): { heading: string; body: string; button: string } {
  const t = bidPrepTerms(tier);
  return {
    heading: "Going after this one? We can prepare the bid for you.",
    body:
      tier === "federal"
        ? `The notice just opened in a new tab. If the paperwork looks like a lot, hand it to us: the forms filled in, the compliance checklist and a submission-ready packet in ${t.delivery}. You set your price, sign and upload.`
        : `The notice just opened in a new tab. If the paperwork looks like a lot, hand it to us: the checklist, the forms filled in and the packet assembled within ${t.delivery}. You set your price, sign and submit.`,
    button: `Prepare this bid for me · ${t.price}`,
  };
}

/** Offered only on an open bid with at least BID_PREP_MIN_DAYS left. */
export function bidPrepOffered(dueDate: string | Date | null | undefined, now: Date = new Date()): boolean {
  if (!dueDate) return false;
  const due = new Date(dueDate).getTime();
  if (!Number.isFinite(due)) return false;
  return due - now.getTime() >= BID_PREP_MIN_DAYS * 86_400_000;
}

// ── Federal Bid Prep (owner 2026-12-09: "we can still do federal", then "ship it with that exact spec") ──

export type BidPrepTier = "standard" | "federal";
export const BID_PREP_FEDERAL_PRICE = "$495";
export const BID_PREP_FEDERAL_PRICE_CENTS = 49500;
/** A full proposal with technical and past-performance volumes. Confirmed after the package is read, never charged up front. */
export const BID_PREP_FEDERAL_FULL_PRICE = "$950";
export const BID_PREP_FEDERAL_BALANCE = "$455";
export const BID_PREP_FEDERAL_DELIVERY = "5 business days";
/** Five business days for the work and two for the buyer to review, sign and upload. */
export const BID_PREP_FEDERAL_MIN_BUSINESS_DAYS = 7;
export const BID_PREP_FEDERAL_GUARANTEE = `On-time delivery guarantee: send us your company details within 24 hours of ordering. If we miss the ${BID_PREP_FEDERAL_DELIVERY} delivery, you get a full refund.`;
export const BID_PREP_FEDERAL_INCLUDES = [
  "Compliance checklist and deadline matrix: every required form, attachment, wage determination and submission instruction, in plain English",
  "Standard federal forms filled in with your company details (SF-1449 or SF-33), and a checklist of the representations and certifications",
  "Past performance and technical outlines, laid out to the solicitation's evaluation factors (Sections L and M) from your answers, ready for you to review and finish. These are structured outlines, not finished technical proposals",
  "Submission-ready packet: the files organized and labeled for your signature and upload",
];
export const BID_PREP_FEDERAL_BEFORE = [
  "An active SAM.gov registration and UEI are required. We cannot register your business for you, and a new registration can take weeks",
  `Most simplified quotes and RFQs are ${BID_PREP_FEDERAL_PRICE}. A complex RFP that needs full technical and past-performance volumes is ${BID_PREP_FEDERAL_FULL_PRICE}. We review the package within 1 business day of your order. If yours is the ${BID_PREP_FEDERAL_FULL_PRICE} kind, you choose: pay the ${BID_PREP_FEDERAL_BALANCE} balance or get your ${BID_PREP_FEDERAL_PRICE} back in full`,
];
export const BID_PREP_FEDERAL_YOU_PROVIDE = [
  "Your prices. We do not price the job or do engineering",
  "The finished wording of your technical and past performance sections, built on our outlines",
  "Any bond, insurance certificate or license the agency asks for. We tell you exactly which ones",
  "Your signature, and uploading the bid",
];

/** The SAM.gov feeds, all named sam_*. */
export function bidPrepFederalSource(source: unknown): boolean {
  const s = String(source ?? "").toLowerCase();
  return s.startsWith("sam") && !BOARD_ONLY_SOURCES.includes(s);
}

/** Federal holidays (observed) through 2027: days nobody is working the package. */
const FEDERAL_HOLIDAYS = new Set([
  "2026-12-25", "2027-01-01", "2027-01-18", "2027-02-15", "2027-05-31", "2027-06-18", "2027-07-05",
  "2027-09-06", "2027-10-11", "2027-11-11", "2027-11-25", "2027-12-24", "2027-12-31",
]);
const easternDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/New_York" });

/** Whole business days left before the due date: weekdays after today, up to and including the due day, less federal holidays. */
export function businessDaysUntil(dueDate: string | Date | null | undefined, now: Date = new Date()): number {
  if (!dueDate) return 0;
  const due = new Date(dueDate);
  if (!Number.isFinite(due.getTime()) || due.getTime() <= now.getTime()) return 0;
  const last = easternDay(due);
  let n = 0;
  const day = new Date(`${easternDay(now)}T12:00:00Z`);
  for (let i = 0; i < 400; i++) {
    day.setUTCDate(day.getUTCDate() + 1);
    const iso = day.toISOString().slice(0, 10);
    if (iso > last) break;
    const dow = day.getUTCDay();
    if (dow !== 0 && dow !== 6 && !FEDERAL_HOLIDAYS.has(iso)) n++;
  }
  return n;
}

/** A federal bid is offered only with BID_PREP_FEDERAL_MIN_BUSINESS_DAYS or more business days left. */
export function bidPrepFederalOffered(dueDate: string | Date | null | undefined, now: Date = new Date()): boolean {
  return businessDaysUntil(dueDate, now) >= BID_PREP_FEDERAL_MIN_BUSINESS_DAYS;
}

/** Which Bid Prep a source can be sold: state and local, federal, or none. */
export function bidPrepTier(source: unknown): BidPrepTier | null {
  return bidPrepSource(source) ? "standard" : bidPrepFederalSource(source) ? "federal" : null;
}
export function bidPrepTierOffered(tier: BidPrepTier, dueDate: string | Date | null | undefined, now: Date = new Date()): boolean {
  return tier === "federal" ? bidPrepFederalOffered(dueDate, now) : bidPrepOffered(dueDate, now);
}
export interface BidPrepTerms { tier: BidPrepTier; price: string; cents: number; delivery: string; guarantee: string; includes: readonly string[]; youProvide: readonly string[] }
export function bidPrepTerms(tier: BidPrepTier | null | undefined): BidPrepTerms {
  return tier === "federal"
    ? { tier: "federal", price: BID_PREP_FEDERAL_PRICE, cents: BID_PREP_FEDERAL_PRICE_CENTS, delivery: BID_PREP_FEDERAL_DELIVERY, guarantee: BID_PREP_FEDERAL_GUARANTEE, includes: BID_PREP_FEDERAL_INCLUDES, youProvide: BID_PREP_FEDERAL_YOU_PROVIDE }
    : { tier: "standard", price: BID_PREP_PRICE, cents: BID_PREP_PRICE_CENTS, delivery: BID_PREP_DELIVERY, guarantee: BID_PREP_GUARANTEE, includes: BID_PREP_INCLUDES, youProvide: BID_PREP_YOU_PROVIDE };
}

export interface BidPrepOrder {
  email: string;
  company: string;
  bidId: number;
  bidTitle: string;
  agency: string;
  /** ISO date the bid is due. */
  due: string;
  /** Absent on a state or local order. */
  tier?: BidPrepTier;
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** What the buyer typed: a work email, a company name and the bid's id. Null when unusable. */
export function cleanPrepRequest(input: unknown): { email: string; company: string; bidId: number } | null {
  if (!input || typeof input !== "object") return null;
  const o = input as Record<string, unknown>;
  const email = text(o.email, 254).toLowerCase();
  const company = text(o.company, 150);
  const bidId = Number(o.bidId);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  if (company.length < 2 || !Number.isInteger(bidId) || bidId <= 0) return null;
  return { email, company, bidId };
}

export function prepMetadata(o: BidPrepOrder): Record<string, string> {
  return {
    product: BID_PREP_PRODUCT,
    prep_email: o.email,
    prep_company: o.company,
    prep_bid_id: String(o.bidId),
    prep_bid_title: o.bidTitle.slice(0, 300),
    prep_agency: o.agency.slice(0, 200),
    prep_due: o.due,
    ...(o.tier === "federal" ? { prep_tier: "federal" } : {}),
  };
}

export function prepFromMetadata(m: Record<string, string> | null | undefined): BidPrepOrder | null {
  if (m?.product !== BID_PREP_PRODUCT) return null;
  const base = cleanPrepRequest({ email: m.prep_email, company: m.prep_company, bidId: Number(m.prep_bid_id) });
  if (!base) return null;
  return { ...base, bidTitle: text(m.prep_bid_title, 300) || `Bid ${base.bidId}`, agency: text(m.prep_agency, 200), due: text(m.prep_due, 40), ...(m.prep_tier === "federal" ? { tier: "federal" as const } : {}) };
}

const longDay = (iso: string) => {
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "America/New_York" }) : "the date on the notice";
};

const bidUrl = (id: number) => `https://www.contrax.company/bid/${id}`;

/** The Mission Control push. `paid` false means the form was sent but not yet paid. */
export function prepAlert(o: BidPrepOrder, sessionId: string, paid: boolean): { title: string; body: string; tag: string; url: string } {
  const what = `${o.company}: ${o.bidTitle}`;
  const t = bidPrepTerms(o.tier);
  const name = t.tier === "federal" ? "federal bid prep" : "bid prep";
  return paid
    ? { title: `💵 ${t.price} ${name} paid`, body: `${what}. Bid due ${longDay(o.due)}. Send to ${o.email}.`.slice(0, 220), tag: `prep-${sessionId}`.slice(0, 64), url: "/admin/live" }
    : { title: "🧾 Bid prep checkout started", body: `${what} (${o.email}). Not paid yet.`.slice(0, 220), tag: `prep-start-${sessionId}`.slice(0, 64), url: "/admin/live" };
}

/** What the owner gets the moment an order is paid: everything needed to start. */
export function prepOwnerNotice(o: BidPrepOrder, sessionId: string): { subject: string; text: string } {
  const t = bidPrepTerms(o.tier);
  const fed = t.tier === "federal";
  return {
    subject: `PAID ${t.price} ${fed ? "federal " : ""}bid prep: ${o.company}, due ${longDay(o.due)}`,
    text: [
      `${o.company} (${o.email}) paid ${t.price} for a ${fed ? "federal " : ""}bid package.`,
      `Bid: ${o.bidTitle}${o.agency ? `\nAgency: ${o.agency}` : ""}\nDue: ${longDay(o.due)}\nPage: ${bidUrl(o.bidId)}`,
      `Promised: ${t.guarantee}`,
      ...(fed ? [`Within 1 business day: read the package and tell the buyer whether it is the ${BID_PREP_FEDERAL_PRICE} kind or a full proposal at ${BID_PREP_FEDERAL_FULL_PRICE} (they pay the ${BID_PREP_FEDERAL_BALANCE} balance or get ${BID_PREP_FEDERAL_PRICE} back).`] : []),
      "The buyer is shown a short form right after paying and is emailed the same questions. Their answers arrive as a second email, or as a reply.",
      PREP_QUESTIONS.map((q, i) => `${i + 1}. ${q}`).join("\n"),
      `Stripe session: ${sessionId}`,
    ].join("\n\n"),
  };
}

/** The few things only the buyer knows. Nothing sensitive is asked for by email: tax ID and bank fields are left for them to fill in. */
export const PREP_QUESTIONS = [
  "Your legal business name, address and phone number",
  "How many years you have been in business, and how many people work for you",
  "Two or three jobs like this one you have done: the customer, the year and the rough value",
  "Any licenses or certifications you hold (for example small business, minority-owned, veteran-owned)",
  "The name and title of the person who will sign the bid",
];

/** The intake form's page for one paid order: the Stripe session id is the only key. */
export const intakeUrl = (sessionId: string) => `https://www.contrax.company/order-received?kind=bidprep&session=${encodeURIComponent(sessionId)}`;

/**
 * The intake form shown right after payment (owner 2026-11-17: collect the company basics at once,
 * "so you aren't chasing them over email while the clock ticks down"). UEI and CAGE are public SAM
 * identifiers and optional; tax ID, bank and card numbers are never asked for.
 */
export interface BidPrepIntake {
  legalName: string;
  address: string;
  phone: string;
  uei: string;
  cage: string;
  years: string;
  employees: string;
  licenses: string;
  pastJobs: string;
  signer: string;
}
export const INTAKE_FIELDS: readonly { name: keyof BidPrepIntake; label: string; hint?: string; required: boolean; long?: boolean; max: number }[] = [
  { name: "legalName", label: "Legal business name", required: true, max: 150 },
  { name: "address", label: "Business address", required: true, max: 250 },
  { name: "phone", label: "Phone number", required: true, max: 40 },
  { name: "signer", label: "Name and title of the person signing the bid", required: true, max: 150 },
  { name: "years", label: "Years in business", required: true, max: 40 },
  { name: "employees", label: "Number of employees", required: true, max: 40 },
  { name: "uei", label: "SAM.gov UEI", hint: "Optional. Federal bids need it; leave blank if you do not have one yet.", required: false, max: 20 },
  { name: "cage", label: "CAGE code", hint: "Optional.", required: false, max: 10 },
  { name: "licenses", label: "Licenses and certifications", hint: "Contractor license numbers, small business, minority-owned, woman-owned or veteran-owned certifications.", required: false, long: true, max: 1000 },
  { name: "pastJobs", label: "Two or three jobs like this one", hint: "For each: the customer, the year, the rough value and one line on what you did.", required: true, long: true, max: 3000 },
];

const block = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\r/g, "").replace(/[ \t]+/g, " ").trim().slice(0, max) : "");

/** A usable intake, or null when a required answer is missing. */
export function cleanIntake(input: unknown): BidPrepIntake | null {
  if (!input || typeof input !== "object") return null;
  const o = input as Record<string, unknown>;
  const out = {} as BidPrepIntake;
  for (const f of INTAKE_FIELDS) {
    const v = block(o[f.name], f.max);
    if (f.required && v.length < 1) return null;
    out[f.name] = v;
  }
  return out;
}

/** The buyer's answers, sent to the owner under the same order. */
export function intakeNotice(o: BidPrepOrder, a: BidPrepIntake, sessionId: string): { subject: string; text: string } {
  return {
    subject: `Bid prep answers: ${o.company}, due ${longDay(o.due)}`,
    text: [
      `${o.company} (${o.email}) sent their company details for:\n${o.bidTitle}\nDue: ${longDay(o.due)}\nPage: ${bidUrl(o.bidId)}`,
      INTAKE_FIELDS.map((f) => `${f.label}:\n${a[f.name] || "(left blank)"}`).join("\n\n"),
      `The ${bidPrepTerms(o.tier).delivery} to deliver start now.`,
      `Stripe session: ${sessionId}`,
    ].join("\n\n"),
  };
}

/** What the buyer hears the moment they pay: what is coming, when, and the questions to answer. */
export function prepBuyerConfirmation(o: BidPrepOrder, sessionId?: string): { subject: string; text: string } {
  return {
    subject: `We are preparing your bid: ${o.bidTitle}`.slice(0, 200),
    text: [
      `Thank you. We have your order to prepare a bid package for:\n${o.bidTitle}${o.agency ? `\n${o.agency}` : ""}\nDue ${longDay(o.due)}\n${bidUrl(o.bidId)}`,
      bidPrepTerms(o.tier).guarantee,
      ...(o.tier === "federal" ? [BID_PREP_FEDERAL_BEFORE.join(".\n\n") + "."] : []),
      sessionId
        ? `To fill in the forms we need a few things only you know. If you have not sent them yet, the short form is here:\n${intakeUrl(sessionId)}\n\nOr reply to this email with:`
        : "To fill in the forms we need a few things only you know. Please reply to this email with:",
      PREP_QUESTIONS.map((q, i) => `${i + 1}. ${q}`).join("\n"),
      "Do not send tax ID, bank or card numbers by email. We leave those fields for you to fill in.",
      "What we do:",
      bidPrepTerms(o.tier).includes.map((l) => `- ${l}`).join("\n"),
      "What you provide:",
      bidPrepTerms(o.tier).youProvide.map((l) => `- ${l}`).join("\n"),
      BID_PREP_NO_PROMISE,
      "Nathaniel Minetree\nContrax",
    ].join("\n\n"),
  };
}

// ── Offers that go to people, not pages (owner 2026-12-01: the "bid desk" test) ──────────────────

/** A member is offered Bid Prep by email at most this often. */
export const MEMBER_PREP_OFFER_DAYS = 7;

const shortDue = (due: string | Date): string =>
  new Date(due).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "America/New_York" });

/**
 * A hand-picked Bid Prep offer (owner 2026-12-04: "yes" to one email per paying member naming one
 * open bid in their trade and state). Same promise wording as the bid page; sent by
 * src/jobs/prep-offer-picks.ts and counted against the same once-every-MEMBER_PREP_OFFER_DAYS rule.
 */
export function memberPrepPick(a: { title: string; due: string | Date; bidId: number }): { subject: string; text: string } {
  const title = a.title.trim().slice(0, 120);
  return {
    subject: "I can do the paperwork on this one for you",
    text: [
      "Hi, it's Nathaniel from Contrax.",
      `This bid is open in your area right now: "${title}", due ${shortDue(a.due)}.`,
      `If you want to go after it, I'll prepare the bid paperwork for you for a flat ${BID_PREP_PRICE}. You set your own price for the job and send it in. ${BID_PREP_NO_PROMISE} If we miss the deadline after you have sent your details, you get the ${BID_PREP_PRICE} back.`,
      `The bid and the button are here: https://www.contrax.company/bid/${a.bidId}?utm_source=email&utm_medium=member&utm_campaign=member_prep_pick#bid-prep`,
      "Or just reply to this email and I'll get started.",
      "Nathaniel Minetree\nFounder, Contrax",
      'Reply "stop" and we will not send these again.',
    ].join("\n\n"),
  };
}

/**
 * The email a paying member gets when they open the official notice of a bid we can prepare
 * (state or local, at least BID_PREP_MIN_DAYS left). It names the bid they were just looking at.
 */
export function memberPrepOffer(a: { title: string; agency: string | null; due: string | Date; bidId: number }): { subject: string; text: string } {
  const title = a.title.trim().slice(0, 120);
  const agency = (a.agency ?? "").trim();
  return {
    subject: `Bidding on "${title.slice(0, 70)}"? We can prepare it for ${BID_PREP_PRICE}`,
    text: [
      "Hi,",
      `You opened the official notice for "${title}"${agency ? ` (${agency})` : ""}. It is due ${shortDue(a.due)}.`,
      `If you want to bid and would rather not do the paperwork, we prepare it for a flat ${BID_PREP_PRICE}. We read the bid documents, build the checklist of everything the agency requires, and get the forms ready for your pricing and signature, in ${BID_PREP_DELIVERY}.`,
      `${BID_PREP_NO_PROMISE} If we miss the deadline after you have sent your details, you get the ${BID_PREP_PRICE} back.`,
      `The button is on the bid page: https://www.contrax.company/bid/${a.bidId}?utm_source=email&utm_medium=member&utm_campaign=member_prep_offer#bid-prep`,
      "Nathaniel Minetree\nFounder, Contrax",
      `You get this at most once every ${MEMBER_PREP_OFFER_DAYS} days, and only for a bid you opened. Reply "stop" and we will not send it again.`,
    ].join("\n\n"),
  };
}

/** Trades whose bids are mostly paperwork, which is what Bid Prep does well. slug → what a title must say. */
export const PREP_OUTREACH_TRADES: Readonly<Record<string, { label: string; title: string }>> = {
  janitorial: { label: "janitorial", title: "janitorial|custodial" },
  landscaping: { label: "landscaping", title: "mowing|landscap|grounds maintenance|tree (trimming|removal)" },
  "security-guard": { label: "security guard", title: "security guard|unarmed (security|guard)|armed security|security officer" },
  // Owner 2026-12-01 ("we need to reach out to more contract holders"): the trades below price a job
  // from drawings or a site visit, and the buyer still sets the price. What we prepare is the same:
  // the checklist and the forms.
  hvac: { label: "heating and cooling", title: "hvac|boiler|chiller|air condition|heating" },
  electrical: { label: "electrical", title: "electrical|lighting|generator" },
  "waste-hauling": { label: "waste hauling", title: "solid waste|refuse|dumpster|debris|recycling|garbage" },
  trucking: { label: "trucking", title: "hauling|trucking|freight|snow removal" },
  construction: { label: "construction", title: "renovation|roof|paving|resurfacing|sidewalk|remodel|demolition|construction of" },
};
/** Titles that are not a bid to prepare. */
export const PREP_OUTREACH_NOT = "addendum|award|cancel|notice of intent|software|information security|cyber";
/**
 * A notice that names the contractor license it requires is not offered to a stranger (owner
 * 2026-12-14). A California HVAC company holding a C-20 license was sent a bid that required a
 * General B license and wrote back to say so: the email had matched the trade and not the license.
 * We cannot know what license a company holds, so a bid whose text names a license class is left
 * out. Matched against the bid's title and description, case-insensitive; written to mean the same
 * in Postgres and in JavaScript (no word-boundary escapes).
 *
 * LIMIT: this only sees the text Contrax holds. A requirement that is only inside the bid documents
 * is not caught.
 */
export const PREP_OUTREACH_LICENSE =
  "(class(ification)?[ ]+['\"]?[abc]['\"]?[ ]+(general[ ]+)?(engineering[ ]+|building[ ]+)?(contractor|licen[sc]e))" +
  "|(general[ ]+(building[ ]+|engineering[ ]+)?['\"]?[ab]['\"]?[ ]+(contractor|licen[sc]e))" +
  "|([^a-z0-9][abc]-[0-9]{1,2}[^a-z0-9][^.]{0,40}licen[sc]e)" +
  "|(licen[sc]e[^.]{0,60}[^a-z0-9](c-[0-9]{1,2}|class[ ]+[abc])([^a-z0-9]|$))" +
  "|(licen[sc]e[ ]+classification)";
/** The pure twin of the SQL test, for the tests. */
export function namesALicenseClass(text: string | null | undefined): boolean {
  return new RegExp(PREP_OUTREACH_LICENSE, "i").test(` ${String(text ?? "")} `);
}
/** A bid offered to a stranger needs more room than BID_PREP_MIN_DAYS: the email is sent a day or more after it is queued. */
export const PREP_OUTREACH_MIN_DAYS = 11;
/** Holders with this much in public contracts: big enough to bid again, small enough to have no bid department. */
export const PREP_HOLDER_MIN_TOTAL = 25_000;
export const PREP_HOLDER_MAX_TOTAL = 15_000_000;

export function prepOutreachSubject(tradeLabel: string, place: string, due: string): string {
  return `Open ${tradeLabel} bid in ${place}, due ${shortDue(`${due}T12:00:00Z`)}: we can prepare it`;
}

/** The email to a company that already holds a public contract in the trade. `bidUrl` is the Contrax bid page. */
export function prepOutreachBody(a: { business: string; tradeLabel: string; place: string; title: string; due: string; bidUrl: string }): string[] {
  return [
    "Hi,",
    "",
    `${a.business} already holds a government ${a.tradeLabel} contract, so this one may be worth a look: "${a.title.trim().slice(0, 120)}" is open for bids in ${a.place} and closes ${shortDue(`${a.due}T12:00:00Z`)}.`,
    "",
    `If you would like to bid and do not have time for the paperwork, we prepare it for a flat ${BID_PREP_PRICE}. We read the bid documents, build the checklist of everything required, and get the forms ready for your pricing and signature, in ${BID_PREP_DELIVERY}. ${BID_PREP_NO_PROMISE}`,
    "",
    "The bid, with the button to order:",
    a.bidUrl,
    "",
    "I'm Nathaniel, and I run Contrax, a small company that tracks government bids for contractors.",
  ];
}

/**
 * The federal record files some companies under a trade they do not work in (a trucking firm that
 * hauled mulch once is a "landscaping" holder). A name that says another line of work is left out.
 */
export const PREP_OUTREACH_NOT_A_FIT = /\b(trucking|hauling|logistics|freight|materials?|supply|supplies|consult(ing|ants?)|staffing|construction|engineering|technolog(y|ies)|solutions|medical|health|potential|recruiting|homes)\b/i;
/** Words that are the trade itself, and so are not a sign of another line of work. */
const OWN_WORDS: Readonly<Record<string, RegExp>> = {
  trucking: /trucking|hauling|logistics|freight/i,
  "waste-hauling": /hauling/i,
  construction: /construction|engineering|homes|materials?/i,
  hvac: /engineering|solutions/i,
  electrical: /engineering|solutions|construction/i,
};
/** PURE: does this holder's name say it works in something other than `slug`? */
export function notAFit(name: string, slug: string): boolean {
  const own = OWN_WORDS[slug];
  const rest = own ? name.replace(new RegExp(own.source, "gi"), " ") : name;
  return PREP_OUTREACH_NOT_A_FIT.test(rest);
}

