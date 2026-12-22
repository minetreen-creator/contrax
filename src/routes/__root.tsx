import { isRetiredGovPath, sendVisitorsToList } from "~/lib/gov-retired";
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRoute,
  useLocation,
} from "@tanstack/react-router";
import { useEffect, useRef, type ReactNode } from "react";
import { initBotId } from "botid/client/core";

import { ReturnVisitorCatch } from "~/components/ReturnVisitorCatch";
import { SponsorSpot } from "~/components/SponsorSpot";
import {
  ATTR_COOKIE_NAME,
  attributionCookieSetHeader,
  resolveAttribution,
} from "~/lib/attribution";
import { trackingIds, getOrCreateVisitorId } from "~/lib/visitor";
import { getTrackingUser, resolveTrackingUser } from "~/lib/identity";
import { isAutomatedBrowser } from "~/lib/track";
import { enqueueTracking } from "~/lib/track-queue";
import { watchEngagement } from "~/lib/engagement";
import { loadGoogleAdsTag } from "~/lib/google-ads";
import appCss from "~/styles/app.css?url";
import adminCss from "~/styles/admin.css?url";

const PROD_URL = "https://www.contrax.company";
// Fallbacks for pages without their own tags; kept inside what search results show
// (title under 60 characters, description under 160).
// Owner 2026-11-25: a search for the name returned other companies called Contrax and none of our pages.
// The title carries the full address so the name and what we do read together.
const SITE_TITLE = "Contrax Private Projects (contrax.company) for Contractors";
const SITE_DESCRIPTION =
  "Private building projects found early in public records, from the first plan to the permit, coast to coast. A new list for contractors every Monday.";

export const Route = createRootRoute({
  // Owner 2026-12-21: the old government pages send a visitor with no account to the private list.
  beforeLoad: ({ location }) => (isRetiredGovPath(location.pathname) ? sendVisitorsToList() : undefined),
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: SITE_TITLE },
      { name: "description", content: SITE_DESCRIPTION },
      { name: "robots", content: "index, follow" },
      { name: "google-site-verification", content: "14cRTUtBuCR8nXM6pL0FhR8H1TTtm3OpmFZgOYCxNBc" },
      // FlexOffers site verification tag (owner supplied 2026-12-09).
      { name: "fo-verify", content: "5fd2e8ff-2dee-4587-a48d-ae232a840e1a" },

      // Open Graph
      { property: "og:type", content: "website" },
      { property: "og:url", content: PROD_URL },
      { property: "og:title", content: SITE_TITLE },
      { property: "og:description", content: SITE_DESCRIPTION },
      { property: "og:site_name", content: "Contrax Private Projects" },
      { property: "og:image", content: `${PROD_URL}/og/general.png` },
      { property: "og:image:type", content: "image/png" },
      { property: "og:image:alt", content: "Contrax: private construction projects from public permit records" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },

      // Twitter Card
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: SITE_TITLE },
      { name: "twitter:description", content: SITE_DESCRIPTION },
      { name: "twitter:image", content: `${PROD_URL}/og/general.png` },
      { name: "twitter:image:alt", content: "Contrax: private construction projects from public permit records" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "stylesheet", href: adminCss },
      { rel: "icon", type: "image/png", href: "/logo.png?v=3" },
    ],
  }),
  notFoundComponent: () => (
    <div className="flex min-h-screen items-center justify-center bg-gray-50">
      <div className="text-center">
        <h1 className="text-4xl font-bold text-slate-900">404</h1>
        <p className="mt-2 text-gray-500">Page not found</p>
        <a
          href="/"
          className="mt-4 inline-block text-sm font-medium text-blue-600 hover:text-blue-500"
        >
          &larr; Back to home
        </a>
      </div>
    </div>
  ),
  component: RootComponent,
});

// ── Page View Analytics ──────────────────────────────────────────────────────
// Self-hosted traffic tracking. Fires a fire-and-forget POST to
// /api/track-visitor (kind="page") on the initial load and on every route
// change — the same single intake endpoint trackEvent() uses (kind="event").
// Same-path hits are deduped to once per 5 minutes (per browser session).
// Never blocks rendering and never surfaces errors to the user — the endpoint
// itself swallows failures too. /api/page-view stays as a thin forwarder for
// legacy beacons.
const PAGE_VIEW_DEDUPE_MS = 5 * 60 * 1000;

// Initialize before React effects (including landing-page events) send a
// tracking beacon. SSR does not execute this browser-only branch.
if (typeof window !== "undefined") {
  initBotId({ protect: [
    { path: "/api/track-visitor", method: "POST", advancedOptions: { checkLevel: "basic" } },
    { path: "/api/page-view", method: "POST", advancedOptions: { checkLevel: "basic" } },
    { path: "/api/event", method: "POST", advancedOptions: { checkLevel: "basic" } },
  ] });
}

