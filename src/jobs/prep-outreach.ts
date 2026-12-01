/**
 * Bid Prep outreach — CLI entrypoint (`bun run prep-outreach`), run each weekday by
 * .github/workflows/prep-outreach.yml (owner 2026-12-01: the "bid desk" test; "also include the
 * emails").
 *
 * Who: companies that already hold an openly bid public contract in a trade whose bids are mostly
 * paperwork (PREP_OUTREACH_TRADES), with between PREP_HOLDER_MIN_TOTAL and PREP_HOLDER_MAX_TOTAL in
 * those contracts. They have bid before, and they are too small to have a bid department.
 *
 * What: one email about one open state or local bid in the same trade and the same state, with at
 * least PREP_OUTREACH_MIN_DAYS left, offering to prepare it for the flat Bid Prep price. A company
 * with no such bid open is skipped: the email has nothing to say without one.
 *
 * As with every other outreach job: the website comes from the public contractor registry, the
 * address is one that site publishes at its own domain, a do-not-contact address is never queued,
 * and no address is printed. Queues drafts; the weekday Outreach Send job sends them.
 *
 * Dry run unless APPLY=true. WANTED = drafts per run (default 20).
 */
import { sql } from "~/db";
import { STATE_NAMES } from "~/lib/contract-map";
import { bidPrepSource, PREP_HOLDER_MAX_TOTAL, PREP_HOLDER_MIN_TOTAL, PREP_OUTREACH_MIN_DAYS, PREP_OUTREACH_NOT, PREP_OUTREACH_TRADES } from "~/lib/bid-prep";
import { ensureFederalTradeTables } from "~/lib/federal-trade-data.server";
import { emailFitsSite } from "~/lib/outreach";
import { ensureOutreach, isNewAddress, queuePrepOffer } from "~/lib/outreach.server";
import { siteHost } from "~/lib/prospect-finder";
import { niceName } from "~/lib/sam-registrants";
import { siteEmails } from "./prospect-finder";

/**
 * The federal record files some companies under a trade they do not work in (a trucking firm that
 * hauled mulch once is a "landscaping" holder). A name that says another line of work is left out.
 */
export const PREP_OUTREACH_NOT_A_FIT = /\b(trucking|hauling|logistics|freight|materials?|supply|supplies|consult(ing|ants?)|staffing|construction|engineering|technolog(y|ies)|solutions|medical|health|potential)\b/i;

/** Holders looked at per trade, smallest first: the smaller the company, the more the offer is worth to it. */
const MAX_HOLDERS = 400;

interface Holder { uei: string; name: string; url: string; pop_state: string }
interface OpenBid { id: number; title: string; source: string; due: string }

