/**
 * Stripe integration for Contrax.
 *
 * Provides Stripe client initialization, webhook handling, and Checkout Session
 * creation for the post-checkout flow — when a user pays on Stripe, this
 * creates/links their Contrax account and returns a session token so they can
 * be logged in automatically.
 */

import Stripe from "stripe";
import { sql } from "~/db";
import { handleBidScoutSubscriptionEvent } from "~/lib/bid-scout";
import { sendWelcomeEmail } from "~/lib/email";
import { hashPassword } from "~/lib/password";
import { issuePasswordResetToken, SET_PASSWORD_TOKEN_TTL_MS } from "~/lib/password-reset-tokens";
import { HOLIDAY_AMOUNT_OFF, HOLIDAY_COUPON, HOLIDAY_END_MS, HOLIDAY_SUBMIT_MESSAGE, holidaySaleApplies } from "~/lib/holiday-sale";
import { STARTER_ANNUAL_PRICE, STARTER_MONTHLY_CENTS, VAD_STARTER_MONTHLY_CENTS,
  checkoutCreatedAccount,
  STARTER_FIRST_MONTH_AMOUNT_OFF,
  STARTER_FIRST_MONTH_COUPON,
  starterFirstMonthApplies,
} from "~/lib/starter-offer";
import {
  CHECKOUT_SUBMIT_MESSAGE,
  STARTER_PASS_AMOUNT,
  STARTER_MONTHLY_FLAG,
  STARTER_PASS_PRODUCT_DESCRIPTION,
  STARTER_PASS_PRODUCT_NAME,
  STARTER_PASS_SUBMIT_MESSAGE,
  STARTER_PASS_CONTINUE_CENTS,
  PASS_CONTINUE_MIN_LEAD_SECONDS,
  passContinueSubmitMessage,
  passEndDateLabel,
} from "~/lib/starter-pass";

// ── Client Initialization ──────────────────────────────────────────────────────

let stripeClient: Stripe | null = null;

/**
 * Tests only: use a fake client, or `null` to go back to building the real one.
 * Mocking this whole module with `mock.module` replaces it for every later test
 * file in the same `bun test` run (the registry is process-global), which broke
 * annual-billing.test.ts; injecting the client keeps the module real.
 */
export function setStripeClientForTests(client: Stripe | null): void {
  stripeClient = client;
}

export function getStripe(): Stripe {
  if (stripeClient) return stripeClient;

  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) {
    throw new Error("STRIPE_SECRET_KEY is not set");
  }
  stripeClient = new Stripe(key, {
    apiVersion: "2024-12-18.acacia" as any, // Latest stable at time of writing
  });
  return stripeClient;
}

// ── Types ──────────────────────────────────────────────────────────────────────

export interface WebhookResult {
  success: boolean;
  token?: string;
  email?: string;
  planTier?: string | null;
  redirectTo?: string;
  error?: string;
}

export type PlanTier = "starter" | "professional" | "agency" | "savings_premium";

export interface CreateCheckoutSessionResult {
  success: boolean;
  url?: string;
  error?: string;
}

// ── Plan Tier → Price ID Mapping ───────────────────────────────────────────────
//
// These are the Stripe Price IDs for each plan tier. They are populated via
// the dynamic lookup (getPriceIdForPlanTier) which queries the Stripe API.
// The hardcoded map below serves as a fallback. Update these when the Stripe
// products are created or if the price IDs change.
//
// To find the correct price IDs, run:
//   bun -e 'import Stripe from "stripe"; const s = new Stripe(process.env.STRIPE_SECRET_KEY!);
//   s.prices.list({limit:20}).then(p => p.data.forEach(pr => console.log(pr.id, pr.product, pr.unit_amount)))'

const FALLBACK_PRICE_IDS: Record<PlanTier, string | null> = {
  starter: "price_1U2y1cGdL43e7acF50TNgt3n",
  professional: "price_1U2y2yGdL43e7acFIKCGrdQj",
  agency: "price_1U2y3vGdL43e7acFXKIkatzr",
  savings_premium: "price_1Tz7wZRgqhxm74mTtb7yMkXs",
};

/** Expected unit_amount (in cents) for each plan tier. Used to filter out
 *  stale active prices in the Stripe catalog when looking up by product name. */
const EXPECTED_UNIT_AMOUNTS: Record<PlanTier, number | null> = {
  // Locates the Starter catalog product only; Starter checkouts bill STARTER_MONTHLY_CENTS inline.
  starter: 1900,       // $19.00 (legacy catalog price)
  professional: 7900,  // $79.00
  agency: 19900,       // $199.00
  savings_premium: null, // one-time price — amount varies
};

// ── Annual billing (owner 2026-10-02: "2 months free") ─────────────────────────
//
// A yearly plan costs 10 × the monthly price (12 months for the price of 10).
// There are no separate yearly Prices in the Stripe catalog: the checkout
// builds the yearly line item inline (`price_data`) on the SAME Product as the
// tier's monthly price, so the subscription, its metadata (plan_tier, user_id)
// and the webhook flow are identical to a monthly one; only the amount and the
// billing interval differ.

export type BillingInterval = "month" | "year";

/** Yearly unit_amount (cents) per tier: 10 × the monthly price. */
export const ANNUAL_UNIT_AMOUNTS: Partial<Record<PlanTier, number>> = {
  starter: STARTER_ANNUAL_PRICE * 100, // $90/yr (owner 2026-11-22: "$90 is good"; kept at $90 when the month went to $19, owner 2026-11-29)
  professional: 7900 * 10, // $790/yr
  agency: 19900 * 10, // $1,990/yr
};

// ── Founding-member offer (owner 2026-10-03) ──────────────────────────────────
//
// Starter at $9/month FOR LIFE for the first FOUNDING_MEMBER_LIMIT customers.
// Like the yearly plan there is no separate catalog Price: the checkout builds
// the line item inline (`price_data`) on the Starter Product, and a Stripe
// subscription keeps its price until it is changed, so "for life" holds for as
// long as the member stays subscribed. Every founding subscription carries
// `founding_member: "true"` metadata; the spot count is read LIVE from Stripe
// (countFoundingMembers) before each founding checkout, so the "first 10" limit
// is real. If the count cannot be read the offer is unavailable (fail closed).

export const FOUNDING_MEMBER_LIMIT = 10;
/** $9.00 a month, in cents. */
export const FOUNDING_MEMBER_UNIT_AMOUNT = 900;
/** Subscription statuses that hold a founding spot (a canceled one frees it). */
const FOUNDING_HOLDING_STATUSES = new Set(["active", "trialing", "past_due", "unpaid", "incomplete"]);

