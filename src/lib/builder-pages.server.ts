/** The data behind /builders (builder-pages.ts). Counts only leave this file: no title, address, owner or phone. */
import { sql } from "~/db";
import { companyClean, companyKey, companySlug, looksCutOff, looksLikeCompany, looksLikePersonTrade, notAContractor } from "./company-names";
import { BUILDER_MIN, BUILDER_PAGES_LIVE, BUILDER_REMOVED, builderSlugOk, monthLabel, projectCategory, sourceMarket, valueBand, type Builder, type BuilderPage, type Tally } from "./builder-pages";

const SIX_HOURS = 6 * 60 * 60 * 1000;
let memo: { at: number; list: Builder[] } | null = null;

/** Every contractor that earns a page: a business name, not cut short, on BUILDER_MIN or more projects in twelve months. Kept six hours. */
export async function loadBuilders(now = Date.now()): Promise<Builder[]> {
  if (!BUILDER_PAGES_LIVE) return [];
  if (memo && now - memo.at < SIX_HOURS) return memo.list;
  const rows = (await sql()`
    SELECT contractor AS name, source, locality, COUNT(*)::int AS jobs, MAX(COALESCE(applied_at, issued_at))::text AS latest
    FROM private_leads
    WHERE contractor IS NOT NULL AND contractor <> '' AND COALESCE(applied_at, issued_at, first_seen::date) >= CURRENT_DATE - 365
    GROUP BY contractor, source, locality`) as { name: string; source: string; locality: string; jobs: number; latest: string | null }[];
  const by = new Map<string, { jobs: number; latest: string | null; spell: Map<string, number>; raw: Set<string>; markets: Map<string, number>; towns: Map<string, number> }>();
  for (const r of rows) {
    if (!looksLikeCompany(r.name) || looksLikePersonTrade(r.name) || notAContractor(r.name)) continue;
    const key = companyKey(r.name);
    if (!key || BUILDER_REMOVED.includes(key)) continue;
    const g = by.get(key) ?? { jobs: 0, latest: null, spell: new Map(), raw: new Set(), markets: new Map(), towns: new Map() };
    g.jobs += r.jobs;
    if (r.latest && (!g.latest || r.latest > g.latest)) g.latest = r.latest;
    const clean = companyClean(r.name);
    g.spell.set(clean, (g.spell.get(clean) ?? 0) + r.jobs);
    g.raw.add(r.name);
    const m = sourceMarket(r.source);
    if (m) g.markets.set(m, (g.markets.get(m) ?? 0) + r.jobs);
    g.towns.set(r.locality, (g.towns.get(r.locality) ?? 0) + r.jobs);
    by.set(key, g);
  }
  const top = <T,>(m: Map<T, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]);
  const list: Builder[] = [];
  const used = new Set<string>();
  for (const [key, g] of by) {
    if (g.jobs < BUILDER_MIN) continue;
    const name = top(g.spell)[0]?.[0] ?? "";
    const slug = companySlug(name);
    if (!name || looksCutOff(name) || !builderSlugOk(slug) || used.has(slug)) continue;
    used.add(slug);
    list.push({ slug, key, name, projects: g.jobs, latest: g.latest, markets: top(g.markets).map(([market, projects]) => ({ market, projects })), towns: top(g.towns).slice(0, 12).map(([t]) => t), spellings: [...g.raw] });
  }
  list.sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
  memo = { at: now, list };
  return list;
}

const tally = (m: Map<string, number>): Tally[] => [...m.entries()].sort((a, b) => b[1] - a[1]).map(([label, n]) => ({ label, n }));

export async function builderPage(slug: string): Promise<BuilderPage> {
  if (!builderSlugOk(slug)) return null;
  const b = (await loadBuilders()).find((x) => x.slug === slug);
  if (!b) return null;
  const rows = (await sql()`
    SELECT title, kind, value::text AS value, COALESCE(applied_at, issued_at)::text AS day
    FROM private_leads
    WHERE contractor = ANY(${b.spellings}::text[]) AND COALESCE(applied_at, issued_at, first_seen::date) >= CURRENT_DATE - 365`) as { title: string | null; kind: string | null; value: string | null; day: string | null }[];
  const cats = new Map<string, number>();
  const sizes = new Map<string, number>();
  const months = new Map<string, number>();
  let plans = 0;
  for (const r of rows) {
    const c = projectCategory(r.title);
    cats.set(c, (cats.get(c) ?? 0) + 1);
    const band = valueBand(r.value);
    if (band) sizes.set(band, (sizes.get(band) ?? 0) + 1);
    const ym = (r.day ?? "").slice(0, 7);
    if (ym) months.set(ym, (months.get(ym) ?? 0) + 1);
    if (r.kind === "plan") plans += 1;
  }
  const monthRows = [...months.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 12).map(([ym, n]) => ({ label: monthLabel(`${ym}-01`), n }));
  return { name: b.name, slug: b.slug, projects: rows.length || b.projects, latest: monthLabel(b.latest), markets: b.markets, towns: b.towns, categories: tally(cats), sizes: tally(sizes), months: monthRows, plans, permits: rows.length - plans, topMarket: b.markets[0]?.market ?? null };
}
