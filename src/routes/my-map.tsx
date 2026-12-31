import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";
import { SubscriberMap } from "~/components/SubscriberMap";
import { MyWatchlistPreview } from "~/components/MyWatchlistPreview";

/**
 * /my-map?t=…: a subscriber's own map with a pin on each project (2026-12-28). Reached only from the
 * private link in the list email; kept out of search and out of the sitemap. The pins are fetched in
 * the browser so nothing about a list is ever written into a page a shared cache could keep.
 */
export const Route = createFileRoute("/my-map")({
  headers: () => ({ "cache-control": "private, no-store", "x-robots-tag": "noindex, nofollow" }),
  head: () => ({ meta: [{ title: "Your project map | Contrax" }, { name: "robots", content: "noindex, nofollow" }, { name: "referrer", content: "no-referrer" }] }),
  component: MyMapPage,
});

function MyMapPage() {
  return (
    <div className="min-h-screen bg-white text-slate-900">
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="text-3xl font-extrabold text-[#0a1f44]">Your project map</h1>
        <div className="mt-4"><SubscriberMap /></div>
        <MyWatchlistPreview />
      </main>
    </div>
  );
}
