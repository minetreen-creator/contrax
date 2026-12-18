import { STATE_NAMES } from "~/lib/contract-map";
import { ENDING_TRADES, endingPath } from "~/lib/ending-pages";
import { REPORT_PRICE } from "~/lib/pipeline-report";
import { PARTNER_CLIENT_PROMISE, PARTNER_MARKETS, PARTNER_PRICE, PARTNER_RETAIL, PARTNER_SLA, PARTNER_VOLUME_AT, PARTNER_VOLUME_PRICE, partnerMarket, partnerSlug } from "~/lib/reseller";
import { TRADEMARK_LINE } from "~/lib/trademark";
import { WARM_SUBJECT, warmLeadLines } from "~/lib/warm-leads";
import { supplierPitchBody, unpackSupplierPitch } from "~/lib/supplier-outreach";
import { SPONSOR_PITCH_SUBJECT, sponsorPitchBody } from "~/lib/sponsor";
import { STARTER_ANNUAL_PRICE, STARTER_FIRST_MONTH_PRICE } from "~/lib/starter-offer";
import { HOLIDAY_END_LABEL, HOLIDAY_PER_MONTH, HOLIDAY_YEAR_PRICE, holidaySaleOn } from "~/lib/holiday-sale";
import { PLAN_HOLDER_LIST_PATH, PLAN_HOLDER_MIN_LIST, PLAN_HOLDER_SUBJECT, planHolderBody } from "~/lib/plan-holder-outreach";
import { prepOutreachBody, prepOutreachSubject } from "~/lib/bid-prep";
/**
 * Daily bid outreach (owner 2026-10-23: "I need something that brings in leads
 * and traffic"). Each weekday morning a job finds fresh open bids, looks up
 * local businesses in that trade (prospect-finder), and queues one "Open bid
 * near you" email per business. Nothing is sent until the owner approves the
 * day's list on /admin/outreach. Four days after a first email, a single
 * follow-up with the $5 Starter pass offer is queued the same way (Bid Scout retired 2026-11-07).
 *
 * Rules the engine keeps (CAN-SPAM and plain courtesy):
 *  - every email carries the sender's postal address and a one-click
 *    unsubscribe link (List-Unsubscribe header too);
 *  - an address gets at most one first email and one follow-up, ever;
 *  - unsubscribed or "stop" addresses are suppressed for good;
 *  - only addresses a business publishes on its own website are used
 *    (prospect-finder never guesses one).
 *
 * PURE and client-safe: templates, trade list, timing. DB, Resend and token
 * signing live in outreach.server.ts.
 */

export interface OutreachTrade {
  /** Word matched in bid titles/descriptions. */
  match: string;
  /** Google Places search word ("janitorial company near …"). */
  places: string;
  /** Word used in the email ("other open janitorial bids"). */
  label: string;
}

export const OUTREACH_TRADES: readonly OutreachTrade[] = [
  { match: "janitorial", places: "janitorial", label: "janitorial" },
  { match: "custodial", places: "commercial cleaning", label: "cleaning" },
  { match: "landscap", places: "landscaping", label: "landscaping" },
  { match: "grounds maintenance", places: "landscaping", label: "grounds maintenance" },
  { match: "mowing", places: "lawn care", label: "mowing" },
  { match: "hvac", places: "HVAC contractor", label: "HVAC" },
  { match: "painting", places: "commercial painting", label: "painting" },
  { match: "roof", places: "roofing contractor", label: "roofing" },
  { match: "pest control", places: "pest control", label: "pest control" },
  { match: "plumbing", places: "plumbing contractor", label: "plumbing" },
  { match: "snow removal", places: "snow removal", label: "snow removal" },
  { match: "moving services", places: "moving", label: "moving" },
  // Owner 2026-10-30 ("yes" to more trades after the day's 12 ran dry).
  { match: "electrical", places: "electrical contractor", label: "electrical" },
  { match: "security guard", places: "security guard services", label: "security guard" },
  { match: "guard service", places: "security guard services", label: "security guard" },
  { match: "fenc", places: "fence contractor", label: "fencing" },
  { match: "concrete", places: "concrete contractor", label: "concrete" },
  { match: "tree removal", places: "tree service", label: "tree service" },
  { match: "tree trimming", places: "tree service", label: "tree service" },
];

/**
 * Construction outreach for one state (owner 2026-11-04: "draft outreach emails
 * for tomorrow" → "and concentrate on VA construction"). A construction bid is
 * sent to the kind of contractor its title names; anything else goes to general
 * contractors. First match wins. PURE.
 */
const CONSTRUCTION_SUBTRADES: readonly [RegExp, string, string][] = [
  [/\b(roof|reroof)/i, "roofing contractor", "roofing"],
  [/\b(hvac|heat pump|chiller|boiler|air handl)/i, "HVAC contractor", "HVAC"],
  [/\b(electrical|lighting|generator)\b/i, "electrical contractor", "electrical"],
  [/\bplumb/i, "plumbing contractor", "plumbing"],
  [/\b(paving|asphalt|resurfac|overlay|plant mix|latex modified|chip seal|crack seal|parking lot)/i, "paving contractor", "paving"],
  [/\b(concrete|sidewalk|curb|ada (?:ramp|improvement))/i, "concrete contractor", "concrete"],
  [/\bfenc/i, "fence contractor", "fencing"],
  [/\bpaint/i, "commercial painting", "painting"],
  [/\b(sewer|water ?line|water improvement|utility|culvert|drainage|storm ?water|lift station|pump station)/i, "utility contractor", "water and sewer"],
  [/\b(grading|site work|sitework|site development|excavat|demolition)/i, "excavation contractor", "site work"],
];

export function constructionOutreachTrade(title: string): OutreachTrade {
  const hit = CONSTRUCTION_SUBTRADES.find(([re]) => re.test(title));
  return hit ? { match: "", places: hit[1], label: hit[2] } : { match: "", places: "general contractor", label: "construction" };
}

/**
 * A federal notice filed as Construction is only a construction job when its
 * title says so or carries a federal construction/repair code (Y…, Z…) (owner
 * 2026-11-04: a DLA fuel "PACOM Bunkers" solicitation and a DHS procurement-
 * forecast notice were drafted to general contractors). PURE.
 */
export function federalConstructionJob(title: string, isConstructionTitle: (t: string) => boolean): boolean {
  return isConstructionTitle(title) || /^\s*[YZ][0-9A-Z]{2,3}\s*--/i.test(title);
}

