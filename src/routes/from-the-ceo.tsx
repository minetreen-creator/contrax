import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";

const title = "From the CEO | Contrax";
const description = "Updates from Nathaniel Minetree, founder and CEO of Contrax: why Contrax moved from government bids to private building projects.";
const url = "https://www.contrax.company/from-the-ceo";

export const Route = createFileRoute("/from-the-ceo")({
  component: CEOPage,
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:url", content: url },
      { property: "og:type", content: "website" },
    ],
    links: [{ rel: "canonical", href: url }],
  }),
});

function CEOPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-white">
      <SiteHeader />
      <main className="pb-12">
        <div className="mx-auto max-w-[1120px] px-4 pt-10 sm:px-6">
          <a href="/" className="text-sm text-blue-700 underline dark:text-blue-300">← Back to home</a>
          <h1 className="mt-5 text-3xl font-bold sm:text-4xl">From the CEO</h1>
          <p className="mt-3 max-w-2xl text-slate-600 dark:text-slate-300">News, milestones, and the reasons behind what we’re building at Contrax.</p>
        </div>
        <div className="mx-auto mt-5 max-w-[1120px] px-4 sm:px-6">
          <a href="/our-story" className="font-semibold text-blue-700 underline underline-offset-4 dark:text-blue-300">Read my story: why I started Contrax →</a>
        </div>
        {/* Owner 2026-12-20 ("I like it"): one post on the move to private jobs. The earlier posts are
            about government bids and are no longer shown; they are kept in src/components/CEOPosts.tsx. */}
        <article className="mx-auto mt-8 max-w-[1120px] px-4 sm:px-6">
          <div className="max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-8">
            <p className="text-sm font-semibold uppercase tracking-widest text-blue-700 dark:text-blue-300">December 20, 2026</p>
            <h2 className="mt-2 text-2xl font-bold sm:text-3xl">Why Contrax moved to private jobs</h2>
            <div className="mt-5 space-y-4 text-lg leading-relaxed text-slate-700 dark:text-slate-300">
              <p>As of December 20, 2026, Contrax no longer covers government bids.</p>
              <p>I spent the fall building a government bid service, and I’m proud of the work. But I kept hearing the same thing from contractors: the public bids were not the hard part. The private jobs were, the ones that never get posted anywhere.</p>
              <p>So that is what Contrax does now. One list, every Monday, of private building projects found in public records before the work is handed out. We cover Virginia, Maryland, Washington, DC and the Raleigh area of North Carolina, with more states coming.</p>
              <p>If you are a current member, nothing changes for you. Your access runs through everything you have paid for.</p>
              <p className="font-semibold text-slate-900 dark:text-white">Nathaniel</p>
            </div>
            <a href="/private-projects" className="mt-6 inline-block rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white hover:bg-blue-800">See the private jobs →</a>
          </div>
        </article>
      </main>
      <footer className="mx-auto max-w-[1120px] border-t border-slate-200 px-4 py-6 text-sm dark:border-slate-800 sm:px-6">
        <a href="/" className="hover:underline">Contrax home</a>
        <span className="mx-3">·</span>
        <a href="/pricing" className="hover:underline">Pricing</a>
      </footer>
    </div>
  );
}
