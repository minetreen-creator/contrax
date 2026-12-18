import { COMING_SOON_PATH } from "~/lib/planned-bids";
import { PRIVATE_LIST_PATH, PRIVATE_LIST_PRICE } from "~/lib/private-list";
import { PRIVATE_EARLY_COUNT, PRIVATE_NAMED_COUNT, PRIVATE_STARTING_COUNT, PRIVATE_TOTAL_COUNT, privateNumber } from "~/lib/private-list-sample";
import { trackEvent } from "~/lib/track";

/**
 * The private jobs card on the homepage. It takes the place the "Coming soon" planned-contracts
 * card held since 2026-12-14 (owner 2026-12-17, with a picture of that card: "Make this the place
 * for the contractor private jobs replacing this"). The count is the Private Projects List's own.
 * The planned-contracts page keeps a link on the card's last line, so it is still one tap away.
 */
export function HomePrivateProjects() {
  return (
    <section aria-labelledby="home-private-projects" className="mx-auto max-w-7xl px-5 pb-10 sm:px-8">
      <div className="rounded-[28px] border-2 border-amber-400 bg-white p-6 shadow-md sm:p-8">
        <div className="lg:flex lg:items-center lg:justify-between lg:gap-10">
          <div>
            <p className="flex flex-wrap items-center gap-3">
              <span className="inline-block rounded-full bg-amber-400 px-4 py-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-950 sm:text-sm">Private jobs</span>
              <span className="text-xs font-semibold uppercase tracking-wide text-[#3e5478]">New list every Monday · Virginia, Maryland and DC</span>
            </p>
            <h2 id="home-private-projects" className="mt-4 text-3xl font-extrabold leading-tight tracking-tight text-[#0a1f44] sm:text-4xl">
              <span className="text-4xl sm:text-5xl">{privateNumber(PRIVATE_TOTAL_COUNT)}</span> private building projects, from the plan to the permit
            </h2>
            <p className="mt-3 max-w-2xl text-base text-[#3e5478] sm:text-lg">
              Not government and not out for bid. {privateNumber(PRIVATE_EARLY_COUNT)} are plans filed before a builder is picked. {privateNumber(PRIVATE_STARTING_COUNT)} are sites
              starting or permits filed, and {privateNumber(PRIVATE_NAMED_COUNT)} of those name who is running the job. Read from state, city and county records across Virginia, Maryland and Washington, DC.
            </p>
            <p className="mt-2 max-w-2xl text-sm text-[#3e5478]">
              {PRIVATE_LIST_PRICE}. These come from public records and published reports. Plans can change, and none are counted in the
              open-bid number above.
            </p>
          </div>
          <a
            href={`${PRIVATE_LIST_PATH}?source=home`}
            onClick={() => trackEvent("home_v3_click", "private_projects")}
            className="mt-6 inline-flex min-h-[52px] shrink-0 items-center justify-center rounded-full bg-[#0a1f44] px-7 py-3 text-center text-base font-extrabold uppercase tracking-wide text-white transition hover:bg-[#12306a] lg:mt-0"
          >
            See the private jobs →
          </a>
        </div>
        <p className="mt-5 border-t border-slate-200 pt-4 text-sm text-[#3e5478] sm:text-base">
          Looking for government work that is planned but not yet open?{" "}
          <a href={COMING_SOON_PATH} onClick={() => trackEvent("coming_soon_click", "home_private_card")} className="font-bold text-[#0a1f44] underline">
            Planned government contracts →
          </a>
        </p>
      </div>
    </section>
  );
}