/** VDOT's highway lettings require VDOT prequalification: not a cold-email job for a local firm. */
export function bidNeedsPrequalification(agency: string | null | undefined, description: string | null | undefined): boolean {
  return /department of transportation|\bvdot\b/i.test(String(agency ?? "")) || /\bprequalification required\b/i.test(String(description ?? ""));
}

/** Drafts one run may queue (first emails), across all trades. Still the ceiling for a hand-run focus batch. */
export const DAILY_FIRST_EMAILS = 30;
/**
 * First emails the scheduled daily run queues for small local contractors.
 * Owner 2026-11-14: "cut small contractors to 0 a day since they never answer
 * or buy". The weekday sends now go to companies with a government sales team
 * (src/jobs/teams-outreach.ts). A focus run (state + trade) is a deliberate
 * hand run and is not affected.
 */
export const DAILY_CONTRACTOR_FIRST_EMAILS: number = 0;
/** Businesses emailed per bid. */
export const BUSINESSES_PER_BID = 2;
/** A bid must be due at least this far out to be worth a cold email... */
export const MIN_DAYS_TO_DUE = 10;
/** ...and no further out than this (standing lists and multi-year
 * prequalifications are not "an open bid near you"). */
export const MAX_DAYS_TO_DUE = 120;
const FREE_MAIL = /^(gmail|googlemail|yahoo|ymail|outlook|hotmail|live|msn|aol|icloud|me|mac|comcast|verizon|att|sbcglobal|bellsouth|cox|charter|earthlink|protonmail|proton)\.(com|net|me)$/;

const HIRING_BOX = /^(jobs?|careers?|hr|hiring|resumes?|employment|recruiting)$/;

