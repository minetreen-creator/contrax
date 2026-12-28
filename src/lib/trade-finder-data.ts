import { createServerFn } from "@tanstack/react-start";
import { marketCard, MARKET_PAGES } from "./market-pages";
import { privateTrade } from "./private-list";
import type { LiveSampleRow } from "./private-samples";
import { projectKeyOk, projectPath, projectSlug } from "./project-pages";
import { tradeFit } from "./trade-fit";
import { FINDER_CARDS, finderCounts, finderTradeName, type FinderCard, type FinderResult } from "./trade-finder";

/** One answer per market and trade is kept for 30 minutes, so a busy page does not read the list for every press. */
const memo = new Map<string, { at: number; out: FinderResult }>();

/** The trade finder's answer. Counts and three masked cards only; where a project is and who is on it never leave the server. */
export const getTradeFinder = createServerFn({ method: "GET" })
  .validator((d: unknown) => {
    const o = (d ?? {}) as { slug?: unknown; trade?: unknown };
    return { slug: String(o.slug ?? "").toLowerCase().slice(0, 60), trade: privateTrade(o.trade) };
  })
  .handler(async ({ data }): Promise<FinderResult | null> => {
    const page = MARKET_PAGES.find((p) => p.slug === data.slug);
    if (!page || !data.trade || page.sources.length === 0) return null;
    const key = `${page.slug}|${data.trade}`;
    const kept = memo.get(key);
    if (kept && Date.now() - kept.at < 30 * 60_000) return kept.out;
    try {
      const { sql } = await import("~/db");
      const rows = (await sql()`
        SELECT source, kind, locality, title, value::text AS value, sqft::text AS sqft, status, applied_at::text AS applied, issued_at::text AS issued,
               substr(md5(source || ':' || ref), 1, 10) AS key,
               (COALESCE(applied_at, issued_at, first_seen::date) >= CURRENT_DATE - 30) AS recent,
               has_name AS has_builder
        FROM (SELECT *, (COALESCE(contractor, '') <> '' OR COALESCE(owner, '') <> '' OR COALESCE(designer, '') <> '') AS has_name FROM private_leads WHERE source = ANY(${[...page.sources]}::text[]) AND COALESCE(applied_at, issued_at, first_seen::date) <= CURRENT_DATE + 1) p
        ORDER BY COALESCE(applied_at, issued_at) DESC NULLS LAST, value DESC NULLS LAST
        LIMIT 20000`) as (LiveSampleRow & { key: string; kind: string | null; recent: boolean; has_builder: boolean })[];
      const counts = finderCounts(rows.map((r) => ({ title: String(r.title ?? ""), recent: Boolean(r.recent), hasContractor: Boolean(r.has_builder) })), data.trade);
      // The three cards come from the same matched rows that were counted, newest first.
      const cards: FinderCard[] = [];
      // Two direct and one possible where both exist, so a visitor sees both kinds of reason; any gap is filled from the other kind.
      for (const [level, cap] of [["named", FINDER_CARDS - 1], ["likely", FINDER_CARDS], ["named", FINDER_CARDS]] as const) {
        for (const r of rows) {
          if (cards.length >= cap) break;
          const fit = tradeFit(data.trade, String(r.title ?? ""));
          if (!fit || fit.level !== level) continue;
          const card = marketCard(r);
          if (!card || cards.some((x) => x.what === card.what && x.when === card.when)) continue;
          cards.push({ ...card, why: fit.why, direct: level === "named", ...(projectKeyOk(r.key) ? { path: projectPath(page.market, projectSlug(card.what, r.key)) } : {}) });
        }
      }
      const out: FinderResult = { ...counts, market: page.market, trade: data.trade, tradeName: finderTradeName(data.trade), listed: rows.length, cards };
      memo.set(key, { at: Date.now(), out });
      return out;
    } catch (e) {
      console.error("[trade-finder] unavailable:", (e as Error).message);
      return null;
    }
  });
