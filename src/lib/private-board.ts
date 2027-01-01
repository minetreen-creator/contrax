/**
 * Mission Control for the Private Projects List (owner 2026-12-20: "I guess we need to change
 * mission control too", then "yes" to this layout). PURE shapes and sums for the board at the top
 * of /admin/live: subscribers by plan, projects on the list, each market, the Monday list, each
 * reader's last run and the steps from the page to a payment.
 */
import { sourcePausedUntil } from "./source-pauses";
import { privateStaleMs } from "./private-source-cadence";
import { PRIVATE_MARKETS, PRIVATE_PLANS, type PrivatePlanId } from "./private-list";
import { ALL_ACCESS_EXTRA, MARKET_SOURCES } from "./private-delivery";

export type BoardSubscriber = { plan: string; markets: string; status: string };
export type BoardSourceCount = { source: string; n: number; contractor: number; week: number };
export type BoardSourceRun = { source: string; fetched: number; added: number; errors: string | null; at: string; goodAt?: string | null };
export type BoardStep = { key: "page" | "pricing" | "checkout" | "paid"; label: string; note: string; today: number; week: number };

export interface PrivateBoardData {
  subscribers: { total: number; monthly: number; byPlan: { id: PrivatePlanId; name: string; price: string; n: number }[] };
  projects: { total: number; addedThisWeek: number; /** Separate project sites, the homepage's number (owner 2026-12-28: the two did not match). */ sites?: number };
  markets: { market: string; projects: number; nameContractor: number; subscribers: number }[];
  extras: { projects: number };
  mondayList: { lastSentAt: string | null; sentLast7Days: number; neverSent: number };
  sources: { source: string; kept: number; fetched: number | null; added: number | null; errors: string | null; lastRunAt: string | null; stale: boolean; retrying?: boolean; pausedUntil?: string | null }[];
  steps: BoardStep[];
}

const active = (s: BoardSubscriber) => s.status === "active";

/** Active subscribers by plan and what they pay each month, in dollars. */
export function boardSubscribers(subs: BoardSubscriber[]): PrivateBoardData["subscribers"] {
  const live = subs.filter(active);
  const byPlan = PRIVATE_PLANS.map((p) => ({ id: p.id, name: p.name, price: p.price, n: live.filter((s) => s.plan === p.id).length }));
  const monthly = PRIVATE_PLANS.reduce((sum, p) => sum + (p.cents / 100) * live.filter((s) => s.plan === p.id).length, 0);
  return { total: live.length, monthly, byPlan };
}

/** One row per market on sale: its stored projects and the active subscribers whose plan covers it. */
export function boardMarkets(counts: BoardSourceCount[], subs: BoardSubscriber[]): PrivateBoardData["markets"] {
  const by = new Map(counts.map((c) => [c.source, c]));
  const live = subs.filter(active);
  return (PRIVATE_MARKETS as readonly string[]).map((market) => {
    const rows = (MARKET_SOURCES[market] ?? []).map((s) => by.get(s)).filter((x): x is BoardSourceCount => x != null);
    return {
      market,
      projects: rows.reduce((n, r) => n + r.n, 0),
      nameContractor: rows.reduce((n, r) => n + r.contractor, 0),
      subscribers: live.filter((s) => s.plan === "all" || s.markets.split(";").map((m) => m.trim()).includes(market)).length,
    };
  });
}

/** Every source the list reads: what is stored and how its newest run went. A run older than its cadence plus one day, or none, is stale. */
export function boardSources(counts: BoardSourceCount[], runs: BoardSourceRun[], now: number): PrivateBoardData["sources"] {
  const known = [...new Set([...Object.values(MARKET_SOURCES).flat(), ...ALL_ACCESS_EXTRA, ...counts.map((c) => c.source)])];
  const kept = new Map(counts.map((c) => [c.source, c.n]));
  const last = new Map<string, BoardSourceRun>();
  for (const r of runs) if (!last.has(r.source) || r.at > last.get(r.source)!.at) last.set(r.source, r);
  return known.map((source) => {
    // Birmingham rows are stored by the hand-read job, so that job's run is Birmingham's run.
    const run = last.get(source) ?? (source === "birmingham_al_plans" || source === "va_hand_plans" ? last.get("hand_read_plans") ?? null : null);
    const ranAt = run ? Date.parse(run.at) : NaN;
    // The job stores an error count as text, so "0" and blank mean a clean run.
    const failed = Boolean(run?.errors && run.errors.trim() !== "0");
    // Owner 2026-12-21 ("norfolk is red again"): one dropped connection is not a broken source. A failed
    // newest run turns a source red only when its last clean read is older than its expected cadence plus grace.
    const goodAt = run?.goodAt ? Date.parse(run.goodAt) : NaN;
    const retrying = failed && !Number.isNaN(goodAt) && now - goodAt <= privateStaleMs(source);
    const stale = !run || Number.isNaN(ranAt) || now - ranAt > privateStaleMs(source) || (failed && !retrying) || (kept.get(source) ?? 0) === 0;
    // Owner 2026-12-23: a source he paused is neither red nor "retrying" while the pause runs, as long as it still holds projects.
    const pausedUntil = sourcePausedUntil(source, now);
    if (pausedUntil && (kept.get(source) ?? 0) > 0) return { source, kept: kept.get(source) ?? 0, fetched: run ? run.fetched : null, added: run ? run.added : null, errors: null, lastRunAt: run?.at ?? null, stale: false, retrying: false, pausedUntil };
    return { source, kept: kept.get(source) ?? 0, fetched: run ? run.fetched : null, added: run ? run.added : null, errors: failed ? run!.errors : null, lastRunAt: run?.at ?? null, stale, retrying, pausedUntil: null };
  }).sort((a, b) => Number(b.stale) - Number(a.stale) || a.source.localeCompare(b.source));
}

export const BOARD_STEPS: { key: BoardStep["key"]; label: string; note: string }[] = [
  { key: "page", label: "Saw the private projects page", note: "People who opened the list page or the homepage" },
  { key: "pricing", label: "Opened pricing", note: "People who opened the plans" },
  { key: "checkout", label: "Reached checkout", note: "Picked a plan and went to pay (counted from December 20)" },
  { key: "paid", label: "Paid", note: "New subscribers" },
];
/** Owner 2026-12-22 ("add the plan picked"): the checkout route's stored label, in the words the pricing page uses. */
export const CHECKOUT_PLAN_NAMES: Record<string, string> = {
  pass: "14-Day Pass $19", report: "All-Markets Report $149", one: "Single Market $49", four: "Multi-Market $129", all: "All-Access $249",
  one_year: "Single Market yearly $490", four_year: "Multi-Market yearly $1,290", all_year: "All-Access yearly $2,490",
};
/** "2 × 14-Day Pass $19 · 1 × Single Market $49", most picked first; empty when nobody went to pay. */
export function checkoutPicks(rows: readonly { label: string | null; n: number }[]): string {
  return [...rows].filter((r) => r.n > 0).sort((a, b) => b.n - a.n)
    .map((r) => `${r.n} × ${CHECKOUT_PLAN_NAMES[r.label ?? ""] ?? "plan not recorded"}`).join(" · ");
}
/** The event the checkout route records when someone picks a plan and is sent to pay. */
export const PRIVATE_CHECKOUT_EVENT = "private_checkout_start";
