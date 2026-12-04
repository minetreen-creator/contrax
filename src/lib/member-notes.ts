/**
 * Short personal notes from the owner to one paying member (owner 2026-12-04, "Yes"). Sent by hand
 * from .github/workflows/member-note.yml, one member at a time. A note never says what the member
 * was seen doing on the site: it makes an offer and leaves the rest to them. PURE.
 */

export type MemberNoteKey = "federal-help";

export const MEMBER_NOTES: Record<MemberNoteKey, { subject: string; text: string }> = {
  // First sent after a member opened a federal agency's notice. Bid Prep is state and local only
  // (src/lib/bid-prep.ts), so there is no price here: the reply tells the owner what is wanted.
  "federal-help": {
    subject: "Going after a federal job?",
    text: [
      "Hi, it's Nathaniel from Contrax.",
      "If you're going after a federal bid and want a second set of eyes on the paperwork, reply to this email and tell me which one. I'll tell you what I can help with before you spend any time on it.",
      "Thanks for being a customer.",
      "Nathaniel Minetree\nFounder, Contrax\nwww.contrax.company",
      'Reply "stop" and I won\'t send notes like this again.',
    ].join("\n\n"),
  },
};

export function isMemberNoteKey(v: unknown): v is MemberNoteKey {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(MEMBER_NOTES, v);
}

/** The member is named by the md5 of their lowercased email, so no address appears in a public log. */
export function isEmailMd5(v: unknown): v is string {
  return typeof v === "string" && /^[0-9a-f]{32}$/.test(v);
}
