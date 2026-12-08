/**
 * "How to submit this bid" (owner 2026-12-06, "1 through 3"): visitors read a bid or two and leave,
 * and many have never sent a government bid. A paying member now gets the steps, in order, on the
 * bid they opened. General public-purchasing practice only: the agency's own notice always decides,
 * and every step says to check it. Nothing here is a price, a legal opinion or a promise to win.
 * Shown only where the official notice link is shown (members). PURE.
 */
export interface BidStep {
  title: string;
  detail: string;
}

export const FIRST_BID_HEADING = "How to submit this bid, step by step";
export const SUBCONTRACT_NOTE = "The company's own listing decides every detail. Where it says something different from these steps, follow the listing.";
export const FIRST_BID_NOTE = "The agency's official notice decides every detail. Where it says something different from these steps, follow the notice.";

export const SUBCONTRACT_TITLE_PREFIX = "Subcontract: ";
/** A listing where a company holding the contract wants a subcontractor (title carries the prefix). */
export const isSubcontractTitle = (title: unknown): boolean => String(title ?? "").startsWith(SUBCONTRACT_TITLE_PREFIX);

/** Steps for subcontract work: the quote goes to the company holding the contract, not to an agency. */
export function subcontractSteps(): BidStep[] {
  return [
    { title: "Know who you are bidding to", detail: "This is subcontract work. A company that already holds the contract is looking for help with part of it, and your quote goes to that company, not to a government agency." },
    { title: "Open the official listing and read the whole description", detail: "It names the work, the place, the start date and the closing date, and lists any files the company attached." },
    { title: "Check that you fit", detail: "The listing says which kinds of business the company wants (small business, woman-owned, veteran-owned and so on) and the NAICS code for the work." },
    { title: "Contact the person named in the listing", detail: "Ask for the plans, the scope and the quote form before you price anything. Ask in writing so you have a record." },
    { title: "Send a clear written quote before the closing date", detail: "Price exactly the scope they describe, list what is included and what is not, and attach your license, insurance certificate and past work on similar jobs." },
    { title: "Follow up", detail: "Companies collect several quotes. A short follow-up a few days later is normal, and asking who won helps you price the next one." },
    { title: "Get it in writing before you start", detail: "If you are picked, the company sends a subcontract agreement. Read the payment terms and the insurance requirements before signing." },
  ];
}

/**
 * Agencies that take bids through a portal of their own (owner 2026-12-08: a member should know before
 * clicking that the notice opens on the agency's portal and that a vendor account there is free). PURE.
 */
const AGENCY_PORTALS: [RegExp, string][] = [
  [/(^|\.)bonfirehub\.com$/, "Bonfire"],
  [/(^|\.)opengov\.com$/, "OpenGov"],
  [/(^|\.)planetbids\.com$/, "PlanetBids"],
  [/(^|\.)ionwave\.net$/, "IonWave"],
];
export function agencyPortal(url: string | null | undefined): string | null {
  try {
    const host = new URL(String(url ?? "")).hostname.toLowerCase();
    return AGENCY_PORTALS.find(([re]) => re.test(host))?.[1] ?? null;
  } catch {
    return null;
  }
}
export function portalNote(portal: string): string {
  return `This agency takes bids on its own ${portal} portal. The notice opens there, and creating a vendor account is free.`;
}
export function portalStep(portal: string): BidStep {
  return { title: `Create your free ${portal} vendor account`, detail: `This agency posts its documents and takes bids on ${portal}. Sign up with your business name and email, then open this bid there to download every document and any addenda. Do it now: some agencies approve new vendors by hand.` };
}

/** `federal` is a bid from the federal system (SAM.gov); everything else is a state or local buyer. */
export function firstBidSteps(federal: boolean, subcontract = false, portal: string | null = null): BidStep[] {
  if (subcontract) return subcontractSteps();
  if (portal && !federal) return [portalStep(portal), ...firstBidSteps(false).filter((s) => !s.title.startsWith("Register as a vendor"))];
  if (federal) {
    return [
      { title: "Check your SAM.gov registration first", detail: "A federal agency can only award to a business with an active registration at SAM.gov. Registering is free and can take weeks, so start today if you have not." },
      { title: "Open the official notice and download every attachment", detail: "Include every amendment. An amendment can change the scope, the forms or the due date, and most must be acknowledged in your offer." },
      { title: "Confirm you are eligible", detail: "Check the set-aside (small business, 8(a), veteran-owned and so on) and the size limit for the NAICS code in the notice." },
      { title: "Write down every date", detail: "Site visit, the deadline for questions, and the offer due date with its time and time zone. A late offer is normally not considered." },
      { title: "Send questions in writing", detail: "Questions go to the contracting officer named in the notice, by the question deadline. The answers are published as an amendment for everyone." },
      { title: "Fill in what the notice asks for, nothing else", detail: "Use the agency's own forms and price schedule, in the layout and page limits it sets. The instructions section says exactly what to send." },
      { title: "Submit the way the notice says, and keep proof", detail: "Usually by email to the contracting officer or through a federal portal. Send early, and keep the confirmation." },
    ];
  }
  return [
    { title: "Open the official notice and download every document", detail: "Include every addendum. An addendum can change the scope, the forms or the due date, and most agencies reject a bid that does not acknowledge them." },
    { title: "Register as a vendor if the agency requires it", detail: "Many cities, counties and states only accept bids and questions from vendors registered in their own system. It is usually free. Do it first, because approval can take a few days." },
    { title: "Write down every date", detail: "Pre-bid meeting or site visit (some are mandatory), the deadline for questions, and the due date with its exact time. A late bid is not opened." },
    { title: "List everything you must attach", detail: "Typically the bid form, signed addenda, licenses, an insurance certificate, any required affidavits, and a bid bond when the notice asks for one. Order the bond and the insurance certificate early." },
    { title: "Price it on the agency's own form", detail: "Fill in every line the way the form is laid out and do not change the form. Check the math twice: an error on the bid form can get a bid thrown out." },
    { title: "Submit exactly the way the notice says", detail: "Online portal, sealed envelope or email, whichever the notice names. Send early and keep proof of the time you submitted." },
    { title: "Ask for the results", detail: "Bid openings are usually public. Ask the agency for the bid tabulation to see every bidder's price, win or lose. It is the best guide for your next bid." },
  ];
}