/** Founding subscriptions that currently hold a spot (live Stripe search). */
export async function countFoundingMembers(): Promise<number> {
  let count = 0;
  let page: string | undefined;
  for (let i = 0; i < 10; i++) {
    const res = await getStripe().subscriptions.search({
      query: "metadata['founding_member']:'true'",
      limit: 100,
      ...(page ? { page } : {}),
    });
    for (const sub of res.data) if (FOUNDING_HOLDING_STATUSES.has(sub.status)) count++;
    if (!res.has_more || !res.next_page) break;
    page = res.next_page;
  }
  return count;
}

/** Founding spots left (0..LIMIT), or null when Stripe cannot be read. */
export async function foundingSpotsRemaining(): Promise<number | null> {
  // Retired for new purchases. Existing subscriptions keep their Stripe price.
  return 0;
}

/** Monthly price in whole dollars per tier (the catalog prices above). */
export const MONTHLY_PRICE_USD: Partial<Record<PlanTier, number>> = {
  starter: STARTER_MONTHLY_CENTS / 100,
  professional: 79,
  agency: 199,
};

// ── Veterans Against Diabetes (VAD) partner pricing ────────────────────────────
//
// VAD partner members get EXCLUSIVE pricing for the first 12 months via the
// `VAD26` server-side verification code (entered on the /vad partner page):
//   - Starter:      $10/mo  (owner 2026-11-09; regular Starter is $14). Billed inline on the
//                           VAD Starter product, since its catalog price is $14.
//   - Professional: $59/mo  (normally $79)
//   - Agency:       $149/mo (normally $199)
//
// This is NOT a Stripe promo/discount code — `VAD26` is OUR OWN code. When the
// code is presented, the checkout simply uses dedicated exact VAD Stripe prices
// for the tier ($14/$59/$149 recurring). The webhook still grants the customer
// the NORMAL tier (starter/professional/agency) via `plan_tier` metadata; only
// the price differs, so a VAD member gets the exact same product/features.

/** Expected VAD unit_amount (in cents) for the three VAD-paid tiers — used to
 *  prefer the exact VAD price if multiple active VAD prices exist for a tier. */
const VAD_EXPECTED_UNIT_AMOUNTS: Partial<Record<PlanTier, number>> = {
  starter: 1400,        // $14.00
  professional: 5900,   // $59.00
  agency: 14900,        // $149.00
};

/**
 * FALLBACK VAD Stripe Price IDs for each VAD-paid tier.
 *
 * These are the LIVE VAD Stripe price IDs (Veterans Against Diabetes partner
 * pricing, selected by the `VAD26` server-side verification code):
 *   - Starter      $14.00/mo  → price_1U8AsfGdL43e7acFAolkeOnS
 *   - Professional $59.00/mo  → price_1U8AYqGdL43e7acFJ4IWddcj
 *   - Agency       $149.00/mo → price_1U8AZqGdL43e7acFHY4MEhzA
 *
 * `getVadPriceIdForPlanTier` first tries the live API lookup (active prices
 * tagged `vad:"true"` + matching `plan_tier` on price/product metadata) and
 * only falls back to this map if the API lookup fails or returns no VAD match.
 * Because these are the exact, verified live VAD prices, the fallback is
 * deterministic and always resolves VAD checkout to the correct price — the
 * API lookup is purely an optimization.
 *
 * Update these ONLY if the VAD prices are replaced in Stripe. To list the
 * current VAD prices:
 *   bun -e 'import Stripe from "stripe"; const s = new Stripe(process.env.STRIPE_SECRET_KEY!);
 *   s.prices.list({active:true,limit:100,expand:["data.product"]}).then(p =>
 *     p.data.forEach(pr => { const prod = pr.product as any;
 *       if (pr.metadata?.vad === "true" || prod?.metadata?.vad === "true")
 *         console.log(pr.id, prod?.metadata?.plan_tier ?? pr.metadata?.plan_tier, pr.unit_amount) }))'
 */
const FALLBACK_VAD_PRICE_IDS: Record<PlanTier, string | null> = {
  starter: "price_1U8AsfGdL43e7acFAolkeOnS", // VAD Starter product (catalog $14/mo; checkout bills $10 inline)
  professional: "price_1U8AYqGdL43e7acFJ4IWddcj", // VAD Professional $59/mo (VAD26)
  agency: "price_1U8AZqGdL43e7acFHY4MEhzA", // VAD Agency $149/mo (VAD26)
  savings_premium: null, // not part of the VAD offering
};

/**
 * Look up the dedicated VAD Stripe Price ID for a given plan tier.
 *
 * Strategy (robust to Stripe data inconsistencies that caused the live Starter
 * VAD mismatch):
 *   1. Query Stripe for ACTIVE prices, paginating ALL pages — the old code only
 *      fetched the first `limit: 100` active prices and a truncated first page
 *      could let a VAD price (e.g. Starter) fall outside the scan window.
 *   2. A price is a VAD candidate when EITHER the price metadata OR the product
 *      metadata carries `vad == "true"` (either location is accepted).
 *   3. The tier must match on EITHER the price metadata OR the product metadata
 *      `plan_tier` (the old code checked `plan_tier` only on the product, which
 *      missed tiers tagged on the price metadata instead).
 *   4. Prefer the exact expected VAD unit_amount (VAD_EXPECTED_UNIT_AMOUNTS);
 *      otherwise use the first VAD candidate for the tier. A differing
 *      unit_amount never breaks resolution.
 *   5. If no VAD price is found via the API, fall back to the deterministic
 *      FALLBACK_VAD_PRICE_IDS map (the live VAD price IDs).
 *
 * Logs which resolution path was used so the outcome is observable in prod.
 * Throws only if neither the API lookup nor the fallback resolves a VAD price.
 */
