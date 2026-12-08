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
 * Portal registration guide (owner 2026-12-08): a member should know before clicking where the notice
 * opens, what an account there costs and how to get one. Matched on the notice link's host and path.
 * The BidNet Direct, DemandStar, Tyler Munis and Oracle wording is the owner's own checked wording.
 * Federal bids and Subs Wanted listings get no block: they have their own steps. PURE.
 */
export interface PortalGuide {
  /** Stable key, used for tracking and tests. */
  key: string;
  portal: string;
  cost: string;
  steps: string[];
  tip: string;
}

const hostEnds = (host: string, ...domains: string[]) => domains.some((d) => host === d || host.endsWith(`.${d}`));

const GUIDES: Record<string, PortalGuide> = {
  bonfire: {
    key: "bonfire",
    portal: "Bonfire (Euna Procurement)",
    cost: "Free to register and to submit.",
    steps: [
      "Open the notice and choose Log In / Register on the agency's Bonfire page.",
      "Create a vendor account with your business name, email and the commodity codes for your work.",
      "Open this bid, download every document and addendum, and upload your files under Submission before the deadline.",
    ],
    tip: "One Bonfire login works on every agency's Bonfire portal. Uploads can be slow near the deadline, so submit early.",
  },
  opengov: {
    key: "opengov",
    portal: "OpenGov Procurement",
    cost: "Free to register and to submit.",
    steps: [
      "Open the notice and choose Sign Up on the agency's OpenGov portal.",
      "Create a vendor account and confirm your email.",
      "Open this project, select Follow to get addenda by email, and use Draft Response to answer each section.",
    ],
    tip: "Questions usually go through the Question & Answer tab on the project, not by phone or email.",
  },
  ionwave: {
    key: "ionwave",
    portal: "IonWave",
    cost: "Free to register.",
    steps: [
      "Open the notice and choose Supplier Registration on the agency's IonWave site.",
      "Enter your business details and pick the commodity codes for your work.",
      "Sign in, open this bid event, download the documents and enter your response before it closes.",
    ],
    tip: "Each agency runs its own IonWave site, so you register once for each agency you bid with.",
  },
  planetbids: {
    key: "planetbids",
    portal: "PlanetBids",
    cost: "Free to register.",
    steps: [
      "Open the notice and choose New Vendor Registration on the agency's PlanetBids portal.",
      "Fill in your business details and categories, then confirm your email.",
      "Sign in, open this bid, download the documents and addenda, and place your eBid if the agency takes bids online.",
    ],
    tip: "Each agency keeps its own PlanetBids vendor list, so you register once for each agency.",
  },
  bidnet: {
    key: "bidnet",
    portal: "BidNet Direct",
    cost: "Free registration is available if you skip the paid notification packages during sign-up; it covers downloading documents and submitting bids to participating agencies.",
    steps: [
      "Open the notice and choose Register on the agency's BidNet Direct purchasing group page.",
      "At the plan step, pick the free or limited option and skip the paid notification packages.",
      "Sign in, open this solicitation, download the documents and submit the way the notice says.",
    ],
    tip: "You do not need a paid plan to bid. The paid packages only add email notices of other bids.",
  },
  demandstar: {
    key: "demandstar",
    portal: "DemandStar",
    cost: "Offers a free single-agency plan ($0) with document downloads and notifications for one selected agency.",
    steps: [
      "Open the notice and choose Create Account on DemandStar.",
      "Pick the free agency plan and select the agency that posted this bid.",
      "Sign in, open this bid, download the documents and respond the way the notice says.",
    ],
    tip: "The free plan covers one agency. Choose the one behind this bid when you sign up.",
  },
  civicplus: {
    key: "civicplus",
    portal: "CivicPlus",
    cost: "Free. Most agencies let you read the notice without an account.",
    steps: [
      "Open the notice on the agency's own website.",
      "Download the bid documents listed on the page and any addenda posted under them.",
      "Submit the way the notice says: many of these agencies still want a sealed envelope or an email.",
    ],
    tip: "Use Notify Me on the agency's site, where it is offered, to get new bids and addenda by email.",
  },
  munis: {
    key: "munis",
    portal: "Tyler Munis Vendor Self-Service",
    cost: "Free to register, but new vendor accounts start with limited access until the agency's VSS administrator approves the registration—so register several days before bid day.",
    steps: [
      "Open the notice and choose Register on the agency's Vendor Self Service site.",
      "Enter your business details, tax information and the commodity codes for your work.",
      "Wait for the agency to approve the account, then sign in to open this bid and its documents.",
    ],
    tip: "Approval is done by a person at the agency. Call the purchasing office if the bid date is close.",
  },
  oracle: {
    key: "oracle",
    portal: "Oracle Supplier Portal",
    cost: "Free to register; register as a \"Prospective Supplier\" to view and respond to \"Negotiations\" (Oracle's term for bids/RFPs), and allow time for supplier manager approval.",
    steps: [
      "Open the notice and choose the supplier registration link on the agency's Oracle portal.",
      "Register as a Prospective Supplier with your business and contact details.",
      "After approval, sign in, open this Negotiation and create your response before it closes.",
    ],
    tip: "Oracle calls a bid a Negotiation. Look under Negotiations for this notice once your account is approved.",
  },
  standard: {
    key: "standard",
    portal: "Agency bid page",
    cost: "Usually free. The notice says if the agency charges for documents.",
    steps: [
      "Open the notice on the agency's own page and download every document.",
      "Check the page again for addenda before you finish your bid; agencies post them in the same place.",
      "Submit the way the notice says. Many agencies want a sealed envelope by mail or hand, or an email, and do not take uploads.",
    ],
    tip: "A sealed bid has to arrive by the deadline, not be postmarked by it. Send it early and keep proof of delivery.",
  },
};

