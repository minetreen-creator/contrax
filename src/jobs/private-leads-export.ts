/**
 * By hand: email a slice of private_leads to the owner's business inbox, so the paid Private
 * Projects List can be put together without a row ever appearing in this public repository's logs.
 *   SOURCE=va_deq_stormwater LOCALITY=richmond KIND=plan LIMIT=60 bun src/jobs/private-leads-export.ts
 * The rows go ONLY into the email. The log prints the count.
 */
import { sql } from "~/db";
import { BOT_EXCLUSION_SQL } from "~/lib/bot-exclusion";
import { sendBasicEmail } from "~/lib/email";

const OWNER_INBOX = "contrax.companyllc@gmail.com";
const clean = (v: string | undefined, max: number): string => (v ?? "").replace(/[^A-Za-z0-9_ ,.'-]/g, "").trim().slice(0, max);

/**
 * "Who's building right now" (owner 2026-12-20, "yes"): the contractors named on the most stored
 * projects in the last 90 days, by place, with the phone number the record gives. Emailed to the
 * owner's inbox like every other slice; the log prints counts only.
 *   REPORT=builders LOCALITY=philadelphia LIMIT=40 bun src/jobs/private-leads-export.ts
 */
async function builders(locality: string, limit: number): Promise<void> {
  const places = locality ? locality.split(",").map((x) => `%${x.trim().toLowerCase()}%`).filter((x) => x.length > 2) : [];
  const rows = (await sql()`
    SELECT locality, contractor, COUNT(*)::int AS jobs, COALESCE(SUM(value), 0)::text AS total,
           MAX(contractor_phone) AS phone, MAX(COALESCE(applied_at, issued_at))::text AS latest
    FROM private_leads
    WHERE contractor IS NOT NULL AND contractor <> ''
      AND COALESCE(applied_at, issued_at, first_seen::date) >= CURRENT_DATE - 90
      AND (${places.length} = 0 OR LOWER(locality) LIKE ANY(${places}::text[]))
    GROUP BY locality, contractor
    ORDER BY locality, COUNT(*) DESC, COALESCE(SUM(value), 0) DESC
  `) as { locality: string; contractor: string; jobs: number; total: string; phone: string | null; latest: string | null }[];
  const seen = new Map<string, number>();
  const kept = rows.filter((r) => {
    const n = (seen.get(r.locality) ?? 0) + 1;
    seen.set(r.locality, n);
    return n <= limit;
  });
  const text = [
    "place | contractor | projects in 90 days | total value | phone | latest project",
    ...kept.map((r) => [r.locality, r.contractor, String(r.jobs), Number(r.total) > 0 ? `$${Math.round(Number(r.total))}` : "", r.phone ?? "", r.latest ?? ""].map((x) => x.replace(/\s*\|\s*/g, " / ")).join(" | ")),
  ].join("\n");
  const subject = `Who's building: ${kept.length} contractors in ${seen.size} places${locality ? `, ${locality}` : ""}`;
  const ok = await sendBasicEmail({ to: OWNER_INBOX, subject, text, html: `<pre style="font:12px monospace;white-space:pre-wrap">${text.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</pre>` });
  console.log(`builders: ${kept.length} contractors in ${seen.size} places ${ok ? "emailed to the owner's inbox" : "NOT sent"}`);
  if (!ok) process.exit(1);
}

/**
 * REPORT=names (owner 2026-12-23): the companies named on the most projects, as owner and as
 * contractor, with spellings folded together (company-names.ts). Read-only. Emailed to the owner;
 * the log prints counts only.
 */
async function names(limit: number): Promise<void> {
  const { groupCompanies } = await import("~/lib/company-names");
  const out: string[] = [];
  const totals: string[] = [];
  for (const role of ["contractor", "owner"] as const) {
    const rows = (role === "contractor"
      ? await sql()`
        SELECT contractor AS name, locality, COUNT(*)::int AS jobs,
               COUNT(*) FILTER (WHERE COALESCE(applied_at, issued_at, first_seen::date) >= CURRENT_DATE - 365)::int AS recent,
               MAX(COALESCE(applied_at, issued_at))::text AS latest
        FROM private_leads WHERE contractor IS NOT NULL AND contractor <> '' GROUP BY contractor, locality`
      : await sql()`
        SELECT owner AS name, locality, COUNT(*)::int AS jobs,
               COUNT(*) FILTER (WHERE COALESCE(applied_at, issued_at, first_seen::date) >= CURRENT_DATE - 365)::int AS recent,
               MAX(COALESCE(applied_at, issued_at))::text AS latest
        FROM private_leads WHERE owner IS NOT NULL AND owner <> '' GROUP BY owner, locality`) as { name: string; locality: string; jobs: number; recent: number; latest: string | null }[];
    const { companies, setAside } = groupCompanies(rows);
    const named = rows.reduce((n, r) => n + r.jobs, 0);
    const three = companies.filter((c) => c.recent >= 3).length;
    const folded = companies.filter((c) => c.spellings > 1).length;
    totals.push(`${role}: ${named} projects name one; ${companies.length} companies after folding ${rows.length} name-and-place rows; ${folded} had more than one spelling; ${three} have 3 or more projects in the last 12 months; ${setAside} projects set aside (a person's name or a placeholder)`);
    out.push(`TOP ${limit} AS ${role.toUpperCase()}`, "company | projects | in last 12 months | places | spellings | latest", ...companies.slice(0, limit).map((c) => [c.shown, String(c.jobs), String(c.recent), String(c.places), String(c.spellings), c.latest ?? ""].map((x) => x.replace(/\s*\|\s*/g, " / ")).join(" | ")), "");
  }
  const text = [...totals, "", ...out].join("\n");
  const ok = await sendBasicEmail({ to: OWNER_INBOX, subject: `Company names report: top ${limit} owners and contractors`, text, html: `<pre style="font:12px monospace;white-space:pre-wrap">${text.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</pre>` });
  console.log(`names: report ${ok ? "emailed to the owner's inbox" : "NOT sent"}`);
  for (const t of totals) console.log(t);
  if (!ok) process.exit(1);
}

/** REPORT=builder-pages: every contractor that would get a public page, so the names can be read before and after launch. Emailed; the log prints the count only. */
async function builderPages(): Promise<void> {
  const { loadBuilders } = await import("~/lib/builder-pages.server");
  const list = await loadBuilders();
  const text = [`${list.length} contractor pages`, "", "name | projects in 12 months | markets | slug", ...list.map((b) => [b.name, String(b.projects), b.markets.map((m) => m.market).join(", "), b.slug].map((x) => x.replace(/\s*\|\s*/g, " / ")).join(" | "))].join("\n");
  const ok = await sendBasicEmail({ to: OWNER_INBOX, subject: `Builder pages: ${list.length} contractors`, text, html: `<pre style="font:12px monospace;white-space:pre-wrap">${text.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</pre>` });
  console.log(`builder pages: ${list.length} contractors ${ok ? "emailed to the owner's inbox" : "NOT sent"}`);
  if (!ok) process.exit(1);
}

/**
 * REPORT=permit-months (2026-12-25): permits per source and month on two date bases, to check the
 * monthly permit report's method (permit-report.ts). Counts only, printed to the log; nothing is emailed.
 */
async function permitMonths(): Promise<void> {
  const rows = (await sql()`
    SELECT source,
           to_char(date_trunc('month', COALESCE(applied_at, issued_at)), 'YYYY-MM') AS by_filed,
           to_char(date_trunc('month', COALESCE(issued_at, applied_at)), 'YYYY-MM') AS by_issued,
           COUNT(*)::int AS n, COUNT(applied_at)::int AS has_applied, COUNT(issued_at)::int AS has_issued,
           COUNT(*) FILTER (WHERE first_seen::date >= CURRENT_DATE - 7)::int AS seen_this_week
    FROM private_leads WHERE kind IS DISTINCT FROM 'plan' AND COALESCE(applied_at, issued_at) >= CURRENT_DATE - 130
    GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`) as { source: string; by_filed: string; by_issued: string; n: number; has_applied: number; has_issued: number; seen_this_week: number }[];
  console.log("source | filed month | issued-or-filed month | rows | with filed date | with issued date | first seen in last 7 days");
  for (const r of rows) console.log([r.source, r.by_filed, r.by_issued, r.n, r.has_applied, r.has_issued, r.seen_this_week].join(" | "));
}

/** REPORT=find (2026-12-27): stored projects whose title or address contains any of the comma-separated words in LOCALITY, within SOURCE if given. Prints the record, never an owner or contractor. Writes nothing. */
async function findProjects(): Promise<void> {
  const words = (process.env.LOCALITY ?? "").split(",").map((x) => x.trim().toLowerCase()).filter((x) => x.length >= 4).slice(0, 6);
  const source = (process.env.SOURCE ?? "").trim();
  if (!words.length) { console.log("FIND needs words in LOCALITY"); return; }
  const like = words.map((w) => `%${w}%`);
  const rows = (await sql()`
    SELECT source, ref, kind, title, address, value::text AS value, status, COALESCE(applied_at, issued_at)::date::text AS day
    FROM private_leads
    WHERE (LOWER(COALESCE(title, '')) LIKE ANY(${like}::text[]) OR LOWER(COALESCE(address, '')) LIKE ANY(${like}::text[]))
      AND (${source} = '' OR source = ${source})
    ORDER BY COALESCE(applied_at, issued_at) DESC NULLS LAST LIMIT 40`) as { source: string; ref: string; kind: string; title: string | null; address: string | null; value: string | null; status: string | null; day: string | null }[];
  console.log(`FIND ${rows.length} rows for ${words.join(" | ")}${source ? ` in ${source}` : ""}`);
  for (const r of rows) console.log(`FIND ${r.source} | ${r.ref} | ${r.kind} | ${r.day ?? ""} | ${r.value ?? ""} | ${(r.status ?? "").slice(0, 40)} | ${(r.address ?? "").slice(0, 60)} | ${(r.title ?? "").slice(0, 110)}`);
}

/** REPORT=audit (2026-12-28): a data-quality read of the newest 100 stored projects whose locality contains any of the words in LOCALITY. Prints what each record has, never a name, phone or address. Writes nothing. */
async function auditRecords(): Promise<void> {
  const words = (process.env.LOCALITY ?? "").split(",").map((x) => x.trim().toLowerCase()).filter((x) => x.length >= 4).slice(0, 12);
  const srcs = (process.env.SOURCE ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  if (!words.length && !srcs.length) { console.log("AUDIT needs words in LOCALITY or a SOURCE list"); return; }
  if (!words.length) words.push("");
  const like = words.map((w) => `%${w}%`);
  const rows = (await sql()`
    SELECT source, kind, locality, status, COALESCE(applied_at, issued_at)::date::text AS day, last_seen::date::text AS seen,
           (address IS NOT NULL AND address <> '') AS addr, (value IS NOT NULL AND value > 0) AS val, (sqft IS NOT NULL AND sqft > 0) AS sqft,
           (owner IS NOT NULL AND owner <> '') AS owner, (contractor IS NOT NULL AND contractor <> '') AS gc,
           (contractor_phone IS NOT NULL AND contractor_phone <> '') AS phone, (designer IS NOT NULL AND designer <> '') AS designer,
           LENGTH(COALESCE(title, '')) AS tl, md5(LOWER(REGEXP_REPLACE(COALESCE(address, ''), '[^a-zA-Z0-9]', '', 'g'))) AS ak
    FROM private_leads
    WHERE LOWER(locality) LIKE ANY(${like}::text[]) AND (${srcs.length} = 0 OR source = ANY(${srcs}::text[]))
    ORDER BY COALESCE(applied_at, issued_at, first_seen::date) DESC NULLS LAST LIMIT 100`) as { source: string; kind: string; locality: string; status: string | null; day: string | null; seen: string; addr: boolean; val: boolean; sqft: boolean; owner: boolean; gc: boolean; phone: boolean; designer: boolean; tl: number; ak: string }[];
  const n = rows.length;
  const c = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f).length;
  console.log(`AUDIT ${n} newest records for ${words.join(" | ")}`);
  console.log(`AUDIT has address ${c((r) => r.addr)} | has date ${c((r) => !!r.day)} | has status ${c((r) => !!(r.status ?? "").trim())} | has value ${c((r) => r.val)} | has sq ft ${c((r) => r.sqft)}`);
  console.log(`AUDIT names owner ${c((r) => r.owner)} | names contractor ${c((r) => r.gc)} | contractor phone ${c((r) => r.phone)} | names architect ${c((r) => r.designer)} | owner or contractor ${c((r) => r.owner || r.gc)} | no company at all ${c((r) => !r.owner && !r.gc && !r.designer)}`);
  console.log(`AUDIT plans ${c((r) => r.kind === "plan")} | permits ${c((r) => r.kind !== "plan")} | title under 25 letters ${c((r) => r.tl < 25)}`);
  const days = rows.map((r) => r.day).filter(Boolean).sort() as string[];
  console.log(`AUDIT oldest date ${days[0] ?? ""} | newest date ${days[days.length - 1] ?? ""} | last seen by a reader, oldest ${rows.map((r) => r.seen).sort()[0] ?? ""}`);
  const byAddr = new Map<string, number>();
  for (const r of rows) if (r.addr) byAddr.set(r.ak, (byAddr.get(r.ak) ?? 0) + 1);
  console.log(`AUDIT distinct addresses ${byAddr.size} among ${c((r) => r.addr)} records with an address | addresses with more than one record ${[...byAddr.values()].filter((v) => v > 1).length} | records sharing an address ${[...byAddr.values()].filter((v) => v > 1).reduce((a, b) => a + b, 0)}`);
  const group = (key: (r: (typeof rows)[number]) => string) => { const m = new Map<string, number>(); for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + 1); return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(" | "); };
  console.log(`AUDIT by source: ${group((r) => r.source)}`);
  console.log(`AUDIT by place: ${group((r) => r.locality)}`);
  console.log(`AUDIT by status: ${group((r) => (r.status ?? "(none)").slice(0, 32))}`);
  const all = (await sql()`
    SELECT COUNT(*)::int AS n, COUNT(DISTINCT LOWER(REGEXP_REPLACE(address, '[^a-zA-Z0-9]', '', 'g')))::int AS d
    FROM private_leads WHERE address IS NOT NULL AND address <> ''`) as { n: number; d: number }[];
  console.log(`AUDIT whole list: ${all[0]?.n ?? 0} records with an address, ${all[0]?.d ?? 0} distinct addresses`);
}

/** REPORT=lead-time (2026-12-28): how far ahead the list shows a project. Three measures, counts and day figures only. Writes nothing. */
async function leadTime(): Promise<void> {
  const q = (xs: number[], f: number) => (xs.length ? xs[Math.min(xs.length - 1, Math.floor(xs.length * f))] : 0);
  const say = (label: string, xs: number[]) => { xs.sort((a, b) => a - b); console.log(`LEAD ${label}: ${xs.length} projects | quarter ${q(xs, 0.25)} days | middle ${q(xs, 0.5)} days | three quarters ${q(xs, 0.75)} days`); };
  const a = (await sql()`SELECT source, (issued_at - applied_at)::int AS d FROM private_leads WHERE applied_at IS NOT NULL AND issued_at IS NOT NULL AND issued_at > applied_at AND issued_at - applied_at < 720`) as { source: string; d: number }[];
  say("filed to permit issued, all sources", a.map((r) => r.d));
  const bySrc = new Map<string, number[]>();
  for (const r of a) bySrc.set(r.source, [...(bySrc.get(r.source) ?? []), r.d]);
  for (const [src, xs] of [...bySrc.entries()].sort((x, y) => y[1].length - x[1].length).slice(0, 12)) say(`filed to permit issued, ${src}`, xs);
  const b = (await sql()`
    WITH k AS (SELECT kind, LOWER(locality) || '|' || LOWER(REGEXP_REPLACE(address, '[^a-zA-Z0-9]', '', 'g')) AS site, COALESCE(applied_at, issued_at) AS d
               FROM private_leads WHERE address IS NOT NULL AND address <> '' AND COALESCE(applied_at, issued_at) IS NOT NULL),
         p AS (SELECT site, MIN(d) AS pd FROM k WHERE kind = 'plan' GROUP BY site),
         m AS (SELECT site, MIN(d) AS md FROM k WHERE kind <> 'plan' GROUP BY site)
    SELECT (m.md - p.pd)::int AS d FROM p JOIN m USING (site) WHERE m.md > p.pd`) as { d: number }[];
  say("early plan to first permit at the same address", b.map((r) => r.d));
  const c = (await sql()`SELECT source, status, COALESCE(applied_at, issued_at)::text AS day FROM private_leads WHERE source LIKE 'tx_tabs_%' AND status ~ 'work starts [0-9]+/[0-9]+/[0-9]{4}'`) as { source: string; status: string; day: string | null }[];
  const tx: number[] = [];
  for (const r of c) {
    const m = /work starts (\d+)\/(\d+)\/(\d{4})/.exec(r.status);
    if (!m || !r.day) continue;
    const d = Math.round((Date.UTC(Number(m[3]), Number(m[1]) - 1, Number(m[2])) - Date.parse(`${r.day}T00:00:00Z`)) / 86400000);
    if (d > 0 && d < 1500) tx.push(d);
  }
  say("Texas registry, registered to the stated work start", tx);
  const total = (await sql()`SELECT COUNT(*)::int AS n, COUNT(*) FILTER (WHERE kind = 'plan')::int AS plans, COUNT(*) FILTER (WHERE kind <> 'plan' AND issued_at IS NULL)::int AS filed_not_issued FROM private_leads`) as { n: number; plans: number; filed_not_issued: number }[];
  console.log(`LEAD whole list: ${total[0]?.n ?? 0} records | early plans ${total[0]?.plans ?? 0} | permits filed and not yet issued ${total[0]?.filed_not_issued ?? 0}`);
}

/** REPORT=buyer-delivery (2026-12-28): for each active private subscriber, when they started and whether a list has gone out. No email address is printed. Writes nothing. */
async function buyerDelivery(): Promise<void> {
  const rows = (await sql()`SELECT plan, billing, markets, trade, status, started_at::text AS started, last_sent_at::text AS sent FROM private_subscribers WHERE started_at >= NOW() - INTERVAL '3 days' ORDER BY started_at DESC LIMIT 10`) as { plan: string; billing: string | null; markets: unknown; trade: string | null; status: string; started: string; sent: string | null }[];
  console.log(`DELIVERY ${rows.length} subscribers started in the last 3 days`);
  for (const r of rows) console.log(`DELIVERY ${r.plan} | ${r.billing ?? ""} | ${JSON.stringify(r.markets)} | ${r.trade ?? ""} | ${r.status} | started ${r.started} | list sent ${r.sent ?? "NOT YET"}`);
}

/**
 * REPORT=welcome-buyer (2026-12-28, owner: "ask the new subscriber for feedback if they win a bid", "and welcome them").
 * Sends one personal welcome note to each private subscriber who started in the last 12 hours. SOURCE=send sends;
 * anything else only counts. No email address is printed. Run once by hand.
 */
async function welcomeBuyer(): Promise<void> {
  const rows = (await sql()`SELECT email, markets, trade, billing FROM private_subscribers WHERE status = 'active' AND started_at >= NOW() - INTERVAL '12 hours' ORDER BY started_at DESC LIMIT 3`) as { email: string; markets: unknown; trade: string | null; billing: string | null }[];
  const send = (process.env.SOURCE ?? "").trim() === "send";
  console.log(`WELCOME ${rows.length} new subscribers in the last 12 hours; ${send ? "sending" : "dry run"}`);
  if (!send) return;
  const { Resend } = await import("resend");
  const resend = new Resend(process.env.RESEND_API_KEY);
  let ok = 0;
  for (const r of rows) {
    const market = String(Array.isArray(r.markets) ? r.markets[0] ?? "" : r.markets ?? "").split(",")[0].trim() || "your city";
    const trade = (r.trade ?? "").trim();
    const text = [
      "Hello,",
      "",
      `I'm Nathaniel. I started Contrax and I run it myself, and I wanted to thank you personally for trying the ${market} list. You are one of our very first Private Projects customers, and that means a lot to me.`,
      "",
      "Your list and its spreadsheet went out the minute you paid. If they have not reached you, check your spam folder, then reply to this email and I will send them by hand.",
      "",
      `Two things that may help you get more from it${trade ? ` as a ${trade} contractor` : ""}:`,
      "",
      "1. Each project shows its stage. The ones marked \"Permit filed\" have not been issued yet, so the trades may still be open.",
      market === "Raleigh" ? "2. A contractor is named on about half of the Raleigh projects. Where one is named, that is who to call first." : "2. Where the record names a contractor or an owner, that is who to call first.",
      "",
      "Now one favor. If a project on this list leads to a bid, a job, or even one useful conversation, would you reply and tell me? And if the list is not what you expected, I want to hear that just as much. I read every reply myself, and what you tell me will shape what we build next.",
      "",
      `Your pass runs 14 days. Anything new in ${market} during that time reaches you by email on Monday.`,
      "",
      "Thank you,",
      "Nathaniel",
      "Contrax",
      "203 Homestead Dr, Colonial Heights, VA 23834",
    ].join("\n");
    const out = await resend.emails.send({ from: "Nathaniel at Contrax <hello@contrax.company>", to: [r.email], replyTo: OWNER_INBOX, subject: "Welcome to Contrax, and one favor", text });
    if (!out.error) ok++;
    else console.log(`WELCOME send failed: ${out.error.message}`);
  }
  console.log(`WELCOME sent ${ok} of ${rows.length}`);
}

/** REPORT=mail-status (2026-12-28): what the email service says happened to the newest emails. Subjects and outcomes only; no address is printed. */
async function mailStatus(): Promise<void> {
  const r = await fetch("https://api.resend.com/emails?limit=25", { headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` } });
  const body = (await r.json().catch(() => null)) as { data?: { subject?: string; last_event?: string; created_at?: string; from?: string }[]; message?: string } | null;
  console.log(`MAIL http ${r.status} ${body?.message ?? ""}`);
  for (const e of body?.data ?? []) console.log(`MAIL ${e.created_at} | ${e.last_event} | ${e.from} | ${e.subject}`);
}

/** REPORT=buyer-path (2026-12-28): the pages each new private list buyer saw before paying. No email, no ip. */
async function buyerPath(): Promise<void> {
  const db = sql();
  const starts = (await db`SELECT visitor_id, label, created_at::text AS at FROM funnel_events WHERE event_name = 'private_checkout_start' AND created_at >= NOW() - INTERVAL '36 hours' ORDER BY created_at`) as { visitor_id: string | null; label: string | null; at: string }[];
  console.log(`PATH ${starts.length} checkout starts in 36 hours`);
  for (const st of starts) {
    console.log(`PATH start ${st.at} | ${st.label} | visitor ${st.visitor_id ? "known" : "unknown"}`);
    const views = (st.visitor_id
      ? await db`SELECT path, referrer, source, medium, campaign, created_at::text AS at FROM page_views WHERE visitor_id = ${st.visitor_id} ORDER BY created_at LIMIT 60`
      : await db`SELECT path, referrer, source, medium, campaign, created_at::text AS at FROM page_views WHERE ip = (SELECT ip FROM funnel_events WHERE event_name = 'private_checkout_start' AND created_at::text = ${st.at} LIMIT 1) AND ip IS NOT NULL AND created_at >= NOW() - INTERVAL '30 days' ORDER BY created_at LIMIT 60`) as Record<string, string | null>[];
    const fe = (await db`SELECT path, referrer, source, medium, campaign, (ip IS NOT NULL) AS has_ip FROM funnel_events WHERE event_name = 'private_checkout_start' AND created_at::text = ${st.at} LIMIT 1`) as Record<string, string | null>[];
    console.log(`PATH   start row ${JSON.stringify(fe[0] ?? {})}`);
    if (!st.visitor_id) { for (const v of views) console.log(`PATH   view ${v.at} | ${v.path} | ref ${(v.referrer ?? "").slice(0, 60)} | ${v.source ?? ""}/${v.medium ?? ""}/${v.campaign ?? ""}`); continue; }
    for (const v of views) console.log(`PATH   view ${v.at} | ${v.path} | ref ${(v.referrer ?? "").slice(0, 60)} | ${v.source ?? ""}/${v.medium ?? ""}/${v.campaign ?? ""}`);
    const ev = (await db`SELECT event_name, label, created_at::text AS at FROM funnel_events WHERE visitor_id = ${st.visitor_id} ORDER BY created_at LIMIT 60`) as Record<string, string | null>[];
    for (const e of ev) console.log(`PATH   event ${e.at} | ${e.event_name} | ${e.label ?? ""}`);
  }
}

/** REPORT=zip-count (2026-12-28, owner "yes"): how many projects carry a ZIP code in the address, by source, for the public area map. Counts only. */
async function zipCount(): Promise<void> {
  const rows = (await sql()`
    SELECT source, COUNT(*)::int AS n,
      COUNT(*) FILTER (WHERE address ~ '(^|[^0-9])[0-9]{5}(-[0-9]{4})?[^0-9]*$')::int AS zip,
      COUNT(DISTINCT SUBSTRING(address FROM '([0-9]{5})(-[0-9]{4})?[^0-9]*$'))::int AS zips,
      COUNT(*) FILTER (WHERE address IS NOT NULL AND address <> '')::int AS addr
    FROM private_leads GROUP BY source ORDER BY n DESC`) as { source: string; n: number; zip: number; zips: number; addr: number }[];
  const t = rows.reduce((a, r) => ({ n: a.n + r.n, zip: a.zip + r.zip, addr: a.addr + r.addr }), { n: 0, zip: 0, addr: 0 });
  console.log(`ZIP all: ${t.n} records, ${t.addr} with an address, ${t.zip} with a ZIP code`);
  for (const r of rows) console.log(`ZIP ${r.source} | ${r.n} | addr ${r.addr} | zip ${r.zip} | distinct zips ${r.zips}`);
}

/** REPORT=zip-points (2026-12-28): the Census Bureau's public center point for each ZIP code on the list, for the public area map. */
async function zipPoints(): Promise<void> {
  const have = (await sql()`SELECT DISTINCT SUBSTRING(address FROM '([0-9]{5})(-[0-9]{4})?[^0-9]*$') AS z FROM private_leads WHERE address ~ '(^|[^0-9])[0-9]{5}(-[0-9]{4})?[^0-9]*$'`) as { z: string | null }[];
  const want = new Set(have.map((r) => r.z).filter((z): z is string => Boolean(z)));
  const { execSync } = await import("node:child_process");
  const { writeFileSync } = await import("node:fs");
  let text = "";
  for (const y of ["2024", "2023"]) {
    const r = await fetch(`https://www2.census.gov/geo/docs/maps-data/data/gazetteer/${y}_Gazetteer/${y}_Gaz_zcta_national.zip`);
    console.log(`ZC census ${y} http ${r.status}`);
    if (!r.ok) continue;
    writeFileSync("/tmp/zcta.zip", Buffer.from(await r.arrayBuffer()));
    text = execSync("unzip -p /tmp/zcta.zip", { maxBuffer: 64 * 1024 * 1024 }).toString("utf8");
    break;
  }
  const lines = text.split(/\r?\n/);
  console.log(`ZC head ${lines[0]?.trim().replace(/\s+/g, " ")}`);
  let n = 0;
  const out: string[] = [];
  for (const l of lines.slice(1)) {
    const c = l.trim().split(/\t+|\s{2,}/).map((x) => x.trim());
    if (c.length < 3 || !want.has(c[0])) continue;
    out.push(`${c[0]}:${Number(c[c.length - 2]).toFixed(3)}:${Number(c[c.length - 1]).toFixed(3)}`);
    n++;
  }
  console.log(`ZC matched ${n} of ${want.size}`);
  for (let i = 0; i < out.length; i += 40) console.log(`ZCD ${out.slice(i, i + 40).join(",")}`);
}

/** REPORT=mke-probe (2026-12-28): reads Milwaukee's permit file once and prints its shape: header, date range, permit types. Writes nothing. */
async function mkeProbe(): Promise<void> {
  const { csvRowReader } = await import("~/lib/private-leads");
  const MILWAUKEE_FILE = "https://data.milwaukee.gov/dataset/9bada2e0-fad5-4545-8674-1b2c8c4e9f2f/resource/828e9630-d7cb-42e4-960e-964eae916397/download/buildingpermits.csv";
  const r = await fetch(MILWAUKEE_FILE, { headers: { "User-Agent": "ContraxBot/1.0 (+https://www.contrax.company/about; contrax.companyllc@gmail.com)" }, redirect: "follow" });
  console.log(`MKE status ${r.status} ${r.headers.get("content-type")} ${r.headers.get("last-modified")}`);
  if (!r.ok || !r.body) return;
  let n = 0; let keys = ""; const samples: string[] = []; const types = new Map<string, number>(); const years = new Map<string, number>(); let maxO = ""; let maxI = "";
  const iso = (v: string) => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(v); return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : v.slice(0, 10); };
  const reader = csvRowReader((rec) => {
    n++;
    if (n === 1) keys = Object.keys(rec).join(" | ");
    const o = rec["date opened"] ?? "", i = rec["date issued"] ?? "";
    if (n <= 3) samples.push(`opened=[${o}] issued=[${i}] type=[${rec["permit type"]}] cost=[${rec["construction total cost"]}]`);
    const oi = iso(o), ii = iso(i);
    if (/^\d{4}-/.test(oi) && oi > maxO) maxO = oi;
    if (/^\d{4}-/.test(ii) && ii > maxI) maxI = ii;
    years.set(oi.slice(0, 4), (years.get(oi.slice(0, 4)) ?? 0) + 1);
    if (oi >= "2026-09-01" || ii >= "2026-09-01") types.set(rec["permit type"] ?? "", (types.get(rec["permit type"] ?? "") ?? 0) + 1);
  });
  const dec = new TextDecoder(); const st = r.body.getReader();
  let crs = 0; for (;;) { const { done, value } = await st.read(); if (done) break; const t = dec.decode(value, { stream: true }); crs += (t.match(/\r(?!\n)/g) ?? []).length; reader.push(t.replace(/\r\n?/g, "\n")); }
  console.log(`MKE bare returns ${crs}`);
  reader.push(dec.decode()); reader.end();
  console.log(`MKE rows ${n} | newest opened ${maxO} | newest issued ${maxI}`);
  console.log(`MKE keys ${keys}`);
  for (const x of samples) console.log(`MKE sample ${x}`);
  console.log(`MKE years ${[...years].sort().slice(-8).map(([k, v]) => `${k}:${v}`).join(" ")}`);
  console.log(`MKE types since Sep 1: ${[...types].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, v]) => `${k}:${v}`).join(" ; ")}`);
}

/** REPORT=fargo-probe (2026-12-28): opens Fargo's public "Open Data" page and presses its own View button for each report, with no account. Prints the shape of what comes back. Writes nothing. Stops at any refusal. */
async function fargoProbe(): Promise<void> {
  const UA = "ContraxBot/1.0 (+https://www.contrax.company/about; contrax.companyllc@gmail.com)";
  const url = "https://permits.fargond.gov/Dashboard.aspx";
  const strip = (h: string) => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " | ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/(\s*\|\s*)+/g, " | ").replace(/\s+/g, " ");
  const first = await fetch(url, { headers: { "User-Agent": UA } });
  const html = await first.text();
  const cookie = (first.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
  console.log(`FARGO page ${first.status} ${html.length} chars`);
  if (!first.ok) return;
  const hidden = [...html.matchAll(/<input[^>]*type="hidden"[^>]*>/gi)].map((m) => [/name="([^"]*)"/.exec(m[0])?.[1] ?? "", /value="([^"]*)"/.exec(m[0])?.[1] ?? ""] as const).filter(([n]) => n);
  const buttons = [...html.matchAll(/<input[^>]*type="submit"[^>]*>/gi)].map((m) => [/name="([^"]*)"/.exec(m[0])?.[1] ?? "", /value="([^"]*)"/.exec(m[0])?.[1] ?? ""] as const);
  console.log(`FARGO buttons ${buttons.map(([n, v]) => `${v}=${n}`).join(" ; ")}`);
  for (const [name, value] of buttons.filter(([n, v]) => /viewReportBtn/.test(n) && v === "View").slice(0, 2)) {
    const body = new URLSearchParams();
    for (const [n, v] of hidden) body.set(n, v.replace(/&amp;/g, "&").replace(/&#43;/g, "+").replace(/&#x2B;/gi, "+"));
    body.set(name, value);
    const r = await fetch(url, { method: "POST", headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded", ...(cookie ? { Cookie: cookie } : {}) }, body, redirect: "follow" });
    const t = await r.text();
    const text = strip(t);
    const at = text.search(/Permit (Number|No|#)|Issued Date|Issue Date|Address/i);
    console.log(`FARGO ${name} -> ${r.status} ${r.url} ${r.headers.get("content-type")} ${t.length} chars, rows ${(t.match(/<tr/gi) ?? []).length}, login ${/Log in to continue|Password/i.test(text.slice(0, 3000)) && !/<tr/i.test(t)}`);
    console.log(`FARGO> ${text.slice(Math.max(0, at - 200), Math.max(0, at - 200) + 3500)}`);
    const trs = [...t.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((m) => [...m[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => c[1].replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim()));
    console.log(`FARGO head ${JSON.stringify(trs[0])} cells ${trs[1]?.length}`);
    const tally = new Map<string, number>();
    const isPermits = /buildingPrmt/.test(r.url);
    for (const c of trs.slice(1)) { const k = isPermits ? `${c[1]} / ${c[7]} / ${(c[0] ?? "").split("-").pop()} / ${Number(c[6]) >= 50000 ? "50k+" : "small"}` : `${c[3]} / ${(c[0] ?? "").split("-").pop()} / 20${(c[2] ?? "").slice(-2)}`; tally.set(k, (tally.get(k) ?? 0) + 1); }
    console.log(`FARGO tally ${[...tally].sort((a, b) => b[1] - a[1]).slice(0, 70).map(([k, v]) => `${k}: ${v}`).join(" ; ")}`);
    if (isPermits) for (const c of trs.slice(1).filter((c) => Number(c[6]) >= 50000).slice(0, 25)) console.log(`FARGO row ${JSON.stringify(c)}`);
    console.log(`FARGO raw row ${(/<tr[^>]*>[\s\S]*?<\/tr>/gi.exec(t.slice(t.search(/<tbody/i))) ?? [""])[0].replace(/\s+/g, " ").slice(0, 900)}`);
  }
}

/** REPORT=madison-probe (2026-12-28): opens Madison's public "Permits Issued Over 500K" report page, asks for a date range with the page's own View Report button, and prints what comes back. No account. Writes nothing. */
async function madisonProbe(): Promise<void> {
  const UA = "ContraxBot/1.0 (+https://www.contrax.company/about; contrax.companyllc@gmail.com)";
  const name = (process.env.LOCALITY ?? "").trim() || "Permits Issued Over 500K";
  const url = `https://cityreports.cityofmadison.com/CityReports/ReportViewer/ReportViewer/?ReportPath=/Web%20Access/Building/Permits/${encodeURIComponent(name)}`;
  const first = await fetch(url, { headers: { "User-Agent": UA } });
  const html = await first.text();
  const cookie = (first.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
  console.log(`MADISON page ${first.status} ${html.length} chars cookie ${cookie ? "yes" : "no"}`);
  if (!first.ok) return;
  const un = (v: string) => v.replace(/&amp;/g, "&").replace(/&#43;|&#x2B;/gi, "+").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  const body = new URLSearchParams();
  for (const m of html.matchAll(/<input[^>]*type="hidden"[^>]*>/gi)) { const n = /name="([^"]*)"/.exec(m[0])?.[1]; if (n) body.set(n, un(/value="([^"]*)"/.exec(m[0])?.[1] ?? "")); }
  console.log(`MADISON params ${[...html.matchAll(/<(label|span)[^>]*for="[^"]*"[^>]*>([^<]*)</gi)].map((m) => m[2]).join(" | ")} ; checkboxes ${[...html.matchAll(/<input[^>]*type="checkbox"[^>]*>/gi)].map((m) => m[0].slice(0, 200)).join(" ;; ")}`);
  body.set("ctl00$MainContent$rvSiteMapping$ctl08$ctl03$txtValue", "9/1/2026");
  body.set("ctl00$MainContent$rvSiteMapping$ctl08$ctl05$txtValue", "12/28/2026");
  for (const m of html.matchAll(/<select[^>]*name="([^"]*)"[^>]*>([\s\S]*?)<\/select>/gi)) {
    const opts = [...m[2].matchAll(/<option[^>]*value="([^"]*)"[^>]*>([^<]*)</gi)].map((o) => [o[1], o[2].trim()] as const);
    console.log(`MADISON select ${m[1]} options ${opts.map(([v, t]) => `${v}=${t}`).join(" ; ")}`);
    const all = opts.find(([, t]) => /^all$/i.test(t));
    if (all) body.set(m[1], all[0]);
  }
  console.log(`MADISON textboxes ${[...html.matchAll(/<input[^>]*type="text"[^>]*>/gi)].map((m) => /name="([^"]*)"/.exec(m[0])?.[1]).join(" ; ")}`);
  body.set("ctl00$MainContent$rvSiteMapping$ctl08$ctl00", "View Report");
  const r = await fetch(url, { method: "POST", headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded", ...(cookie ? { Cookie: cookie } : {}) }, body, redirect: "follow" });
  const t = await r.text();
  const text = t.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " | ").replace(/&nbsp;/g, " ").replace(/(\s*\|\s*)+/g, " | ").replace(/\s+/g, " ");
  console.log(`MADISON post ${r.status} ${t.length} chars`);
  console.log(`MADISON export ${(/"ExportUrlBase":"([^"]*)"/.exec(t)?.[1] ?? "none").slice(0, 400)}`);
  console.log(`MADISON session ${(/ReportSession=([a-z0-9]+)/i.exec(t)?.[1] ?? "none")} control ${(/ControlID=([a-f0-9]+)/i.exec(t)?.[1] ?? "none")}`);
  const at = text.search(/Permit|Address|Contractor/i);
  console.log(`MADISON> ${text.slice(Math.max(0, at - 100), Math.max(0, at - 100) + 3000)}`);
  const exp = /"ExportUrlBase":"([^"]*)"/.exec(t)?.[1];
  if (exp) {
    const eu = new URL(exp.replace(/\\u0026/g, "&").replace(/\\\//g, "/") + "CSV", url).toString();
    const e = await fetch(eu, { headers: { "User-Agent": UA, ...(cookie ? { Cookie: cookie } : {}) } });
    const et = await e.text();
    console.log(`MADISON csv ${e.status} ${e.headers.get("content-type")} ${et.length} chars lines ${et.split("\n").length}`);
    console.log(`MADISON csv> ${et.slice(0, 700).replace(/\r?\n/g, " ¶ ")}`);
    const { csvRowReader } = await import("~/lib/private-leads");
    const tally = new Map<string, number>(); let n = 0; let newest = ""; let withCo = 0;
    const rd = csvRowReader((rec) => {
      const id = (rec["permitnumber"] ?? rec["b1_alt_id"] ?? "").trim();
      if (!/^[A-Z]+-\d{4}-\d+$/.test(id)) return;
      n++;
      const cost = Number((rec["estcost"] ?? rec["textbox9"] ?? "").replace(/[^0-9.]/g, "")) || 0;
      const k = `${id.split("-")[0]} / ${rec["reportable_data1"] ?? rec["reportable_data"]} / ${cost >= 500000 ? "500k+" : cost >= 50000 ? "50k+" : "small"}`;
      tally.set(k, (tally.get(k) ?? 0) + 1);
      const d = rec["issuance_date"] ?? ""; const iso = `${d.slice(6, 10)}-${d.slice(0, 2)}-${d.slice(3, 5)}`; if (iso > newest) newest = iso;
      const co = (rec["business_name"] ?? rec["contractorbusiness"] ?? "").trim(); if (co && co !== "OWNER") withCo++;
    });
    rd.push(et.replace(/^\uFEFF/, "")); rd.end();
    console.log(`MADISON rows ${n} newest ${newest} with builder ${withCo}`);
    console.log(`MADISON tally ${[...tally].sort((x, y) => y[1] - x[1]).filter(([k]) => !/ small$/.test(k)).map(([k, v]) => `${k}: ${v}`).join(" ; ")}`);
  }
}

/** REPORT=post-pick (2026-12-28): prints recent projects in a place with their size, value and dates (no names, no street) so a post can describe one real job. LOCALITY = place words. Writes nothing. */
async function postPick(): Promise<void> {
  const place = `%${(process.env.LOCALITY ?? "miami").trim().toLowerCase()}%`;
  const rows = (await sql()`
    SELECT source, kind, title, value::text AS value, sqft::text AS sqft, status, applied_at::text AS applied, issued_at::text AS issued,
           (contractor IS NOT NULL) AS has_builder, substring(address from '[0-9]{5}') AS zip
    FROM private_leads
    WHERE LOWER(locality) LIKE ${place} AND COALESCE(issued_at, applied_at) >= CURRENT_DATE - 75 AND COALESCE(value, 0) >= 300000
    ORDER BY (sqft IS NOT NULL) DESC, COALESCE(issued_at, applied_at) DESC LIMIT 45
  `) as Record<string, string | null>[];
  console.log(`PICK ${rows.length} rows`);
  for (const r of rows) console.log(`PICK ${r.source} | ${r.kind} | ${(r.title ?? "").slice(0, 110)} | $${Math.round(Number(r.value))} | sqft ${r.sqft ?? "-"} | ${r.status ?? ""} | applied ${r.applied ?? "-"} | issued ${r.issued ?? "-"} | builder ${r.has_builder} | zip ${r.zip ?? "-"}`);
}

/** REPORT=geocode-probe (2026-12-28): sends a few stored street addresses to the US Census Bureau's public batch address lookup and prints how many matched. Writes nothing. */
async function geocodeProbe(): Promise<void> {
  const rows = (await sql()`SELECT DISTINCT ON (source) source, ref, address FROM private_leads WHERE address IS NOT NULL AND address ~ '^[0-9]' ORDER BY source, last_seen DESC LIMIT 40`) as { source: string; ref: string; address: string }[];
  const parse = (a: string) => { const p = a.split(",").map((x) => x.trim()); const last = p[p.length - 1] ?? ""; const m = /^([A-Z]{2})(?:\s+(\d{5}))?/.exec(last); return m && p.length >= 3 ? { street: p.slice(0, -2).join(" "), city: p[p.length - 2], state: m[1], zip: m[2] ?? "" } : null; };
  const lines = rows.map((r, i) => { const a = parse(r.address); return a ? `${i},"${a.street.replace(/"/g, "")}","${a.city}",${a.state},${a.zip}` : null; }).filter(Boolean) as string[];
  console.log(`GEO asking ${lines.length} of ${rows.length} (rest did not parse)`);
  const form = new FormData();
  form.set("addressFile", new Blob([lines.join("\n")], { type: "text/csv" }), "a.csv");
  form.set("benchmark", "Public_AR_Current");
  const r = await fetch("https://geocoding.geo.census.gov/geocoder/locations/addressbatch", { method: "POST", body: form, signal: AbortSignal.timeout(120000) });
  const t = await r.text();
  const out = t.split("\n").filter(Boolean);
  const hit = out.filter((l) => /,"Match",/.test(l));
  console.log(`GEO status ${r.status} lines ${out.length} matched ${hit.length}`);
  for (const l of out.slice(0, 40)) { const c = l.split('","'); const i = Number(l.split(",")[0].replace(/"/g, "")); console.log(`GEO ${rows[i]?.source} | ${c[1] ?? ""} | ${c[2] ?? ""} | ${(/"(-?\d+\.\d+,-?\d+\.\d+)"/.exec(l)?.[1]) ?? ""}`); }
}

/** REPORT=pin-gaps (2026-12-28): which feeds have projects without a map point, with one sample address each (logs only). */
async function pinGaps(): Promise<void> {
  const rows = (await sql()`SELECT source, COUNT(*)::int AS n, COUNT(*) FILTER (WHERE lat IS NOT NULL)::int AS placed, COUNT(*) FILTER (WHERE address IS NULL)::int AS none, (ARRAY_AGG(address) FILTER (WHERE lat IS NULL AND address IS NOT NULL))[1:2] AS samples FROM private_leads GROUP BY source ORDER BY COUNT(*) FILTER (WHERE lat IS NULL) DESC`) as { source: string; n: number; placed: number; none: number; samples: string[] | null }[];
  for (const r of rows) console.log(`GAP ${r.source} | ${r.n} rows | ${r.placed} placed | ${r.none} no address | ${(r.samples ?? []).join(" ;; ").slice(0, 170)}`);
}

/** REPORT=traffic (2026-12-29): where people landed in the last 24 and 48 hours, crawlers left out. Counts only. */
async function trafficReport(): Promise<void> {
  const human = `NOT COALESCE((${BOT_EXCLUSION_SQL}), false)`;
  const fb = `(lower(COALESCE(referrer, '')) LIKE '%facebook%' OR lower(COALESCE(source, '')) LIKE '%facebook%' OR lower(COALESCE(source, '')) = 'fb')`;
  const rows = (await sql()`
    SELECT split_part(path, '?', 1) AS page,
           COUNT(DISTINCT COALESCE(visitor_id, ip)) FILTER (WHERE created_at >= NOW() - INTERVAL '24 hours')::int AS d1,
           COUNT(DISTINCT COALESCE(visitor_id, ip))::int AS d2,
           COUNT(DISTINCT COALESCE(visitor_id, ip)) FILTER (WHERE ${sql().unsafe(fb)})::int AS fb
    FROM page_views WHERE created_at >= NOW() - INTERVAL '48 hours' AND ${sql().unsafe(human)}
    GROUP BY 1 ORDER BY 3 DESC LIMIT 30`) as { page: string; d1: number; d2: number; fb: number }[];
  for (const r of rows) console.log(`TRAFFIC ${r.page} | 24h ${r.d1} | 48h ${r.d2} | from Facebook ${r.fb}`);
  const hours = (await sql()`
    SELECT to_char(date_trunc('hour', created_at AT TIME ZONE 'America/New_York'), 'MM-DD HH24') AS h, COUNT(DISTINCT COALESCE(visitor_id, ip))::int AS n
    FROM page_views WHERE created_at >= NOW() - INTERVAL '30 hours' AND ${sql().unsafe(human)} GROUP BY 1 ORDER BY 1`) as { h: string; n: number }[];
  console.log(`TRAFFIC by hour (ET): ${hours.map((x) => `${x.h}:${x.n}`).join(" ")}`);
}

/** REPORT=url-probe (2026-12-28): read public open-data addresses given in LOCALITY (separated by " | ") and print status and the start of each answer, to test a new source. Plain GET, honest user agent, no retries, no workarounds. */
async function urlProbe(): Promise<void> {
  const urls = (process.env.LOCALITY ?? "").split(" | ").map((u) => u.trim()).filter((u) => /^https:\/\//.test(u)).slice(0, 12);
  const cut = Number(process.env.SOURCE) > 0 ? Number(process.env.SOURCE) : 900;
  for (const u of urls) {
    try {
      const r = await fetch(u, { headers: { "User-Agent": "ContraxBot/1.0 (+https://www.contrax.company/about; contrax.companyllc@gmail.com)", Accept: "application/json,text/plain,*/*" }, signal: AbortSignal.timeout(25000) });
      const t = (await r.text()).replace(/\s+/g, " ");
      console.log(`PROBE ${r.status} ${r.headers.get("content-type") ?? ""} ${t.length} chars | ${u}`);
      console.log(`PROBE> ${t.slice(0, cut)}`);
    } catch (e) {
      console.log(`PROBE fail ${(e as Error).message} | ${u}`);
    }
  }
}

/** REPORT=tabs-probe (2026-12-27): opens a few Texas registry project pages and prints their text, to see the page layout and find the newest project number. Writes nothing. */
async function tabsProbe(): Promise<void> {
  const nums = (process.env.LOCALITY ?? "5185").split(",").map((x) => x.trim()).filter(Boolean);
  for (const n of nums) {
    const url = `https://www.tdlr.texas.gov/TABS/Projects/TABS2027${n.padStart(6, "0")}`;
    try {
      const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; ContraxBot/1.0; +https://www.contrax.company)" } });
      const html = await res.text();
      const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, "\n").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").split("\n").map((x) => x.trim()).filter(Boolean);
      const at = text.findIndex((x) => /Project Details|Project #/i.test(x));
      const found = !text.some((x) => /Project Not Found/i.test(x));
      console.log(`TABSPROBE ${n} status=${res.status} bytes=${html.length} found=${found}`);
      if (found && n === nums[0]) for (const line of text.slice(Math.max(0, at), at + 120)) console.log(`TABSPROBE | ${line.slice(0, 160)}`);
      else if (found) console.log(`TABSPROBE ${n} ${text.slice(Math.max(0, at), at + 12).join(" / ").slice(0, 300)}`);
      if (n === nums[0]) { const i = html.indexOf("Estimated Cost"); console.log(`TABSPROBE html ${html.slice(Math.max(0, i - 300), i + 400).replace(/\s+/g, " ")}`); }
    } catch (e) { console.log(`TABSPROBE ${n} error ${(e as Error).message}`); }
    await new Promise((r) => setTimeout(r, 700));
  }
}

/**
 * REPORT=sales-desk (2026-12-26): the morning sales desk's counts for the last 24 hours and 7 days.
 * Counts only, printed to the log: no email address or name is ever printed, and nothing is emailed.
 */
async function salesDesk(): Promise<void> {
  const samples = (await sql()`
    SELECT market, trade, COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '24 hours')::int AS day, COUNT(*)::int AS week
    FROM job_samples WHERE created_at >= NOW() - INTERVAL '7 days' GROUP BY 1, 2 ORDER BY 4 DESC`.catch(() => [])) as { market: string; trade: string; day: number; week: number }[];
  console.log(`SALESDESK samples asked for: ${samples.reduce((a, r) => a + r.day, 0)} in 24 hours, ${samples.reduce((a, r) => a + r.week, 0)} in 7 days`);
  for (const r of samples) console.log(`SALESDESK sample | ${r.market} | ${r.trade || "(no trade)"} | 24h ${r.day} | 7d ${r.week}`);
  const bought = (await sql()`
    SELECT COUNT(*)::int AS n FROM job_samples j
    WHERE EXISTS (SELECT 1 FROM private_subscribers p WHERE lower(p.email) = lower(j.email) AND p.started_at >= j.created_at)`.catch(() => [{ n: 0 }])) as { n: number }[];
  console.log(`SALESDESK sample askers who later bought (all time): ${bought[0]?.n ?? 0}`);
  const subs = (await sql()`
    SELECT plan, billing, markets, trade, status, to_char(started_at AT TIME ZONE 'America/New_York', 'MM-DD HH24:MI') AS at,
           (started_at >= NOW() - INTERVAL '24 hours') AS today
    FROM private_subscribers WHERE started_at >= NOW() - INTERVAL '7 days' ORDER BY started_at DESC`) as Record<string, string | boolean>[];
  console.log(`SALESDESK new buyers: ${subs.filter((r) => r.today).length} in 24 hours, ${subs.length} in 7 days`);
  for (const r of subs) console.log(`SALESDESK buyer | ${r.at} ET | ${r.plan} | ${r.billing} | ${r.markets} | ${r.trade || "(no trade)"} | ${r.status}`);
  const active = (await sql()`SELECT plan, COUNT(*)::int AS n FROM private_subscribers WHERE status = 'active' GROUP BY 1 ORDER BY 2 DESC`) as { plan: string; n: number }[];
  console.log(`SALESDESK active now: ${active.map((r) => `${r.plan} ${r.n}`).join(", ") || "none"}`);
  try {
    const human = `NOT COALESCE((${BOT_EXCLUSION_SQL}), false)`;
    const v = (await sql()`
      SELECT COUNT(DISTINCT COALESCE(visitor_id, ip))::int AS visitors,
             COUNT(DISTINCT COALESCE(visitor_id, ip)) FILTER (WHERE path LIKE '/private-projects%')::int AS list_page,
             COUNT(DISTINCT COALESCE(visitor_id, ip)) FILTER (WHERE lower(COALESCE(referrer, '')) LIKE '%facebook%' OR lower(COALESCE(source, '')) LIKE '%facebook%' OR lower(COALESCE(source, '')) = 'fb')::int AS facebook,
             COUNT(DISTINCT COALESCE(visitor_id, ip)) FILTER (WHERE lower(COALESCE(referrer, '')) LIKE '%google%' OR lower(COALESCE(source, '')) LIKE '%google%')::int AS google
      FROM page_views WHERE created_at >= NOW() - INTERVAL '24 hours' AND ${sql().unsafe(human)}`) as Record<string, number>[];
    console.log(`SALESDESK visitors in 24 hours (crawlers left out): ${v[0].visitors}; saw the list page ${v[0].list_page}; from Facebook ${v[0].facebook}; from Google ${v[0].google}`);
  } catch (e) {
    console.log(`SALESDESK visitors: could not be counted (${String(e).slice(0, 120)})`);
  }
}

/** REPORT=visitors-today: every visitor of the last 24 hours that the console counts as a person, with what would give a bot away. */
async function visitorsToday(): Promise<void> {
  const human = `NOT COALESCE((${BOT_EXCLUSION_SQL}), false)`;
  const rows = (await sql()`
    SELECT COALESCE(visitor_id, ip) AS who, MAX(city) AS city, MAX(region) AS region,
           regexp_replace(MAX(ip), '\\.[0-9]+$', '.x') AS net, MAX(user_agent) AS ua,
           COUNT(*)::int AS hits, COUNT(DISTINCT path)::int AS paths, COUNT(DISTINCT ip)::int AS ips,
           MIN(created_at) AS first_at, MAX(created_at) AS last_at,
           MAX(referrer) FILTER (WHERE referrer NOT LIKE '%contrax.company%') AS ref,
           (ARRAY_AGG(path ORDER BY created_at))[1:4] AS trail, BOOL_OR(user_id IS NOT NULL) AS signed
    FROM page_views WHERE created_at >= NOW() - INTERVAL '24 hours' AND ${sql().unsafe(human)}
    GROUP BY 1 ORDER BY MIN(created_at)`) as Record<string, unknown>[];
  console.log(`VT ${rows.length} visitors counted as people in 24 hours`);
  for (const r of rows) {
    const secs = Math.round((new Date(String(r.last_at)).getTime() - new Date(String(r.first_at)).getTime()) / 1000);
    console.log(`VT ${String(r.first_at).slice(0, 16)} | ${r.city ?? "?"}, ${r.region ?? "?"} | ${r.net} | hits ${r.hits} paths ${r.paths} ips ${r.ips} span ${secs}s | signed ${r.signed} | ref ${String(r.ref ?? "-").slice(0, 60)} | ${(r.trail as string[]).join(" > ").slice(0, 120)} | ${String(r.ua ?? "").slice(0, 150)}`);
  }
}

/** REPORT=funnel-week: seven days of real visitors by where they got to, plus every funnel event name seen. */
async function funnelWeek(): Promise<void> {
  const human = `NOT COALESCE((${BOT_EXCLUSION_SQL}), false)`;
  const v = (await sql()`
    SELECT COUNT(DISTINCT w)::int AS all_v,
      COUNT(DISTINCT w) FILTER (WHERE path = '/')::int AS home,
      COUNT(DISTINCT w) FILTER (WHERE path LIKE '/projects/%')::int AS city,
      COUNT(DISTINCT w) FILTER (WHERE path LIKE '/private-projects%')::int AS list,
      COUNT(DISTINCT w) FILTER (WHERE path LIKE '/pricing%')::int AS pricing,
      COUNT(DISTINCT w) FILTER (WHERE path LIKE '/project-map%')::int AS map,
      COUNT(DISTINCT w) FILTER (WHERE path LIKE '/megaprojects%')::int AS mega,
      COUNT(DISTINCT w) FILTER (WHERE path LIKE '/bid/%')::int AS oldbid
    FROM (SELECT COALESCE(visitor_id, ip) AS w, path FROM page_views WHERE created_at >= NOW() - INTERVAL '7 days' AND ${sql().unsafe(human)}) x`) as Record<string, number>[];
  console.log(`FW visitors 7d ${JSON.stringify(v[0])}`);
  const multi = (await sql()`
    SELECT COUNT(*)::int AS n FROM (SELECT COALESCE(visitor_id, ip) AS w FROM page_views WHERE created_at >= NOW() - INTERVAL '7 days' AND ${sql().unsafe(human)} GROUP BY 1 HAVING COUNT(DISTINCT path) >= 2) x`) as { n: number }[];
  console.log(`FW visitors who opened two or more different pages: ${multi[0].n}`);
  const ev = (await sql()`SELECT event_name, COUNT(*)::int AS n, COUNT(DISTINCT COALESCE(visitor_id, ip))::int AS v FROM funnel_events WHERE created_at >= NOW() - INTERVAL '7 days' AND ${sql().unsafe(human)} GROUP BY 1 ORDER BY n DESC LIMIT 40`) as { event_name: string; n: number; v: number }[];
  for (const e of ev) console.log(`FW event ${e.event_name} | ${e.n} | visitors ${e.v}`);
  const co = (await sql()`SELECT event_name, COALESCE(label,'') AS label, created_at FROM funnel_events WHERE event_name IN ('private_checkout_start','private_checkout_left','private_projects_email_typed','private_projects_pay_click') AND created_at >= NOW() - INTERVAL '14 days' ORDER BY created_at`) as { event_name: string; label: string; created_at: string }[];
  for (const c of co) console.log(`FW co ${String(c.created_at).slice(0, 21)} | ${c.event_name} | ${c.label}`);
  const src = (await sql()`
    SELECT COALESCE(NULLIF(regexp_replace(regexp_replace(COALESCE(referrer,''), '^https?://(www\\.|m\\.|l\\.|lm\\.)?', ''), '[/?].*$', ''), ''), 'direct or unknown') AS host, COUNT(*)::int AS n
    FROM (SELECT DISTINCT ON (COALESCE(visitor_id, ip)) referrer FROM page_views WHERE created_at >= NOW() - INTERVAL '7 days' AND ${sql().unsafe(human)} ORDER BY COALESCE(visitor_id, ip), created_at) x GROUP BY 1 ORDER BY n DESC LIMIT 20`) as { host: string; n: number }[];
  for (const r of src) console.log(`FW source ${r.host} | ${r.n}`);
  const day = (await sql()`SELECT to_char(created_at AT TIME ZONE 'America/New_York', 'YYYY-MM-DD') AS d, COUNT(DISTINCT COALESCE(visitor_id, ip))::int AS n FROM page_views WHERE created_at >= NOW() - INTERVAL '7 days' AND ${sql().unsafe(human)} GROUP BY 1 ORDER BY 1`) as { d: string; n: number }[];
  console.log(`FW by day ${day.map((x) => `${x.d}=${x.n}`).join(" ")}`);
  const subs = (await sql()`SELECT COUNT(*)::int AS n FROM private_subscribers WHERE created_at >= NOW() - INTERVAL '7 days'`) as { n: number }[];
  console.log(`FW new private subscribers 7d: ${subs[0].n}`);
  const land = (await sql()`
    SELECT path, COUNT(*)::int AS n FROM (SELECT DISTINCT ON (COALESCE(visitor_id, ip)) path FROM page_views WHERE created_at >= NOW() - INTERVAL '7 days' AND ${sql().unsafe(human)} ORDER BY COALESCE(visitor_id, ip), created_at) x GROUP BY 1 ORDER BY n DESC LIMIT 15`) as { path: string; n: number }[];
  for (const l of land) console.log(`FW landed ${l.path} | ${l.n}`);
}

async function main() {
  if ((process.env.REPORT ?? "").trim().toLowerCase() === "funnel-week") return funnelWeek();
  if ((process.env.REPORT ?? "").trim().toLowerCase() === "visitors-today") return visitorsToday();
  if ((process.env.REPORT ?? "").trim().toLowerCase() === "find") return findProjects();
  if ((process.env.REPORT ?? "").trim().toLowerCase() === "mke-probe") return mkeProbe();
  if ((process.env.REPORT ?? "").trim().toLowerCase() === "fargo-probe") return fargoProbe();
  if ((process.env.REPORT ?? "").trim().toLowerCase() === "madison-probe") return madisonProbe();
  if ((process.env.REPORT ?? "").trim().toLowerCase() === "post-pick") return postPick();
  if ((process.env.REPORT ?? "").trim().toLowerCase() === "geocode-probe") return geocodeProbe();
  if ((process.env.REPORT ?? "").trim().toLowerCase() === "pin-gaps") return pinGaps();
  if ((process.env.REPORT ?? "").trim().toLowerCase() === "traffic") return trafficReport();
  if ((process.env.REPORT ?? "").trim().toLowerCase() === "url-probe") return urlProbe();
  if ((process.env.REPORT ?? "").trim().toLowerCase() === "zip-points") return zipPoints();
  if ((process.env.REPORT ?? "").trim().toLowerCase() === "zip-count") return zipCount();
  if ((process.env.REPORT ?? "").trim().toLowerCase() === "buyer-path") return buyerPath();
  if ((process.env.REPORT ?? "").trim().toLowerCase() === "mail-status") return mailStatus();
  if ((process.env.REPORT ?? "").trim().toLowerCase() === "welcome-buyer") return welcomeBuyer();
  if ((process.env.REPORT ?? "").trim().toLowerCase() === "buyer-delivery") return buyerDelivery();
  if ((process.env.REPORT ?? "").trim().toLowerCase() === "lead-time") return leadTime();
  if ((process.env.REPORT ?? "").trim().toLowerCase() === "audit") return auditRecords();
  if ((process.env.REPORT ?? "").trim().toLowerCase() === "tabs-probe") return tabsProbe();
  if ((process.env.REPORT ?? "").trim().toLowerCase() === "sales-desk") return salesDesk();
  if ((process.env.REPORT ?? "").trim().toLowerCase() === "permit-months") return permitMonths();
  if ((process.env.REPORT ?? "").trim().toLowerCase() === "builder-pages") return builderPages();
  if ((process.env.REPORT ?? "").trim().toLowerCase() === "names") {
    return names(Math.min(Math.max(Number(process.env.LIMIT) || 15, 1), 50));
  }
  if ((process.env.REPORT ?? "").trim().toLowerCase() === "builders") {
    return builders(clean(process.env.LOCALITY, 200), Math.min(Math.max(Number(process.env.LIMIT) || 25, 1), 100));
  }
  const source = clean(process.env.SOURCE, 40);
  const locality = clean(process.env.LOCALITY, 200);
  const kind = clean(process.env.KIND, 10);
  const limit = Math.min(Math.max(Number(process.env.LIMIT) || 60, 1), 200);
  const places = locality ? locality.split(",").map((x) => `%${x.trim().toLowerCase()}%`).filter((x) => x.length > 2) : [];
  const rows = (await sql()`
    SELECT source, kind, locality, title, address, value::text AS value, status, applied_at::text AS applied, issued_at::text AS issued,
           owner, contractor, contractor_phone AS phone, designer, ref
    FROM private_leads
    WHERE (${source} = '' OR source = ${source})
      AND (${kind} = '' OR kind = ${kind})
      AND (${places.length} = 0 OR LOWER(locality) LIKE ANY(${places}::text[]))
    ORDER BY COALESCE(applied_at, issued_at) DESC NULLS LAST, value DESC NULLS LAST
    LIMIT ${limit}
  `) as Record<string, string | null>[];
  const line = (r: Record<string, string | null>) =>
    [r.locality, r.kind, r.title, r.address, r.value ? `$${Math.round(Number(r.value))}` : "", r.status, r.applied ?? r.issued, r.owner, r.contractor, r.phone, r.designer, r.ref, r.source].map((x) => (x ?? "").replace(/\s*\|\s*/g, " / ")).join(" | ");
  const text = ["locality | kind | project | address | value | status | date | owner | contractor | phone | architect or engineer | ref | source", ...rows.map(line)].join("\n");
  const subject = `Private leads export: ${rows.length} rows${source ? `, ${source}` : ""}${locality ? `, ${locality}` : ""}${kind ? `, ${kind}` : ""}`;
  const ok = await sendBasicEmail({ to: OWNER_INBOX, subject, text, html: `<pre style="font:12px monospace;white-space:pre-wrap">${text.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</pre>` });
  console.log(`export: ${rows.length} rows ${ok ? "emailed to the owner's inbox" : "NOT sent"}`);
  if (!ok) process.exit(1);
}

main().then(() => process.exit(0)).catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
