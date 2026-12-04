/**
 * One personal note to one paying member (`bun run member-note`), run by hand from
 * .github/workflows/member-note.yml (owner 2026-12-04). MEMBER is the md5 of the member's
 * lowercased email and NOTE is a key in src/lib/member-notes.ts. Sends only to a paying,
 * non-admin account that has not asked us to stop, and only once per member per note. This log is
 * public: it prints yes/no answers, never who the member is.
 */
import { Resend } from "resend";
import { sql } from "~/db";
import { MEMBER_NOTES, isEmailMd5, isMemberNoteKey } from "~/lib/member-notes";

async function main() {
  const member = String(process.env.MEMBER ?? "").trim().toLowerCase();
  const note = String(process.env.NOTE ?? "").trim();
  const send = process.env.SEND === "true";
  if (!isEmailMd5(member) || !isMemberNoteKey(note)) throw new Error("MEMBER must be an md5 and NOTE a known note");
  if (send && !process.env.RESEND_API_KEY) throw new Error("RESEND_API_KEY not set");
  const s = sql();
  await s`CREATE TABLE IF NOT EXISTS member_notes (
    user_id INTEGER NOT NULL, note TEXT NOT NULL, sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (user_id, note))`;
  const rows = (await s`
    SELECT u.id, u.email,
           (u.subscription_status = 'active' OR u.starter_pass_ends_at > NOW()) AS paying,
           COALESCE(u.is_admin, FALSE) AS admin,
           EXISTS (SELECT 1 FROM outreach_suppressions x WHERE x.email = LOWER(u.email)) AS stopped,
           EXISTS (SELECT 1 FROM member_notes n WHERE n.user_id = u.id AND n.note = ${note}) AS already
    FROM users u WHERE md5(LOWER(u.email)) = ${member}`) as { id: number; email: string; paying: boolean; admin: boolean; stopped: boolean; already: boolean }[];
  if (rows.length !== 1) { console.log(`NOTE| found=${rows.length} sent=false`); return; }
  const u = rows[0];
  console.log(`NOTE| found=1 paying=${u.paying} admin=${u.admin} stopped=${u.stopped} already=${u.already} send=${send}`);
  if (!u.paying || u.admin || u.stopped || u.already) { console.log("NOTE| sent=false"); return; }
  if (!send) { console.log("NOTE| would_send=true"); return; }
  await s`INSERT INTO member_notes (user_id, note) VALUES (${u.id}, ${note})`;
  const mail = MEMBER_NOTES[note];
  try {
    await new Resend(process.env.RESEND_API_KEY).emails.send({ from: "Nathaniel at Contrax <hello@contrax.company>", replyTo: "contrax.companyllc@gmail.com", to: u.email, subject: mail.subject, text: mail.text });
    console.log("NOTE| sent=true");
  } catch (e) {
    console.log(`NOTE| sent=false error=${(e as Error).name}`);
  }
}

if (import.meta.main) main().then(() => process.exit(0)).catch((e) => { console.error("NOTE| ERR", (e as Error).message); process.exit(1); });
