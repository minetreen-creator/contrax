import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";
import { PassQuick } from "~/components/PassQuick";
import { TradeFinder, useTradeFinderOn } from "~/components/TradeFinder";
import { MarketWatchBar } from "~/components/MarketWatchBar";
import { JobSample } from "~/components/JobSample";
import { getMarketPage } from "~/lib/market-pages-data";
import { getMarketProjectList } from "~/lib/project-pages-data";
import { marketListPath } from "~/lib/project-pages";
import { marketLabel } from "~/lib/private-list";
import { CONTRACTOR_COMMENT, MARKET_LOCKED, MARKET_PAGES, MARKET_FIT_HEADING, MARKET_SHOWN_NOTE, marketFitLine, marketLeadLine, marketShownHeading, marketHasNames, marketLockedFields, marketNoNamesNote, marketOwnerOnly, marketContractorOnly, marketOwnerOnlyNote, marketCta, marketPassCta, marketPassHref, MARKET_PASS_NOTE, marketDescription, marketHeading, marketPath, marketTitle } from "~/lib/market-pages";
import { seoHead } from "~/lib/seo-landing";
import { marketFaq, faqJsonLd } from "~/lib/market-faq";
import { esMarketPath } from "~/lib/es-pages";
import { TRADE_PAGES, tradePath } from "~/lib/trade-pages";
import { GUIDES, guidePath } from "~/lib/guides";

/**
 * /projects/{market}: one public, indexable page per market on the Private Projects List (owner
 * 2026-12-20). Live counts and a few described projects; names, addresses and phone numbers are
 * never on the page. An unknown market is noindex and points to the list.
 */
export const Route = createFileRoute("/projects/$market")({
  // ?page=2 and on: the rest of the market's projects, 100 links a page, so every project page is linked from here.
  validateSearch: (s: Record<string, unknown>): { page?: number } => ({ page: Number(s.page) > 1 ? Math.floor(Number(s.page)) : undefined }),
  loaderDeps: ({ search }) => ({ page: search.page ?? 1 }),
  loader: async ({ params, deps }) => {
    const [page, list] = await Promise.all([getMarketPage({ data: { slug: params.market } }), getMarketProjectList({ data: { slug: params.market, page: deps.page } })]);
    return page ? { ...page, list } : null;
  },
  // Owner 2026-12-22 (a Neon spending alert the morning after 23,000 project pages went live): the page is the same for
  // every visitor and its data changes once a day, so the edge keeps a copy for six hours and a crawler reading thousands
  // of pages does not wake the database for each one. A page that found nothing is not kept.
  headers: ({ loaderData }) => ({ "cache-control": loaderData ? "public, max-age=0, s-maxage=21600, stale-while-revalidate=86400" : "no-store" }),
  head: ({ loaderData }) => {
    const market = loaderData?.market ?? null;
    const head = seoHead({
      title: market ? marketTitle(market) : "Private Construction Projects by Market | Contrax",
      description: market ? marketDescription(market, loaderData?.counts.total ?? 0) : "Private construction projects from public permit and planning records, by market.",
      canonical: market ? `https://www.contrax.company${marketListPath(market, loaderData?.list.page ?? 1)}` : "https://www.contrax.company/private-projects",
    });
    if (!market) head.meta = head.meta.map((m) => ("name" in m && m.name === "robots" ? { name: "robots", content: "noindex, follow" } : m));
    // The Spanish version of the same market (es-pages.ts), so a search in Spanish is sent there.
    const links: { rel: string; href: string; hrefLang?: string }[] = [...head.links];
    if (market && (loaderData?.list.page ?? 1) === 1) links.push({ rel: "alternate", hrefLang: "en", href: `https://www.contrax.company${marketPath(market)}` }, { rel: "alternate", hrefLang: "es", href: `https://www.contrax.company${esMarketPath(market)}` });
    return { ...head, links };
  },
  component: MarketPage,
});

const num = (n: number) => n.toLocaleString("en-US");