async function getVadPriceIdForPlanTier(planTier: PlanTier): Promise<string> {
  const stripe = getStripe();
  const expectedAmount = VAD_EXPECTED_UNIT_AMOUNTS[planTier];

  try {
    // Gather VAD candidates across ALL active prices (paginate fully so a
    // truncated first page can't hide a VAD price).
    const matching: { price: Stripe.Price; unitAmount: number | null }[] = [];
    let startingAfter: string | undefined;
    let pages = 0;
    const MAX_PAGES = 10; // 10 * 100 = 1000 active prices; safety cap

    do {
      const prices = await stripe.prices.list({
        active: true,
        expand: ["data.product"],
        limit: 100,
        ...(startingAfter ? { starting_after: startingAfter } : {}),
      });

      for (const price of prices.data) {
        const product =
          typeof price.product === "string"
            ? null
            : (price.product as Stripe.Product | null);
        // VAD tag on EITHER the price or its product.
        const isVad =
          price.metadata?.vad === "true" || product?.metadata?.vad === "true";
        if (!isVad) continue;
        // Tier on EITHER the price or its product metadata.
        const tierMatch =
          price.metadata?.plan_tier === planTier ||
          product?.metadata?.plan_tier === planTier;
        if (!tierMatch) continue;
        matching.push({ price, unitAmount: price.unit_amount ?? null });
      }

      startingAfter = prices.has_more
        ? prices.data[prices.data.length - 1]?.id
        : undefined;
      pages += 1;
      if (pages >= MAX_PAGES) break;
    } while (startingAfter);

    if (matching.length > 0) {
      // Prefer the exact expected VAD amount; otherwise the first candidate.
      const exact =
        expectedAmount != null
          ? matching.find((m) => m.unitAmount === expectedAmount)
          : undefined;
      const chosen = (exact ?? matching[0]).price;
      console.log(
        `[VAD-price] plan_tier="${planTier}" resolved via LIVE API lookup: ` +
          `${chosen.id} (unit_amount=${chosen.unit_amount}, ` +
          `${matching.length} VAD candidate(s) for tier)`,
      );
      return chosen.id;
    }

    console.warn(
      `[VAD-price] plan_tier="${planTier}": no matching active VAD price found ` +
        `via API (${matching.length} candidates) — falling back to ` +
        `FALLBACK_VAD_PRICE_IDS. If a match was expected, verify the price/product ` +
        `metadata (vad="true" + plan_tier="${planTier}" on price and/or product) ` +
        `and that the price is active.`,
    );
  } catch (err) {
    console.warn(
      `[VAD-price] plan_tier="${planTier}" API lookup failed ` +
        `(will use fallback): ${(err as Error).message}`,
    );
  }

  const fallback = FALLBACK_VAD_PRICE_IDS[planTier];
  if (fallback) {
    console.log(
      `[VAD-price] plan_tier="${planTier}" resolved via FALLBACK: ${fallback}`,
    );
    return fallback;
  }

  throw new Error(
    `No VAD Stripe price ID configured for plan_tier="${planTier}". ` +
      `Refill FALLBACK_VAD_PRICE_IDS in src/lib/stripe.ts or tag a VAD price ` +
      `in Stripe (metadata vad="true" + plan_tier="${planTier}").`,
  );
}

/**
 * Look up the Stripe Price ID for a given plan tier.
 *
 * Queries the Stripe API for active prices, then matches by product name or
 * metadata.plan_tier. Falls back to the FALLBACK_PRICE_IDS map if the API
 * lookup fails or returns no results.
 */
async function getPriceIdForPlanTier(planTier: PlanTier): Promise<string> {
  const stripe = getStripe();

  try {
    // Fetch all active prices with expanded product data
    const prices = await stripe.prices.list({
      active: true,
      expand: ["data.product"],
      limit: 100,
    });

    // Plan tier → search terms for matching
    const productNameMap: Record<PlanTier, string> = {
      starter: "Starter",
      professional: "Professional",
      agency: "Agency",
      savings_premium: "Premium",
    };

    const targetName = productNameMap[planTier];

    const expectedAmount = EXPECTED_UNIT_AMOUNTS[planTier];

    for (const price of prices.data) {
      const product = price.product as Stripe.Product | undefined;
      if (!product) continue;

      // Skip prices whose unit_amount doesn't match what we expect —
      // this prevents stale active prices (e.g. old $49/$149/$399) from
      // being returned when the catalog has both old and new prices active.
      if (expectedAmount !== null && price.unit_amount !== expectedAmount) {
        continue;
      }

      // Match by metadata.plan_tier first
      if (product.metadata?.plan_tier === planTier) {
        return price.id;
      }

      // Match by product name
      if (
        product.name &&
        product.name.toLowerCase().includes(targetName.toLowerCase())
      ) {
        return price.id;
      }
    }

    // If no match found via API, try the hardcoded fallback
    console.warn(
      `No Stripe price found for plan_tier="${planTier}" via API lookup — ` +
        `ensure products have metadata.plan_tier set in the Stripe dashboard`,
    );
  } catch (err) {
    console.warn(
      `Stripe price lookup failed (will try fallback): ${(err as Error).message}`,
    );
  }

  // Fallback to hardcoded map
  const fallback = FALLBACK_PRICE_IDS[planTier];
  if (fallback) return fallback;

  throw new Error(
    `No Stripe price ID configured for plan_tier="${planTier}". ` +
      `Set metadata.plan_tier on the product in the Stripe dashboard, or ` +
      `update FALLBACK_PRICE_IDS in src/lib/stripe.ts.`,
  );
}

// ── Checkout Session Creation ──────────────────────────────────────────────────

const BASE_URL = process.env.PROD_URL || "https://www.contrax.company";

export type CheckoutMode = "payment" | "subscription";

export interface CreateCheckoutSessionOptions {
  /** Logged-in Contrax user id — stored in session metadata so the webhook can
   *  attribute the payment to the right account without relying on email. */
  userId?: number | string | null;
  /** A guest's email from the $5 page (owner 2026-11-04): pre-fills Stripe and
   *  gives the checkout follow-up an address. Ignored when userId is set. */
  customerEmail?: string | null;
  /** The buyer's `contrax_vid` visitor cookie (owner 2026-11-04): stored in
   *  metadata so the webhook can tie their visit to the new account. */
  visitorId?: string | null;
  /**
   * "payment" for one-time prices, "subscription" for recurring (monthly)
   * prices. Defaults to "subscription" — all three Contrax plans are billed
   * monthly, and a recurring price rejected in "payment" mode.
   */
  mode?: CheckoutMode;
  /**
   * Optional server-side verification code. The only supported value is
   * "VAD26" (Veterans Against Diabetes partner code). When present, the
   * checkout uses the dedicated exact VAD Stripe price for the tier instead of
   * the standard one, and `promo_code: "VAD26"` is recorded on the session
   * metadata for attribution. This is NOT a Stripe promo/discount code — it is
   * our own server-side verification that selects pre-existing VAD prices.
   */
  promoCode?: string;
  /**
   * "month" (default) or "year". A yearly checkout bills ANNUAL_UNIT_AMOUNTS
   * (10 × monthly) once a year on the tier's own Product. Yearly is offered for
   * Starter, Professional and Agency only, and not with the VAD partner code.
   */
  interval?: BillingInterval;
  /**
   * Founding-member price: Starter at FOUNDING_MEMBER_UNIT_AMOUNT a month for
   * life. Starter + monthly only, not with VAD; refused once
   * FOUNDING_MEMBER_LIMIT spots are held or when the count cannot be read.
   */
  founding?: boolean;
  /**
   * Starter 30-day pass (owner 2026-10-30, src/lib/starter-pass.ts): a one-time
   * $5 payment for 30 days of Starter, no automatic renewal. Monthly Starter
   * only; the route decides who gets it (starterCheckoutKind).
   */
  starterPass?: boolean;
  /** A monthly Starter subscription without the $5 first-month coupon (a returning pass buyer). */
  fullPrice?: boolean;
  /**
   * A pass buyer continuing by choice (owner 2026-11-22): monthly Starter at the pass holder's
   * price (STARTER_PASS_CONTINUE_CENTS). With `trialEndSec` the first charge falls on that
   * moment (the day the pass ends) and nothing is charged at checkout.
   */
  passContinue?: boolean;
  trialEndSec?: number | null;
  /**
   * The daily money-path check (src/lib/path-checks.ts), owner 2026-11-03: the
   * session is labeled ("Contrax path check" / metadata probe=path_check) and
   * expires in about 30 minutes, so it doesn't look like a buyer in Stripe.
   */
  probe?: boolean;
}