/**
 * The registration block for a bid's official notice link, or null when no block applies: a federal
 * bid, a Subs Wanted listing, or a link that is missing or not a web address.
 */
export function getPortalRegistrationGuide(url: string | null | undefined, opts: { federal?: boolean; subcontract?: boolean } = {}): PortalGuide | null {
  if (opts.federal || opts.subcontract) return null;
  let u: URL;
  try {
    u = new URL(String(url ?? ""));
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.toLowerCase();
  const path = `${u.pathname}${u.search}`.toLowerCase();
  if (hostEnds(host, "sam.gov")) return null;
  if (hostEnds(host, "bonfirehub.com")) return GUIDES.bonfire!;
  if (hostEnds(host, "opengov.com")) return GUIDES.opengov!;
  if (hostEnds(host, "ionwave.net")) return GUIDES.ionwave!;
  if (hostEnds(host, "planetbids.com")) return GUIDES.planetbids!;
  if (hostEnds(host, "bidnetdirect.com")) return GUIDES.bidnet!;
  if (hostEnds(host, "demandstar.com")) return GUIDES.demandstar!;
  if (hostEnds(host, "civicplus.com")) return GUIDES.civicplus!;
  if (hostEnds(host, "munisselfservice.com", "tylertech.com")) return GUIDES.munis!;
  if (hostEnds(host, "oraclecloud.com") || path.includes("/fscmui/") || path.includes("isupplier")) return GUIDES.oracle!;
  return GUIDES.standard!;
}

/** The short line under the notice link. Null for the standard agency page, where nothing surprises the member. */
export function portalNote(guide: PortalGuide | null): string | null {
  if (!guide || guide.key === "standard" || guide.key === "civicplus") return null;
  return `This agency takes bids on ${guide.portal}. The notice opens there. See the registration steps below.`;
}

/** `federal` is a bid from the federal system (SAM.gov); everything else is a state or local buyer. */
export function firstBidSteps(federal: boolean, subcontract = false): BidStep[] {
  if (subcontract) return subcontractSteps();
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
