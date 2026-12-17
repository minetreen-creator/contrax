/**
 * By hand: email a slice of private_leads to the owner's business inbox, so the paid Private
 * Projects List can be put together without a row ever appearing in this public repository's logs.
 *   SOURCE=va_deq_stormwater LOCALITY=richmond KIND=plan LIMIT=60 bun src/jobs/private-leads-export.ts
 * The rows go ONLY into the email. The log prints the count.
 */
import { sql } from "~/db";
import { sendBasicEmail } from "~/lib/email";

const OWNER_INBOX = "contrax.companyllc@gmail.com";
const clean = (v: string | undefined, max: number): string => (v ?? "").replace(/[^A-Za-z0-9_ ,.'-]/g, "").trim().slice(0, max);

async function main() {
  const source = clean(process.env.SOURCE, 40);
  const locality = clean(process.env.LOCALITY, 200);
  const kind = clean(process.env.KIND, 10);
  const limit = Math.min(Math.max(Number(process.env.LIMIT) || 60, 1), 200);
  const places = locality ? locality.split(",").map((x) => `%${x.trim().toLowerCase()}%`).filter((x) => x.length > 2) : [];
  const rows = (await sql()`
    SELECT source, kind, locality, title, address, value::text AS value, status, applied_at::text AS applied, issued_at::text AS issued,
           owner, contractor, contractor_phone AS phone, ref
    FROM private_leads
    WHERE (${source} = '' OR source = ${source})
      AND (${kind} = '' OR kind = ${kind})
      AND (${places.length} = 0 OR LOWER(locality) LIKE ANY(${places}::text[]))
    ORDER BY COALESCE(applied_at, issued_at) DESC NULLS LAST, value DESC NULLS LAST
    LIMIT ${limit}
  `) as Record<string, string | null>[];
  const line = (r: Record<string, string | null>) =>
    [r.locality, r.kind, r.title, r.address, r.value ? `$${Math.round(Number(r.value))}` : "", r.status, r.applied ?? r.issued, r.owner, r.contractor, r.phone, r.ref, r.source].map((x) => (x ?? "").replace(/\s*\|\s*/g, " / ")).join(" | ");
  const text = ["locality | kind | project | address | value | status | date | owner | contractor | phone | ref | source", ...rows.map(line)].join("\n");
  const subject = `Private leads export: ${rows.length} rows${source ? `, ${source}` : ""}${locality ? `, ${locality}` : ""}${kind ? `, ${kind}` : ""}`;
  const ok = await sendBasicEmail({ to: OWNER_INBOX, subject, text, html: `<pre style="font:12px monospace;white-space:pre-wrap">${text.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</pre>` });
  console.log(`export: ${rows.length} rows ${ok ? "emailed to the owner's inbox" : "NOT sent"}`);
  if (!ok) process.exit(1);
}

main().then(() => process.exit(0)).catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
