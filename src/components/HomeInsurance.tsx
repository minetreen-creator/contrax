import { INSURANCE_REFERRAL_DEFAULT_URL, INSURANCE_REFERRAL_DISCLOSURE, INSURANCE_REFERRAL_EVENT } from "~/lib/insurance-referral";
import { trackEvent } from "~/lib/track";

/**
 * The insurance partner row on the homepage (owner 2026-12-17, on his approved NEXT Insurance
 * affiliate link: "put it on the main page"). It sits under the private jobs card and is smaller
 * than it, so it does not compete with the two things the page sells. The disclosure line is the
 * same one the bid pages show (src/lib/insurance-referral.ts). Nothing here states a price, a
 * turnaround or a saving: those are the partner's to state.
 */
export function HomeInsurance({ privateWork = false }: { privateWork?: boolean }) {
  return (
    <section aria-labelledby="home-insurance" className="mx-auto max-w-7xl px-5 pb-10 sm:px-8">
      <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm sm:p-7 lg:flex lg:items-center lg:justify-between lg:gap-10">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-wide text-[#3e5478]">{privateWork ? "Before you start" : "Before you bid"}</p>
          <h2 id="home-insurance" className="mt-2 text-2xl font-extrabold leading-tight tracking-tight text-[#0a1f44] sm:text-3xl">
            No certificate of insurance, no contract
          </h2>
          <p className="mt-2 max-w-2xl text-base text-[#3e5478]">
            {privateWork
              ? "Owners and general contractors ask for proof of liability insurance before you set foot on site."
              : "Public agencies ask for proof of liability insurance before they award, and many private owners ask before you set foot on site."}{" "}
            Get a free quote from NEXT Insurance, which covers contractors, cleaners, landscapers and the building trades.
          </p>
          <p className="mt-2 max-w-2xl text-xs text-[#3e5478]">{INSURANCE_REFERRAL_DISCLOSURE}</p>
        </div>
        <a
          href={INSURANCE_REFERRAL_DEFAULT_URL}
          target="_blank"
          rel="sponsored noopener noreferrer"
          onClick={() => trackEvent(INSURANCE_REFERRAL_EVENT, privateWork ? "home_private" : "home")}
          className="mt-5 inline-flex min-h-[52px] shrink-0 items-center justify-center rounded-full bg-amber-400 px-7 py-3 text-center text-base font-extrabold uppercase tracking-wide text-slate-950 hover:bg-amber-300 lg:mt-0"
        >
          Get a free insurance quote →
        </a>
      </div>
    </section>
  );
}