/** Stripe's shortest allowed checkout lifetime is 30 minutes; one more for clock skew. */
export const PROBE_SESSION_SECONDS = 31 * 60;

/**
 * Create a Stripe Checkout Session for a given plan tier.
 *
 * The returned URL should be used to redirect the customer to Stripe's hosted
 * checkout page. On completion, the webhook handler will receive the
 * `checkout.session.completed` event with `metadata.plan_tier` (and
 * `metadata.user_id` when the buyer was logged in) set.
 */
/**
 * The one-time "$5 first month" Starter coupon (see starter-offer.ts), created
 * on first use and checked on every use so a hand-edited coupon can never
 * discount more than intended.
 */
/**
 * The holiday sale coupon (holiday-sale.ts): $21 off the first yearly Starter invoice, so the year
 * is $69 and renews at $90. Created on first use, cannot be redeemed after the sale ends, and
 * checked on every use so a hand-edited coupon can never discount more than intended.
 */
async function ensureHolidayCoupon(): Promise<void> {
  const stripe = getStripe();
  let coupon: Stripe.Coupon;
  try {
    coupon = await stripe.coupons.retrieve(HOLIDAY_COUPON);
  } catch (e) {
    if ((e as { code?: string }).code !== "resource_missing") throw e;
    try {
      coupon = await stripe.coupons.create(
        {
          id: HOLIDAY_COUPON,
          amount_off: HOLIDAY_AMOUNT_OFF,
          currency: "usd",
          duration: "once",
          redeem_by: Math.floor(HOLIDAY_END_MS / 1000),
          name: "Holiday sale: $69 first year",
        },
        { idempotencyKey: HOLIDAY_COUPON },
      );
    } catch (error) {
      if ((error as { code?: string }).code !== "resource_already_exists") throw error;
      coupon = await stripe.coupons.retrieve(HOLIDAY_COUPON);
    }
  }
  if (coupon.amount_off !== HOLIDAY_AMOUNT_OFF || coupon.currency !== "usd" || coupon.duration !== "once" || !coupon.valid) {
    throw new Error("Holiday sale coupon does not match the offer.");
  }
}

async function ensureStarterFirstMonthCoupon(): Promise<void> {
  const stripe = getStripe();
  let coupon: Stripe.Coupon;
  try {
    coupon = await stripe.coupons.retrieve(STARTER_FIRST_MONTH_COUPON);
  } catch (e) {
    if ((e as { code?: string }).code !== "resource_missing") throw e;
    try {
      coupon = await stripe.coupons.create(
        {
          id: STARTER_FIRST_MONTH_COUPON,
          amount_off: STARTER_FIRST_MONTH_AMOUNT_OFF,
          currency: "usd",
          duration: "once",
          name: "Starter: $9 first month",
        },
        { idempotencyKey: STARTER_FIRST_MONTH_COUPON },
      );
    } catch (error) {
      if ((error as { code?: string }).code !== "resource_already_exists") throw error;
      coupon = await stripe.coupons.retrieve(STARTER_FIRST_MONTH_COUPON);
    }
  }
  if (coupon.amount_off !== STARTER_FIRST_MONTH_AMOUNT_OFF || coupon.currency !== "usd" || coupon.duration !== "once" || !coupon.valid) {
    throw new Error("Starter first-month coupon does not match the offer.");
  }
}

