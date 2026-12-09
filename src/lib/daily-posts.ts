/**
 * Today's posts (owner 2026-12-02: "five daily spotlights, generated in Mission Control"). Five
 * ready-to-paste Facebook posts each weekday, each about one real state or local bid, so no post is
 * a research project. Pure rules and wording here; the queries are in
 * src/routes/api/admin/daily-posts.ts. Nothing is ever posted by the site: the owner copies and posts.
 */
import { BID_PREP_PRICE } from "~/lib/bid-prep";
import { displayTitle } from "~/lib/bid-title";
import { publicTitle } from "~/lib/public-bid";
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
export const DAILY_POST_NOT = "addendum|award|cancel|intent|supplies|supply\\b|equipment|parts|fittings|materials|products|chemicals|vehicles?\\b|uniforms|consult|design|software|study|rfq:|job walk|pre-bid|multiyear|multi-year";

export interface PostCandidate {
  id: number;
  title: string;
  state: string;
  location: string | null;
  due_date: string | Date;
  /** The buyer, used only to take its name out of the title a post prints. */
  agency?: string | null;
}
export interface DailyPost {
  bidId: number;
  trade: string;
  state: string;
  title: string;
  closes: string;
  text: string;
  /** Open bids on the state and trade list this post belongs to, when it was picked from one. */
  listCount?: number;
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

/**
 * The title a post prints (owner 2026-12-08: "yes"). A post used to quote the full title, buyer's
 * name and all ("Hampton Regional Medical Center Roof Replacement"), which is enough to find the
 * notice with a search. It now prints what the free bid page shows: the work, without the buyer. PURE.
 */
export function postPublicTitle(c: Pick<PostCandidate, "title" | "agency" | "location">): string {
  const shown = postTitle(publicTitle(c.title, c.agency ?? null, null, c.location));
  return shown || postTitle(c.title);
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
    `${trade.audience} in ${postPlace(c.location, c.state)}: "${postPublicTitle(c)}" is open for bids until ${postCloses(c.due_date)}. ` +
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

// ─── Posts from the big lists (owner 2026-12-03) ─────────────────────────────────────────────────
// "These 5 bids are from low numbers, if i post a bid for security and they want options, they are
// low numbers. Also, make those posts fancy." A reader who taps a post and wants more now lands in a
// state and trade that has plenty: each post is the spotlight of a list with at least
// DAILY_POST_MIN_LIST open bids, says how many, and links to both the bid and the list. The count
// is the list page's own count (Radar's default matches in the state), so the post and the page agree.

export const DAILY_POST_MIN_LIST = 20;
// Four since Florida joined (owner 2026-12-03): its big list is construction, like the Carolinas and Virginia.
export const DAILY_POST_MAX_PER_TRADE = 4;
/** The state and trade lists looked at each morning: strongest Facebook states, every posting trade. */
// Five states by four trades is twenty list scans, about ten seconds; forty-two took twenty.
// Owner 2026-12-03: Florida added (117 open construction bids), so six states and six posts a day.
export const DAILY_POST_LIST_STATES = ["SC", "VA", "NC", "FL", "GA", "TX"] as const;
export const DAILY_POST_LIST_COUNT = 6;
export const DAILY_POST_LIST_TRADES: readonly { slug: string; audience: string; noun: string; emoji: string }[] = [
  { slug: "construction", audience: "CONSTRUCTION CONTRACTORS", noun: "construction", emoji: "🏗️" },
  { slug: "janitorial", audience: "CLEANING COMPANIES", noun: "janitorial", emoji: "🧹" },
  { slug: "landscaping", audience: "LANDSCAPERS", noun: "landscaping", emoji: "🌳" },
  { slug: "hvac", audience: "HVAC & PLUMBING COMPANIES", noun: "HVAC and plumbing", emoji: "🔧" },
];

export interface ListRow extends PostCandidate {
  source: string;
}
export interface TradeList {
  state: string;
  tradeSlug: string;
  /** Open bids on the list page right now. */
  count: number;
  rows: ListRow[];
}

/** "/contracts-in/south-carolina/construction" for a state code and trade slug. PURE. */
export function listPath(state: string, tradeSlug: string): string {
  return `/contracts-in/${(STATE_NAMES[state] ?? state).toLowerCase().replace(/\s+/g, "-")}/${tradeSlug}`;
}

/** A row fit to spotlight: state or local, the agency's own listing, one clear job, closing 10 to 35 days out. PURE. */
export function spotlightOk(r: ListRow, now: number): boolean {
  if (/^sam|bidnet/i.test(r.source)) return false;
  const days = (new Date(r.due_date).getTime() - now) / 86_400_000;
  if (!(days >= DAILY_POST_MIN_DAYS && days <= DAILY_POST_MAX_DAYS)) return false;
  if (new RegExp(DAILY_POST_NOT, "i").test(r.title)) return false;
  const t = postTitle(r.title);
  return t.length >= 18 && t.length <= 80;
}

/** The fancy post: who it is for, the job, where and when, how many more, Bid Prep, both links. PURE. */
export function fancyPostText(r: ListRow, list: TradeList): string {
  const t = DAILY_POST_LIST_TRADES.find((x) => x.slug === list.tradeSlug) ?? DAILY_POST_LIST_TRADES[0];
  const stateName = STATE_NAMES[list.state] ?? list.state;
  return [
    `${t.emoji} ${t.audience} · ${stateName.toUpperCase()}`,
    "",
    `📋 "${postPublicTitle(r)}"`,
    `📍 ${postPlace(r.location, list.state)}`,
    `⏰ Bids due ${postCloses(r.due_date)}`,
    "",
    `This is 1 of ${list.count} open ${t.noun} bids in ${stateName} right now.`,
    "",
    // Owner 2026-12-03: a group member read "$199" as the job's budget. Say plainly what it buys.
    `✅ Bid paperwork done for you: ${BID_PREP_PRICE}. You set your own price for the job.`,
    "",
    // Owner 2026-12-06 ("2-5"): the list goes first. Visitors who land on a state-and-trade list go
    // deeper 42% of the time (87 of 205); visitors who land on a single bid do 18% of the time (40 of 228).
    `👉 All ${list.count}: www.contrax.company${listPath(list.state, list.tradeSlug)}`,
    `👉 This bid: www.contrax.company/bid/${r.id}`,
    "",
    "A government contract for a business to bid on. Not a job listing.",
  ].join("\n");
}

/**
 * Today's posts from the lists. First each state in the owner's order (South Carolina first) gets
 * its own biggest list, so the strongest Facebook states are always in the set; then the remaining
 * places go to the biggest lists left. At most two per state and three per trade, one spotlight each
 * (soonest closing that is fit to post and was not picked in the last two weeks). A list under
 * DAILY_POST_MIN_LIST is never used. PURE.
 */
export function pickPostsFromLists(lists: readonly TradeList[], rested: ReadonlySet<number>, now: number, count: number = DAILY_POST_LIST_COUNT): DailyPost[] {
  const out: DailyPost[] = [];
  const perState = new Map<string, number>();
  const perTrade = new Map<string, number>();
  const used = new Set<number>();
  const taken = new Set<string>();
  const ranked = lists.filter((l) => l.count >= DAILY_POST_MIN_LIST).sort((a, b) => b.count - a.count || a.state.localeCompare(b.state) || a.tradeSlug.localeCompare(b.tradeSlug));
  const take = (l: TradeList): boolean => {
    const key = `${l.state}|${l.tradeSlug}`;
    if (out.length >= count || taken.has(key)) return false;
    if ((perState.get(l.state) ?? 0) >= DAILY_POST_MAX_PER_STATE || (perTrade.get(l.tradeSlug) ?? 0) >= DAILY_POST_MAX_PER_TRADE) return false;
    const r = [...l.rows]
      .sort((a, b) => new Date(a.due_date).getTime() - new Date(b.due_date).getTime() || a.id - b.id)
      .find((x) => !rested.has(x.id) && !used.has(x.id) && spotlightOk(x, now));
    if (!r) return false;
    used.add(r.id);
    taken.add(key);
    perState.set(l.state, (perState.get(l.state) ?? 0) + 1);
    perTrade.set(l.tradeSlug, (perTrade.get(l.tradeSlug) ?? 0) + 1);
    out.push({ bidId: r.id, trade: l.tradeSlug, state: l.state, title: postPublicTitle(r), closes: postCloses(r.due_date), text: fancyPostText(r, l), listCount: l.count });
    return true;
  };
  for (const state of DAILY_POST_LIST_STATES) for (const l of ranked.filter((x) => x.state === state)) if (take(l)) break;
  for (const l of ranked) take(l);
  return out;
}
