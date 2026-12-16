/**
 * What a bid shows to someone who has not paid (owner 2026-11-18: "we need to make it for all
 * visitors, no more freebies"). In the last 7 days 148 people opened a bid page and about 9 tapped
 * the price: the free page named the agency, and with the agency and the title anyone can find the
 * official notice without us. So for everyone without paid access the buyer is described, not
 * named ("A South Carolina school district"), and the agency's own numbers are taken out of the
 * title. Paying members see the real name, number and title.
 *
 * This runs on the server: the page data a browser receives is readable. PURE.
 */
import { agencyDisplay, stripAgencyNumbers, isGroupBuyerLabel } from "./bid-job-summary";
import { STATE_NAMES } from "./contract-map";
import { tidyNoticeTitle } from "./bid-title";
import { BOARD_ONLY_SOURCES } from "./board-only-sources";
import { isFederalLabel } from "./source-class";

export type AgencyKind = "college" | "school" | "county" | "city" | "federal" | "state" | "public";

const KIND_LABEL: Record<AgencyKind, string> = {
  college: "college or university",
  school: "school district",
  county: "county government",
  city: "city or town",
  federal: "federal agency",
  state: "state agency",
  public: "public agency",
};

export function agencyKind(agency: string | null | undefined, source?: string | null): AgencyKind {
  const a = String(agency ?? "");
  // A notice from a federal feed has a federal buyer whatever its office is called: the SAM
  // keyword pass ("cities") files Defense Logistics Agency jobs that read like a state office.
  // Subcontract postings come from the prime contractor, so they keep the name-based read.
  if (source && source !== "sba_subnet" && isFederalLabel(source)) return "federal";
  if (/\b(university|college|institute of technology)\b/i.test(a)) return "college";
  if (/\b(schools?|board of education|isd|unified|academy)\b/i.test(a)) return "school";
  if (/\b(county|parish|borough)\b/i.test(a)) return "county";
  if (/\b(city|town|township|village|municipal(?:ity)?)\b/i.test(a)) return "city";
  if (/^sam/i.test(String(source ?? "")) || agencyDisplay(a) === "Federal agency" || /\b(dept of (the )?(army|navy|air force|veterans|interior|defense)|department of (the )?(army|navy|air force|veterans affairs|the interior|defense)|usace|navfac|navfacsyscom|gsa|federal)\b/i.test(a)) return "federal";
  if (/\b(department|dept|state|commonwealth|authority|commission|division)\b/i.test(a)) return "state";
  return "public";
}

/** "A South Carolina school district", "An Ohio county government", "A federal agency". Null when there is no buyer. */
export function publicAgency(agency: string | null | undefined, stateName: string | null | undefined, source?: string | null): string | null {
  const a = String(agency ?? "").trim();
  if (!a) return null;
  // Subcontract listings: the buyer is a company holding the contract, not an agency.
  if (BOARD_ONLY_SOURCES.includes(String(source ?? ""))) return source === "sba_subnet" ? "A prime contractor" : "Prime contractors bidding this project";
  const shown = agencyDisplay(a);
  // Already a description, not a name (BidNet purchasing groups, federal office codes).
  if (shown && (isGroupBuyerLabel(shown) || shown === "Federal agency")) return shown === "Federal agency" ? "A federal agency" : shown;
  const kind = agencyKind(a, source);
  if (kind === "federal") return "A federal agency";
  const st = String(stateName ?? "").trim();
  if (!st) return `A ${KIND_LABEL[kind]}`;
  return `${/^[AEIO]/.test(st) ? "An" : "A"} ${st} ${KIND_LABEL[kind]}`;
}

