/**
 * Today's posts (owner 2026-12-02: "five daily spotlights, generated in Mission Control"). Five
 * ready-to-paste Facebook posts each weekday, each about one real state or local bid, so no post is
 * a research project. Pure rules and wording here; the queries are in
 * src/routes/api/admin/daily-posts.ts. Nothing is ever posted by the site: the owner copies and posts.
 */
import { BID_PREP_PRICE } from "~/lib/bid-prep";
import { displayTitle } from "~/lib/bid-title";
import { STATE_NAMES } from "~/lib/contract-map";

export const DAILY_POST_COUNT = 5;
/** A posted bid closes at least this many days out (owner rule), and not so far that it feels idle. */
export const DAILY_POST_MIN_DAYS = 10;
export const DAILY_POST_MAX_DAYS = 35;
/** A bid is not offered again within this many days of being picked. */
export const DAILY_POST_REST_DAYS = 14;
export const DAILY_POST_MAX_PER_STATE = 2;

/** Strongest Facebook states first (owner: "sc for sure"), then the other large ones. */
export const DAILY_POST_STATES = ["SC", "VA", "NC", "GA", "FL", "TX", "TN", "OH", "PA", "CA"] as const;

export interface PostTrade {
  key: string;
  /** Who the post is for, as the opening word. */
  audience: string;
  /** Postgres and JS case-insensitive pattern on the title. */
  pattern: string;
}
export const DAILY_POST_TRADES: readonly PostTrade[] = [
  { key: "janitorial", audience: "CLEANING companies", pattern: "janitorial|custodial" },
  { key: "landscaping", audience: "LANDSCAPERS", pattern: "mowing|landscap|grounds maintenance|lawn" },
  { key: "roofing", audience: "ROOFERS", pattern: "roof (replacement|repair)|roofing|reroof" },
  { key: "paving", audience: "PAVING contractors", pattern: "paving|resurfacing" },
  { key: "hvac", audience: "HVAC companies", pattern: "hvac" },
  { key: "security", audience: "SECURITY companies", pattern: "security guard|unarmed security|security services" },
  { key: "painting", audience: "PAINTERS", pattern: "painting" },
  { key: "fencing", audience: "FENCE contractors", pattern: "fenc(e|ing)" },
  { key: "demolition", audience: "DEMOLITION contractors", pattern: "demolition" },
  { key: "pressure-washing", audience: "PRESSURE WASHING companies", pattern: "pressure wash" },
];

/** Titles that are not one clear job to bid on: notices about a bid, or goods and studies. */
export const DAILY_POST_NOT = "addendum|award|cancel|intent|supplies|equipment|parts|materials|products|consult|design|software|study|rfq:|job walk|pre-bid";

export interface PostCandidate {
  id: number;
  title: string;
  state: string;
  location: string | null;
  due_date: string | Date;
}
export interface DailyPost {
  bidId: number;
  trade: string;
  state: string;
  title: string;
  closes: string;
  text: string;
}

/** The trade a title belongs to, first match wins; null when none. PURE. */
export function postTradeOf(title: string): PostTrade | null {
  if (new RegExp(DAILY_POST_NOT, "i").test(title)) return null;
  return DAILY_POST_TRADES.find((t) => new RegExp(t.pattern, "i").test(title)) ?? null;
}

/** A title fit to quote: cleaned, with a leading notice label or bid number removed. PURE. */
export function postTitle(raw: string): string {
  let t = displayTitle(raw).replace(/^(itb|ifb|rfp|rfq|rfb|invitation (to|for) bids?|request for proposals?)\b[\s:#-]*/i, "");
  // A bid number has at least three digits ("161249", "27-0011"); "2-Rail" is part of the name.
  const first = /^#?([\w-]+)[\s:-]+/.exec(t);
  if (first && (first[1].match(/\d/g) ?? []).length >= 3 && !/^(19|20)\d\d$/.test(first[1])) t = t.slice(first[0].length);
  return t.replace(/\s+/g, " ").trim();
}

/** "Richmond, VA" when the bid names a town and its state, else the state's name. PURE. */
export function postPlace(location: string | null, state: string): string {
  const m = /^([A-Za-z .'-]{3,30}),\s*([A-Z]{2})$/.exec((location ?? "").trim());
  if (m && m[2] === state) return `${m[1].trim()}, ${state}`;
  return STATE_NAMES[state] ?? state;
}

/** "Dec 15" in Eastern time. PURE. */
export function postCloses(due: string | Date): string {
  return new Date(due).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });
}

/** The post itself. The link is bare, as Facebook posts from this page always are. PURE. */
export function postText(c: PostCandidate, trade: PostTrade): string {
  return (
    `${trade.audience} in ${postPlace(c.location, c.state)}: "${postTitle(c.title)}" is open for bids until ${postCloses(c.due_date)}. ` +
    `No time for the paperwork? We prepare the bid for you for ${BID_PREP_PRICE}. ` +
    "This is a government contract for a business to bid on, not a job listing. " +
    `www.contrax.company/bid/${c.id}`
  );
}

/**
 * Pick today's posts from candidates already limited to open state and local bids in the date
 * window. One per trade, at most two per state, states in priority order, soonest closing first
 * within a state, and nothing that was picked in the last two weeks. PURE.
 */
export function pickDailyPosts(candidates: readonly PostCandidate[], rested: ReadonlySet<number>, count: number = DAILY_POST_COUNT): DailyPost[] {
  const order = (s: string) => {
    const i = (DAILY_POST_STATES as readonly string[]).indexOf(s);
    return i < 0 ? 99 : i;
  };
  const pool = candidates
    .filter((c) => !rested.has(c.id))
    .map((c) => ({ c, trade: postTradeOf(c.title), title: postTitle(c.title) }))
    .filter((x): x is { c: PostCandidate; trade: PostTrade; title: string } => !!x.trade && x.title.length >= 18 && x.title.length <= 80)
    .sort((a, b) => order(a.c.state) - order(b.c.state) || new Date(a.c.due_date).getTime() - new Date(b.c.due_date).getTime() || a.c.id - b.c.id);
  const out: DailyPost[] = [];
  const trades = new Set<string>();
  const perState = new Map<string, number>();
  for (const x of pool) {
    if (out.length >= count) break;
    if (trades.has(x.trade.key) || (perState.get(x.c.state) ?? 0) >= DAILY_POST_MAX_PER_STATE) continue;
    trades.add(x.trade.key);
    perState.set(x.c.state, (perState.get(x.c.state) ?? 0) + 1);
    out.push({ bidId: x.c.id, trade: x.trade.key, state: x.c.state, title: x.title, closes: postCloses(x.c.due_date), text: postText(x.c, x.trade) });
  }
  return out;
}

/** Saturday and Sunday have no posts (owner rule). `day` is an ET calendar day, "2026-12-02". PURE. */
export function isPostingDay(day: string): boolean {
  const [y, m, d] = day.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow >= 1 && dow <= 5;
}
