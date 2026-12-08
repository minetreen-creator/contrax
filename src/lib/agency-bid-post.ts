/**
 * Agency posting (owner 2026-12-02: "I want to create our own agency" portal; DemandStar's model,
 * free for the government and paid by contractors). A town, county, school district or authority
 * posts a solicitation; it is stored and the owner is told. NOTHING is published from here: each
 * post is checked first (a real government, a real solicitation), then listed like any other bid.
 * Bids are still submitted the agency's own way; Contrax does not receive sealed bids.
 * The offer also sits on the homepage, under the search (src/routes/index.tsx).
 */
import { STATE_NAMES } from "./contract-map";

export const AGENCY_POST_PATH = "/for-agencies";
export const AGENCY_POST_TITLE = "Post Your Bids Free and Reach More Contractors | Contrax for Agencies";
export const AGENCY_POST_DESC =
  "Free for towns, counties, school districts and authorities. Post a solicitation, and Contrax lists it and emails it to contractors in that trade and state. No contract, no fee, no exclusivity.";
export const AGENCY_POST_HEADING = "Post your bids free and get more contractors bidding";
export const AGENCY_POST_INTRO =
  "Contrax is where contractors look for public work. Send us a solicitation and we list it and email it to contractors in that trade and state. It costs your agency nothing.";
export const AGENCY_POST_POINTS = [
  "Free for governments. No contract, no fee, no exclusivity. Keep posting wherever you post now.",
  "We check every post before it goes up, usually within one business day.",
  "Contractors read the notice on Contrax and get your documents from the link you give.",
  "Bids are submitted to you, your usual way. Contrax does not receive or open bids.",
  "Issue an addendum or change a date? Reply to our confirmation email and we update the listing the same business day.",
] as const;
export const AGENCY_POST_FINE_PRINT =
  "For government agencies and public bodies only. The agency name, the solicitation details and the purchasing contact you give here are shown publicly once the post is listed. Contractors pay Contrax for full access to notices; agencies never pay.";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const URL_OK = /^https?:\/\/[^\s/$.?#][^\s]*$/i;

export interface AgencyPost {
  agency: string;
  name: string;
  role: string;
  email: string;
  phone: string;
  title: string;
  number: string;
  city: string;
  state: string;
  /** ISO date bids are due. */
  deadline: string;
  documents: string;
  details: string;
}

/**
 * True when the address is on a domain governments and public bodies use (.gov, .us, a k12 or
 * state-code domain, .edu). A hint for the review, never a gate: many small towns use .org or .com.
 */
export function looksGovernmentEmail(email: string): boolean {
  const host = email.toLowerCase().split("@")[1] ?? "";
  return /\.gov$|\.us$|\.edu$|(^|\.)k12\.|\.mil$/.test(host);
}

/** A clean post, or the message to show. `today` is an ISO date. PURE. */
export function cleanAgencyPost(body: unknown, today: string): { ok: true; post: AgencyPost } | { ok: false; error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
  const text = (v: unknown, max: number) =>
    typeof v === "string" ? v.replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, max) : "";
  // A filled-in hidden field means an automated form filler, not a person.
  if (line(b.website, 200)) return { ok: false, error: "Something went wrong. Please try again." };
  const agency = line(b.agency, 140);
  if (agency.length < 3) return { ok: false, error: "Enter the name of your agency." };
  const name = line(b.name, 80);
  if (name.length < 2) return { ok: false, error: "Enter your name so we know who to confirm the post with." };
  const email = line(b.email, 200).toLowerCase();
  if (!EMAIL.test(email)) return { ok: false, error: "Enter your work email address." };
  const title = line(b.title, 160);
  if (title.length < 8) return { ok: false, error: "Enter the title of the solicitation." };
  const state = line(b.state, 2).toUpperCase();
  if (!STATE_NAMES[state]) return { ok: false, error: "Pick your state." };
  const deadline = line(b.deadline, 10);
  if (!DAY.test(deadline) || Number.isNaN(Date.parse(deadline))) return { ok: false, error: "Enter the date bids are due." };
  if (deadline < today) return { ok: false, error: "That due date has already passed." };
  const documents = line(b.documents, 500);
  if (documents && !URL_OK.test(documents)) return { ok: false, error: "The documents link should start with http:// or https://. Leave it empty if the documents are not online." };
  const details = text(b.details, 3000);
  if (details.length < 20) return { ok: false, error: "Add a sentence or two about the work so contractors know whether it fits them." };
  return {
    ok: true,
    post: { agency, name, role: line(b.role, 80), email, phone: line(b.phone, 30), title, number: line(b.number, 60), city: line(b.city, 80), state, deadline, documents, details },
  };
}

/** The email the owner gets for one post. PURE. */
export function agencyPostNotice(p: AgencyPost): { subject: string; text: string } {
  const where = [p.city, STATE_NAMES[p.state] ?? p.state].filter(Boolean).join(", ");
  return {
    subject: `Agency posted a bid for review: ${p.agency}, ${where}`,
    text: [
      `An agency filled in the form at ${AGENCY_POST_PATH}. It is NOT public yet.`,
      "",
      `Agency: ${p.agency}`,
      `Contact: ${p.name}${p.role ? `, ${p.role}` : ""}`,
      `Email: ${p.email} (${looksGovernmentEmail(p.email) ? "government-style address" : "NOT a .gov/.us/.edu address: check the agency's website before listing"})`,
      `Phone: ${p.phone || "(not given)"}`,
      `Solicitation: ${p.title}${p.number ? ` (${p.number})` : ""}`,
      `Where: ${where}`,
      `Bids due: ${p.deadline}`,
      `Documents: ${p.documents || "(no link given)"}`,
      "",
      "About the work:",
      p.details,
      "",
      "To list it, tell Claude to publish this agency post. Reply to this email to ask the agency a question.",
    ].join("\n"),
  };
}

