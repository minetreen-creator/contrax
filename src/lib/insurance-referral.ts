/**
 * The insurance referral row on a bid page (owner 2026-12-08: "yes"). A contractor needs a
 * certificate of insurance to bid public work, and a business-insurance partner pays for a
 * completed quote request. The row sits under the paywall block, gives no bid information away,
 * and is OFF until a partner's approved link is set in INSURANCE_REFERRAL_URL: with no link
 * nothing renders. Only an https link is accepted. The wording is plain on purpose; a partner's
 * own program terms decide the final wording once the owner is approved. PURE.
 */

/** Bid categories whose work needs a certificate of insurance and a crew on site. */
export const INSURANCE_REFERRAL_CATEGORIES = [
  "Construction", "Janitorial", "Landscaping", "Security", "Security Systems", "HVAC", "Plumbing & Electrical", "Transportation",
  "Pest Control", "Facilities Maintenance", "Waste & Recycling", "Elevator",
];

export const INSURANCE_REFERRAL_HEADING = "Certificate of insurance";
export const INSURANCE_REFERRAL_LINE = "Public agencies ask for proof of liability insurance before award. Get a free quote from a licensed provider.";
export const INSURANCE_REFERRAL_BUTTON = "Get a free quote";
export const INSURANCE_REFERRAL_DISCLOSURE = "Partner link. Contrax may earn a referral fee if you request a quote, at no cost to you.";
export const INSURANCE_REFERRAL_EVENT = "insurance_referral_click";

/**
 * The approved partner link (owner 2026-12-17: NEXT Insurance approved his affiliate application and
 * he gave this link). It is a public referral link, not a secret. INSURANCE_REFERRAL_URL, when set,
 * still takes its place, so the partner can be changed without a code change.
 */
export const INSURANCE_REFERRAL_DEFAULT_URL = "https://nextinsurance.sjv.io/E03NJW";

/** The partner link as given, when it is a real https address; else null. */
export function cleanReferralUrl(raw: string | null | undefined): string | null {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    return u.protocol === "https:" && u.hostname.includes(".") ? u.toString() : null;
  } catch {
    return null;
  }
}

/** The link to show on a bid in this category, or null when the row stays hidden. */
export function insuranceReferralFor(category: string | null | undefined, rawUrl: string | null | undefined): string | null {
  const url = cleanReferralUrl(rawUrl);
  if (!url) return null;
  const c = String(category ?? "").trim().toLowerCase();
  return INSURANCE_REFERRAL_CATEGORIES.some((x) => x.toLowerCase() === c) ? url : null;
}

/** What the click is logged with: the bid and its trade, so the click rate can be read per trade. */
export function insuranceReferralLabel(bidId: number, category: string | null | undefined): string {
  return `${bidId}|${String(category ?? "").trim() || "unknown"}`;
}
