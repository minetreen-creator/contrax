import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { SiteHeader } from "~/components/SiteHeader";
import { STATE_NAMES } from "~/lib/contract-map";
import { SEO_TRADES, SEO_TRADE_BY_SLUG } from "~/lib/seo-trades";
import { trackEvent } from "~/lib/track";
import { faqJsonLd, subsBoardFaq, subsBoardSeo, subsStateLinks } from "~/lib/subs-board-seo";
import { isPlanHoldersList, SUBS_PRIME_FINDER_BUTTON, SUBS_PRIME_FINDER_LINE, SUBS_CONCIERGE_HREF, SUBS_CONCIERGE_LEAD, SUBS_CONCIERGE_REST, SUBS_POST_BUTTON, SUBS_POST_LINE, SUB_WORK_FREE_NOTE, SUB_WORK_HEADING, SUB_WORK_INTRO, subWorkDueText, subWorkTradePatterns } from "~/lib/subs-board";

/**
 * /subs-wanted — the Subs Wanted board (owner 2026-11-10: "build the subs wanted board"). Open Trade
 * Packages whose owners chose to list them, public or private work, so subs can find jobs on their own.
 * Each job opens its Trade Package page, where the sub sends a quote. Shows company, trade, place,
 * scope and due date only: never an email or phone. Contrax doesn't verify companies or licenses.
 */
const PROD_URL = "https://www.contrax.company";
const REPORT_EMAIL = "contrax.companyllc@gmail.com";

const getBoard = createServerFn({ method: "GET" })
  .validator((d: unknown) => {
    const o = (d ?? {}) as { trade?: unknown; state?: unknown };
    const trade = String(o.trade ?? "");
    const state = String(o.state ?? "").toUpperCase();
    return { trade: SEO_TRADE_BY_SLUG[trade] ? trade : "", state: STATE_NAMES[state] ? state : "" };
  })
  .handler(async ({ data }) => {
    const { boardJobs } = await import("~/lib/sub-finder.server");
    const jobs = await boardJobs({ trade: data.trade ? SEO_TRADE_BY_SLUG[data.trade].label : null, state: data.state || null });
    const { subWorkJobs } = await import("~/lib/subs-board.server");
    const t = data.trade ? SEO_TRADE_BY_SLUG[data.trade] : null;
    const subWork = await subWorkJobs({ patterns: t ? subWorkTradePatterns(t.slug, t.radarTerm) : null, state: data.state || null });
    const { subWorkStateCounts } = await import("~/lib/subs-board.server");
    const stateLinks = subsStateLinks(await subWorkStateCounts());
    return { ...data, jobs, subWork, stateLinks };
  });

export const Route = createFileRoute("/subs-wanted")({
  validateSearch: (s: Record<string, unknown>) => ({
    trade: typeof s.trade === "string" ? s.trade : undefined,
    state: typeof s.state === "string" ? s.state : undefined,
  }),
  loaderDeps: ({ search }) => ({ trade: search.trade ?? "", state: search.state ?? "" }),
  loader: ({ deps }) => getBoard({ data: deps }),
  // One findable page per state (src/lib/subs-board-seo.ts): the title, description and canonical
  // address follow the state and the number of open listings.
  head: ({ loaderData }) => {
    const d = loaderData as { state?: string; trade?: string; jobs?: unknown[]; subWork?: { total?: number } } | undefined;
    const seo = subsBoardSeo({ state: d?.state ?? "", trade: d?.trade ?? "", total: (d?.jobs?.length ?? 0) + (d?.subWork?.total ?? 0) });
    return {
      meta: [
        { title: seo.title },
        { name: "description", content: seo.description },
        { name: "robots", content: seo.index ? "index, follow" : "noindex, follow" },
        { property: "og:title", content: seo.title },
        { property: "og:description", content: seo.description },
        { property: "og:url", content: `${PROD_URL}${seo.canonicalPath}` },
      ],
      links: [{ rel: "canonical", href: `${PROD_URL}${seo.canonicalPath}` }],
    };
  },
  component: BoardPage,
});

const fmtDate = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const daysAgo = (iso: string) => {
  const d = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
};

