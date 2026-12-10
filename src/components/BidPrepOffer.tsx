import { useEffect, useState, type FormEvent } from "react";
import { BID_PREP_FEDERAL_BEFORE, BID_PREP_FEDERAL_MIN_BUSINESS_DAYS, BID_PREP_NO_PROMISE, bidPrepTerms, bidPrepTierOffered, prepAfterNotice } from "~/lib/bid-prep";
import { trackEvent } from "~/lib/track";

/** Fired by the first-screen line to open the offer further down the page. */
const OPEN_EVENT = "contrax:open-bid-prep";
export const BID_PREP_TOP_LINE = "No time for the paperwork? We prepare this bid for you.";

/**
 * The same offer, in the first screen of the bid page (owner 2026-12-01, "how can we make it more
 * visible?": in two weeks 241 people read a bid page and nobody tapped the offer, which sat three
 * or four screens down on a phone). One line and one button; the details open where they always were.
 */
export function BidPrepTopLine({ bidId, dueDate, federal = false }: { bidId: number; dueDate: string | null; federal?: boolean }) {
  const t = bidPrepTerms(federal ? "federal" : "standard");
  if (!bidPrepTierOffered(t.tier, dueDate)) return null;
  return (
    <a
      href="#bid-prep"
      onClick={() => {
        trackEvent("bid_prep_top_click", String(bidId));
        window.dispatchEvent(new Event(OPEN_EVENT));
      }}
      className="mt-3 flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl border-2 border-emerald-500/70 bg-emerald-500/10 px-4 py-3 text-left hover:bg-emerald-500/20"
    >
      <span className="text-sm font-semibold text-emerald-100">{BID_PREP_TOP_LINE}</span>
      <span className="shrink-0 rounded-lg bg-emerald-500 px-3 py-1.5 text-sm font-bold text-slate-950">{t.price} →</span>
    </a>
  );
}

/**
 * The offer at the moment a member opens the official notice (owner 2026-12-10). The notice opens in
 * a new tab; this is what they find on the bid page when they come back to it. One button, which
 * opens the full offer further down. Nothing shows on a bid too close to its deadline.
 */
export function BidPrepAfterNotice({ bidId, dueDate, federal = false, shown }: { bidId: number; dueDate: string | null; federal?: boolean; shown: boolean }) {
  const tier = federal ? "federal" : "standard";
  const offered = bidPrepTierOffered(tier, dueDate);
  useEffect(() => {
    if (shown && offered) trackEvent("bid_prep_notice_shown", String(bidId));
  }, [shown, offered, bidId]);
  if (!shown || !offered) return null;
  const w = prepAfterNotice(tier);
  return (
    <div className="mx-5 mb-3 rounded-xl border-2 border-emerald-500/70 bg-emerald-500/10 p-4">
      <p className="text-base font-bold text-white">{w.heading}</p>
      <p className="mt-1 text-sm text-emerald-100">{w.body}</p>
      <a
        href="#bid-prep"
        onClick={() => {
          trackEvent("bid_prep_notice_click", String(bidId));
          window.dispatchEvent(new Event(OPEN_EVENT));
        }}
        className="mt-3 inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-400 sm:w-auto"
      >
        {w.button} →
      </a>
    </div>
  );
}

const field = "mt-1 w-full rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500";

/**
 * "We prepare this bid for you" (owner 2026-11-17): the $199 one-time service, offered on the bid
 * the visitor is reading. Closed by default so it does not push the bid's own facts down; shown
 * only when the bid has enough days left to do the work properly (bidPrepOffered).
 */
