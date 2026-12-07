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
export const FIRST_BID_NOTE = "The agency's official notice decides every detail. Where it says something different from these steps, follow the notice.";

/** `federal` is a bid from the federal system (SAM.gov); everything else is a state or local buyer. */
export function firstBidSteps(federal: boolean): BidStep[] {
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