/** Word stems a mailbox name may share with the business: name words and the site's name. */
function nameWords(business: string, siteHost: string | null): string[] {
  const words = business.toLowerCase().replace(/['’]/g, "").split(/[^a-z0-9]+/);
  const site = (siteHost ?? "").toLowerCase().replace(/^www\./, "").split(".")[0] ?? "";
  return [...words, site].filter((w) => w.length >= 4 && !/^(company|services?|inc|llc|corp)$/.test(w));
}

/**
 * True when an address plausibly belongs to the business: on its own website's
 * domain (or a subdomain of it), or a personal mailbox provider small
 * businesses commonly use whose name shares a word with the business (so a
 * font designer's gmail credited on the site is not used). Rejects addresses
 * scraped from a site that belong to someone else (a font vendor, a web
 * designer…) and hiring mailboxes (jobs@).
 */
/** Template addresses some sites leave in their pages ("example@yoursite.com"). */
const PLACEHOLDER_BOX = /^(example|sample|test|your\.?name|your\.?email|email|name|user)$/;

export function emailFitsSite(email: string, siteHost: string | null, business?: string): boolean {
  const [local = "", domain = ""] = email.trim().toLowerCase().split("@");
  if (!domain || !local || HIRING_BOX.test(local) || /%/.test(local) || PLACEHOLDER_BOX.test(local)) return false;
  // "admin@www.example.biz" is a web address glued to a mailbox; it bounces.
  if (domain.startsWith("www.")) return false;
  if (FREE_MAIL.test(domain)) {
    if (business === undefined) return true;
    const box = local.replace(/[^a-z0-9]/g, "");
    return nameWords(business, siteHost).some((w) => box.includes(w));
  }
  const host = (siteHost ?? "").toLowerCase().replace(/^www\./, "");
  return !!host && (domain === host || domain.endsWith(`.${host}`) || host.endsWith(`.${domain}`));
}

/**
 * True when a bid hires someone to do the work. Supply, materials and parts
 * purchases and prequalified-pool-only calls are not "an open bid" a local
 * contractor can win from a cold email.
 */
export function bidIsServiceJob(title: string): boolean {
  // Owner 2026-10-29: also not invitational bids (only invited firms may bid),
  // requests for information or sources-sought notices (nothing to win yet),
  // and filter purchases.
  // Owner 2026-10-30: nor design, consultant or project-management work (an MTA
  // "Design Services for ... Roof and HVAC Replacements" went to HVAC installers
  // and a "Project Management Consultant Services for Roof Replacement" to
  // roofers; neither can bid it). Nor part orders (NSN), "furnishing" supply
  // buys, ready-mix concrete by PSI, machining systems or feasibility /
  // business-feedback market research (all queued for contractors that day).
  // Owner 2026-11-02: nor engineering, architecture or "professional services"
  // contracts (Fairfax County's MEP Engineering ordering agreement went to two
  // plumbers). An "Engineering Building" job is still work.
  return !/\b(suppl(y|ies)|materials?|parts|products|equipment|filters?|pool only|pre-?qualif\w*|invitational|rfi|request for information|sources? sought|pre-?solicitation|design services|consult(ant|ants|ing)|project management|engineering services|a\s?&\s?e services|nsn|furnish(ing)?|feasibility|business feedback|market research|machining|\d+\s?psi|engineering(?!\s+(?:building|hall|center|complex|lab))|architect\w*|professional services)\b/i.test(title)
    // Owner 2026-11-27: nor a job whose title ends in the design phase ("… HVAC Replacement - Design"
    // was the homepage's HVAC example; an installer cannot bid the drawings).
    && !/[-–—:]\s*design\s*$/i.test(title);
}

/**
 * A bid's title matched a trade's word but names another trade's work (owner
 * 2026-10-30: an Oswego "Heat Pump and Roof Top Unit (RTU) Replacement" is HVAC
 * work, not roofing). PURE.
 */
export function bidFitsTrade(tradeLabel: string, title: string): boolean {
  if (tradeLabel === "roofing" && /\broof[\s-]?top units?\b|\brtus?\b/i.test(title)) return false;
  return true;
}

const STATE_WORDS = /^(alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|district of columbia|florida|georgia|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|new york|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|washington|west virginia|wisconsin|wyoming|[a-z]{2})$/;

/**
 * True when a Places search location names somewhere specific (a city,
 * county or agency), not just a state or a statewide purchasing group, so
 * the businesses found are actually near the work.
 */
export function placeIsLocal(place: string): boolean {
  const p = place.trim().toLowerCase().replace(/[.,]+$/g, "");
  if (!p || /purchasing group|bidnet/.test(p)) return false;
  // Internal district codes ("PRO_North_East") and statewide agencies
  // ("Texas Department of Transportation", "Office of Injured Employee
  // Counsel") don't say where the work is.
  if (/_/.test(p) || /\b(department|dept|office of|central management|state of|commonwealth of)\b/.test(p)) return false;
  // A buying office is not the job site (owner 2026-10-30: VA "Network Contract
  // Office 15" found roofers near the office, not the hospital).
  if (/\b(network contract office|contracting office|contract office|contracting activity|contracting squadron)\b/.test(p)) return false;
  if (STATE_WORDS.test(p)) return false;
  return true;
}

/**
 * The two-letter state in a Google Places address ("12 Main St, Nashville, TN
 * 37201, USA" → "TN"), or null when it has none. PURE.
 */
export function addressState(address: string | null | undefined): string | null {
  const m = /,\s*([A-Z]{2})\s+\d{5}(?:-\d{4})?\s*(?:,|$)/.exec(address ?? "");
  return m ? m[1] : null;
}

/** Follow-up is queued this many days after the first email... */
export const FOLLOWUP_AFTER_DAYS = 4;
/** ...and only while the bid is still at least this far from due. */
export const FOLLOWUP_MIN_DAYS_TO_DUE = 2;
/** Most emails one "send" click may send. */
export const MAX_SEND_PER_BATCH = 50;
/**
 * Most outreach emails in one (UTC) day. Until 2026-11-16 Resend's free plan
 * sent 100 emails a day for the whole account, so outreach stopped at 80
 * (owner 2026-11-02: "always keep outreach to less than 100 due to resend daily
 * limits"). That day the owner moved to Resend's paid plan (50,000 a month, no
 * daily limit), so the limit is now about the sending reputation of the domain,
 * not the plan: a jump from 80 cold emails a day to many hundreds is what gets
 * a domain marked as spam. Raise it in steps, not at once. Each morning the
 * waiting drafts are trimmed to this, and sending stops here for the day.
 */
export const DAILY_OUTREACH_CAP = 200;
/**
 * Automatic sending (owner 2026-11-17, away for a few days: "Send them automatically"). The
 * weekday job asks the live site to send waiting drafts a few at a time, so every email is rendered
 * and signed by the site itself, the daily cap above still holds, and nothing on the do-not-contact
 * list is ever sent. AUTO_SEND_BATCH is small because one site request has only seconds to run.
 */
export const AUTO_SEND_BATCH = 8;
/** Most site requests one run of the job makes: a guard against a loop, well above cap / batch. */
export const AUTO_SEND_MAX_CALLS = 40;
/** A ticket is good for one request and this many minutes. */
export const AUTO_SEND_TICKET_MINUTES = 10;
/** Should the job stop after this answer? PURE. */
export function autoSendDone(r: { sent: number; failed: number; skipped: number; left: number; room: number }): boolean {
  return r.left <= 0 || r.room <= 0 || r.sent + r.failed + r.skipped === 0;
}

/** How many outreach emails may still go out today, given how many already did. PURE. */
export function outreachRoomToday(sentToday: number, cap: number = DAILY_OUTREACH_CAP): number {
  return Math.max(0, cap - Math.max(0, Math.floor(sentToday || 0)));
}

/** "pack" (owner 2026-11-14): a construction first email that offers a free Bid Pack, not the $5 pass. */
export type OutreachKind = "first" | "followup" | "prime" | "leads" | "pack" | "buyer" | "teams" | "warm" | "partner" | "holder" | "supplier" | "sponsor" | "bidprep" | "rebid" | "planholder" | "samrenew";

/**
 * Holder emails (owner 2026-11-16: "we need to reach agencies" = bigger contractors, "go with the
 * $149 bridge", then "maybe find bigger companies for the $499 offer too"). A company that holds an
 * openly bid federal contract ending in the next 12 months is a mid-size contractor by definition.
 * The email opens with its own contract and end date, both from the federal record. Most get the
 * one-time report; a holder with this much ending, or work in several states, gets the monthly
 * plan first and the report as the smaller start.
 */
export const HOLDER_MIN_TOTAL = 1_000_000;
export const HOLDER_MANAGED_MIN_TOTAL = 10_000_000;
export const HOLDER_MANAGED_MIN_STATES = 3;
export const MANAGED_PRICE = "$499";
export type HolderTier = "report" | "managed";
export function holderTier(total: number, states: number): HolderTier {
  return total >= HOLDER_MANAGED_MIN_TOTAL || states >= HOLDER_MANAGED_MIN_STATES ? "managed" : "report";
}
/**
 * What the email is built on. "ending": the company's contract ends and the agency buys the work
 * again (services such as janitorial). "open": the bids open in its state today. Construction gets
 * "open" (owner 2026-11-16): a construction contract ending means the job is finished, not that it
 * goes back out to bid, so the "ending" email would say something untrue.
 */
export type HolderMode = "ending" | "open";
export const HOLDER_OPEN_TRADES: readonly string[] = ["construction"];
export const holderMode = (trade: string): HolderMode => (HOLDER_OPEN_TRADES.includes(trade) ? "open" : "ending");
/** What a holder row keeps in `buyer`: the page query, the offer, the agency of its own contract and the mode. PURE. */
export function packHolder(query: string, tier: HolderTier, agency: string | null, mode: HolderMode = "ending"): string {
  return [query, tier, (agency ?? "").replace(/\|/g, " ").trim(), mode].join("|");
}
export function unpackHolder(buyer: string | null | undefined): { query: string; tier: HolderTier; agency: string | null; mode: HolderMode } {
  const [query = "", tier = "", agency = "", mode = ""] = String(buyer ?? "").split("|");
  return { query, tier: tier === "managed" ? "managed" : "report", agency: agency.trim() || null, mode: mode === "open" ? "open" : "ending" };
}
/**
 * The price sentence in a holder email (owner 2026-12-15: "yearly plan pitch instead"). The holiday
 * price is named only while the sale is on, with its real end date; afterwards the regular yearly
 * price. No refund or cancel wording here: checkout states the terms. PURE.
 */
export function holderYearlyLine(nowMs: number = Date.now()): string {
  return holidaySaleOn(nowMs)
    ? `A full year is $${HOLIDAY_YEAR_PRICE} if you start by ${HOLIDAY_END_LABEL} (regularly $${STARTER_ANNUAL_PRICE}), which works out to ${HOLIDAY_PER_MONTH} a month.`
    : `A full year is $${STARTER_ANNUAL_PRICE}, which works out to $${(STARTER_ANNUAL_PRICE / 12).toFixed(2)} a month.`;
}
/** The open-bids page a holder email in "open" mode links: /contracts-in/{state}/{trade}. PURE. */
export function holderOpenPath(query: string | null | undefined): string {
  const m = /^trade=([a-z-]{2,30})&state=([A-Z]{2})$/.exec((query ?? "").trim());
  const name = m ? STATE_NAMES[m[2]] : null;
  return m && name ? `/contracts-in/${name.toLowerCase().replace(/\s+/g, "-")}/${m[1]}` : "/radar";
}

/** The Contracts Ending Soon view a teams email points at, from the "trade=…&state=…" kept on the row. PURE. */
export function teamsRecompetesPath(query: string | null | undefined): string {
  const m = /^trade=([a-z-]{2,30})&state=([A-Z]{2})$/.exec((query ?? "").trim());
  return m ? `/recompetes?trade=${m[1]}&state=${m[2]}` : "/recompetes";
}

/**
 * Where a teams email sends its reader (owner 2026-11-15, "go": lead with a free report, not a
 * pitch): the contracts-ending page for their state and trade when there is one, which shows the
 * largest contracts, who holds them and what they were awarded for with no account. Otherwise the
 * Contracts Ending Soon view. PURE.
 */
export function teamsReportPath(query: string | null | undefined): string {
  const m = /^trade=([a-z-]{2,30})&state=([A-Z]{2})$/.exec((query ?? "").trim());
  if (m && (ENDING_TRADES as readonly string[]).includes(m[1]) && STATE_NAMES[m[2]]) return endingPath(STATE_NAMES[m[2]], m[1]);
  return teamsRecompetesPath(query);
}
/** Subject of the reseller email to firms that serve government contractors. */
export const PARTNER_SUBJECT = "A monthly pipeline report your clients get under your name";
/**
 * Firms worth the reseller email, by name (owner 2026-11-15): proposal writers, capture and
 * government-contracting consultants. Used against the contractor registry. PURE.
 */
export const PARTNER_NAME = "proposal|capture|govcon|gov ?con|government contract|federal (consult|contract|business|growth|sales|market)|bid (writ|consult|manage)|contracting (consult|solution|advis|strateg)|rfp";
export function partnerFirmName(name: string): boolean {
  return new RegExp(PARTNER_NAME, "i").test(name);
}
/** Firms found by hand on 2026-11-15, each from its own website (name, site). */
export const PARTNER_SEEDS: readonly (readonly [string, string])[] = [
  ["The Penscribe", "https://thepenscribe.com"],
  ["OST Global Solutions", "https://www.ostglobalsolutions.com"],
  ["GovCon Giants", "https://govcongiants.com"],
  ["FedBiz Access", "https://fedbizaccess.com"],
  ["Winvale", "https://winvale.com"],
  ["Coley GSA", "https://www.coleygsa.com"],
  ["Select GCR", "https://selectgcr.com"],
  ["iQuasar", "https://iquasar.com"],
  ["GovCon in a Box", "https://govconinabox.com"],
  ["Proposal Strategies", "https://proposalstrategies.com"],
];

/** How many free full reports the teams email offers. The owner sends each one by hand. */
export const TEAMS_FREE_REPORTS = 10;

/**
 * The buyer's own address among the emails found in a bid's text or on its
 * posting (owner 2026-11-14, buyer notes). Only a government, school or
 * public-body address counts: a bidding portal's support box or a vendor's
 * address is never the buyer. `fitsAgency` lets the caller also accept a
 * domain that carries the agency's own name. Null when none is found. PURE.
 */
export function buyerEmail(candidates: readonly string[], fitsAgency: (domain: string) => boolean = () => false): string | null {
  const portal = /bidnet|periscope|bonfire|euna|ionwave|opengov|jaggaer|planetbids|publicpurchase|demandstar|govspend|bidexpress|quest ?cdn|proc(ure)?ware|vendorregistry|negometrix|fsd\.gov|sam\.gov/;
  const publicBody = /\.(gov|mil|edu)$|\.us$|k12|\b(county|city|town|village|schools?|authority|district|university|college)\b/;
  for (const raw of candidates) {
    const e = raw.trim().toLowerCase();
    const [local = "", domain = ""] = e.split("@");
    if (!local || !domain || portal.test(domain)) continue;
    if (/^(no-?reply|do-?not-?reply|webmaster|info-?tech|abuse|postmaster)$/.test(local)) continue;
    // A state purchasing portal's help box is not the town or agency that is buying
    // (first dry run: vendor@nc.gov for a Morrisville bid, procurementhelp@doas.ga.gov for a City of Commerce bid).
    if (/help|support|^vendors?$|^e?procurement-?(desk|team)$/.test(local)) continue;
    if (publicBody.test(domain.replace(/[-_.]/g, (c) => (c === "." ? "." : " ")))) return e;
    // A town on its own .org or .com (owner 2026-11-14): the caller says whether the domain carries the agency's name.
    // There the mailbox must also be purchasing or a general office: the second dry run picked
    // gis@ and sickleave@ addresses off city pages.
    if (fitsAgency(domain) && /purchas|procure|^bids?$|buyer|contracts?|^(finance|info|clerk|admin|administration|office|manager|cityhall|townhall)$/.test(local)) return e;
  }
  return null;
}

export interface OutreachEmailInput {
  kind: OutreachKind;
  business: string;
  bidId: number;
  bidTitle: string;
  buyer: string | null;
  /** YYYY-MM-DD */
  due: string;
  tradeLabel: string;
  postalAddress: string;
  unsubscribeUrl: string;
  /** Row id, carried on links for attribution. */
  contactId: number;
  /**
   * The buyer's official posting. NOT put in the email (owner 2026-11-04: "I
   * am not giving away free bids… remove the official link"): the official
   * notice is what the $5 pass opens, so the email links only the Contrax bid
   * page. Kept on the input so callers stay unchanged.
   */
  sourceUrl?: string | null;
  /** Prime emails: the state where the awarded work is ("Texas"). */
  place?: string | null;
  /** When the email is built; decides whether the holiday yearly price still applies. Defaults to now. */
  nowMs?: number;
}

/** Only a plain http(s) link goes in an email. */
export function safePostingUrl(u: string | null | undefined): string | null {
  const s = (u ?? "").trim();
  return /^https?:\/\/[^\s"<>]+$/i.test(s) && s.length <= 500 ? s : null;
}

/** "Open landscaping bid from City of Huntsville, due Nov 12" (shared by the follow-up's "Re:"). */
export function outreachSubject(i: Pick<OutreachEmailInput, "tradeLabel" | "buyer" | "due">): string {
  const buyer = (i.buyer ?? "").trim();
  const from = buyer && buyer.length <= 45 ? ` from ${buyer}` : "";
  const due = formatDue(i.due).replace(/, \d{4}$/, "");
  return `Open ${i.tradeLabel} bid${from}, due ${due}`;
}

const SITE = "https://www.contrax.company";

export function formatDue(due: string): string {
  const d = new Date(`${due}T12:00:00Z`);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function link(path: string, kind: OutreachKind, contactId: number): string {
  const sep = path.includes("?") ? "&" : "?";
  return `${SITE}${path}${sep}utm_source=email&utm_medium=outreach&utm_campaign=bid_outreach_${kind}&oc=${contactId}`;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** The body of the ending-contract note to a local company in the trade. PURE. */
export function rebidBody(p: { sentence: string; tradeLabel: string; place: string; listUrl: string; endingUrl: string }): string[] {
  return [
    "Hi,",
    "",
    p.sentence,
    "",
    `I'm Nathaniel, and I run Contrax Government Bids. We list city, county, school, state and federal bids in ${p.place}, and local government contracts that are ending soon. You can search open ${p.tradeLabel} bids in ${p.place} free, with no card:`,
    p.listUrl,
    "",
    "Contracts ending soon, by trade and state:",
    p.endingUrl,
  ];
}

/** The SAM renewal page the email links. */
export const SAM_RENEWAL_PATH = "/services/sam-renewal";
/** A registration ending sooner than this leaves no time to prepare and submit; later than the far end is not on anyone's mind yet. */
export const SAM_RENEWAL_MIN_DAYS = 21;
export const SAM_RENEWAL_MAX_DAYS = 60;

export function samRenewalSubject(due: string): string {
  const d = new Date(`${due}T12:00:00Z`);
  return `Your SAM registration expires ${d.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" })}`;
}

/**
 * The SAM renewal offer (owner 2026-12-15: "yes"), to a business whose public SAM record shows its
 * registration ending soon. `recordMonth` is the month of the public file the date came from, said
 * out loud because the business may have renewed since. It says renewing is free and that Contrax
 * is not the government. PURE.
 */
export function samRenewalBody(p: { business: string; expires: string; recordMonth: string; price: string; url: string }): string[] {
  return [
    "Hi,",
    "",
    `The public SAM.gov record from ${p.recordMonth} shows ${p.business}'s registration expiring on ${p.expires}. If it lapses, a federal agency can't award you a contract or pay you on one you hold until it is active again, and SAM's review can take several days.`,
    "",
    `Renewing is free and you can do it yourself at SAM.gov. If you'd rather not spend the afternoon on it, we prepare the whole renewal for ${p.price}: every screen written out with your answers, what changed since last year, and your industry codes checked. You sign in and press submit.`,
    "",
    p.url,
    "",
    "I'm Nathaniel, and I run Contrax, a small Virginia company. We're a private company, not the government and not affiliated with SAM.gov. If you've already renewed, please ignore this.",
  ];
}

/** Subject, plain text and HTML for one outreach email. */
export function outreachEmail(i: OutreachEmailInput): { subject: string; text: string; html: string } {
  const due = formatDue(i.due);
  const bidUrl = link(`/bid/${i.bidId}`, i.kind, i.contactId);
  const footer = [
    "",
    "Nathaniel Minetree",
    "Owner and CEO, Contrax LLC",
    "contrax.company",
    "",
    `Contrax LLC, ${i.postalAddress} · ${TRADEMARK_LINE}`,
    i.kind === "buyer"
      ? `You're receiving this because this address is listed with the solicitation above. Unsubscribe: ${i.unsubscribeUrl}`
      : i.kind === "warm"
      ? `You're receiving this because you have a Contrax account. Unsubscribe: ${i.unsubscribeUrl}`
      : `You're receiving this because ${i.business} lists this address on its website. Unsubscribe: ${i.unsubscribeUrl}`,
  ];

  // Owner 2026-11-04: the official posting is the product; the email links only the Contrax page.
  const postingLines = [`Details: ${bidUrl}`];
  const firstSubject = outreachSubject(i);
  let subject: string;
  let body: string[];
  if (i.kind === "leads") {
    // Owner 2026-10-30 ("find me the revenue" → "2,3"): businesses that sell TO
    // contractors (bonds, insurance, equipment, staffing) get a free state list
    // of new federal contract winners; the paid product is /leads.
    const place = (i.place ?? "").trim() || "your state";
    const why = LEADS_BUYERS.find((b) => b.label === i.tradeLabel)?.why ?? "";
    subject = `New federal contract winners in ${place}`.slice(0, 140);
    body = [
      "Hi,",
      "",
      `${i.bidTitle}.`,
      "",
      `${why} Contrax tracks these winners every weekday: company, city, amount, agency and where the work is, each linked to the public federal record.`,
      "",
      `If you'd like the ${place} list, reply "yes" and I'll send it over. No charge, no catch.`,
      "",
      `More about it: ${link("/leads", i.kind, i.contactId)}`,
    ];
  } else if (i.kind === "prime") {
    // Owner 2026-10-30 ("We should do primes all over the US" → "first list
    // free, build it"): a company that just won a service contract in another
    // state usually needs a local subcontractor there. One ask, no price.
    const place = (i.place ?? "").trim() || "the work site";
    const agency = (i.buyer ?? "").trim();
    subject = `Local ${i.tradeLabel} subcontractor for your ${place} contract?`.slice(0, 140);
    body = [
      "Hi,",
      "",
      `Congratulations on your recent ${agency ? `${agency} ` : ""}${i.tradeLabel} contract in ${place}:`,
      primeDescription(i.bidTitle),
      "",
      `If you're lining up a local subcontractor for the work, I can put together a short list of ${i.tradeLabel} companies near the site, with their websites and contact info. The first list is free. Just reply with the city and I'll send it over.`,
      "",
      "I'm Nathaniel, and I run Contrax, a small company that tracks government contracts and the local contractors who do the work.",
      "",
      "Good luck with the contract.",
    ];
  } else if (i.kind === "bidprep") {
    // Owner 2026-12-01: one open bid, offered with Bid Prep, to a company that already holds a
    // public contract in the trade. bidId = the bid, place = its state. The agency is not named.
    const place = (i.place ?? "").trim() || "your state";
    subject = prepOutreachSubject(i.tradeLabel, place, i.due);
    body = prepOutreachBody({ business: i.business, tradeLabel: i.tradeLabel, place, title: i.bidTitle, due: i.due, bidUrl: `${link(`/bid/${i.bidId}`, i.kind, i.contactId)}#bid-prep` });
  } else if (i.kind === "rebid") {
    // Owner 2026-12-08 ("yes and send them now"): a small test. A local company in the trade is told
    // that a city contract in its trade is ending. bidTitle = the subject; buyer = "path|sentence"
    // (the list page for the trade, and the facts about the contract from the city's own record);
    // place = the state's name. The email never says a new bid is certain.
    const cut = (i.buyer ?? "").indexOf("|");
    const path = cut > 0 ? (i.buyer ?? "").slice(0, cut) : "/";
    const place = (i.place ?? "").trim() || "your state";
    subject = i.bidTitle.slice(0, 140);
    body = rebidBody({ sentence: cut > 0 ? (i.buyer ?? "").slice(cut + 1) : (i.buyer ?? ""), tradeLabel: i.tradeLabel, place, listUrl: link(path, i.kind, i.contactId), endingUrl: link("/recompetes", i.kind, i.contactId) });
  } else if (i.kind === "planholder") {
    // Owner 2026-12-13 ("yes"): a company on a county's public plan holders list. buyer = the county,
    // place = the open-bid count rounded down, written when the draft was queued.
    subject = PLAN_HOLDER_SUBJECT;
    body = planHolderBody({ county: (i.buyer ?? "").trim() || "the county", floor: Number(i.place) || PLAN_HOLDER_MIN_LIST, listUrl: link(PLAN_HOLDER_LIST_PATH, i.kind, i.contactId), price: STARTER_FIRST_MONTH_PRICE });
  } else if (i.kind === "samrenew") {
    // Owner 2026-12-15 ("yes"): due = the day the registration ends, place = the record's month.
    subject = samRenewalSubject(i.due);
    body = samRenewalBody({ business: i.business, expires: due, recordMonth: (i.place ?? "").trim() || "this fall", price: "$99", url: link(SAM_RENEWAL_PATH, i.kind, i.contactId) });
  } else if (i.kind === "sponsor") {
    // Owner 2026-11-30: the sitewide sponsor spot, offered to local businesses. place = the region.
    subject = SPONSOR_PITCH_SUBJECT;
    body = sponsorPitchBody(i.business, (i.place ?? "").trim() || "Central Virginia");
  } else if (i.kind === "supplier") {
    // Owner 2026-11-18 ("do that"): businesses that sell to contractors. bidTitle = the subject,
    // buyer = packSupplierPitch(...) with this week's real rows, place = the state's name.
    subject = i.bidTitle.slice(0, 140);
    body = supplierPitchBody(i.business, (i.place ?? "").trim() || "your state", unpackSupplierPitch(i.buyer), link("/suppliers", i.kind, i.contactId));
  } else if (i.kind === "partner") {
    // Owner 2026-11-15 ("Yes go", then three tweaks): firms that already serve government
    // contractors can give their clients the monthly report under their own name. The email leads
    // with what the firm keeps, links a preview under its name built on contracts in its own niche
    // (no attachment, plain text, no tracking pixel), and asks one thing. place = the sample market.
    const market = PARTNER_MARKETS[partnerMarket(i.place)];
    subject = PARTNER_SUBJECT;
    body = [
      "Hi,",
      "",
      `${i.business} helps companies win government contracts, so this is for whoever looks after your clients.`,
      "",
      "Your clients keep asking what they should bid on next. We prepare a monthly pipeline report that answers it: the federal contracts about to end in their state and line of work, who holds each one now, the agencies, what contracts like them were awarded for, and the open bids that fit.",
      "",
      `I made a preview of how it would look under your name, built on real ${market.says} contracts:`,
      link(`/partner-preview/${partnerSlug(i.business)}`, i.kind, i.contactId),
      "",
      `Firms usually offer a deliverable like this to a client for ${PARTNER_RETAIL} a month. Your price from us is ${PARTNER_PRICE} per client per month, or ${PARTNER_VOLUME_PRICE} per client once you have ${PARTNER_VOLUME_AT} or more. You set what your clients pay and keep the difference. It is month to month, and there is nothing for you to build.`,
      "",
      `${PARTNER_CLIENT_PROMISE} Send us a new client's state and line of work and their report is ready within ${PARTNER_SLA}.`,
      "",
      'Reply "sample" with one client\'s state and line of work, and I\'ll send you their report with your name on it, free.',
      "",
      "I'm Nathaniel, and I run Contrax.",
    ];
  } else if (i.kind === "warm") {
    // Owner 2026-11-15 ("you write the emails, not me"): the personal note to an account that
    // looked at the plans and did not buy, written here and queued like every other draft.
    // buyer = the first name the address plainly shows (or null); place = the company (or null).
    subject = WARM_SUBJECT;
    body = warmLeadLines((i.buyer ?? "").trim() || null, (i.place ?? "").trim() || null);
  } else if (i.kind === "teams") {
    // Owner 2026-11-14 ("so we can sell to the big buyers not small businesses"):
    // companies registered for federal work in a trade get the count of
    // contracts ending in their state, and the Professional plan page.
    // bidTitle = the headline with the real count; buyer = the recompetes query; place = the state's name.
    // Owner 2026-11-15 ("go"): lead with the report, not a pitch. The link opens the page for
    // their own state and trade, and the first ten who ask get the full report free.
    const place = (i.place ?? "").trim() || "your state";
    subject = i.bidTitle.slice(0, 140);
    body = [
      "Hi,",
      "",
      `${i.business} is registered for federal ${i.tradeLabel} work, so I put this together for whoever handles your government sales.`,
      "",
      `${i.bidTitle}. This page shows the largest ones, the company that holds each one now, the agency, the end date and what contracts like them were awarded for. That is usually months before a new solicitation is posted:`,
      link(teamsReportPath(i.buyer), i.kind, i.contactId),
      "",
      `That page is the short version. The full report for ${place} adds the 25 largest contracts, the agencies with the most work ending, the companies holding the most of it and which of them must subcontract to small businesses, and the open bids that fit. It normally costs ${REPORT_PRICE}. I'm sending it free to the first ${TEAMS_FREE_REPORTS} companies that ask.`,
      "",
      `Reply "report" and I'll email yours within one business day.`,
      "",
      "I'm Nathaniel, and I run Contrax. We prepare these reports for companies that pursue government contracts.",
    ];
  } else if (i.kind === "holder") {
    // Owner 2026-12-15 ("make it a great sales pitch", then "yearly plan pitch instead"): one offer, the
    // yearly Starter plan, and one link. The earlier version (owner 2026-11-16) led with the $149 report
    // or the $499 plan and three links: 259 sent, 5 visitors, no sales. bidTitle = the headline with the
    // count; buyer = packHolder(...); due = the end date of the company's own contract; place = the
    // state's name. Every fact is from the federal record.
    const h = unpackHolder(i.buyer);
    const place = (i.place ?? "").trim() || "your state";
    const agency = h.agency ?? "a federal agency";
    const trade = i.tradeLabel.toLowerCase();
    const yearly = holderYearlyLine(i.nowMs);
    // The signature block is added to every outreach email below, so none is written here.
    const close = ["If this isn't yours to handle, please forward it to whoever finds your next contract."];
    if (h.mode === "open") {
      // bidTitle = "N construction bids are open in State today", counted the way the linked page counts.
      subject = i.bidTitle.slice(0, 140);
      body = [
        "Hi,",
        "",
        `${i.business} already holds a ${trade} contract with ${agency} in ${place}, so you know how to win public work. The hard part is seeing every job in time.`,
        "",
        `${i.bidTitle}, from federal, state, city, county and school buyers. Most contractors watch one or two of those sources and never see the rest. Every bid you never see is one a competitor prices without you. Here is the full list:`,
        link(holderOpenPath(h.query), i.kind, i.contactId),
        "",
        `I'm Nathaniel, and I run Contrax, a small Virginia company. ${yearly} That is less than it costs to prepare a single bid, for a year of every bid on that list with the buyer, the official notice and the bid documents, plus the contracts agencies have announced but not opened yet.`,
        "",
        "One job you would have missed pays for this many times over.",
        "",
        ...close,
      ];
    } else {
      // "52 ... contracts in New York end in the next 12 months" counts their own, so the others are one fewer.
      const n = Number(/^(\d+)\b/.exec(i.bidTitle)?.[1] ?? 0);
      const others = n > 1 ? n - 1 : 0;
      subject = `Your ${h.agency ?? `federal ${i.tradeLabel}`} contract ends ${due}, and it is on a public list`.slice(0, 140);
      body = [
        "Hi,",
        "",
        `${i.business}'s ${trade} contract with ${agency} ends ${due}. It is on a public federal list of contracts ending soon, with your company's name, the agency and the date. Any competitor who wants that work can find it today and start preparing to bid against you.`,
        "",
        `You can do the same to them. ${i.bidTitle}${others > 0 ? `, yours and ${others} others` : ""}. Each one shows who holds it now, the agency and the end date, usually months before the new solicitation is posted. The company that plans for a rebid months ahead has the advantage over the one that hears about it when it posts.`,
        "",
        `Here is the list for ${place}:`,
        link(teamsReportPath(h.query), i.kind, i.contactId),
        "",
        `I'm Nathaniel, and I run Contrax, a small Virginia company. ${yearly} That is less than it costs to prepare a single bid, for a year of knowing who holds each contract, what agencies plan to bid next, and every open ${trade} bid in ${place} from federal, state and local buyers.`,
        "",
        "Losing one rebid you did not see coming costs far more than this ever will.",
        "",
        ...close,
      ];
    }
  } else if (i.kind === "buyer") {
    // Owner 2026-11-14 ("thinking outside the box" → idea 2): once a bid has
    // gone out to local contractors, tell its buyer. It reports something
    // already done and asks for nothing but, if they wish, where they post bids.
    // `place` carries how many contractors were emailed (counted from sent rows).
    const n = Math.max(0, Math.floor(Number(i.place) || 0));
    const firms = n === 1 ? "1 local contractor" : `${n} local contractors`;
    subject = `We sent your ${i.tradeLabel} bid to ${firms}`.slice(0, 140);
    body = [
      "Hello,",
      "",
      "I'm Nathaniel Minetree, and I run Contrax, a small Virginia company that helps local contractors find government bids.",
      "",
      `We recently emailed your open solicitation to ${firms}:`,
      "",
      i.bidTitle,
      `Due: ${due}`,
      `How we list it: ${bidUrl}`,
      "",
      "There is nothing you need to do. I wanted you to know where new inquiries may be coming from.",
      "",
      "If you would like your future solicitations sent to local contractors the same way, reply with the page where you post them and I'll make sure we pick them up.",
      "",
      "Thank you for the work you do.",
    ];
  } else if (i.kind === "pack") {
    // Owner 2026-11-14 ("Send the Bid Pack offer to 30 construction firms, each
    // with one real open bid"): the first pack is free, to learn who wants one
    // and what it is worth. One ask (reply "yes"), no price.
    const buyer = (i.buyer ?? "").trim();
    const from = buyer && buyer.length <= 45 ? ` from ${buyer}` : "";
    subject = `Want this ${i.tradeLabel} bid${from} broken down for you?`.slice(0, 140);
    body = [
      "Hi,",
      "",
      `${buyer ? buyer : "A local government buyer"} has an open bid that looks like a fit for ${i.business}:`,
      "",
      i.bidTitle,
      `Due: ${due}`,
      ...postingLines,
      "",
      "I'm Nathaniel, and I run Contrax, a small company that finds government bids for local contractors. I'm testing a new service and would like to do one for you at no charge. I read every page of the bid documents and send back a short pack: the scope, the bond, insurance and license requirements, the site visit and question deadlines, the trades you would need, the payment terms, and anything in the documents that conflicts or is missing. Every item comes with the page it came from.",
      "",
      'If you would like one for this bid, or for another bid you are chasing, reply "yes" and I\'ll get started.',
      "",
      "Good luck if you go for it.",
    ];
  } else if (i.kind === "first") {
    // Owner 2026-10-25 review: one ask (reply "yes"), no prices in a cold
    // first email, and the official posting itself.
    subject = firstSubject.slice(0, 140);
    body = [
      "Hi,",
      "",
      `${i.buyer ? i.buyer : "A local government buyer"} has an open bid that looks like a fit for ${i.business}:`,
      "",
      i.bidTitle,
      `Due: ${due}`,
      ...postingLines,
      "",
      // Owner 2026-10-30: "I'm not sending out bids for free" → "yes change it":
      // the ask is the $5 pass, not a free list by reply.
      `I'm Nathaniel, and I run Contrax, a small company that finds government bids for local contractors. If you'd like new ${i.tradeLabel} bids near you every morning, Contrax emails them at 6 AM. It is $12 a month: ${link("/pricing", i.kind, i.contactId)}`,
      "",
      "Good luck if you go for it.",
    ];
  } else {
    subject = `Re: ${firstSubject}`.slice(0, 140);
    body = [
      "Hi,",
      "",
      `Quick follow-up on the ${i.bidTitle} bid. It's due ${due}, so there's still time if you want to go for it.`,
      ...postingLines,
      "",
      `If you'd like new ${i.tradeLabel} bids near you every morning, Contrax Starter is $12 a month: ${link("/pricing", i.kind, i.contactId)}`,
      "",
      "Good luck on the bid.",
    ];
  }
  const text = [...body, ...footer].join("\n");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#1e293b">${text
    .split("\n")
    .map((l) => (l ? escapeHtml(l).replace(/(https:\/\/[^\s]+)/g, '<a href="$1">$1</a>') : "&nbsp;"))
    .map((l, idx, all) => (idx >= all.length - 2 ? `<div style="font-size:12px;color:#64748b">${l}</div>` : `<div>${l}</div>`))
    .join("")}</div>`;
  return { subject, text, html };
}

/** An award description as one readable line: whitespace collapsed, cut at 140. PURE. */
export function primeDescription(d: string): string {
  const one = d.replace(/\s+/g, " ").trim();
  return one.length > 140 ? `${one.slice(0, 137).replace(/\s+\S*$/, "")}...` : one;
}

/**
 * Service work a prime usually hands to a local subcontractor, by NAICS code
 * (owner 2026-10-30). `places` is the Google Places word for the trade.
 */
export const PRIME_TRADES: Readonly<Record<string, { label: string }>> = {
  "561720": { label: "janitorial" },
  "561730": { label: "landscaping" },
  "561612": { label: "security guard" },
  "561710": { label: "pest control" },
  "561790": { label: "building maintenance" },
  "561210": { label: "facilities maintenance" },
  "562111": { label: "waste hauling" },
  "238220": { label: "HVAC" },
};

/**
 * Businesses that sell to contractors, for the Award Leads outreach (owner
 * 2026-10-30). `places` is the Google Places search; `why` opens the email.
 */
export const LEADS_BUYERS: readonly { label: string; places: string; why: string }[] = [
  { label: "surety bond", places: "surety bond agency", why: "Contract winners often need performance and payment bonds." },
  { label: "contractor insurance", places: "contractor insurance agency", why: "Contract winners often need more liability and workers comp coverage." },
  { label: "equipment financing", places: "equipment financing company", why: "Contract winners often need trucks and equipment fast." },
  { label: "staffing", places: "construction staffing agency", why: "Contract winners often need extra crews to start the work." },
];

/** "41 companies based in Texas won $28.4 million in federal contracts in the last 30 days". PURE. */
export function leadsHeadline(count: number, total: number, stateName: string): string {
  const money = total >= 1e9 ? `$${(total / 1e9).toFixed(1).replace(/\.0$/, "")} billion` : `$${(total / 1e6).toFixed(1).replace(/\.0$/, "")} million`;
  return `${count} ${count === 1 ? "company" : "companies"} based in ${stateName} won ${money} in federal contracts in the last 30 days`;
}

/** Smallest award worth a prime email (the award-lead floor). */
export const PRIME_MIN_AMOUNT = 25_000;

/**
 * An award whose winner likely needs a local subcontractor: subcontractable
 * service work, big enough to matter, performed in a different state from
 * where the winner is based. PURE.
 */
export function primeAwardFits(a: { naics_code: string | null; recipient_state: string | null; pop_state: string | null; amount: number }): boolean {
  if (!a.naics_code || !PRIME_TRADES[a.naics_code]) return false;
  if (!a.recipient_state || !a.pop_state || a.recipient_state === a.pop_state) return false;
  return a.amount >= PRIME_MIN_AMOUNT;
}

/** Words of a company name that identify it ("Acme Facility Services LLC" → acme, facility). PURE. */
export function companyWords(name: string): string[] {
  const stop = new Set(["llc", "inc", "corp", "corporation", "co", "company", "ltd", "lp", "llp", "the", "and", "of", "group", "services", "service", "solutions", "enterprises", "incorporated"]);
  return name
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stop.has(w));
}

/** True when a Places result is plausibly the awarded company (shares its first identifying word). PURE. */
export function sameCompany(awardee: string, placeName: string): boolean {
  const a = companyWords(awardee);
  const p = new Set(companyWords(placeName));
  return a.length > 0 && p.has(a[0]!);
}

/** True when a first email sent at `sentAt` is due a follow-up at `now`. */
export function followupDue(sentAt: Date, now: Date): boolean {
  return now.getTime() - sentAt.getTime() >= FOLLOWUP_AFTER_DAYS * 86_400_000;
}

/** Whole days from `now` until a YYYY-MM-DD due date (UTC). */
export function daysUntil(due: string, now: Date): number {
  return Math.floor((Date.parse(`${due}T00:00:00Z`) - Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())) / 86_400_000);
}

/** A mailing address is required before anything can be sent (CAN-SPAM). */
export function validPostalAddress(a: string | null | undefined): boolean {
  const s = (a ?? "").trim();
  return s.length >= 10 && /\d/.test(s) && /[A-Za-z]/.test(s);
}

/**
 * Addresses Contrax emailed by hand from Gmail on 2026-10-22/23 (19) and the one
 * the owner ruled out (owner 2026-11-02, "not a fit") are suppressed in the
 * database (outreach_suppressions, reasons 'contacted_by_hand' and 'not_a_fit'),
 * so the engine never emails them. The addresses were taken out of this public
 * code on 2026-11-10 (owner: "remove the emails"); all 20 were confirmed stored.
 */

