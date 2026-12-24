import { isQaTraffic } from "~/lib/qa-traffic";
/**
 * Google Ads tag (owner 2026-10-04, account AW-18493657028).
 *
 * Loaded in the browser after the page renders (never blocks it), never on
 * /admin pages and never for automated browsers. A completed signup is reported
 * to Google as a conversion so ads can be judged by signups, not clicks:
 * set GOOGLE_ADS_SIGNUP_LABEL to the label of the "Signup" conversion action
 * (Google Ads → Goals → Conversions; send_to "AW-…/<label>"). Until a label is
 * set, the signup is still sent as a standard "sign_up" event.
 */
export const GOOGLE_ADS_ID = "AW-18493657028";
export const GOOGLE_ADS_SIGNUP_LABEL = "0Qa5CKOFzpAdEMSfu_JE";

type Gtag = (...args: unknown[]) => void;
declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: Gtag;
  }
}

/** True when the tag should load on this path (never on admin pages). */
export function adsTagAllowed(pathname: string): boolean {
  return !pathname.startsWith("/admin") && !pathname.startsWith("/bid-fit-review/request");
}

let loaded = false;

/** Inject gtag.js once and configure the Ads account. Browser only; safe to call repeatedly. */
export function loadGoogleAdsTag(pathname: string): void {
  if (loaded || typeof window === "undefined" || typeof document === "undefined") return;
  if (!adsTagAllowed(pathname) || isQaTraffic()) return;
  try {
    if (navigator.webdriver === true) return;
  } catch {
    // ignore
  }
  loaded = true;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() {
    // gtag.js reads the `arguments` object, not an array.
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  } as Gtag;
  window.gtag("js", new Date());
  window.gtag("config", GOOGLE_ADS_ID);
  const s = document.createElement("script");
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${GOOGLE_ADS_ID}`;
  document.head.appendChild(s);
}

/** The gtag call for a completed signup. */
export function signupConversionCall(label: string = GOOGLE_ADS_SIGNUP_LABEL): [string, string, Record<string, string>] {
  return label
    ? ["event", "conversion", { send_to: `${GOOGLE_ADS_ID}/${label}` }]
    : ["event", "sign_up", { send_to: GOOGLE_ADS_ID }];
}

/** Report a completed signup to Google Ads (no-op when the tag isn't loaded). */
export function reportSignupConversion(): void {
  if (typeof window === "undefined" || typeof window.gtag !== "function" || isQaTraffic()) return;
  try {
    window.gtag(...signupConversionCall());
  } catch {
    // ads reporting must never break the signup flow
  }
}

/**
 * Owner 2026-12-23 (the buying-path review): the only thing reported to Google Ads was a signup,
 * and nobody signs up any more, so the ads could not be judged by sales. A purchase is now reported
 * from the thanks page. Set GOOGLE_ADS_PURCHASE_LABEL to the label of a "Purchase" conversion action
 * in the Ads account; until then it goes as a standard "purchase" event, which the account records
 * but does not count as a conversion.
 */
// Set 2026-12-23: the "Purchase" conversion action made that evening in the Ads account that runs the campaign.
export const GOOGLE_ADS_PURCHASE_LABEL = "hWLvCJmIs9MdEMSfu_JE";
const PURCHASE_VALUE: Record<string, number> = { pass: 19, report: 149 };
export function purchaseConversionCall(kind: string, label: string = GOOGLE_ADS_PURCHASE_LABEL): [string, string, Record<string, string | number>] {
  const value = PURCHASE_VALUE[kind];
  const money: Record<string, string | number> = value ? { value, currency: "USD" } : {};
  return label ? ["event", "conversion", { send_to: `${GOOGLE_ADS_ID}/${label}`, ...money }] : ["event", "purchase", { send_to: GOOGLE_ADS_ID, ...money }];
}
/** Report a purchase once per browser tab (a reload of the thanks page is not a second sale). */
export function reportPurchaseConversion(kind: string): void {
  if (typeof window === "undefined" || typeof window.gtag !== "function" || isQaTraffic()) return;
  try {
    if (window.sessionStorage.getItem("cx_purchase_reported") === "1") return;
    window.sessionStorage.setItem("cx_purchase_reported", "1");
    window.gtag(...purchaseConversionCall(kind));
  } catch {
    // ads reporting must never break the thanks page
  }
}
