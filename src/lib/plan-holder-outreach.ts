/**
 * Plan-holder email (owner 2026-12-13: "yes" to the draft, sent Monday morning). A company on a
 * county's public plan holders list has already pulled the plans for a public job, so it bids
 * public work. One short email says how we got its name and links the state's construction list.
 * The first batch is the 13 companies on Loudoun County's two open lists. PURE: wording and the
 * small rules; the queueing is in src/jobs/plan-holder-outreach.ts.
 */
export const PLAN_HOLDER_SUBJECT = "More Virginia public jobs like the one you pulled plans for";
export const PLAN_HOLDER_LIST_PATH = "/contracts-in/virginia/construction";
export const PLAN_HOLDER_SOURCE = "va_loudoun_plan_holders";
export const PLAN_HOLDER_COUNTY = "Loudoun County";

/** "more than 250": the count rounded down to a ten, so it is still true if a few close. PURE. */
export function planHolderFloor(count: number): number {
  const n = Math.floor(Number(count) / 10) * 10;
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** A list under this many bids is not worth the email. */
export const PLAN_HOLDER_MIN_LIST = 50;

/** The email body as lines, above the automatic signature and footer. PURE. */
export function planHolderBody(i: { county: string; floor: number; listUrl: string; price: number | string }): string[] {
  return [
    "Hi,",
    "",
    `Your company is on ${i.county}'s plan holders list for one of its current construction bids, so you already do public work.`,
    "",
    `I run Contrax, a Virginia company that puts every open government bid in one list: cities, counties, schools, the state and federal agencies. There are more than ${i.floor} open construction bids in Virginia right now, most of them from buyers who each post in a different place.`,
    "",
    "The full Virginia construction list is here:",
    i.listUrl,
    "",
    `It's $${i.price} a month to open the documents on every one of them.`,
  ];
}

/** No outreach goes out on a Sunday (owner rule). `now` in ms; the day is Eastern. PURE. */
export function isSundayEastern(now: number): boolean {
  return new Date(now).toLocaleDateString("en-US", { timeZone: "America/New_York", weekday: "short" }) === "Sun";
}