export async function createCheckoutSession(
  planTier: PlanTier,
  opts: CreateCheckoutSessionOptions = {},
): Promise<CreateCheckoutSessionResult> {
  try {
    // Owner 2026-11-22: "get rid of any VAD information and payments". The VAD26 partner price is no
    // longer sold: the code is ignored and the buyer gets the regular checkout. The VAD price ids
    // below stay only so subscriptions already running on them are still recognised.
    const isVad: boolean = false;
    const interval: BillingInterval = opts.interval ?? "month";
    const annualAmount = ANNUAL_UNIT_AMOUNTS[planTier];
    if (interval === "year" && (isVad || !annualAmount)) {
      return { success: false, error: "Yearly billing is not available for this plan." };
    }
    const founding = opts.founding === true;
    if (founding) return { success: false, error: "The $9 founding-member offer has ended. See /founding-businesses for the current launch offer." };
    const priceId = isVad
      ? await getVadPriceIdForPlanTier(planTier)
      : await getPriceIdForPlanTier(planTier);
    const mode: CheckoutMode = opts.mode ?? "subscription";
    if (interval === "year" && mode !== "subscription") {
      return { success: false, error: "Yearly billing is a subscription." };
    }

    // Yearly: the same Product as the monthly price, billed 10 × monthly once a year.
    let lineItem: Stripe.Checkout.SessionCreateParams.LineItem = { price: priceId, quantity: 1 };
    if (founding) {
      const monthly = await getStripe().prices.retrieve(priceId);
      const productId = typeof monthly.product === "string" ? monthly.product : monthly.product.id;
      lineItem = {
        price_data: {
          currency: monthly.currency || "usd",
          product: productId,
          unit_amount: FOUNDING_MEMBER_UNIT_AMOUNT,
          recurring: { interval: "month" },
        },
        quantity: 1,
      };
    } else if (interval === "month" && planTier === "starter" && isVad) {
      // Owner 2026-11-09: veterans' Starter is $10 a month (regular Starter is $14). Billed inline on
      // the VAD Starter product, so the subscription stays on the veterans' product and metadata.
      const monthly = await getStripe().prices.retrieve(priceId);
      const productId = typeof monthly.product === "string" ? monthly.product : monthly.product.id;
      lineItem = {
        price_data: {
          currency: monthly.currency || "usd",
          product: productId,
          unit_amount: VAD_STARTER_MONTHLY_CENTS,
          recurring: { interval: "month" },
        },
        quantity: 1,
      };
    } else if (interval === "month" && planTier === "starter" && !isVad) {
      // Owner 2026-11-09: Starter is $14 a month. Billed inline on the Starter product, so a
      // catalog lookup can never pick the old $19 price or the veterans' product.
      const monthly = await getStripe().prices.retrieve(priceId);
      const productId = typeof monthly.product === "string" ? monthly.product : monthly.product.id;
      lineItem = {
        price_data: {
          currency: monthly.currency || "usd",
          product: productId,
          unit_amount: STARTER_MONTHLY_CENTS,
          recurring: { interval: "month" },
        },
        quantity: 1,
      };
    } else if (interval === "year") {
      const monthly = await getStripe().prices.retrieve(priceId);
      const productId = typeof monthly.product === "string" ? monthly.product : monthly.product.id;
      lineItem = {
        price_data: {
          currency: monthly.currency || "usd",
          product: productId,
          unit_amount: annualAmount!,
          recurring: { interval: "year" },
        },
        quantity: 1,
      };
    }

    // Legacy catalog prices share a product named "Contrax Agency". Never
    // display that name for Starter/Professional (including founding/yearly).
    // Correct catalogs retain their existing product/price IDs. The inline
    // repair preserves the amount, interval and tax configuration; entitlement
    // continues to come from the session/subscription metadata below.
    if (!isVad && planTier !== "savings_premium") {
      const names = { starter: "Contrax Starter", professional: "Contrax Professional", agency: "Contrax Agency" };
      const monthly = await getStripe().prices.retrieve(priceId, { expand: ["product"] });
      const product = typeof monthly.product === "string" ? null : monthly.product;
      if (!product || product.deleted) throw new Error("Checkout product is unavailable.");
      if (product.name !== names[planTier]) {
        const amount = founding ? FOUNDING_MEMBER_UNIT_AMOUNT
          : interval === "year" ? annualAmount!
          : planTier === "starter" ? STARTER_MONTHLY_CENTS : monthly.unit_amount;
        if (amount == null) throw new Error("Checkout price amount is unavailable.");
        const taxCode = typeof product.tax_code === "string" ? product.tax_code : product.tax_code?.id;
        lineItem = {
          price_data: {
            currency: monthly.currency,
            unit_amount: amount,
            recurring: { interval },
            ...(monthly.tax_behavior ? { tax_behavior: monthly.tax_behavior } : {}),
            product_data: {
              name: names[planTier],
              metadata: { plan_tier: planTier },
              ...(taxCode ? { tax_code: taxCode } : {}),
            },
          },
          quantity: 1,
        };
      }
    }

    // Starter for a new buyer (owner 2026-11-22: "$9 a month, automatic, cancel anytime"): a monthly
    // subscription at STARTER_PASS_AMOUNT, billed inline. Until that day this was a one-time 30-day pass.
    const starterPass = opts.starterPass === true && planTier === "starter" && interval === "month" && !isVad && !founding;
    if (opts.starterPass === true && !starterPass) {
      return { success: false, error: "The $12 a month price is for monthly Starter only." };
    }
    if (starterPass) {
      lineItem = {
        price_data: {
          currency: "usd",
          unit_amount: STARTER_PASS_AMOUNT,
          recurring: { interval: "month" },
          product_data: {
            name: STARTER_PASS_PRODUCT_NAME,
            description: STARTER_PASS_PRODUCT_DESCRIPTION,
            metadata: { plan_tier: "starter", [STARTER_MONTHLY_FLAG]: "true" },
          },
        },
        quantity: 1,
      };
    }
    const passContinue = opts.passContinue === true && !starterPass && planTier === "starter" && interval === "month" && mode === "subscription" && !isVad && !founding;
    if (opts.passContinue === true && !passContinue) {
      return { success: false, error: "The pass holder's price is for monthly Starter only." };
    }
    if (passContinue) {
      lineItem = {
        price_data: {
          currency: "usd",
          unit_amount: STARTER_PASS_CONTINUE_CENTS,
          recurring: { interval: "month" },
          product_data: { name: "Contrax Starter", metadata: { plan_tier: "starter", pass_continue: "true" } },
        },
        quantity: 1,
      };
    }
    const trialEnd = passContinue && typeof opts.trialEndSec === "number" && opts.trialEndSec - Math.floor(Date.now() / 1000) >= PASS_CONTINUE_MIN_LEAD_SECONDS ? Math.floor(opts.trialEndSec) : null;
    const sessionMode: CheckoutMode = starterPass ? "subscription" : mode;

    const metadata: Record<string, string> = { plan_tier: planTier };
    if (starterPass) metadata[STARTER_MONTHLY_FLAG] = "true";
    if (passContinue) metadata.pass_continue = "true";
    if (interval === "year") {
      metadata.billing_interval = "year";
    }
    if (founding) {
      metadata.founding_member = "true";
    }
    if (opts.userId != null) {
      metadata.user_id = String(opts.userId);
    } else {
      // Pay first, account after (starter-offer.ts guestCheckoutAllowed).
      metadata.guest_checkout = "true";
    }
    if (isVad) {
      metadata.promo_code = "VAD26";
    }
    if (opts.probe) metadata.probe = "path_check";
    if (opts.visitorId) metadata.visitor_id = String(opts.visitorId).slice(0, 64);

    const firstMonth = !starterPass && !passContinue && opts.fullPrice !== true && starterFirstMonthApplies({ planTier, interval, mode, vad: isVad });
    if (firstMonth) {
      metadata.first_month_offer = STARTER_FIRST_MONTH_COUPON;
      await ensureStarterFirstMonthCoupon();
    }

    // Holiday sale (owner 2026-12-13): the yearly Starter plan is $69 for the first year, then $90.
    const holiday = !isVad && !founding && holidaySaleApplies({ planTier, interval, mode });
    if (holiday) {
      metadata.holiday_sale = HOLIDAY_COUPON;
      await ensureHolidayCoupon();
    }

    const session = await getStripe().checkout.sessions.create({
      mode: sessionMode,
      line_items: [lineItem],
      // Owner 2026-10-30 (item 3): what happens next, under the pay button.
      ...(planTier !== "savings_premium" ? { custom_text: { submit: { message: starterPass ? STARTER_PASS_SUBMIT_MESSAGE : passContinue ? passContinueSubmitMessage(trialEnd ? passEndDateLabel(new Date(trialEnd * 1000)) : null) : holiday ? HOLIDAY_SUBMIT_MESSAGE : CHECKOUT_SUBMIT_MESSAGE } } } : {}),
      ...(firstMonth ? { discounts: [{ coupon: STARTER_FIRST_MONTH_COUPON }] } : holiday ? { discounts: [{ coupon: HOLIDAY_COUPON }] } : {}),
      metadata,
      ...(opts.userId == null && opts.customerEmail ? { customer_email: opts.customerEmail } : {}),
      ...(opts.probe
        ? { client_reference_id: "contrax-path-check", expires_at: Math.floor(Date.now() / 1000) + PROBE_SESSION_SECONDS }
        : {}),
      // Carry the SAME attribution metadata on the SUBSCRIPTION (not just the
      // checkout session) so the lifecycle webhook can attribute
      // customer.subscription.* / invoice.* events even if it never saw the
      // checkout — the Grants checkout has always done this. `subscription_data`
      // is only valid in subscription mode (a one-time price would be rejected),
      // so it is omitted for mode="payment".
      ...(sessionMode === "subscription" ? { subscription_data: { metadata, ...(trialEnd ? { trial_end: trialEnd } : {}) } } : {}),
      success_url: `${BASE_URL}/post-checkout?session_id={CHECKOUT_SESSION_ID}&plan=${planTier}`,
      // Send canceled buyers back to the offer they were considering (#441).
      cancel_url: isVad
        ? `${BASE_URL}/vad`
        : planTier === "savings_premium"
          ? `${BASE_URL}/`
          : `${BASE_URL}/upgrade?checkout=cancelled&plan=${planTier}`,
    });

    if (!session.url) {
      return { success: false, error: "Stripe did not return a checkout URL" };
    }

    return { success: true, url: session.url };
  } catch (err) {
    const message = (err as Error).message;
    console.error("Failed to create Stripe checkout session:", message);
    return { success: false, error: message };
  }
}