async function main() {
  const apply = process.env.APPLY === "true";
  const wanted = Math.min(Math.max(Number(process.env.WANTED) || 20, 1), 60);
  await ensureFederalTradeTables();
  await ensureOutreach();
  const s = sql();
  // Thinnest trade first, so what it leaves over can go to the others.
  const trades = Object.entries(PREP_OUTREACH_TRADES).reverse();
  // An even share each, and whatever a thin trade leaves over goes to the next one.
  let share = Math.ceil(wanted / trades.length);
  const seenHosts = new Set<string>();
  let queued = 0;
  const skipped = { noBid: 0, noAddress: 0, written: 0, notAFit: 0 };

  for (const [n, [slug, trade]] of trades.entries()) {
    if (queued >= wanted) break;
    const perTrade = n === trades.length - 1 ? wanted - queued : share;
    // One open bid per state for this trade: the soonest that still leaves room to prepare it.
    const bids = (await s`
      SELECT DISTINCT ON (normalized_state) normalized_state AS st, id, LEFT(title, 200) AS title, source, to_char(due_date, 'YYYY-MM-DD') AS due
      FROM bids
      WHERE due_date >= CURRENT_DATE + ${PREP_OUTREACH_MIN_DAYS}::int AND due_date <= CURRENT_DATE + 45
        AND title ~* ${trade.title} AND title !~* ${PREP_OUTREACH_NOT} AND length(title) >= 20
        AND source NOT LIKE 'sam%' AND normalized_state IS NOT NULL AND closed_at IS NULL
      ORDER BY normalized_state, due_date ASC`) as (OpenBid & { st: string })[];
    const bidFor = new Map(bids.filter((b) => bidPrepSource(b.source)).map((b) => [b.st, b]));
    console.log(`${trade.label}: an open bid to offer in ${bidFor.size} states.${apply ? "" : " Dry run."}`);
    if (!bidFor.size) continue;

    const holders = (await s`
      WITH h AS (
        SELECT recipient_uei AS uei, MAX(recipient_name) AS name, SUM(amount)::float AS total
        FROM recompete_contracts
        WHERE trade_slug = ${slug} AND end_date >= CURRENT_DATE - 365 AND not_competed = false AND recipient_uei IS NOT NULL
        GROUP BY recipient_uei HAVING SUM(amount) BETWEEN ${PREP_HOLDER_MIN_TOTAL} AND ${PREP_HOLDER_MAX_TOTAL}
      )
      SELECT h.uei, h.name, r.url, c.pop_state
      FROM h
      JOIN sam_registrants r ON r.uei = h.uei AND r.url IS NOT NULL AND r.url <> ''
      JOIN LATERAL (
        SELECT pop_state FROM recompete_contracts c WHERE c.recipient_uei = h.uei AND c.trade_slug = ${slug} AND c.pop_state IS NOT NULL
        ORDER BY c.end_date DESC LIMIT 1
      ) c ON true
      ORDER BY h.total ASC LIMIT ${MAX_HOLDERS}`) as Holder[];
    console.log(`   ${holders.length} holders with a website on file.`);

    let here = 0;
    for (const h of holders) {
      if (here >= perTrade || queued >= wanted) break;
      if (PREP_OUTREACH_NOT_A_FIT.test(h.name)) { skipped.notAFit++; continue; }
      const bid = bidFor.get(h.pop_state);
      const place = STATE_NAMES[h.pop_state];
      if (!bid || !place) { skipped.noBid++; continue; }
      const host = siteHost(h.url);
      if (!host || seenHosts.has(host)) continue;
      seenHosts.add(host);
      const { emails } = await siteEmails(h.url);
      const email = emails.find((e) => emailFitsSite(e, host, h.name));
      if (!email) { skipped.noAddress++; continue; }
      if (!(await isNewAddress(email))) { skipped.written++; continue; }
      const business = niceName(h.name);
      if (!apply) {
        here++; queued++;
        console.log(`   would queue → ${business} · ${place} · bid ${bid.id}, due ${bid.due}`);
        continue;
      }
      if (await queuePrepOffer({ email, business, website: h.url, bidId: bid.id, bidTitle: bid.title, due: bid.due, tradeLabel: trade.label, place })) {
        here++; queued++;
        console.log(`   ✉️ ${business} · ${place} · bid ${bid.id}, due ${bid.due}`);
      }
    }
    if (here < perTrade) share += Math.ceil((perTrade - here) / Math.max(1, trades.length - n - 1));
  }
  console.log(`Skipped, name says another line of work: ${skipped.notAFit}. No open bid in its state: ${skipped.noBid}. No address published on its site: ${skipped.noAddress}. Already written to, or do not contact: ${skipped.written}.`);
  console.log(`Bid Prep emails ${apply ? "queued" : "that would be queued"}: ${queued}. The weekday Outreach Send job sends them.`);
}

if (import.meta.main) {
  main()
    .then(() => process.exit(0))
    .catch((e) => {
      console.error("💥 Bid Prep outreach crashed:", e instanceof Error ? e.message : e);
      process.exit(1);
    });
}