function recordPageView(path: string) {
  if (typeof window === "undefined") return;
  if (path.startsWith("/admin")) return; // don't track admin views
  if (isAutomatedBrowser()) return; // headless crawlers: no tracking call (see track.ts)
  // Persistent per-visitor + per-session identity (first-party, self-hosted).
  // getOrCreateVisitorId() sets the `contrax_vid` cookie on first call so it is
  // in place before the first page view; the id also rides in the body.
  const ids = trackingIds();
  const payload: Record<string, string | undefined> = {
    path,
    kind: "page",
    referrer: document.referrer || undefined,
    visitor_id: ids.visitor_id,
    visit_id: ids.visit_id,
  };
  // When the viewer is a logged-in user, carry their identity so the post-login
  // lifecycle stays tied to the account. Anonymous visitors simply omit these.
  const user = getTrackingUser();
  if (user) {
    payload.user_id = user.id;
    payload.user_email = user.email;
  }
  // Batched with the page's tracking events (src/lib/track-queue.ts).
  enqueueTracking(payload);
}

function PageViewTracker() {
  const location = useLocation();
  // Module-scoped so the dedupe window survives across route navigations
  // (the root component stays mounted for the whole session).
  const lastSentRef = useRef<Map<string, number>>(new Map());
  const firstRef = useRef(true);

  useEffect(() => {
    const path = location.pathname;
    if (!path) return;
    const now = Date.now();
    const lastSent = lastSentRef.current.get(path) ?? 0;
    if (now - lastSent < PAGE_VIEW_DEDUPE_MS) return;
    lastSentRef.current.set(path, now);
    if (firstRef.current) {
      firstRef.current = false;
      // Resolve the logged-in identity BEFORE the first page view so a
      // returning/active user's very first view is already stamped with their
      // user_id/user_email. Cache is then warm for every subsequent view/event.
      // resolveTrackingUser() never throws, so anonymous visitors send
      // immediately with no user fields.
      resolveTrackingUser().finally(() => recordPageView(path));
      return;
    }
    recordPageView(path);
  }, [location.pathname]);

  // One `page_engaged` event per page once the visitor reads 15 s or scrolls
  // halfway (owner 2026-10-06), so one-page visits show who actually stayed.
  useEffect(() => {
    if (!location.pathname || isAutomatedBrowser()) return;
    return watchEngagement(location.pathname);
  }, [location.pathname]);

  return null;
}

// ── First-Touch Acquisition Attribution ─────────────────────────────────────
// Sets the `contrax_attr` cookie ONCE on the visitor's first arrival (only when
// it is not already present, so the first-touch source is preserved for 30 days
// even as they navigate /signup, /pricing, /api/*). The cookie carries the
// source/medium/campaign/click_id resolved from the URL query (utm_* / fbclid /
// gclid) or the referring site. SameSite=Lax + Path=/ means it survives the
// Facebook/LinkedIn cross-site click into the app and is sent on every
// first-party request. Placed BEFORE PageViewTracker so the cookie is set before
// the first /api/page-view POST fires, letting the server stamp the same hit.
function AttributionCookie() {
  useEffect(() => {
    try {
      if (typeof window === "undefined") return;
      // Ensure the persistent per-visitor id cookie exists on first arrival so
      // it is already in place before the first page-view/event POST fires.
      getOrCreateVisitorId();
      // Already set — never clobber the first-touch attribution.
      if (
        document.cookie
          .split(";")
          .some((part) => part.trim().startsWith(ATTR_COOKIE_NAME + "="))
      ) {
        return;
      }
      const attr = resolveAttribution({
        cookie: document.cookie,
        search: window.location.search,
        referer: document.referrer || null,
      });
      document.cookie = attributionCookieSetHeader(attr);
    } catch {
      // attribution must never break rendering
    }
  }, []);
  return null;
}
// ── Root Document ──────────────────────────────────────────────────────────────
function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
        {/* Impact site verification tag (owner supplied 2026-12-08). Impact reads the "value" attribute, not "content". */}
        <meta name="impact-site-verification" {...({ value: "ef01e6db-5b10-41f6-bd58-4fa4564e01f8" } as Record<string, string>)} />
        {/* Impact publisher website verification (owner supplied). */}
        <script
          type="text/javascript"
          dangerouslySetInnerHTML={{
            __html: "(function(i,m,p,a,c,t){c.ire_o=p;c[p]=c[p]||function(){(c[p].a=c[p].a||[]).push(arguments)};t=a.createElement(m);var z=a.getElementsByTagName(m)[0];t.async=1;t.src=i;z.parentNode.insertBefore(t,z)})('https://utt.impactcdn.com/P-A7916731-89e0-45be-9ad2-7039fd0dc6781.js','script','impactStat',document,window);impactStat('transformLinks');impactStat('trackImpression');",
          }}
        />
      </head>
      <body className="antialiased">
        {children}
        <Scripts />
      </body>
    </html>
  );
}

// Google Ads tag (owner 2026-10-04): loaded after first render, never on /admin.
function GoogleAdsTag() {
  const { pathname } = useLocation();
  useEffect(() => {
    loadGoogleAdsTag(pathname);
  }, [pathname]);
  return null;
}

function RootComponent() {
  const { pathname } = useLocation();
  return (
    <RootDocument>
      <Outlet />
      {/* Owner 2026-11-30: the sitewide sponsor line, at the foot of every page (~/lib/sponsor). */}
      <SponsorSpot pathname={pathname} />
      <GoogleAdsTag />
      <AttributionCookie />
      <PageViewTracker />
      <ReturnVisitorCatch />
    </RootDocument>
  );
}
