/**
 * The bid a visitor was looking at when they tapped "unlock", shown back to them on /upgrade
 * (owner 2026-12-06, "2-5": 13 of 187 visitors who saw the upgrade page tapped a buy button).
 * Only what the public bid page already shows: title, place and deadline. Never the buyer.
 */
import { bidPrepOffered, bidPrepSource } from "~/lib/bid-prep";
import { postCloses, postPlace, postTitle } from "~/lib/daily-posts";

export interface UpgradeBidRow {
  title: string | null;
  location: string | null;
  state: string | null;
  due_date: string | Date | null;
  closed: boolean;
  /** Only to decide whether the done-for-you offer exists on this bid. Never sent to the page. */
  source?: string | null;
}

export interface UpgradeBidContext {
  title: string;
  place: string;
  /** "Dec 21" in Eastern time. */
  closes: string;
  daysLeft: number;
  stateName: string;
  /** Other open bids in the same state. */
  moreInState: number;
  /** Bid Prep is sold on this bid's own page (state or local, enough days left). */
  prepOk: boolean;
}

const DAY_MS = 86_400_000;

/** Null when there is nothing honest to show: closed, past due, no state or no usable title. PURE. */
export function upgradeBidContext(row: UpgradeBidRow | null | undefined, openInState: number, now: number = Date.now()): UpgradeBidContext | null {
  if (!row || row.closed || !row.state || !row.due_date) return null;
  const due = new Date(row.due_date).getTime();
  if (!Number.isFinite(due) || due <= now) return null;
  const title = postTitle(row.title ?? "");
  if (title.length < 6) return null;
  return {
    title: title.length > 110 ? `${title.slice(0, 107).trimEnd()}…` : title,
    place: postPlace(row.location, row.state),
    closes: postCloses(new Date(due)),
    daysLeft: Math.max(1, Math.ceil((due - now) / DAY_MS)),
    stateName: postPlace(null, row.state),
    moreInState: Math.max(0, Math.floor(openInState) - 1),
    prepOk: bidPrepSource(row.source) && bidPrepOffered(new Date(due), new Date(now)),
  };
}

/** "15 days left" / "1 day left". PURE. */
export function daysLeftLabel(n: number): string {
  return `${n} day${n === 1 ? "" : "s"} left`;
}