/**
 * Ends the plan subscription a buyer was already paying for once their new one is recorded, so
 * nobody is charged for two plans (owner 2026-12-04: the $90 year for people paying by the month).
 * Never throws: a failure is logged for the owner and the purchase still stands.
 */
async function endReplacedSubscription(
  priorSubscriptionId: string | null,
  newSubscriptionId: string | null,
  userId: number,
): Promise<void> {
  const { shouldEndReplacedSubscription } = await import("~/lib/replaced-subscription");
  if (!shouldEndReplacedSubscription({ priorSubscriptionId, newSubscriptionId, priorStatus: "active" })) return;
  try {
    const prior = await getStripe().subscriptions.retrieve(priorSubscriptionId as string);
    if (!shouldEndReplacedSubscription({
      priorSubscriptionId,
      newSubscriptionId,
      priorStatus: prior.status,
      priorProduct: prior.metadata?.product ?? null,
    })) {
      console.log(`[replaced-subscription] user=${userId}: earlier plan is ${prior.status}; nothing to end`);
      return;
    }
    await getStripe().subscriptions.cancel(prior.id);
    console.log(`[replaced-subscription] user=${userId}: earlier plan ended after a new one was paid for`);
  } catch (err) {
    console.error(`[replaced-subscription] user=${userId}: could NOT end the earlier plan; it may still bill:`, (err as Error).message);
  }
}

// ── Webhook Handler ────────────────────────────────────────────────────────────

const SESSION_TTL_DAYS = 30;

/**
 * Process a Stripe webhook event.
 *
 * @param body - Raw request body string (must be raw, not JSON-parsed)
 * @param signature - The `stripe-signature` header value
 * @returns Result with session token and redirect info, or an error
 */