/** The confirmation the agency gets. Replies go to the owner, which is how an addendum reaches us. PURE. */
export function agencyPostReceipt(p: AgencyPost): { subject: string; text: string } {
  return {
    subject: `We received your solicitation: ${p.title}`,
    text: [
      `Hello ${p.name},`,
      "",
      `Thank you for sending "${p.title}" for ${p.agency}. We check every post before it is listed, usually within one business day, and will email you the link when it is up.`,
      "",
      "Listing is free for your agency. Bids are still submitted to you, your usual way.",
      "",
      "If you issue an addendum, change the due date or cancel the solicitation, reply to this email and we will update the listing.",
      "",
      "Nathaniel Minetree",
      "Contrax",
      "www.contrax.company",
    ].join("\n"),
  };
}

/** `bids.source` for a solicitation an agency posted with Contrax itself (registered in ./source-class). */
export const AGENCY_DIRECT_SOURCE = "agency_direct";

/** One stored post, as Mission Control lists it. */
export interface StoredAgencyPost {
  id: number;
  agency: string;
  contact_name: string;
  contact_role: string;
  email: string;
  phone: string;
  title: string;
  solicitation_number: string;
  city: string;
  state: string;
  deadline: string;
  documents_url: string;
  details: string;
  status: "pending" | "published" | "rejected";
  bid_id: number | null;
  created_at: string;
}

/** The email the agency gets when its post goes live. Links are bare, as in every email we send by hand. PURE. */
export function agencyPostLiveNotice(p: Pick<StoredAgencyPost, "contact_name" | "title" | "agency">, bidId: number): { subject: string; text: string } {
  return {
    subject: `Your solicitation is live on Contrax: ${p.title}`,
    text: [
      `Hello ${p.contact_name},`,
      "",
      `"${p.title}" for ${p.agency} is now listed:`,
      "",
      `www.contrax.company/bid/${bidId}`,
      "",
      "Contractors in that trade and state will see it in search and in tomorrow morning's bid email. Feel free to link to it from your purchasing page.",
      "",
      "If you issue an addendum, change the due date or cancel the solicitation, reply to this email and we will update the listing.",
      "",
      "Nathaniel Minetree",
      "Contrax",
    ].join("\n"),
  };
}

/**
 * The one-link post (owner 2026-12-08): a busy purchasing officer pastes the public link to a bid and
 * is done. The link is saved for review and the owner is told; nothing is read from it automatically
 * and nothing is published until it has been checked, like every other agency post.
 */
export const AGENCY_LINK_HEADING = "Fastest way: paste the link to your bid";
export const AGENCY_LINK_INTRO = "Keep running bids the way you do now. Paste the public link to a solicitation and we list it free, so local contractors see it and go straight to your notice.";
export const AGENCY_LINK_DONE = "Got it. We check every link before it is listed, usually within one business day.";
export const AGENCY_LINK_BUTTON = "Send the link →";

export interface AgencyLink { url: string; email: string }

/** A clean link post, or the message to show. Only http and https links are taken. PURE. */
export function cleanAgencyLink(body: unknown): { ok: true; link: AgencyLink } | { ok: false; error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
  if (line(b.website, 200)) return { ok: false, error: "Something went wrong. Please try again." };
  let raw = line(b.link, 600);
  if (!raw) return { ok: false, error: "Paste the link to your solicitation." };
  if (!/^[a-z][a-z0-9+.-]*:/i.test(raw)) raw = `https://${raw}`;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return { ok: false, error: "That does not look like a web link. Paste the address of the page your bid is on." };
  }
  if ((u.protocol !== "https:" && u.protocol !== "http:") || !u.hostname.includes(".") || raw.length > 500) {
    return { ok: false, error: "That does not look like a web link. Paste the address of the page your bid is on." };
  }
  const email = line(b.email, 200).toLowerCase();
  if (email && !EMAIL.test(email)) return { ok: false, error: "That email address does not look right. Fix it or leave it empty." };
  return { ok: true, link: { url: u.toString(), email } };
}

/** The email the owner gets for one pasted link. PURE. */
export function agencyLinkNotice(l: AgencyLink): { subject: string; text: string } {
  let host = "";
  try { host = new URL(l.url).hostname; } catch { host = ""; }
  return {
    subject: `Agency pasted a bid link for review: ${host}`,
    text: [
      `Someone pasted a bid link at ${AGENCY_POST_PATH}. It is NOT public yet.`,
      "",
      `Link: ${l.url}`,
      `Email: ${l.email ? `${l.email} (${looksGovernmentEmail(l.email) ? "government-style address" : "NOT a .gov/.us/.edu address"})` : "(not given)"}`,
      "",
      "To list it, tell Claude to check this agency link and publish it.",
    ].join("\n"),
  };
}

/** The confirmation sent when the agency left an email. PURE. */
export function agencyLinkReceipt(l: AgencyLink): { subject: string; text: string } {
  return {
    subject: "We received your bid link",
    text: [
      "Hello,",
      "",
      "Thank you for sending your solicitation link:",
      "",
      l.url,
      "",
      "We check every link before it is listed, usually within one business day, and will email you when it is up. Listing is free for your agency, and contractors are sent to your own notice to bid.",
      "",
      "If the due date changes or the solicitation is cancelled, reply to this email and we will update the listing.",
      "",
      "Nathaniel Minetree",
      "Contrax Government Bids",
      "www.contrax.company",
    ].join("\n"),
  };
}