const escapeRe = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const KEYWORD = /^(ifb|rfb|rfp|rfq|rfi|itb|itn|bid|solicitation|no\.?|number|#)$/i;

function isCode(token: string, afterKeyword: boolean): boolean {
  const t = token.replace(/[,:;]+$/, "");
  if (!t) return true;
  if (/^[-–—:|]+$/.test(t)) return true;
  if (KEYWORD.test(t)) return true;
  if (!/\d/.test(t) || !/^[#A-Za-z0-9][A-Za-z0-9#./_-]*$/.test(t)) return false;
  // A fiscal year or a plain year is part of the job's name ("FY2027 Local Roads Resurfacing").
  if (/^fy\d{2,4}$/i.test(t) || /^(19|20)\d{2}$/.test(t)) return false;
  return afterKeyword || t.length >= 5 || /^#/.test(t) || /^\d+-\d+$/.test(t);
}

/** The buyer's name taken out of a piece of text. */
export function scrubAgencyName(text: string, agency: string | null | undefined): string {
  const a = String(agency ?? "").trim();
  if (a.length < 5) return text;
  const states = Object.values(STATE_NAMES).map(escapeRe).join("|");
  const out = text.replace(new RegExp(`(?:the\\s+)?${escapeRe(a)}(?:,\\s*(?:${states}))?`, "gi"), "the agency");
  return out.replace(/^the agency\b/, "The agency").replace(/\s{2,}/g, " ").trim();
}

/**
 * The buyer's name taken out of a title. In a title the name is dropped, not replaced ("City of
 * Corona Parks Janitorial Services" reads "Parks Janitorial Services"); only a title that is a
 * sentence about the buyer keeps a subject ("The agency is seeking…").
 */
function dropAgencyFromTitle(title: string, agency: string | null | undefined): string {
  const marked = scrubAgencyName(title, agency);
  if (marked === title) return title;
  const rest = marked.replace(/\bthe agency\b,?\s*/gi, "").replace(/\s{2,}/g, " ").trim();
  return /^(is|are|seeks|seeking|requests|invites|will|has|needs)\b/i.test(rest) ? `The agency ${rest}` : rest;
}

const PLACE_WORDS = "[A-Z][A-Za-z.'’-]*(?:\\s+[A-Z][A-Za-z.'’-]*){0,3}";
const GOV_WORD = "(?:City|Town|Village|Borough|Township|County)";
const NOT_A_PLACE = /^(?:the|board|of|school|schools|public|government|commissioners|commission|district|county|city|town)$/i;

/**
 * The town or county a local buyer is named for, read from the agency however it is written
 * ("City of Joliet", "Duluth, City Of", "Hanover County", "County of Surry") and from the job's
 * location ("Joliet, IL"). Lower-case, without "City of" or "County". PURE.
 */
export function buyerPlaceNames(agency: string | null | undefined, location?: string | null): string[] {
  const a = String(agency ?? "").trim();
  const stateNames = Object.values(STATE_NAMES).map((st) => st.toLowerCase());
  const names = new Set<string>();
  const add = (v: string | undefined) => {
    const n = String(v ?? "").replace(/\s+/g, " ").trim().toLowerCase();
    if (n.length >= 3 && !NOT_A_PLACE.test(n) && !stateNames.includes(n)) names.add(n);
  };
  add(a.match(new RegExp(`\\b${GOV_WORD}\\s+[Oo]f\\s+(${PLACE_WORDS})`))?.[1]);
  add(a.match(new RegExp(`^(${PLACE_WORDS}),\\s*${GOV_WORD}\\s+[Oo]f\\b`))?.[1]);
  const county = a.match(/((?:[A-Z][A-Za-z.'’-]*\s+){1,3})(?:County|Township|Parish)\b/);
  if (county) {
    const words = county[1]!.trim().split(/\s+/);
    while (words.length && NOT_A_PLACE.test(words[0]!)) words.shift();
    if (words.length) add(words.join(" "));
  }
  const first = String(location ?? "").split(",")[0]!.trim();
  if (first && !/\d/.test(first) && first.split(/\s+/).length <= 4) {
    add(first.replace(new RegExp(`^${GOV_WORD}\\s+of\\s+`, "i"), "").replace(/\s+(?:County|Township|Parish)$/i, ""));
  }
  return [...names];
}

/**
 * A local government's own name taken out of a title (owner 2026-11-28, "yes"): "City of Joliet
 * Armed & Unarmed Security Services" named the buyer on a page that describes it as "An Illinois
 * city or town". Only the government forms are removed ("City of Joliet", "Hanover County's"); a
 * bare place name stays, because the page shows the town anyway and it is often part of the job's
 * name. PURE.
 */
export function dropLocalGovernmentFromTitle(title: string, agency: string | null | undefined, location?: string | null): string {
  let t = title;
  const states = Object.values(STATE_NAMES).map(escapeRe).join("|");
  const tail = `(?:['’]s)?(?:,\\s*(?:${states}|[A-Z]{2})\\b)?`;
  for (const name of buyerPlaceNames(agency, location)) {
    const n = escapeRe(name).replace(/ /g, "\\s+");
    t = t
      .replace(new RegExp(`(?:\\bthe\\s+)?\\b${GOV_WORD}\\s+of\\s+${n}\\b${tail}`, "gi"), " ")
      .replace(new RegExp(`(?:\\bthe\\s+)?\\b${n}\\s+(?:County|Township|Parish)\\b(?:\\s+(?:Government|Board\\s+of\\s+(?:Commissioners|Supervisors)|Public\\s+Schools|School\\s+District))?${tail}`, "gi"), " ");
  }
  return t.replace(/\s{2,}/g, " ").replace(/\s+([,:;])/g, "$1").trim();
}

/** A title without the agency's own numbers or name: "IFB-26-27-020 Street Resurfacing" → "Street Resurfacing". */
export function publicTitle(title: string | null | undefined, agency?: string | null, ids?: string | null, location?: string | null): string {
  const original = tidyNoticeTitle(title);
  let t = stripAgencyNumbers(original, ids);
  // Codes at the end: ", Project No. 2027-01", "(IFB 2027-005)", ", RFQ 704022".
  for (let i = 0; i < 3; i++) {
    t = t.replace(/[\s,(–-]*\(?\b(?:project|ifb|rfb|rfp|rfq|itb|bid|solicitation)\b\s*(?:no\.?|number|#)?\s*[:#]?\s*[A-Za-z0-9][\w./-]*\d[\w./-]*\)?\s*$/i, "").trim();
  }
  // Codes at the start: "RFB 27-54218", "Bid 4001-091626", "#2026-30", "BL162-26,", "ITB No. 26-3026-11JL -".
  const tokens = t.split(" ");
  let i = 0;
  let afterKeyword = false;
  while (i < tokens.length - 1 && isCode(tokens[i]!, afterKeyword)) {
    afterKeyword = KEYWORD.test(tokens[i]!.replace(/[,:;]+$/, ""));
    i++;
  }
  const tidy = (v: string) => v.replace(/^(?:['’]s\b)?[\s,:;–-]+/, "").replace(/[\s,:;(–-]+$/, "").replace(/\s+(?:for|at|in|of|by|with)(?:\s+the)?$/i, "").trim();
  const joined = tokens.slice(i).join(" ");
  const beforePlace = tidy(dropAgencyFromTitle(joined, agency));
  // The government form first ("Town of Herndon's"), so its possessive goes with it.
  const stripped = tidy(dropAgencyFromTitle(dropLocalGovernmentFromTitle(joined, agency, location), agency));
  // A title that is a sentence about the buyer keeps a subject ("The agency is seeking…").
  const afterPlace = /^(is|are|seeks|seeking|requests|invites|will|has|needs)\b/i.test(stripped) ? `The agency ${stripped}` : stripped;
  // Keep the masked title when a real job name is left ("HVAC"); otherwise leave the title as it was.
  const placeMasked = afterPlace !== beforePlace && /[A-Za-z]{3,}/.test(afterPlace);
  t = placeMasked ? afterPlace : beforePlace;
  // A named school identifies the buyer as surely as the district's name does.
  t = t.replace(/\b(?:[A-Z][\w.'’-]*\s+){1,3}(Elementary|Middle|High|Primary|Intermediate|Junior High) School\b/g, "$1 School");
  if (t.length < 8 && placeMasked) return t.charAt(0).toUpperCase() + t.slice(1);
  if (t.length < 8) return original.length >= 8 && !/\d{3,}/.test(original) ? original : "Public bid";
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const PLACE_LEAD = /^(?:the|board|of|school|schools|public|government|commissioners|commission|district|county|city|town)$/i;

/**
 * Where a job is, for someone who has not paid (owner 2026-11-23, "do 2": two in three Facebook
 * visitors left from the list they landed on, and a list that says only "South Carolina" cannot tell
 * a contractor whether a job is 10 minutes away or 4 hours). When the stored location is no more than
 * the state, the city or county is read from the buyer's name: "City of Rock Hill" gives "Rock Hill",
 * "Lancaster County School District" gives "Lancaster County". For a city or county government that
 * does point at the buyer; the owner chose that. State, federal and college buyers give nothing.
 * A location that already says more than the state is returned as it is. PURE.
 */
export function publicPlace(agency: string | null | undefined, location: string | null | undefined, stateName: string | null | undefined, source?: string | null): string | null {
  const loc = String(location ?? "").trim();
  const st = String(stateName ?? "").trim();
  const onlyState = !loc || (!!st && loc.toLowerCase() === st.toLowerCase()) || /^[A-Z]{2}$/.test(loc);
  if (!onlyState) return loc || null;
  const a = String(agency ?? "").trim();
  const kind = agencyKind(a, source);
  let place: string | null = null;
  if (kind === "county" || kind === "city" || kind === "school") {
    const cityOf = a.match(/\b(?:City|Town|Village|Borough|Township)\s+of\s+([A-Z][A-Za-z.'-]*(?:\s+[A-Z][A-Za-z.'-]*){0,3})/);
    const countyOf = a.match(/\bCounty\s+of\s+([A-Z][A-Za-z.'-]*(?:\s+[A-Z][A-Za-z.'-]*){0,2})/);
    const county = a.match(/((?:[A-Z][A-Za-z.'-]*\s+){1,4})County\b/);
    if (cityOf) place = cityOf[1].trim();
    else if (countyOf) place = `${countyOf[1].trim()} County`;
    else if (county) {
      const words = county[1].trim().split(/\s+/);
      while (words.length && PLACE_LEAD.test(words[0])) words.shift();
      if (words.length && words.length <= 3) place = `${words.join(" ")} County`;
    }
  }
  if (!place) return loc || null;
  return st ? `${place}, ${st}` : place;
}


/**
 * A results card for someone without paid access (owner 2026-12-16). The card's heading already
 * describes the buyer without naming it; these are the card's other lines. Lines that exist only to
 * name the buyer ("Issued by ...", "Agency: ...") are dropped, any other line that carries the name
 * has it replaced with "the agency", a reason that only repeats a line above it is dropped, and the
 * requirements, which are lifted from the notice's own text, are left out (the public bid page sends
 * no description either). PURE.
 */
export function withoutBuyer<T extends { agency: string | null | undefined; qualifications: string[]; reasons: string[]; requirements: string[]; next_action: string }>(card: T): Pick<T, "qualifications" | "reasons" | "requirements" | "next_action"> {
  const name = String(card.agency ?? "").trim();
  const names = (s: string) => name.length >= 3 && s.toLowerCase().includes(name.toLowerCase());
  const swap = (s: string) => (names(s) ? s.replace(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "the agency") : s);
  const onlyNames = (s: string) => /^(Issued by|Agency:)\s/i.test(s);
  const qualifications = card.qualifications.filter((q) => !onlyNames(q)).map(swap);
  const reasons = card.reasons.filter((r) => !onlyNames(r) && !qualifications.includes(r)).map(swap);
  return { qualifications, reasons, requirements: [], next_action: swap(card.next_action) } as Pick<T, "qualifications" | "reasons" | "requirements" | "next_action">;
}
