/**
 * Plain questions and answers on a bid page (owner 2026-12-06, "yes"): ChatGPT sent as many visitors
 * as Facebook, and the answer blocks that feed it were only on the state-and-trade pages. Every
 * answer is the page's own public data: the title, the place, the kind of buyer and the deadline.
 * The buyer's name, the notice link and the documents are never in an answer. Nothing for a bid
 * that is past due. The same pairs are printed as FAQPage structured data. PURE.
 */
import { BID_PREP_PRICE } from "~/lib/bid-prep";
import { answerDay, inSentence, type QA } from "~/lib/region-trade-answers";
import { STARTER_ANNUAL_PRICE, STARTER_FIRST_MONTH_PRICE } from "~/lib/starter-offer";

export interface BidAnswerInput {
  title: string;
  /** "Dracut, MA" or a state name. */
  place: string | null;
  /** The public buyer label ("A Massachusetts city or town"), never the name. */
  buyer: string | null;
  due: string | null;
  /** The done-for-you offer is shown on this bid. */
  prepOk: boolean;
}

export function bidAnswers(d: BidAnswerInput, now: number = Date.now()): QA[] {
  const title = (d.title || "").replace(/\s+/g, " ").trim().slice(0, 140);
  const dueAt = d.due ? new Date(d.due).getTime() : NaN;
  if (title.length < 6 || !Number.isFinite(dueAt) || dueAt <= now) return [];
  const due = answerDay(d.due);
  if (!due) return [];
  const out: QA[] = [{ q: `When are bids due for "${title}"?`, a: `Bids are due ${due}. The agency's official notice sets the exact time and how to send the bid.` }];
  const place = (d.place || "").trim();
  const buyer = (d.buyer || "").trim();
  if (place) {
    out.push({
      q: `Where is the work for "${title}"?`,
      a: buyer ? `${place}. The buyer is ${inSentence(buyer)}.` : `${place}.`,
    });
  }
  out.push({
    q: `How do I bid on "${title}"?`,
    a:
      `The bid goes to the agency that posted it, by ${due}, in the form its official notice sets. ` +
      `Contrax Starter ($${STARTER_FIRST_MONTH_PRICE} a month or $${STARTER_ANNUAL_PRICE} a year) opens the official notice and its documents.` +
      (d.prepOk ? ` Contrax can also prepare the bid paperwork for ${BID_PREP_PRICE}.` : ""),
  });
  return out;
}
