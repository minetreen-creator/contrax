/**
 * Mission Control live alerts (issue #788, owner 2026-10-20): one iPhone web
 * push to the owner for each new real visitor session. PURE (no I/O):
 * who qualifies, what the lock screen says, and subscription validation.
 * Storage and sending live in live-push.server.ts.
 */
import { dataCenterLocation } from "./visitor-intel";

/** Our own test IP, Anthropic's outbound range, crawlers and link-preview
 *  fetchers — the same IP arms BOT_EXCLUSION_SQL drops from every board. */
const EXCLUDED_IP_PREFIXES = [
  "160.79.104.", "160.79.105.", "160.79.106.", "160.79.107.", "160.79.108.", "160.79.109.", "160.79.110.", "160.79.111.",
  "66.249.", "66.102.", "74.125.", "40.77.", "157.55.", "207.46.",
  "66.220.", "31.13.", "173.252.", "104.189.", "69.171.", "157.240.",
];
const EXCLUDED_IPS = new Set(["34.214.71.218"]);

// Owner 2026-12-31: silence phone alerts from recurring bot locations only.
// This is deliberately NOT an access block or an analytics exclusion. A real
// visitor in one of these cities can still browse, sign up, and buy; paid
// order alerts use their independent Stripe fulfillment path.
const MUTED_VISITOR_ALERT_LOCATIONS = new Set([
  "santa clara|ca",
  "new york city|ny", "new york|ny",
  "newark|nj",
  "scalp level|pa",
  "seattle|wa",
]);
const ALERT_REGION_CODES: Record<string, string> = {
  california: "ca", "new york": "ny", "new jersey": "nj", pennsylvania: "pa", washington: "wa",
};
function mutedVisitorAlertLocation(city: string | null, region: string | null): boolean {
  const c = String(city ?? "").trim().toLowerCase();
  const r = String(region ?? "").trim().toLowerCase();
  return MUTED_VISITOR_ALERT_LOCATIONS.has(`${c}|${ALERT_REGION_CODES[r] ?? r}`);
}


export interface VisitFacts {
  ip: string | null;
  path: string;
  city: string | null;
  region: string | null;
  /** True when the signed-in user is an admin or test account. */
  internal: boolean;
  /** Successful server-side BotID human verdict; unknown traffic must not push. */
  verifiedHuman: boolean;
}

/** Does this first page of a visit deserve an alert? Bots and QA are already dropped before intake. */
export function alertEligible(v: VisitFacts): boolean {
  if (!v.verifiedHuman || v.internal) return false;
  if (v.path.startsWith("/admin") || v.path.startsWith("/api/")) return false;
  const ip = v.ip ?? "";
  if (EXCLUDED_IPS.has(ip) || EXCLUDED_IP_PREFIXES.some((p) => ip.startsWith(p))) return false;
  // Email link scanners (Microsoft Safe Links etc.) come from data-center towns.
  if (dataCenterLocation(v.city, v.region) || mutedVisitorAlertLocation(v.city, v.region)) return false;
  return true;
}

export interface AlertText {
  title: string;
  body: string;
  tag: string;
}

/** Lock-screen text: approximate place, device, new or returning, landing page. Never an IP or email. */
export function alertText(v: { city: string | null; region: string | null; device: string | null; returning: boolean; path: string; visitId: string }): AlertText {
  const place = [v.city, v.region].filter(Boolean).join(", ") || "Unknown location";
  const device = v.device ? v.device.charAt(0).toUpperCase() + v.device.slice(1).toLowerCase() : "Device unknown";
  const page = v.path.split("?")[0].slice(0, 60) || "/";
  return {
    title: v.returning ? "🔁 Returning visitor on Contrax" : "👋 New visitor on Contrax",
    body: `${place} · ${device} · ${page}`,
    tag: `visit-${v.visitId}`.slice(0, 64),
  };
}

/**
 * Hot-lead pages (owner 2026-10-27: "on mobile, it should stay on"): a real
 * visitor reaching one of these gets a second, louder-titled push once per
 * visit, because a phone can't keep the Mission Control siren running in a
 * locked or background tab. Mirrors the buy / Bid Scout pages that score a
 * lead hot in hot-leads.ts, plus the founding offer and the data API page.
 */
const HOT_PUSH_PAGE = /^\/(pricing|upgrade|signup|post-checkout|bid-scout|bid-fit-review|founding-businesses|data)(\/|$)/;

