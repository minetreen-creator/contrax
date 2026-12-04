/**
 * Hand-picked Bid Prep offers (`bun run prep-offer-picks`), run by hand from
 * .github/workflows/prep-offer-picks.yml (owner 2026-12-04). PICKS is a comma-separated list of
 * `industry:STATE:bidId`. Each pick goes to the ONE paying member whose profile has that industry
 * and that state; zero or several matches send nothing. The bid must still be one we prepare
 * (state or local, enough days left). Claimed in bid_prep_offer_emails before sending, so a rerun
 * never emails anyone twice. This log is public: it prints counts and pick numbers only, never
 * who a member is.
 */
import { Resend } from "resend";
import { sql } from "~/db";
import { bidPrepOffered, bidPrepSource, memberPrepPick, MEMBER_PREP_OFFER_DAYS } from "~/lib/bid-prep";

export function parsePicks(raw: string): { industry: string; state: string; bidId: number }[] {
  return raw.split(",").map((p) => p.trim()).filter(Boolean).flatMap((p) => {
    const [industry, state, id] = p.split(":").map((x) => x.trim());
    const bidId = Number(id);
    return industry && /^[A-Z]{2}$/.test(state ?? "") && Number.isInteger(bidId) && bidId > 0 ? [{ industry, state, bidId }] : [];
  });
}

async function main() {
  const send = process.env.SEND === "true";
  const picks = parsePicks(process.env.PICKS ?? "");
  console.log(`PICK| picks=${picks.length} send=${send}`);
  if (send && !process.env.RESEND_API_KEY) throw new Error("RESEND_API_KEY not set");
  const s = sql();
  await s`CREATE TABLE IF NOT EXISTS bid_prep_offer_emails (
    id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, bid_id INTEGER NOT NULL, sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
  let n = 0, sent = 0;
  for (const p of picks) {
    n++;
    const members = (await s`
      SELECT u.id, u.email FROM users u
      JOIN business_profiles bp ON bp.id = COALESCE(u.active_profile_id, (SELECT MIN(id) FROM business_profiles WHERE user_id = u.id))
      WHERE (u.subscription_status = 'active' OR u.starter_pass_ends_at > NOW())
        AND COALESCE(u.is_admin, FALSE) = FALSE AND COALESCE(u.plan_tier, '') <> 'demo'
        AND LOWER(bp.industry) = LOWER(${p.industry}) AND bp.locations ? ${p.state}`) as { id: number; email: string | null }[];
    const [bid] = (await s`SELECT title, source, due_date, closed_at FROM bids WHERE id = ${p.bidId}`) as { title: string | null; source: string | null; due_date: string | Date | null; closed_at: unknown }[];
    const bidOk = !!bid && !!bid.title && !bid.closed_at && bidPrepSource(bid.source) && bidPrepOffered(bid.due_date);
    if (members.length !== 1 || !members[0].email || !bidOk) {
      console.log(`PICK| #${n} skipped members=${members.length} bid_ok=${bidOk}`);
      continue;
    }
    const m = members[0];
    const [free] = (await s`
      SELECT (NOT EXISTS (SELECT 1 FROM bid_prep_offer_emails WHERE user_id = ${m.id} AND sent_at > NOW() - make_interval(days => ${MEMBER_PREP_OFFER_DAYS}))
          AND NOT EXISTS (SELECT 1 FROM outreach_suppressions x WHERE x.email = LOWER(${m.email}))) AS ok`) as { ok: boolean }[];
    if (!free?.ok) { console.log(`PICK| #${n} skipped already_offered_or_stopped=true`); continue; }
    if (!send) { console.log(`PICK| #${n} would_send=true`); continue; }
    await s`INSERT INTO bid_prep_offer_emails (user_id, bid_id) VALUES (${m.id}, ${p.bidId})`;
    const mail = memberPrepPick({ title: bid.title!, due: bid.due_date!, bidId: p.bidId });
    try {
      await new Resend(process.env.RESEND_API_KEY).emails.send({ from: "Nathaniel at Contrax <hello@contrax.company>", replyTo: "contrax.companyllc@gmail.com", to: m.email!, subject: mail.subject, text: mail.text });
      sent++;
      console.log(`PICK| #${n} sent=true`);
    } catch (e) {
      console.log(`PICK| #${n} sent=false error=${(e as Error).name}`);
    }
  }
  console.log(`PICK| done sent=${sent} of ${picks.length}`);
}

if (import.meta.main) main().then(() => process.exit(0)).catch((e) => { console.error("PICK| ERR", (e as Error).message); process.exit(1); });
