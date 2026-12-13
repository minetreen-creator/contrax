/**
 * "What is inside this bid" (owner 2026-12-13, "yes"): the lock said documents were inside but gave
 * no sense of what or how much, so a visitor could not tell what $19 opens. This names the things
 * the notice holds without giving any of them away: labels only, never a date, a name, a number or
 * a sentence from the notice.
 *
 * Every line is a fact about THIS bid, read on the server from the text Contrax already holds:
 * a line appears only when the notice's own words mention that thing. Nothing is assumed from the
 * trade or the agency, and a bid with nothing detectable shows no list at all. PURE.
 */
export const BID_INSIDE_HEADING = "Inside this bid";
export const BID_INSIDE_MAX = 6;
/** Below this many words a description is a title repeated, not a scope of work. */
export const BID_INSIDE_MIN_WORDS = 40;

export interface BidInsideInput {
  description: string | null | undefined;
  hasContact: boolean;
  hasLink: boolean;
}

const CHECKS: readonly { label: string; re: RegExp }[] = [
  { label: "A mandatory pre-bid meeting or site visit, and its date", re: /\bmandatory\b[^.]{0,60}\b(pre-?\s?(bid|proposal)|site (visit|walk|inspection)|walk-?through)|\b(pre-?\s?(bid|proposal)|site (visit|walk|inspection)|walk-?through)\b[^.]{0,80}\bmandatory\b/i },
  { label: "A pre-bid meeting or site visit, and its date", re: /\bpre-?\s?(bid|proposal)\s+(meeting|conference)|\bsite (visit|walk|inspection)\b|\bwalk-?through\b/i },
  { label: "Bond requirements", re: /\b(bid|performance|payment|surety)\s+bonds?\b|\bbid (security|guarantee|deposit)\b/i },
  { label: "Insurance requirements", re: /\b(certificate of insurance|liability insurance|insurance requirements?|workers'? compensation)\b/i },
  { label: "License or prequalification requirements", re: /\bpre-?qualif|\blicensed? (contractor|electrician|plumber)|\bcontractor'?s? licen[sc]e|\blicen[sc]e (number|class|required)/i },
  { label: "Wage requirements", re: /\bprevailing wages?\b|\bdavis[- ]bacon\b|\bwage (rate|determination)s?\b/i },
  { label: "The deadline for questions", re: /\b(questions?|inquiries|requests? for (information|clarification))\b[^.]{0,60}\b(due|deadline|no later than|must be (received|submitted))\b|\bdeadline for questions\b/i },
  { label: "Addenda issued after the bid was posted", re: /\baddend(um|a)\b/i },
  { label: "Plans and specifications", re: /\b(plans|drawings|blueprints)\b[^.]{0,40}\bspecifications?\b|\bspecifications?\b[^.]{0,40}\b(plans|drawings)\b|\btechnical specifications?\b/i },
];

export function bidInsideWords(description: string | null | undefined): number {
  const t = String(description ?? "").replace(/<[^>]+>/g, " ").trim();
  return t ? t.split(/\s+/).length : 0;
}

/** "about 350 words": rounded down so the page never claims more than is there. */
function wordsLabel(n: number): string {
  const rounded = n >= 200 ? Math.floor(n / 50) * 50 : Math.floor(n / 10) * 10;
  return `The full scope of work (about ${rounded.toLocaleString("en-US")} words)`;
}

export function bidInside(input: BidInsideInput): string[] {
  const out: string[] = [];
  if (input.hasLink) out.push("The official notice and the agency's bid documents");
  const text = String(input.description ?? "").replace(/<[^>]+>/g, " ");
  const words = bidInsideWords(text);
  if (words >= BID_INSIDE_MIN_WORDS) out.push(wordsLabel(words));
  let meeting = false;
  for (const c of CHECKS) {
    if (!c.re.test(text)) continue;
    // "mandatory pre-bid" and "pre-bid" are one fact: keep the stronger line only.
    if (/pre-bid meeting or site visit/.test(c.label)) {
      if (meeting) continue;
      meeting = true;
    }
    out.push(c.label);
  }
  if (input.hasContact) out.push("The buyer's contact for this bid");
  // The notice link alone is what every locked bid already says; a list of one adds nothing.
  return out.length >= 2 ? out.slice(0, BID_INSIDE_MAX) : [];
}
