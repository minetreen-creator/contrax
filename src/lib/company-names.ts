/**
 * One company, however the permit clerk typed it (owner 2026-12-23, for the builder pages idea).
 * "ABC Development LLC", "ABC Development, L.L.C." and "ABC DEVELOPMENT" are the same business, and a
 * page or a count must treat them as one. companyKey is that grouping. looksLikeCompany is the gate
 * that keeps a person's name out: a record's owner or contractor field is sometimes an individual, and
 * nothing public is ever built about an individual.
 */
const SUFFIX = /\s+(L\s?L\s?C|L\s?L\s?P|P\s?L\s?L\s?C|L\s?P|L\s?C|P\s?C|P\s?A|INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|LTD|LIMITED|PLC)$/;
const BUSINESS = /\b(LLC|LLP|PLLC|INC|INCORPORATED|CORP|CORPORATION|COMPANY|LTD|LIMITED|CONSTRUCTION|CONSTRUCTORS|BUILDERS?|BUILDING|CONTRACTING|CONTRACTORS?|DEVELOPMENT|DEVELOPERS?|PROPERTIES|PROPERTY|HOMES|GROUP|PARTNERS|PARTNERSHIP|HOLDINGS|REALTY|REAL ESTATE|ENTERPRISES|SERVICES|ELECTRIC(AL)?|PLUMBING|MECHANICAL|ROOFING|RESTORATION|REMODELING|RENOVATIONS?|ARCHITECTS?|ARCHITECTURE|ENGINEERS?|ENGINEERING|DESIGN|ASSOCIATES|INVESTMENTS?|CAPITAL|VENTURES|MANAGEMENT|INDUSTRIES|SYSTEMS|SOLUTIONS|SUPPLY|HVAC|HEATING|COOLING|CONCRETE|PAVING|EXCAVATING|SIGNS?|SOLAR|FIRE PROTECTION|UNIVERSITY|COLLEGE|HOSPITAL|HEALTH|CHURCH|BANK|STORES?|RESTAURANTS?|HOTELS?|APARTMENTS|COMMUNITIES|ASSOCIATION|FOUNDATION)\b/;
const JUNK = /^(OWNER|OWNER BUILDER|HOME ?OWNER|SELF|SAME|SAME AS OWNER|N ?A|NONE|TBD|TO BE DETERMINED|UNKNOWN|NOT LISTED|NOT PROVIDED|PENDING|SEE PLANS|VARIOUS|TENANT|APPLICANT|X+|-+)$/;

