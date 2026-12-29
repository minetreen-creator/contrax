/** The subscriber map: each subscriber's private link and the pins behind it. Server only. */
import { randomBytes } from "node:crypto";
import { sql } from "~/db";
import { ensureSubscribersTable } from "./private-delivery.server";
import { ensurePrivateLeadsTable } from "./private-leads.server";
import { passActive, privatePlan, privatePlanMarkets } from "./private-list";
import { sourcesFor } from "./private-delivery";
import { MY_MAP_PATH, type MyMap } from "./geocode";

async function ensureMapToken(): Promise<void> {
  await ensureSubscribersTable();
  await sql()`ALTER TABLE private_subscribers ADD COLUMN IF NOT EXISTS map_token TEXT`;
  await sql()`CREATE UNIQUE INDEX IF NOT EXISTS private_subscribers_map_token ON private_subscribers (map_token) WHERE map_token IS NOT NULL`;
}

/** The private map address for one purchase, made the first time it is asked for. */
export async function mapUrlFor(stripeRef: string): Promise<string | null> {
  await ensureMapToken();
  const made = randomBytes(24).toString("hex");
  const rows = (await sql()`UPDATE private_subscribers SET map_token = COALESCE(map_token, ${made}) WHERE stripe_ref = ${stripeRef} RETURNING map_token`) as { map_token: string }[];
  return rows.length ? `https://www.contrax.company${MY_MAP_PATH}?t=${rows[0].map_token}` : null;
}

/** The pins for one map link. Not ok when the link is unknown or the plan or pass behind it has ended. */
export async function loadMyMap(token: string, now = new Date()): Promise<MyMap> {
  if (!/^[a-f0-9]{48}$/.test(token)) return { ok: false };
  await ensureMapToken();
  await ensurePrivateLeadsTable();
  const subs = (await sql()`SELECT plan, markets, billing, started_at::text AS started_at FROM private_subscribers WHERE map_token = ${token} AND status = 'active' LIMIT 1`) as { plan: string; markets: string; billing: string; started_at: string }[];
  const s = subs[0];
  if (!s || (s.billing === "pass" && !passActive(s.started_at, now))) return { ok: false };
  const plan = privatePlan(s.plan);
  const markets = privatePlanMarkets(plan, s.markets) ?? [];
  const sources = sourcesFor(markets, plan.id === "all");
  if (!sources.length) return { ok: false };
  const since = new Date(now.getTime() - 120 * 86400000).toISOString().slice(0, 10);
  const [count] = (await sql()`SELECT COUNT(*)::int AS n FROM private_leads WHERE source = ANY(${sources}::text[]) AND COALESCE(applied_at, issued_at, first_seen::date) >= ${since}::date`) as { n: number }[];
  const rows = (await sql()`
    SELECT lat, lon, title, locality, address, value::text AS value, sqft::text AS sqft, status, COALESCE(applied_at, issued_at)::text AS day, kind,
           contractor, contractor_phone, owner, designer
    FROM private_leads
    WHERE source = ANY(${sources}::text[]) AND lat IS NOT NULL AND lon IS NOT NULL
      AND COALESCE(applied_at, issued_at, first_seen::date) >= ${since}::date
    ORDER BY COALESCE(applied_at, issued_at, first_seen::date) DESC
    LIMIT 8000`) as { lat: number; lon: number; title: string; locality: string; address: string | null; value: string | null; sqft: string | null; status: string | null; day: string | null; kind: string; contractor: string | null; contractor_phone: string | null; owner: string | null; designer: string | null }[];
  return {
    ok: true, plan: plan.name, markets: plan.id === "all" ? "every market" : markets.join(", "), total: count?.n ?? rows.length,
    pins: rows.map((r) => ({ lat: Number(r.lat), lon: Number(r.lon), title: r.title, place: r.locality, street: r.address, value: r.value ? Math.round(Number(r.value)) : null, sqft: r.sqft ? Math.round(Number(r.sqft)) : null, status: r.status, day: r.day, early: r.kind === "plan", builder: r.contractor, builderPhone: r.contractor ? r.contractor_phone : null, holder: r.owner, designer: r.designer })),
  };
}