export function hotPushPage(path: string): boolean {
  return HOT_PUSH_PAGE.test((path.split("?")[0] || "/").toLowerCase());
}

/**
 * A signed-in account without a paid plan is back on a buy page (owner 2026-11-15: "he's been on
 * the upgrade pages the other day but never upgrades" → "yes"). These are the people worth a
 * personal note the same day. `earlierVisits` is how many earlier visits looked at a buy page.
 */
const REPEAT_UPGRADE_PAGE = /^\/(pricing|upgrade)(\/|$)/;
export function repeatUpgradePage(path: string): boolean {
  return REPEAT_UPGRADE_PAGE.test((path.split("?")[0] || "/").toLowerCase());
}
/** Paid, granted and demo accounts are left out; so is anyone we cannot look up. */
export function repeatUpgradeEligible(u: { subscription_status?: string | null; full_access?: boolean | null; plan_tier?: string | null } | null | undefined, earlierVisits: number): boolean {
  if (!u || earlierVisits < 1) return false;
  return u.subscription_status !== "active" && !u.full_access && u.plan_tier !== "demo";
}
/** Lock-screen text. Never an IP or email: Mission Control shows who it is. */
export function repeatUpgradeText(v: { userId: string; day: string; city: string | null; region: string | null; earlierVisits: number }): AlertText & { url: string } {
  const place = [v.city, v.region].filter(Boolean).join(", ") || "Unknown location";
  const times = v.earlierVisits + 1;
  return {
    title: "👀 Back on the upgrade page",
    body: `A signed-in account in ${place} is looking at plans for the ${times === 2 ? "2nd" : times === 3 ? "3rd" : `${times}th`} time and has not bought. Worth a personal note today.`,
    tag: `upgrade-repeat-${v.userId}-${v.day}`.slice(0, 64),
    url: "/admin/live",
  };
}

/** Lock-screen text for a hot lead. Never an IP or email. */
export function hotAlertText(v: { city: string | null; region: string | null; device: string | null; path: string; visitId: string }): AlertText {
  const place = [v.city, v.region].filter(Boolean).join(", ") || "Unknown location";
  const d = String(v.device ?? "").toLowerCase();
  const on = d === "mobile" ? " on their phone" : d === "tablet" ? " on a tablet" : d === "desktop" ? " on a computer" : "";
  const page = v.path.split("?")[0].slice(0, 60) || "/";
  // Owner 2026-11-03: the "say hi" chat is gone; plain words, not a status line.
  return {
    title: "🔥 Hot lead on Contrax",
    body: `Someone in ${place} is looking at ${page}${on} right now.`,
    tag: `hot-${v.visitId}`.slice(0, 64),
  };
}

/**
 * A visitor answered the owner's "Say hi" chat (owner 2026-10-27: "when I say
 * hi, I should be notified when they respond"). One push per reply; the tag is
 * per visitor so a burst of replies stacks into one lock-screen card. The
 * reply text is the visitor's own words shown only on the owner's devices.
 */
export function chatReplyAlertText(v: { visitorId: string; body: string }): AlertText & { url: string } {
  const text = v.body.replace(/\s+/g, " ").trim();
  const quote = text.length > 140 ? `${text.slice(0, 139)}…` : text;
  return {
    title: "💬 A visitor replied on Contrax",
    body: `"${quote}" Open Mission Control to answer.`,
    tag: `chat-${v.visitorId}`.slice(0, 64),
    url: "/admin/live",
  };
}

export interface PushSubscriptionInput {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** Accepts only an https push endpoint with both keys; anything else is null. */
export function parseSubscription(raw: unknown): PushSubscriptionInput | null {
  const s = raw as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  if (!s || typeof s.endpoint !== "string" || !s.keys) return null;
  const { p256dh, auth } = s.keys;
  if (typeof p256dh !== "string" || typeof auth !== "string") return null;
  let url: URL;
  try {
    url = new URL(s.endpoint);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || s.endpoint.length > 1000) return null;
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(p256dh) || !/^[A-Za-z0-9_-]{8,100}$/.test(auth)) return null;
  return { endpoint: s.endpoint, p256dh, auth };
}

/** A push service answering 404 or 410 means the subscription is gone for good. */
export function subscriptionExpired(statusCode: number | undefined): boolean {
  return statusCode === 404 || statusCode === 410;
}
