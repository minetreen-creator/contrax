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

async function whoCheckout(): Promise<void> {
  const c = (await sql()`
    SELECT id, label, to_char(created_at AT TIME ZONE 'America/New_York', 'MM-DD HH24:MI:SS') AS at, created_at
    FROM funnel_events WHERE event_name = 'private_checkout_start' AND created_at >= NOW() - INTERVAL '48 hours' ORDER BY created_at DESC LIMIT 6`) as { id: number; label: string; at: string; created_at: string }[];
  for (const r of c) {
    console.log(`WHO checkout | ${r.at} ET | ${r.label}`);
    const v = (await sql()`
      SELECT COALESCE(visitor_id, ip) AS k, MIN(city) AS city, MIN(region) AS region
      FROM page_views WHERE created_at BETWEEN ${r.created_at}::timestamptz - INTERVAL '10 minutes' AND ${r.created_at}::timestamptz + INTERVAL '1 minute'
      GROUP BY 1`) as { k: string; city: string | null; region: string | null }[];
    for (const p of v) {
      const t = (await sql()`
        SELECT to_char(created_at AT TIME ZONE 'America/New_York', 'MM-DD HH24:MI') AS at, split_part(path, '?', 1) AS path, COALESCE(source, '') AS source,
               COALESCE(substring(referrer from '^https?://([^/]+)'), '') AS ref,
               COALESCE(substring(user_agent from '(Android|iPhone|Windows|Macintosh|Linux)'), '?') AS device
        FROM page_views WHERE COALESCE(visitor_id, ip) = ${p.k} AND created_at >= NOW() - INTERVAL '7 days' ORDER BY created_at LIMIT 25`) as Record<string, string>[];
      console.log(`WHO   visitor near it | ${p.city ?? "?"}, ${p.region ?? "?"} | ${t[0]?.device} | ${t.length} views in 7 days`);
      for (const x of t) console.log(`WHO     ${x.at} | ${x.path} | ${x.source || x.ref || "direct"}`);
    }
  }
}

async function whoSample(): Promise<void> {
  const e = (await sql()`
    SELECT to_char(created_at AT TIME ZONE 'America/New_York', 'MM-DD HH24:MI') AS at, COALESCE(city, '?') AS city, COALESCE(region, '?') AS region, COALESCE(label, '') AS label, COALESCE(path, '') AS path
    FROM funnel_events WHERE event_name = 'job_sample_sent' AND created_at >= NOW() - INTERVAL '3 days' ORDER BY created_at`) as Record<string, string>[];
  for (const r of e) console.log(`WHO sample event | ${r.at} ET | ${r.city}, ${r.region} | ${r.label} | ${r.path}`);
  const j = (await sql()`SELECT to_char(created_at AT TIME ZONE 'America/New_York', 'MM-DD HH24:MI') AS at, market, trade, sent FROM job_samples ORDER BY created_at`) as Record<string, string>[];
  for (const r of j) console.log(`WHO sample row | ${r.at} ET | ${r.market} | ${r.trade} | sent ${r.sent}`);
  const d = (await sql()`
    SELECT to_char(created_at AT TIME ZONE 'America/New_York', 'MM-DD HH24:MI') AS at, split_part(path, '?', 1) AS path
    FROM page_views WHERE lower(city) = 'danville' AND region ILIKE 'V%' AND created_at >= NOW() - INTERVAL '5 days' ORDER BY created_at`) as Record<string, string>[];
  for (const r of d) console.log(`WHO danville | ${r.at} | ${r.path}`);
}

async function main() {
  if ((process.env.REPORT ?? "").trim().toLowerCase() === "who-sample") return whoSample();
  if ((process.env.REPORT ?? "").trim().toLowerCase() === "who-checkout") return whoCheckout();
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
