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
 * REPORT=city-visits LOCALITY=<city> (2026-12-26): why a repeat one-page checker from one city still
 * shows on the console. One line per visitor from that city in 14 days: day, hour, views, pages,
 * the browser family and version only, the network as a short hash (never an address), and whether
 * each of the rule's tests holds. Nothing is emailed.
 */
async function cityVisits(city: string): Promise<void> {
  const rows = (await sql()`
    SELECT to_char(MIN(created_at) AT TIME ZONE 'America/New_York', 'MM-DD HH24:MI') AS first_seen, COUNT(*)::int AS views,
           COUNT(DISTINCT split_part(path, '?', 1))::int AS pages, MIN(split_part(path, '?', 1)) AS path,
           (visitor_id IS NOT NULL) AS has_vid,
           COALESCE(substring(MIN(user_agent) from '(Chrome/[0-9]+|Firefox/[0-9]+|Version/[0-9]+)'), '?') || ' ' || COALESCE(substring(MIN(user_agent) from '(Windows|Macintosh|Linux|Android|iPhone)'), '?') AS browser,
           left(md5(COALESCE(MIN(substring(ip from '^[0-9]+\.[0-9]+\.[0-9]+')), 'none')), 6) AS net24,
           left(md5(COALESCE(MIN(substring(ip from '^[0-9]+\.[0-9]+')), 'none')), 6) AS net16,
           bool_and(COALESCE(referrer, '') = '') AS no_referrer, bool_and(user_id IS NULL) AS signed_out,
           string_agg(DISTINCT lower(COALESCE(source, '')), ',') AS sources, MIN(COALESCE(region, '')) AS region,
           COALESCE(substring(MIN(referrer) from '^https?://([^/]+)'), left(COALESCE(MIN(referrer), ''), 30)) AS has_query
    FROM page_views
    WHERE created_at >= NOW() - INTERVAL '14 days' AND lower(city) = lower(${city})
    GROUP BY COALESCE(visitor_id, ip), (visitor_id IS NOT NULL)
    ORDER BY MIN(created_at) DESC LIMIT 80`) as Record<string, string | number | boolean | null>[];
  console.log("first seen (ET) | views | pages | path | has visitor id | browser | net/24 hash | net/16 hash | no referrer | signed out | sources | region | query string");
  for (const r of rows) console.log([r.first_seen, r.views, r.pages, r.path, r.has_vid, r.browser, r.net24, r.net16, r.no_referrer, r.signed_out, r.sources || "(none)", r.region, r.has_query].join(" | "));
}

async function main() {
  if ((process.env.REPORT ?? "").trim().toLowerCase() === "city-visits") return cityVisits(clean(process.env.LOCALITY, 80));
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
