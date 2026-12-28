import { randomBytes } from "node:crypto";
import { Resend } from "resend";
import { sql } from "~/db";
import { MARKET_PAGES } from "./market-pages";
import { ensureSubscribersTable } from "./private-delivery.server";
import { sourcesFor } from "./private-delivery";
import { privatePlan, privatePlanMarkets } from "./private-list";
import { ensurePrivateLeadsTable } from "./private-leads.server";
import { standardStage } from "./project-stage";
import { WATCH_MAX, projectHistory, watchChanges, type ProjectHistory } from "./project-watch";

const OWNER = "contrax.companyllc@gmail.com";
const SITE = "https://www.contrax.company";

export async function ensureWatchTable(): Promise<void> {
  await sql()`
    CREATE TABLE IF NOT EXISTS private_watches (
      id SERIAL PRIMARY KEY,
      email TEXT NOT NULL,
      source TEXT NOT NULL,
      ref TEXT NOT NULL,
      market TEXT NOT NULL,
      token TEXT NOT NULL UNIQUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_alert_at TIMESTAMPTZ,
      UNIQUE (email, source, ref)
    )`;
}

/** The sources an email's active plans cover. Empty when the email is on no active plan. */
async function coveredSources(email: string): Promise<Set<string>> {
  await ensureSubscribersTable();
  const subs = (await sql()`SELECT plan, markets FROM private_subscribers WHERE status = 'active' AND email = ${email}`) as { plan: string; markets: string }[];
  const out = new Set<string>();
  for (const s of subs) {
    const plan = privatePlan(s.plan);
    for (const src of sourcesFor(privatePlanMarkets(plan, s.markets) ?? [], plan.id === "all")) out.add(src);
  }
  return out;
}

export type WatchAnswer = "ok" | "not_subscriber" | "not_found" | "full";

/** Start watching one project, found by its market and the ten-character key in its page address. */
export async function addWatch(o: { email: string; marketSlug: string; key: string }): Promise<WatchAnswer> {
  const page = MARKET_PAGES.find((p) => p.slug === o.marketSlug);
  if (!page || !/^[0-9a-f]{10}$/.test(o.key)) return "not_found";
  const email = o.email.trim().toLowerCase();
  const found = (await sql()`SELECT source, ref FROM private_leads WHERE source = ANY(${[...page.sources]}::text[]) AND substr(md5(source || ':' || ref), 1, 10) = ${o.key} LIMIT 1`) as { source: string; ref: string }[];
  if (found.length === 0) return "not_found";
  const covered = await coveredSources(email);
  if (!covered.has(found[0].source)) return "not_subscriber";
  await ensureWatchTable();
  const have = (await sql()`SELECT COUNT(*)::int AS n FROM private_watches WHERE email = ${email}`) as { n: number }[];
  if ((have[0]?.n ?? 0) >= WATCH_MAX) return "full";
  await sql()`
    INSERT INTO private_watches (email, source, ref, market, token)
    VALUES (${email}, ${found[0].source}, ${found[0].ref}, ${page.market}, ${randomBytes(18).toString("hex")})
    ON CONFLICT (email, source, ref) DO NOTHING`;
  return "ok";
}

/** Stop one watch by the token in its email. True when a watch was removed. */
export async function stopWatch(token: string): Promise<boolean> {
  if (!/^[0-9a-f]{36}$/.test(token)) return false;
  await ensureWatchTable();
  const gone = (await sql()`DELETE FROM private_watches WHERE token = ${token} RETURNING id`) as unknown[];
  return gone.length > 0;
}

type Due = {
  id: number; email: string; token: string; since: string; source: string;
  locality: string; title: string; address: string | null; kind: string | null; status: string | null; applied: string | null; issued: string | null;
  owner: string | null; contractor: string | null; phone: string | null; designer: string | null;
  status_changed_at: string | null; contractor_named_at: string | null;
};

/**
 * One email per watched project that changed since its watcher last heard. Sent only while the watcher is
 * still on an active plan that covers the project. THE LOG IS PUBLIC: this returns counts only.
 */