export function BidPrepOffer({ bidId, dueDate, federal = false }: { bidId: number; dueDate: string | null; federal?: boolean }) {
  const t = bidPrepTerms(federal ? "federal" : "standard");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, show);
    if (window.location.hash === "#bid-prep") show();
    return () => window.removeEventListener(OPEN_EVENT, show);
  }, []);
  if (!bidPrepTierOffered(t.tier, dueDate)) return null;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    trackEvent("bid_prep_checkout", String(bidId));
    try {
      const res = await fetch("/api/bid-prep/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...Object.fromEntries(new FormData(e.currentTarget)), bidId }),
      });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (res.ok && data.url) { window.location.href = data.url; return; }
      setError(data.error ?? "Something went wrong. Please try again.");
    } catch {
      setError("Something went wrong. Please try again.");
    }
    setBusy(false);
  }

  return (
    <section id="bid-prep" className="mt-5 scroll-mt-20 rounded-2xl border-2 border-emerald-500/70 bg-slate-900 p-4 sm:p-5">
      <p className="text-xs font-bold uppercase tracking-wide text-emerald-400">Done for you · {t.price} one time</p>
      {federal ? (
        <>
          <h2 className="mt-1 text-lg font-bold text-white">Done-for-you federal Bid Prep: {t.price}</h2>
          <p className="mt-1 text-sm font-semibold text-emerald-200">For federal solicitations closing in {BID_PREP_FEDERAL_MIN_BUSINESS_DAYS} or more business days.</p>
          <p className="mt-1.5 text-sm text-slate-300">
            Hand off the federal paperwork. We untangle the solicitation, fill in the standard forms and hand you a clean, submission-ready
            packet in {t.delivery}, leaving you two full business days to review, sign and upload.
          </p>
        </>
      ) : (
        <>
          <h2 className="mt-1 text-lg font-bold text-white">Want to bid on this but hate the paperwork? We prepare it for you.</h2>
          <p className="mt-1.5 text-sm text-slate-300">
            We read the solicitation, build the checklist, fill in the forms and assemble the packet. You set your price, sign and submit.
            Delivered by email within {t.delivery} of your company details.
          </p>
        </>
      )}
      {!open ? (
        <button
          type="button"
          onClick={() => { setOpen(true); trackEvent("bid_prep_open", String(bidId)); }}
          className="mt-3 w-full rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-400 sm:w-auto"
        >
          {federal ? "Order federal Bid Prep" : "Prepare this bid for me"} · {t.price}
        </button>
      ) : (
        <>
          <p className="mt-4 text-sm font-semibold text-white">What we do:</p>
          <ul className="mt-2 space-y-1.5 text-sm text-slate-300">
            {t.includes.map((f) => (
              <li key={f}>✓ {f}</li>
            ))}
          </ul>
          <p className="mt-4 text-sm font-semibold text-white">What you provide:</p>
          <ul className="mt-2 space-y-1.5 text-sm text-slate-300">
            {t.youProvide.map((f) => (
              <li key={f}>• {f}</li>
            ))}
          </ul>
          {federal ? (
            <>
              <p className="mt-4 text-sm font-semibold text-white">Before you order:</p>
              <ul className="mt-2 space-y-1.5 text-sm text-slate-300">
                {BID_PREP_FEDERAL_BEFORE.map((f) => (
                  <li key={f}>• {f}</li>
                ))}
              </ul>
            </>
          ) : null}
          <p className="mt-3 text-sm text-slate-400">{BID_PREP_NO_PROMISE}</p>
          <p className="mt-3 rounded-lg bg-emerald-950/60 px-3 py-2 text-sm font-semibold text-emerald-200">{t.guarantee}</p>
          <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-semibold text-slate-200">
              Work email
              <input name="email" type="email" required autoComplete="email" maxLength={254} className={field} />
            </label>
            <label className="text-sm font-semibold text-slate-200">
              Company name
              <input name="company" required autoComplete="organization" maxLength={150} className={field} />
            </label>
            {/* Honeypot: people never see or fill this. */}
            <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-60 sm:w-auto"
              >
                {busy ? "Opening secure checkout…" : `Continue to payment · ${t.price}`}
              </button>
              <p className="mt-2 text-xs text-slate-400">One-time payment through Stripe. Nothing renews. Right after you pay, a short form asks for your company details.</p>
              {error ? <p role="alert" className="mt-2 text-sm font-semibold text-red-300">{error}</p> : null}
            </div>
          </form>
        </>
      )}
    </section>
  );
}