function MarketPage() {
  const data = Route.useLoaderData();
  const finderOn = useTradeFinderOn();
  if (!data) {
    return (
      <div className="min-h-screen bg-slate-50">
        <SiteHeader />
        <main className="mx-auto max-w-3xl px-4 py-16 text-center">
          <h1 className="text-2xl font-extrabold text-slate-900">We do not have a page for that market yet</h1>
          <a href="/private-projects" className="mt-6 inline-block rounded-xl bg-amber-500 px-6 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400">See the Private Projects List →</a>
        </main>
      </div>
    );
  }
  const { market, counts, cards, list } = data;
  const shown = data.shown ?? [];
  const fit = [marketFitLine(market, counts), marketLeadLine(market, data.lead)].filter(Boolean).join(" ");
  // The first page only: page 2 and on are link lists, and the same questions on each would be repeated text.
  const faq = list.page === 1 ? marketFaq(market, counts) : [];
  const named = [
    counts.contractor ? `${num(counts.contractor)} name the contractor` : "",
    counts.designer ? `${num(counts.designer)} name the architect or engineer` : "",
    counts.owner ? `${num(counts.owner)} name the owner` : "",
  ].filter(Boolean);
  const stats: { label: string; value: number }[] = [
    { label: `Private projects in ${marketLabel(market)}`, value: counts.total },
    { label: "Early plans and rezonings", value: counts.early },
    { label: "Filed or issued permits", value: counts.filed },
    { label: "Filed in the last 30 days", value: counts.month },
  ].filter((s) => s.value > 0);
  return (
    <div className="min-h-screen bg-white">
      <SiteHeader />
      <section className="bg-slate-950 px-4 py-14 text-white">
        <div className="mx-auto max-w-4xl">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-400">Contrax Private Projects · {marketLabel(market)}</p>
          <h1 className="mt-3 text-3xl font-extrabold leading-tight sm:text-4xl">{marketHeading(market)}</h1>
          <p className="mt-4 max-w-2xl text-slate-300">
            Offices, retail, restaurants, apartments, warehouses and medical buildings, read every day from public permit and planning records.
            Not government work. The full list comes by email every Monday.
          </p>
          {/* Owner 2026-12-23: every post links here, and paying took three clicks and picking the city twice. Both buttons now open the payment page from this page, with the city already chosen. */}
          <div className="mt-6 max-w-2xl"><PassQuick where="city" market={market} monthly dark /></div>
          <p className="mt-2 max-w-xl text-xs text-slate-400">{MARKET_PASS_NOTE}</p>
          <a href="/private-projects?source=market_page" className="mt-3 inline-block text-sm font-bold text-amber-300 underline hover:text-amber-200">See what is on the list →</a>
          <a href={esMarketPath(market)} lang="es" className="ml-4 mt-3 inline-block text-sm font-bold text-slate-300 underline hover:text-white">En español →</a>
        </div>
      </section>

      {/* Owner 2026-12-26 ("3 job sample"): three current projects by email, once per address, for the visitor who will not pay on trust. */}
      <section className="mx-auto max-w-4xl px-4 pt-10">
        <JobSample market={market} where="market_page" />
      </section>

      {stats.length ? (
        <section className="mx-auto max-w-4xl px-4 py-10">
          <h2 className="text-xl font-bold text-slate-900">{marketLabel(market)} right now</h2>
          <dl className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
            {stats.map((s) => (
              <div key={s.label} className="rounded-2xl border border-slate-200 p-4">
                <dd className="text-2xl font-extrabold text-[#0a1f44]">{num(s.value)}</dd>
                <dt className="mt-1 text-sm text-slate-600">{s.label}</dt>
              </div>
            ))}
          </dl>
          {named.length ? <p className="mt-4 text-sm text-slate-700">Of these, {named.join(", ")}. {marketOwnerOnly(market) || marketContractorOnly(market) ? "Those names are on the paid list." : "Those names and phone numbers are on the paid list, wherever the public record gives them."}</p> : null}
          {!marketHasNames(market) ? <p className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-slate-800">{marketNoNamesNote(market)}</p> : null}
          {fit ? (
            <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <h3 className="text-sm font-bold uppercase tracking-wide text-slate-600">{MARKET_FIT_HEADING}</h3>
              <p className="mt-1 text-sm text-slate-800">{fit}</p>
            </div>
          ) : null}
          {finderOn ? <div className="mt-6"><TradeFinder market={market} where="city" /></div> : null}
          <p className="mt-4 text-sm text-slate-700"><a href="/project-map" className="font-semibold text-blue-700 underline">See where projects are on the map, by ZIP code</a></p>
          {market === "Kansas City" ? (
            <figure className="mt-5 border-l-4 border-amber-400 pl-4">
              <blockquote className="text-lg font-extrabold text-[#0a1f44]">“{CONTRACTOR_COMMENT.text}”</blockquote>
              <figcaption className="mt-1 text-xs text-slate-600">{CONTRACTOR_COMMENT.by}</figcaption>
            </figure>
          ) : null}
          {marketOwnerOnly(market) ? <p className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-slate-800">{marketOwnerOnlyNote(market)}</p> : null}
        </section>
      ) : null}

      {shown.length ? (
        <section className="mx-auto max-w-4xl px-4 pb-10">
          <h2 className="text-xl font-bold text-slate-900">{marketShownHeading(market, shown.length)}</h2>
          <p className="mt-2 text-sm text-slate-600">{MARKET_SHOWN_NOTE}</p>
          <ul className="mt-4 grid gap-4 md:grid-cols-2">
            {shown.map((r) => (
              <li key={`${r.address}|${r.when}`} className="rounded-2xl border-2 border-emerald-300 bg-white p-5">
                <p className="font-bold text-slate-900">{r.what}</p>
                <dl className="mt-3 space-y-1 text-sm text-slate-700">
                  {[["Address", r.address], ["Place", r.where], ["Stage", r.stage], ["Date", r.when], ["Value", r.cost], ["Size", r.size], ["Owner", r.owner], ["Contractor", r.contractor], ["Architect or engineer", r.designer]].map(([k, v]) => (
                    <div key={k} className="flex gap-2"><dt className="w-40 shrink-0 font-semibold text-slate-500">{k}</dt><dd>{v}</dd></div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {cards.length ? (
        <section className="bg-slate-50 px-4 py-10">
          <div className="mx-auto max-w-4xl">
            <h2 className="text-xl font-bold text-slate-900">A few {marketLabel(market)} projects on the list</h2>
            <ul className="mt-4 space-y-3">
              {cards.map((c) => (
                <li key={`${c.what}-${c.when}`} className="rounded-2xl border border-slate-200 bg-white p-5">
                  <p className="font-bold text-slate-900">{c.path ? <a href={c.path} className="hover:text-blue-700 hover:underline">{c.what}</a> : c.what}</p>
                  <p className="mt-1 text-sm text-slate-600">{c.where} · {c.when}</p>
                  <p className="mt-2 text-sm text-slate-500">{marketLockedFields(market)}: <span className="rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">{MARKET_LOCKED}</span></p>
                </li>
              ))}
            </ul>
            <a href="/private-projects" className="mt-6 inline-block rounded-xl bg-[#0a1f44] px-6 py-3 text-sm font-bold text-white hover:bg-[#12306a]">
              {marketCta(market, counts.total)} →
            </a>
            <div className="mt-3">
              <a href={marketPassHref(market)} className="inline-block rounded-xl border-2 border-amber-500 bg-white px-6 py-3 text-sm font-bold text-[#0a1f44] hover:bg-amber-100">
                {marketPassCta(market)} →
              </a>
              <p className="mt-2 text-xs text-slate-600">{MARKET_PASS_NOTE}</p>
            </div>
          </div>
        </section>
      ) : null}

      {list.links.length ? (
        <section className="mx-auto max-w-4xl px-4 pt-10">
          <h2 className="text-xl font-bold text-slate-900">Every {marketLabel(market)} project on the list{list.pages > 1 ? `, page ${list.page} of ${list.pages}` : ""}</h2>
          <ul className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            {list.links.map((l) => (
              <li key={l.path}><a href={l.path} className="font-semibold text-blue-700 hover:text-blue-600">{l.what}</a> <span className="text-slate-500">· {l.when}</span></li>
            ))}
          </ul>
          {list.pages > 1 ? (
            <nav aria-label="Pages" className="mt-6 flex flex-wrap gap-2 text-sm">
              {Array.from({ length: list.pages }, (_, i) => i + 1).map((n) => (
                n === list.page
                  ? <span key={n} className="rounded-lg bg-[#0a1f44] px-3 py-1 font-bold text-white">{n}</span>
                  : <a key={n} href={marketListPath(market, n)} className="rounded-lg border border-slate-300 px-3 py-1 font-semibold text-blue-700 hover:bg-slate-50">{n}</a>
              ))}
            </nav>
          ) : null}
        </section>
      ) : null}

      {/* Owner 2026-12-23: the Monday Market Watch, for the visitor who read to the bottom and did not buy. */}
      <section className="mx-auto max-w-4xl px-4 pt-10">
        <MarketWatchBar market={market} where="market_page" />
      </section>

      {faq.length ? (
        <section className="mx-auto max-w-4xl px-4 pt-10" aria-labelledby="market-faq">
          <h2 id="market-faq" className="text-xl font-bold text-slate-900">Questions contractors ask about the {marketLabel(market)} list</h2>
          <dl className="mt-4 divide-y divide-slate-200 rounded-2xl border border-slate-200">
            {faq.map((f) => (
              <div key={f.q} className="px-5 py-4">
                <dt className="font-bold text-slate-900">{f.q}</dt>
                <dd className="mt-1 text-sm leading-relaxed text-slate-700">{f.a}</dd>
              </div>
            ))}
          </dl>
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd(faq)) }} />
        </section>
      ) : null}

      <section className="mx-auto max-w-4xl px-4 pt-10">
        <h2 className="text-lg font-bold text-slate-900">By trade</h2>
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
          {TRADE_PAGES.map((t) => (
            <li key={t.slug}><a href={tradePath(t)} className="font-semibold text-blue-700 hover:text-blue-600">{t.who}</a></li>
          ))}
        </ul>
        <h2 className="mt-6 text-lg font-bold text-slate-900">How-to guides</h2>
        <ul className="mt-3 space-y-1 text-sm">
          {GUIDES.map((g) => (
            <li key={g.slug}><a href={guidePath(g)} className="font-semibold text-blue-700 hover:text-blue-600">{g.title}</a></li>
          ))}
        </ul>
      </section>

      <section className="mx-auto max-w-4xl px-4 py-10">
        <h2 className="text-lg font-bold text-slate-900">Other markets</h2>
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
          {MARKET_PAGES.filter((p) => p.market !== market).map((p) => (
            <li key={p.slug}><a href={marketPath(p.market)} className="font-semibold text-blue-700 hover:text-blue-600">{p.market}</a></li>
          ))}
        </ul>
        <p className="mt-6 text-xs text-slate-500">These come from public records. Plans change, get delayed or get cancelled, and the list is not a promise of work.</p>
      </section>
    </div>
  );
}