function BoardPage() {
  const { trade, state, jobs, subWork, stateLinks } = Route.useLoaderData();
  const total = jobs.length + subWork.total;
  const faq = subsBoardFaq({ state, total });
  const tradeLabel = trade ? SEO_TRADE_BY_SLUG[trade]?.label ?? "" : "";
  const stateName = state ? STATE_NAMES[state] ?? state : "";
  const link = (t: string, s: string) => {
    const q = new URLSearchParams();
    if (t) q.set("trade", t);
    if (s) q.set("state", s);
    const qs = q.toString();
    return `/subs-wanted${qs ? `?${qs}` : ""}`;
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 [color-scheme:light]">
      <SiteHeader />
      <main className="mx-auto max-w-4xl px-4 py-8">
        <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
          <a href="/sub-finder" className="hover:underline">Sub Finder</a> · Subs Wanted
        </p>
        <h1 className="mt-1 text-3xl font-bold">
          {stateName && !tradeLabel ? `Subcontractor jobs in ${stateName}` : `Subs wanted${tradeLabel ? ` · ${tradeLabel}` : ""}${stateName ? ` · ${stateName}` : ""}`}
        </h1>
        {stateName && !tradeLabel && total > 0 && (
          <p className="mt-1 text-sm font-semibold text-emerald-700">{total} open now in {stateName}. Free to read, no plan needed.</p>
        )}
        <p className="mt-2 text-slate-700">
          Public or private: government work or private projects, contractors post the jobs they need subs for right now. Open a job to see the scope and send your quote
          straight to the contractor.
        </p>
        {/* Owner 2026-12-08 ("make the subs board so primes can post too"): the way to post is at the top, not only at the bottom. */}
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 text-sm">
          <p className="flex-1 font-semibold text-slate-900">{SUBS_POST_LINE}</p>
          <a
            href="/sub-finder"
            onClick={() => trackEvent("subs_wanted_post_cta", "top")}
            className="rounded-lg bg-slate-900 px-5 py-2.5 font-bold text-white hover:bg-slate-800"
          >
            {SUBS_POST_BUTTON}
          </a>
          <p className="w-full text-xs text-slate-700">
            {SUBS_CONCIERGE_LEAD}{" "}
            <a href={SUBS_CONCIERGE_HREF} onClick={() => trackEvent("subs_wanted_post_cta", "email")} className="font-semibold text-blue-700 underline">
              {SUBS_CONCIERGE_REST}
            </a>
          </p>
        </div>

        <form method="get" action="/subs-wanted" className="mt-5 flex flex-wrap gap-2 text-sm">
          <select name="trade" defaultValue={trade} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5">
            <option value="">All trades</option>
            {SEO_TRADES.map((t) => <option key={t.slug} value={t.slug}>{t.label}</option>)}
          </select>
          <select name="state" defaultValue={state} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5">
            <option value="">All states</option>
            {Object.entries(STATE_NAMES).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
          <button type="submit" className="rounded-lg bg-slate-900 px-4 py-1.5 font-semibold text-white">Show jobs</button>
        </form>

        {jobs.length ? (
          <ul className="mt-6 space-y-3">
            {jobs.map((j) => (
              <li key={j.slug} className="rounded-2xl border border-slate-200 bg-white p-4 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                    {j.trade} · {[j.location, STATE_NAMES[j.state] ?? j.state].filter(Boolean).join(", ")}
                  </p>
                  <p className="text-xs text-slate-500">
                    Posted {daysAgo(j.postedAt)}
                    {j.quotesDue ? ` · Quotes due ${fmtDate(j.quotesDue)}` : ""}
                  </p>
                </div>
                <p className="mt-1 text-base font-bold text-slate-900">{j.title}</p>
                <p className="text-xs text-slate-600">{j.company}</p>
                <p className="mt-2 line-clamp-3 text-slate-700">{j.scope}</p>
                <a
                  href={`/trade-package/${j.slug}`}
                  onClick={() => trackEvent("subs_wanted_open", j.slug)}
                  className="mt-3 inline-block rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
                >
                  See the job and send a quote →
                </a>
              </li>
            ))}
          </ul>
        ) : subWork.jobs.length ? null : (
          <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-700">
            <p className="font-semibold">
              No open jobs{tradeLabel ? ` for ${tradeLabel.toLowerCase()}` : ""}{stateName ? ` in ${stateName}` : ""} on the board right now.
            </p>
            <p className="mt-1">
              {trade || state ? (
                <a href={link("", "")} className="font-semibold text-blue-700">See every open job →</a>
              ) : (
                "New jobs show up here as contractors post them."
              )}
            </p>
          </div>
        )}

        {subWork.jobs.length > 0 && (
          <section aria-labelledby="sub-work-title" className="mt-8">
            <h2 id="sub-work-title" className="text-xl font-bold">{SUB_WORK_HEADING}</h2>
            <p className="mt-1 text-sm text-slate-700">
              {subWork.total} open now. {SUB_WORK_INTRO} <span className="font-semibold text-emerald-700">{SUB_WORK_FREE_NOTE}</span>
            </p>
            <ul className="mt-4 space-y-3">
              {subWork.jobs.map((j) => (
                <li key={j.id} className="rounded-2xl border border-slate-200 bg-white p-4 text-sm">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                      {j.trade}{j.place ? ` · ${j.place}` : ""}
                    </p>
                    {j.due && <p className="text-xs text-slate-500">Quotes due {subWorkDueText(j.due)}</p>}
                  </div>
                  <p className="mt-1 text-base font-bold text-slate-900">{j.title}</p>
                  <p className="text-xs text-slate-600">{j.company}</p>
                  {j.summary && <p className="mt-2 line-clamp-3 text-slate-700">{j.summary}</p>}
                  <a
                    href={j.url && !j.primeCount ? j.url : `/bid/${j.id}`}
                    {...(j.url && !j.primeCount ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                    onClick={() => trackEvent("subs_wanted_open", `sub-work-${j.id}`)}
                    className="mt-3 inline-block rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
                  >
                    {j.primeCount
                      ? isPlanHoldersList(j.company)
                        ? `See the ${j.primeCount} ${j.primeCount === 1 ? "company" : "companies"} that took the plans →`
                        : `See the ${j.primeCount} ${j.primeCount === 1 ? "prime" : "primes"} and how to reach them →`
                      : "See the official listing and who to contact →"}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}

        {stateLinks.length > 0 && (
          <nav aria-label="Subcontractor jobs by state" className="mt-8 rounded-2xl border border-slate-200 bg-white p-4 text-sm">
            <h2 className="font-bold">Subcontractor jobs by state</h2>
            <ul className="mt-2 flex flex-wrap gap-2">
              {stateLinks.map((l) => (
                <li key={l.state}>
                  <a href={l.href} onClick={() => trackEvent("subs_wanted_state_link", l.state)} className={`inline-block rounded-full border px-3 py-1 font-semibold ${l.state === state ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 text-blue-700 hover:border-blue-700"}`}>
                    {l.name} ({l.n})
                  </a>
                </li>
              ))}
              {state && (
                <li><a href="/subs-wanted" className="inline-block rounded-full border border-slate-300 px-3 py-1 font-semibold text-blue-700 hover:border-blue-700">All states</a></li>
              )}
            </ul>
          </nav>
        )}

        {!trade && total > 0 && (
          <section aria-labelledby="subs-faq-title" className="mt-8 rounded-2xl border border-slate-200 bg-white p-4 text-sm">
            <h2 id="subs-faq-title" className="font-bold">Questions about subcontracting jobs{stateName ? ` in ${stateName}` : ""}</h2>
            <dl className="mt-2 space-y-3">
              {faq.map((f) => (
                <div key={f.q}>
                  <dt className="font-semibold text-slate-900">{f.q}</dt>
                  <dd className="mt-0.5 text-slate-700">{f.a}</dd>
                </div>
              ))}
            </dl>
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd(faq)) }} />
          </section>
        )}

        <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-4 text-sm">
          <p className="text-slate-700">{SUBS_PRIME_FINDER_LINE}</p>
          <a href="/prime-finder" onClick={() => trackEvent("subs_wanted_prime_finder", "board")} className="mt-2 inline-block font-semibold text-blue-700">
            {SUBS_PRIME_FINDER_BUTTON}
          </a>
        </div>

        <section className="mt-8 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border-2 border-slate-900 bg-white p-4 text-sm">
            <h2 className="font-bold">Need a sub?</h2>
            <p className="mt-1 text-slate-700">Public or private job, describe it once in a Trade Package, check "post it on the Subs Wanted board", and share the link. Quotes come back to you in one place.</p>
            <a href="/sub-finder" onClick={() => trackEvent("subs_wanted_post_cta", "board")} className="mt-2 inline-block font-semibold text-blue-700">
              Post a job in Sub Finder →
            </a>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm">
            <h2 className="font-bold">Are you a sub?</h2>
            <p className="mt-1 text-slate-700">Get listed so contractors can find you and ask for your quote, even before they post here.</p>
            <a href="/sub-finder/join" className="mt-2 inline-block font-semibold text-blue-700">Get listed →</a>
          </div>
        </section>

        <p className="mt-6 text-xs text-slate-500">
          Jobs are posted by the contractors named on them. Contrax doesn't verify companies, licenses or pay; check them before you work together. See something wrong?{" "}
          <a href={`mailto:${REPORT_EMAIL}?subject=${encodeURIComponent("Subs Wanted board report")}`} className="underline">Tell us</a>.
        </p>
      </main>
    </div>
  );
}