/** The grouping key: upper case, "&" as AND, punctuation gone, "THE" and a trailing "doing business as" name dropped, legal endings stripped. Empty when nothing is left. */
/** A clerk's tag ("***MAIN***"), wrapping quotes, and a name typed twice in one field ("ABC PAR, ABC PARTNERS") taken out. */
const LEGAL_MID = /^(.*?\b(?:INC|INCORPORATED|LLC|L\.L\.C|CORP|CORPORATION|LTD)\b\.?)\s+(.+)$/i;
export function companyClean(name: unknown): string {
  let s = String(name ?? "").replace(/\\/g, " ").replace(/\*+[^*]*\*+/g, " ").replace(/[*"`]/g, " ").replace(/\s+/g, " ").replace(/\s+,/g, ",").trim();
  s = s.replace(/^CONTR(ACTOR)?\s*-\s*/i, "");
  // A trade or "(THE)" the clerk added at the end.
  for (let i = 0; i < 2; i += 1) s = s.replace(/\s*\([^)]*\)\s*$/, "").trim();
  // The legal name only: a "doing business as" name and ", a general partnership" are dropped.
  s = s.replace(/\s+D\s?\/?\s?B\s?\/?\s?A\b:?.*$/i, "").replace(/,?\s+A GENERAL PA?RTNERSHIP$/i, "").trim();
  // Some records put the license holder's own name after the company ("ACME ELECTRIC INC JANE DOE"). A person's name never stays.
  const mid = LEGAL_MID.exec(s);
  if (mid && !/^(OF|AND|&|\/)\b/i.test(mid[2]) && !BUSINESS.test(mid[2].toUpperCase()) && !SUFFIX.test(` ${mid[2].toUpperCase().replace(/[.,]/g, "")}`)) s = mid[1];
  const parts = s.split(/\s*,\s*/);
  if (parts.length === 2 && parts[0].length >= 6 && parts[1].length >= 6) {
    const [x, y] = parts.map((v) => v.toUpperCase());
    if (y.startsWith(x)) s = parts[1];
    else if (x.startsWith(y)) s = parts[0];
  }
  return s.replace(/^[\s,.-]+|[\s,-]+$/g, "");
}

const WHOLE = ["CORP", "CORPORATION", "CONSTRUCTION", "CONSTRUCTORS", "COMPANY", "INCORPORATED", "LIMITED", "PARTNERS", "DEVELOPMENT", "SERVICES", "BUILDERS", "CONTRACTING", "CONTRACTORS", "MANAGEMENT", "ENTERPRISES", "PROPERTIES", "ASSOCIATES", "MECHANICAL", "ELECTRIC", "ELECTRICAL", "GROUP", "HOLDINGS"];
/** True when the city's field cut the name short ("TRI-STAR CONSTRUCTION COR"): the last word is the start of a business word and not a word itself. */
export function looksCutOff(name: unknown): boolean {
  const last = companyClean(name).toUpperCase().replace(/[^A-Z ]/g, " ").trim().split(/\s+/).pop() ?? "";
  // "…CONSTRUCTION IN", "…DESIGN LL", "…DEVELOPMENT AND": the field ran out mid-word or mid-name.
  if (["IN", "LL", "AND", "OF", "A"].includes(last)) return true;
  if (last.length < 3 || WHOLE.includes(last) || ["INC", "LLC", "LTD", "LLP", "THE", "CON", "PRO"].includes(last)) return false;
  return WHOLE.some((w) => w.length > last.length && w.startsWith(last));
}

export function companyKey(name: unknown): string {
  let s = companyClean(name).toUpperCase().replace(/&/g, " AND ").replace(/[.,'"`()]/g, " ").replace(/[^A-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  s = s.replace(/\s+(D B A|DBA|T A)\s+.*$/, "").replace(/^THE\s+/, "");
  for (let i = 0; i < 3 && SUFFIX.test(s); i += 1) s = s.replace(SUFFIX, "").trim();
  return JUNK.test(s) ? "" : s;
}

/** True only when the name is plainly a business: it carries a legal ending or a business word. A bare personal name is false. */
export function looksLikeCompany(name: unknown): boolean {
  const raw = companyClean(name).toUpperCase().replace(/&/g, " AND ").replace(/[.,'"`()]/g, " ").replace(/\s+/g, " ").trim();
  if (!companyKey(raw) || raw.length > 60 || /\bTBD\b|DO NOT|!!|\?\?/.test(raw)) return false;
  // "SMITH, JOHN" and "JOHN A SMITH" with no business word are people.
  return BUSINESS.test(raw) || SUFFIX.test(raw);
}

/** A web address part for a company page: its key in lower case with dashes. */
export const companySlug = (name: unknown): string => companyKey(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);

export type NameRow = { name: string; locality: string; jobs: number; recent: number; latest: string | null };
export type CompanyGroup = { key: string; shown: string; jobs: number; recent: number; places: number; spellings: number; latest: string | null };
/** Fold spellings into companies. `shown` is the spelling used on the most projects. People and blanks are counted and left out. */
export function groupCompanies(rows: readonly NameRow[]): { companies: CompanyGroup[]; setAside: number } {
  const by = new Map<string, { jobs: number; recent: number; places: Set<string>; spell: Map<string, number>; latest: string | null }>();
  let setAside = 0;
  for (const r of rows) {
    if (!looksLikeCompany(r.name)) {
      setAside += r.jobs;
      continue;
    }
    const key = companyKey(r.name);
    const g = by.get(key) ?? { jobs: 0, recent: 0, places: new Set<string>(), spell: new Map<string, number>(), latest: null };
    g.jobs += r.jobs;
    g.recent += r.recent;
    g.places.add(r.locality);
    g.spell.set(r.name.trim(), (g.spell.get(r.name.trim()) ?? 0) + r.jobs);
    if (r.latest && (!g.latest || r.latest > g.latest)) g.latest = r.latest;
    by.set(key, g);
  }
  const companies = [...by.entries()].map(([key, g]) => ({ key, shown: [...g.spell.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? key, jobs: g.jobs, recent: g.recent, places: g.places.size, spellings: g.spell.size, latest: g.latest }))
    .sort((a, b) => b.jobs - a.jobs || a.key.localeCompare(b.key));
  return { companies, setAside };
}

const GIVEN = new Set("JAMES JOHN ROBERT MICHAEL WILLIAM DAVID RICHARD JOSEPH THOMAS CHARLES CHRISTOPHER DANIEL MATTHEW ANTHONY MARK DONALD STEVEN STEPHEN PAUL ANDREW JOSHUA KENNETH KEVIN BRIAN GEORGE EDWARD RONALD TIMOTHY JASON JEFFREY RYAN JACOB GARY NICHOLAS ERIC JONATHAN LARRY JUSTIN SCOTT BRANDON BENJAMIN SAMUEL GREGORY FRANK ALEXANDER RAYMOND PATRICK JACK DENNIS JERRY TYLER AARON JOSE ADAM HENRY NATHAN DOUGLAS DOUG PETER ZACHARY KYLE WALTER HAROLD CARL ARTHUR ALBERT GERALD ROGER KEITH LAWRENCE TERRY SEAN ALAN JUAN CARLOS LUIS JESUS MIGUEL MARIA MARY PATRICIA JENNIFER LINDA ELIZABETH BARBARA SUSAN JESSICA SARAH KAREN NANCY LISA MARGARET SANDRA ASHLEY KIMBERLY EMILY DONNA MICHELLE CAROL AMANDA MELISSA DEBORAH STEPHANIE REBECCA LAURA SHARON CYNTHIA KATHLEEN AMY ANGELA ANNA GLADYS MIKE BOB BILL JIM JOE TOM TONY STEVE DAVE DAN CHRIS MATT NICK RICK RON TIM JEFF GREG PHIL".split(" "));
/** True when the name opens with a common first name and carries no legal ending: a sole owner's trade name, which is a person. */
export function looksLikePersonTrade(name: unknown): boolean {
  const raw = companyClean(name).toUpperCase().replace(/[.,]/g, " ").replace(/\s+/g, " ").trim();
  const first = raw.split(" ")[0] ?? "";
  return GIVEN.has(first) && !/\b(INC|INCORPORATED|LLC|L L C|LLP|CORP|CORPORATION|LTD|LP|COMPANY|CO)$/.test(raw);
}
/** Firms that file permits but do not build: architects, design-only firms, permit runners, landlords. They are not contractor pages. */
export function notAContractor(name: unknown): boolean {
  const raw = companyClean(name).toUpperCase();
  if (/\b(ARCHITECTS?|ARCHITECTURE|PERMITS?|INSPECTIONS?|EXPEDIT\w*|REALTY|INVESTORS|PROPERTIES|CARE SERVICES)\b/.test(raw)) return true;
  return /\bDESIGN\b/.test(raw) && !/\b(BUILD\w*|CONSTR\w*|CONTRACT\w*)\b/.test(raw);
}