export async function sendWatchAlerts(now = new Date()): Promise<{ due: number; sent: number; failed: number; lapsed: number }> {
  await ensureWatchTable();
  await ensurePrivateLeadsTable();
  const out = { due: 0, sent: 0, failed: 0, lapsed: 0 };
  const rows = (await sql()`
    SELECT w.id, w.email, w.token, COALESCE(w.last_alert_at, w.created_at)::text AS since, p.source,
           p.locality, p.title, p.address, p.kind, p.status, p.applied_at::text AS applied, p.issued_at::text AS issued,
           p.owner, p.contractor, p.contractor_phone AS phone, p.designer,
           p.status_changed_at::text AS status_changed_at, p.contractor_named_at::text AS contractor_named_at
    FROM private_watches w JOIN private_leads p ON p.source = w.source AND p.ref = w.ref
    WHERE GREATEST(COALESCE(p.status_changed_at, 'epoch'), COALESCE(p.contractor_named_at, 'epoch')) > COALESCE(w.last_alert_at, w.created_at)
    LIMIT 500`) as Due[];
  out.due = rows.length;
  if (rows.length === 0) return out;
  if (!process.env.RESEND_API_KEY) throw new Error("Email service unavailable");
  const resend = new Resend(process.env.RESEND_API_KEY);
  const cover = new Map<string, Set<string>>();
  for (const r of rows) {
    if (!cover.has(r.email)) cover.set(r.email, await coveredSources(r.email));
    if (!cover.get(r.email)!.has(r.source)) { out.lapsed++; continue; }
    const changes = watchChanges({ status: r.status, statusChangedAt: r.status_changed_at, contractor: r.contractor, contractorNamedAt: r.contractor_named_at }, r.since);
    if (changes.length === 0) {
      await sql()`UPDATE private_watches SET last_alert_at = ${now.toISOString()}::timestamptz WHERE id = ${r.id}`;
      continue;
    }
    const who = [r.owner ? `Owner: ${r.owner}` : "", r.contractor ? `Contractor: ${r.contractor}${r.phone ? `, ${r.phone}` : ""}` : "", r.designer ? `Architect or engineer: ${r.designer}` : ""].filter(Boolean).join(" · ");
    const text = [
      "A project you are watching changed.",
      "",
      `${r.locality}: ${r.title}`,
      [r.address, `Stage: ${standardStage({ kind: r.kind, status: r.status, issued: r.issued })}`].filter(Boolean).join(" · "),
      who,
      "",
      ...changes,
      "",
      "This comes from public records. Plans change, get delayed or get cancelled, and a listing is not a promise of work.",
      "",
      `Stop watching this project: ${SITE}/api/private-list/watch?stop=${r.token}`,
      "",
      "Nathaniel at Contrax",
      "203 Homestead Dr, Colonial Heights, VA 23834",
    ].filter((l, i, all) => !(l === "" && all[i - 1] === "")).join("\n");
    const sent = await resend.emails.send({ from: "Nathaniel at Contrax <hello@contrax.company>", to: [r.email], replyTo: OWNER, subject: "A project you are watching changed", text }, { idempotencyKey: `watch-${r.id}-${now.toISOString().slice(0, 10)}` });
    if (sent.error) { out.failed++; continue; }
    await sql()`UPDATE private_watches SET last_alert_at = ${now.toISOString()}::timestamptz WHERE id = ${r.id}`;
    out.sent++;
  }
  return out;
}

/** The dated history for a project's public page: dates and stages only. No name, place or number is selected. */
export async function loadProjectHistory(source: string, key: string): Promise<ProjectHistory> {
  if (!/^[0-9a-f]{10}$/.test(key)) return [];
  const h = (await sql()`
    SELECT applied_at::text AS applied, issued_at::text AS issued, first_seen::text AS first_seen, status,
           status_changed_at::text AS status_changed_at, contractor_named_at::text AS named_at
    FROM private_leads WHERE source = ${source} AND substr(md5(source || ':' || ref), 1, 10) = ${key} LIMIT 1`) as { applied: string | null; issued: string | null; first_seen: string | null; status: string | null; status_changed_at: string | null; named_at: string | null }[];
  return h[0] ? projectHistory({ applied: h[0].applied, issued: h[0].issued, firstSeen: h[0].first_seen, statusChangedAt: h[0].status_changed_at, contractorNamedAt: h[0].named_at, status: h[0].status }) : [];
}
