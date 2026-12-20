/**
 * The sitewide sponsor spot (owner 2026-11-30: "do these: Sponsor spot"; the price, "$99 is fine",
 * was set earlier). One business at a time is named in a slim line at the foot of every page, with
 * one line of its own words and a link. Pure and client-safe: the price, the current sponsor, the
 * order shape and the notices the owner gets.
 *
 * Nothing here states how many people will see the spot: the page promises placement, not traffic.
 */
export const SPONSOR_PRICE = "$99";
export const SPONSOR_PRICE_CENTS = 9900;
export const SPONSOR_PRODUCT = "sitewide_sponsor";
export const SPONSOR_PATH = "/sponsor";

export interface Sponsor { name: string; href: string; line: string }
/**
 * The business in the spot right now, or null when it is open. Set by hand when a sponsor pays and
 * sends its line, and back to null when it cancels. While it is set, the page stops selling.
 */
export const CURRENT_SPONSOR: Sponsor | null = null;

/** Where the line is left off: admin pages, and sign-in and checkout, where nothing should pull a buyer away. */
export const SPONSOR_HIDDEN_ON = ["/admin", "/upgrade", "/signup", "/login", "/post-checkout", "/auth"] as const;

/** Owner 2026-12-20 ("remove it"): the open sponsor spot is no longer offered on the site. A paid sponsor, if one is ever set, still shows. */
export const SPONSOR_SPOT_OFFERED = false;
export const SPONSOR_OPEN_LINE = `This spot is open: one sponsor, on every page. ${SPONSOR_PRICE} a month.`;
export const SPONSOR_TAKEN_NOTE = "The sponsor spot is taken right now. Email contrax.companyllc@gmail.com to be told when it opens.";
/** Exactly what the sponsor gets. */
export const SPONSOR_INCLUDES = [
  "Your business name, one line in your own words and a link to your website",
  "Shown at the foot of every page of contrax.company, apart from sign-in and checkout",
  "One sponsor at a time: the spot is yours alone while you hold it",
  "Month to month. When you stop, the spot opens at the end of the month you paid for",
] as const;
export const SPONSOR_WHO = "For businesses that sell to contractors: equipment rental, suppliers, insurance and bonding, bookkeeping, trucks and tools.";
/** Said on the page so nobody buys a promise of clicks. */
export const SPONSOR_HONEST_NOTE = "You are buying the placement, not a number of visitors or clicks. The link is marked as sponsored.";
export const SPONSOR_NEXT_STEP = "After you pay, we email you within one business day for your line and link, and the spot goes up the same day you send them.";

export interface SponsorOrder { email: string; business: string; site: string }

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** "example.com" or "https://example.com/x" → a clean https/http URL, or "" when it is not a web address. */
export function cleanSponsorSite(v: unknown): string {
  const raw = text(v, 200);
  if (!raw) return "";
  try {
    const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".")) return "";
    return u.toString();
  } catch {
    return "";
  }
}

/** A usable order, or null. */
export function cleanSponsorOrder(input: unknown): SponsorOrder | null {
  if (!input || typeof input !== "object") return null;
  const o = input as Record<string, unknown>;
  const email = text(o.email, 254).toLowerCase();
  const business = text(o.business, 120);
  const site = cleanSponsorSite(o.site);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  if (business.length < 2 || !site) return null;
  return { email, business, site };
}

export function sponsorMetadata(o: SponsorOrder): Record<string, string> {
  return { product: SPONSOR_PRODUCT, sponsor_business: o.business, sponsor_site: o.site, sponsor_email: o.email };
}

export function sponsorFromMetadata(m: Record<string, string> | null | undefined): SponsorOrder | null {
  if (!m || m.product !== SPONSOR_PRODUCT) return null;
  return cleanSponsorOrder({ email: m.sponsor_email, business: m.sponsor_business, site: m.sponsor_site });
}

/**
 * The email that offers the spot to a local business (owner 2026-11-30: "I want at least 25 emails
 * sent out tomorrow locally here in Central VA for sponsor spots pitch"). Plain text, one link, no
 * claim about visitors. `region` is the sender's own area, said once ("Central Virginia").
 */
export const SPONSOR_PITCH_SUBJECT = "One sponsor spot on Contrax, offered locally first";
export function sponsorPitchBody(business: string, region: string): string[] {
  return [
    "Hi,",
    "",
    `I'm Nathaniel Minetree, a local business owner here in ${region}. I run Contrax, a website where contractors look for government contracts to bid on.`,
    "",
    `Contrax has one sponsor spot, and I'm offering it to ${region} businesses first. ${business} sells to the kind of contractors who use the site, so I thought of you.`,
    "",
    "What you get:",
    "",
    "- Your business name, one line in your own words and a link to your website",
    "- Shown at the foot of the pages of contrax.company",
    "- One sponsor at a time. While you hold the spot, nobody else is on it",
    `- ${SPONSOR_PRICE} a month. Month to month`,
    "",
    "You would be buying the placement, not a promised number of visitors or clicks.",
    "",
    "See how it looks and take the spot here:",
    "www.contrax.company/sponsor",
    "",
    "If you would rather ask a question first, just reply to this email.",
  ];
}

export type SponsorMoment = "started" | "cancelled" | "payment_failed";

/** What the owner is told. PURE. */
export function sponsorNotice(o: SponsorOrder, moment: SponsorMoment, ref: string): { title: string; body: string; tag: string; subject: string; text: string } {
  const what = moment === "started" ? "bought the sponsor spot" : moment === "cancelled" ? "cancelled the sponsor spot" : "had a sponsor payment fail";
  const todo = moment === "started"
    ? "Reply to this email to ask for their line and link, then set CURRENT_SPONSOR in src/lib/sponsor.ts."
    : moment === "cancelled"
      ? "Set CURRENT_SPONSOR back to null when the month they paid for ends."
      : "Stripe will retry the card. Nothing to do unless it fails again.";
  return {
    title: `Sponsor spot: ${o.business}`,
    body: `${o.business} ${what}.`,
    tag: `sponsor-${moment}`,
    subject: `Sponsor spot ${moment === "started" ? "sold" : moment === "cancelled" ? "cancelled" : "payment failed"}: ${o.business}`,
    text: [`${o.business} ${what} (${SPONSOR_PRICE} a month).`, "", `Business: ${o.business}`, `Website: ${o.site}`, `Email: ${o.email}`, `Stripe reference: ${ref}`, "", todo].join("\n"),
  };
}