export async function handleStripeWebhook(
  body: string,
  signature: string,
): Promise<WebhookResult> {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret) {
    console.warn("STRIPE_WEBHOOK_SECRET not set — cannot verify webhook signatures");
    return { success: false, error: "Webhook secret not configured" };
  }

  let event: Stripe.Event;
  try {
    const stripe = getStripe();
    event = stripe.webhooks.constructEvent(body, signature, webhookSecret);
  } catch (err) {
    console.error("Stripe webhook signature verification failed:", (err as Error).message);
    return { success: false, error: "Invalid signature" };
  }

  const { handleFoundingBusinessEvent } = await import("~/lib/founding-business.server");
  await handleFoundingBusinessEvent(event);

  const { handleReviewPaymentEvent } = await import("~/lib/bid-fit-review-flow.server");
  if (await handleReviewPaymentEvent(event)) return { success: true };

  // One-time pipeline report (owner 2026-11-14): product "pipeline_report"; a paid one emails the owner.
  const { handleReportEvent } = await import("~/lib/pipeline-report.server");
  if (await handleReportEvent(event)) return { success: true };

  // State winners list, $29 one time (owner 2026-11-19): product "state_winners_list"; a paid one
  // emails the owner and the buyer's download link. Its events never reach the plan flow.
  const { handleWinnersEvent } = await import("~/lib/state-winners.server");
  if (await handleWinnersEvent(event)) return { success: true };

  // Public Bid Paperwork Pack, $19 one time (owner 2026-11-27): product "bid_paperwork_pack"; a paid
  // one emails the owner and the buyer's download link. Its events never reach the plan flow.
  const { handleBidPackEvent } = await import("~/lib/bid-pack.server");
  if (await handleBidPackEvent(event)) return { success: true };

  // Get Registered to Bid, $99 one time (owner 2026-12-13): product "get_registered_to_bid"; a paid
  // one emails the owner and sends the buyer the questions. Its events never reach the plan flow.
  const { handleRegisterEvent } = await import("~/lib/get-registered.server");
  if (await handleRegisterEvent(event)) return { success: true };

  // Done-for-you services, one time (owner 2026-12-15): products "service_*" (SAM renewal, capability
  // statement, certification, bid result); a paid one emails the owner and sends the buyer the questions.
  const { handleServiceEvent } = await import("~/lib/services.server");
  if (await handleServiceEvent(event)) return { success: true };

  // Private Projects List, $99 a month (owner 2026-12-17): product "private_projects_list"; its checkout,
  // subscription and invoice events tell the owner and never reach the plan tiers.
  const { handlePrivateListEvent } = await import("~/lib/private-list.server");
  if (await handlePrivateListEvent(event)) return { success: true };

  // Bid Prep, $199 one time (owner 2026-11-17): product "bid_prep"; a paid one emails the owner and the buyer.
  const { handleBidPrepEvent } = await import("~/lib/bid-prep.server");
  if (await handleBidPrepEvent(event)) return { success: true };

  // Contrax Bid Desk, $249 a month (owner 2026-12-13, first set at $299): product "contrax_bid_desk"; its checkout,
  // subscription and invoice events tell the owner and never reach the plan tiers.
  const { handleBidDeskEvent } = await import("~/lib/bid-desk.server");
  if (await handleBidDeskEvent(event)) return { success: true };

  // Contrax Managed, $499 a month (owner 2026-11-14: "make it a stripe payment"): its own product
  // line, owned by metadata.product === "contrax_managed"; its events never reach the plan tiers.
  const { handleManagedEvent } = await import("~/lib/contrax-managed.server");
  if (await handleManagedEvent(event)) return { success: true };

  // Sitewide sponsor spot, $99 a month (owner 2026-11-30): product "sitewide_sponsor"; its events
  // tell the owner and never reach the plan tiers.
  const { handleSponsorEvent } = await import("~/lib/sponsor.server");
  if (await handleSponsorEvent(event)) return { success: true };

  // Reseller partners (owner 2026-11-15: "make sure these payments can be put on stripe too"):
  // product "contrax_reseller", billed per client; its events never reach the plan tiers.
  const { handleResellerEvent } = await import("~/lib/reseller.server");
  if (await handleResellerEvent(event)) return { success: true };

  // Paid local-subcontractor list (owner 2026-10-30): product "sub_list".
  const { handleSubListEvent } = await import("~/lib/sub-list.server");
  if (await handleSubListEvent(event)) return { success: true };

  // $9 "What did this sell for?" for one bid (owner 2026-11-14): product "price_lookup".
  const { handlePriceLookupEvent } = await import("~/lib/price-lookup.server");
  if (await handlePriceLookupEvent(event)) return { success: true };

  // Bid Scout is a SEPARATE product (not a Contrax user plan) — consume its
  // events (checkout.session.completed / customer.subscription.deleted /
  // invoice.payment_failed) here and NEVER fall through to the user-account
  // flow below. Non-Bid-Scout events return false and take the existing path
  // byte-identically. (Owner 09-10: "Use the existing verified Stripe webhook.
  // Do not create a second webhook.")
  const bidScoutConsumed = await handleBidScoutSubscriptionEvent(event);
  if (bidScoutConsumed) {
    return { success: true };
  }

  // Contrax Grants is a SEPARATE product line (its own $19/month subscription,
  // not a tier) — its events are consumed here and NEVER fall through to the
  // user-account flow below. Ownership is proven by product:"grants" metadata or
  // an existing grants_subscriptions row; anything else returns false and takes
  // the existing path byte-identically. Entitlement is written ONLY from these
  // verified events (see src/lib/grants-subscription.server.ts).
  const { handleGrantsSubscriptionEvent } = await import(
    "~/lib/grants-subscription.server"
  );
  const grantsConsumed = await handleGrantsSubscriptionEvent(event);
  if (grantsConsumed) {
    return { success: true };
  }

  // Standalone Contractor Operations subscription. Its webhook-owned status is
  // the only authority for payment and labor workspace access.
  // Association Partner, $149/month (owner 2026-11-05): its own product line,
  // owned by metadata.product === "association_partner" or a stored subscription.
  const { handlePartnerEvent } = await import("~/lib/association-partner.server");
  if (await handlePartnerEvent(event)) return { success: true };

  // Contrax bid data feed (owner 2026-10-06): its own subscription line, owned
  // by metadata.product === "contrax_data_feed" or a stored subscription id.
  const { handleDataFeedEvent } = await import("~/lib/data-feed-billing.server");
  if (await handleDataFeedEvent(event)) return { success: true };

  const { handleOperationsEvent } = await import("~/lib/contractor-operations-billing.server");
  if (await handleOperationsEvent(event)) return { success: true };

  // The plan TIERS (Starter/Professional/Agency) keep their subscription state
  // on the `users` row (plan_tier / subscription_status / subscription_current_
  // period_end) — the same row the checkout flow below writes. Their LIFECYCLE
  // events (customer.subscription.updated/deleted, invoice.paid /
  // invoice_payment.paid / invoice.payment_failed) are consumed here, AFTER the
  // two product lines so neither Grants nor Bid Scout can be affected. Ownership
  // is proven by the stored stripe_subscription_id or the subscription's own
  // metadata; an unattributable event returns false and writes nothing
  // (fail-closed). `checkout.session.completed` is deliberately NOT handled by
  // this module — the existing user-plan flow below owns it byte-identically.
  const { handleTierSubscriptionEvent } = await import(
    "~/lib/tier-subscription.server"
  );
  const tierConsumed = await handleTierSubscriptionEvent(event);
  if (tierConsumed) {
    return { success: true };
  }

  // Only handle checkout.session.completed
  if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.async_payment_succeeded") {
    return { success: true }; // Acknowledge but no action needed
  }

  const session = event.data.object as Stripe.Checkout.Session;

  // Promotion checkouts can complete before a delayed payment settles.
  if (session.metadata?.founding_business && session.payment_status !== "paid") return { success: true };

  // Extract customer details
  const customerEmail = session.customer_details?.email;
  const stripeCustomerId =
    typeof session.customer === "string" ? session.customer : session.customer?.id;
  const stripeSubscriptionId =
    typeof session.subscription === "string"
      ? session.subscription
      : session.subscription?.id ?? null;

  if (!customerEmail) {
    console.error("Checkout session completed without customer email:", session.id);
    return { success: false, error: "No customer email in session" };
  }

  const email = customerEmail.trim().toLowerCase();

  // Determine plan tier from session metadata (set by createCheckoutSession).
  // Falls back to null for legacy payment links that don't pass metadata.
  let planTier: string | null = session.metadata?.plan_tier ?? null;

  if (!planTier) {
    console.warn(
      `Checkout session ${session.id} has no plan_tier metadata — ` +
        `the customer may have used a legacy payment link. ` +
        `plan_tier will be null; upgrade them manually if needed.`,
    );
  }

  // When the buyer was logged in, createCheckoutSession stored their Contrax
  // user id in metadata — attribute the payment to that account directly.
  const metadataUserId = session.metadata?.user_id
    ? Number(session.metadata.user_id)
    : null;

  try {
    const db = sql();

    let userId: number | null = null;
    // This checkout created the account (here, or a moment ago on
    // /post-checkout): its password is random, so the welcome email must let
    // the buyer set one (pay first, account after — starter-offer.ts).
    let createdByCheckout = false;

    if (metadataUserId && Number.isInteger(metadataUserId)) {
      // Prefer the account captured at checkout time (most reliable).
      const byId = await db`
        SELECT id FROM users WHERE id = ${metadataUserId} LIMIT 1
      `;
      if (byId.length > 0) {
        userId = (byId[0] as { id: number }).id;
      } else {
        console.warn(
          `Checkout session ${session.id} references user_id=${metadataUserId} ` +
            `which does not exist — falling back to email match`,
        );
      }
    }

    if (userId == null) {
      // Look for existing user by email
      const existing = (await db`
        SELECT id, created_at FROM users WHERE email = ${email} LIMIT 1
      `) as { id: number; created_at: Date | string }[];
      if (existing.length > 0) {
        userId = existing[0].id;
        createdByCheckout = checkoutCreatedAccount({
          metadataUserId,
          sessionCreatedMs: session.created * 1000,
          account: { id: existing[0].id, createdAtMs: new Date(existing[0].created_at).getTime() },
        });
      }
    }

    if (userId != null) {
      // The plan this account was already paying for, read before it is overwritten below
      // (owner 2026-12-04, replaced-subscription.ts).
      const [before] = (await db`
        SELECT stripe_subscription_id FROM users WHERE id = ${userId} LIMIT 1
      `) as { stripe_subscription_id: string | null }[];
      const priorSubscriptionId = before?.stripe_subscription_id ?? null;
      // Update existing user with Stripe info; payment ends the trial for good
      await db`
        UPDATE users
        SET stripe_customer_id = ${stripeCustomerId ?? null},
            stripe_subscription_id = ${stripeSubscriptionId},
            subscription_status = 'active',
            plan_tier = ${planTier},
            trial_started_at = NULL
        WHERE id = ${userId}
      `;
      // After the new subscription is stored, so the "deleted" event for the old one can no longer
      // be attributed to this account.
      // Only a plan-tier purchase replaces a plan; no other product's checkout reaches this point,
      // and this keeps it that way if one ever does.
      if (planTier && ["starter", "professional", "agency"].includes(planTier)) {
        await endReplacedSubscription(priorSubscriptionId, stripeSubscriptionId, userId);
      }
    } else {
      // Create new user with a secure random password
      const passwordHash = await hashPassword(
        crypto.randomUUID() + crypto.randomUUID(),
      );
      const inserted = await db`
        INSERT INTO users (email, password_hash, stripe_customer_id, stripe_subscription_id, subscription_status, plan_tier, trial_started_at)
        VALUES (${email}, ${passwordHash}, ${stripeCustomerId ?? null}, ${stripeSubscriptionId}, 'active', ${planTier}, NULL)
        RETURNING id
      `;
      userId = (inserted[0] as { id: number }).id;
      createdByCheckout = true;
    }

    // Starter 30-day pass dates (or clear them when this is a subscription).
    const { recordCheckoutPass } = await import("~/lib/starter-pass.server");
    await recordCheckoutPass(userId, session);
    // A sale is an event too (owner 2026-11-11), with the source the visitor arrived from.
    {
      const { recordPurchase } = await import("~/lib/checkout-attribution.server");
      await recordPurchase({ visitorId: session.metadata?.visitor_id ?? null, userId: Number(userId), label: String(planTier ?? "") });
    }
    // Tie the buyer's visit to the account (owner 2026-11-04; never throws).
    if (session.metadata?.visitor_id) {
      const { linkVisitorToUser } = await import("~/lib/checkout-attribution.server");
      await linkVisitorToUser(session.metadata.visitor_id, Number(userId));
      // Their trade and state from their latest search (owner 2026-11-04).
      const { seedProfileFromSearches } = await import("~/lib/profile-seed.server");
      const { sql: dbFactory } = await import("~/db");
      await seedProfileFromSearches(dbFactory, Number(userId), session.metadata.visitor_id);
    }

    // Create session token
    const token = crypto.randomUUID();
    const expiresAt = new Date(
      Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000,
    );

    await db`
      INSERT INTO sessions (user_id, token, expires_at)
      VALUES (${userId}, ${token}, ${expiresAt.toISOString()})
    `;

    // Fire-and-forget welcome email — don't block the webhook response. A
    // token failure still sends the email, just without the set-password link.
    const setPasswordToken = createdByCheckout
      ? await issuePasswordResetToken(email, SET_PASSWORD_TOKEN_TTL_MS).catch((err) => {
          console.error("Failed to issue set-password token:", (err as Error).message);
          return undefined;
        })
      : undefined;
    sendWelcomeEmail(email, { setPasswordToken }).catch((err) => {
      console.error("Failed to send welcome email:", (err as Error).message);
    });

    // Determine redirect target based on plan tier
    const redirectTo = planTier === "savings_premium"
      ? "/savings/dashboard"
      : "/dashboard?onboarding=true";

    return {
      success: true,
      token,
      email,
      planTier,
      redirectTo,
    };
  } catch (err) {
    console.error("Failed to process Stripe checkout:", (err as Error).message);
    return { success: false, error: "Database error" };
  }
}

// ── Session-cookie → user resolution (for raw API-route interceptors) ──────────
//
// The Stripe API endpoints live behind lightweight interceptors in serve.ts /
// vercel-entry.ts (they must handle raw bodies before SSR). Those interceptors
// can't use the @tanstack/react-start server cookie helpers, so they pass the
// raw `cookie` header here. Returns the logged-in user id, or null.

const SESSION_COOKIE_NAME = "contrax_session";

export function parseSessionCookie(cookieHeader: string | null | undefined): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    if (name === SESSION_COOKIE_NAME) {
      const value = part.slice(idx + 1).trim();
      return value || null;
    }
  }
  return null;
}

export async function resolveUserIdFromCookie(
  cookieHeader: string | null | undefined,
): Promise<number | null> {
  const token = parseSessionCookie(cookieHeader);
  if (!token) return null;
  try {
    const rows = await sql()`
      SELECT s.user_id FROM sessions s
      WHERE s.token = ${token} AND s.expires_at > NOW()
      LIMIT 1
    `;
    if (rows.length === 0) return null;
    return (rows[0] as { user_id: number }).user_id;
  } catch (err) {
    console.error("Failed to resolve user from session cookie:", (err as Error).message);
    return null;
  }
}
