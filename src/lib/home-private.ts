/**
 * The private-jobs homepage (owner 2026-12-20: "we will no longer do government bids from this day
 * forward"; "keep bulldozer background for private jobs and all other media on site as well").
 * It uses the same footage and photograph as homepage v3 (src/lib/home-v3.ts) and nothing about
 * government bids. The government homepage is still reachable at /?preview=v3 and the earlier one
 * at /?preview=v2. Set HOME_PRIVATE_LIVE to false to put homepage v3 back. PURE.
 */
import { HOME_V3_PHOTOS, HOME_V3_VIDEO } from "~/lib/home-v3";

export const HOME_PRIVATE_LIVE = true;

/** The private homepage shows unless the visitor asked for one of the earlier ones. */
export function showHomePrivate(live: boolean, previewV2: boolean, previewV3: boolean): boolean {
  return live && !previewV2 && !previewV3;
}

export const HOME_PRIVATE_KICKER = "Contrax Private Projects";
export const HOME_PRIVATE_HEAD = "private building projects, from early plans to newly filed permits.";
export const HOME_PRIVATE_HEAD_2 = "Know about the job while there is still time to get on it.";
export const HOME_PRIVATE_SUB =
  "Shops, offices, warehouses, apartments and medical buildings, read every week from state, city and county records coast to coast. Not government work.";
export const HOME_PRIVATE_BUTTON = "See the private jobs";

export const HOME_PRIVATE_STEPS: readonly { n: string; title: string; what: string }[] = [
  { n: "1", title: "We read the records", what: "Rezonings, site plans and building permits, as cities and counties publish them." },
  { n: "2", title: "You get the list every Monday", what: "What each project is, where it is, where it stands and the next date that matters." },
  { n: "3", title: "You make the call first", what: "Where the record names who is behind the job or who is running it, the list does too." },
];

export const HOME_PRIVATE_CREDITS = `Video: ${HOME_V3_VIDEO.credit}. Photo: ${HOME_V3_PHOTOS.street.credit} on Unsplash. They show construction work in general, not Contrax customers or projects on the list.`;

/** Owner 2026-12-23: the Contrax commercial on the homepage, under the hero. Re-render the file when the market count in it goes stale. */
export const HOME_VIDEO = { src: "/media/contrax-commercial.mp4", poster: "/media/contrax-commercial-poster.jpg" } as const;
export const HOME_VIDEO_HEAD = "See how it works in 37 seconds";
export const HOME_VIDEO_BUTTON = "See your city for 14 days: $19 (comes off your first month if you stay) →";

/** Owner 2026-12-23 ("Only do 4"): the supplier page was reachable from the footer only. These put it where a visitor sees it, and put a buy button on the page. */
export const SUPPLIER_LINK_LINE = "Sell to contractors? Suppliers, rental yards and staffing firms use the same list";
export const SUPPLIER_LINK_BUTTON = "See how suppliers use it →";
export const SUPPLIER_PASS_LINE = "Try one city first: 14 days of its full list, contractors named where the record names them.";
export const BROKER_PASS_LINE = "Try one city first: 14 days of its full list, early plans included where the city records them.";
export const BROKER_PLAN_STEER = "Most brokers work one metro. Single Market is $49 a month. Multi-Market covers up to four for $129, and All-Access covers every market for $249 with a spreadsheet you can sort by town, size or company.";
export const SUPPLIER_PLAN_STEER = "Most suppliers sell in more than one city. Multi-Market covers up to four for $129 a month, and All-Access covers every market for $249 with a spreadsheet your sales team can sort.";

/** Owner 2026-12-23 ("yes"): a follow link where it costs no sale: after a payment, after a Monday email signup, and in the footer. Never above the buy box. */
export const FACEBOOK_PAGE = "https://www.facebook.com/profile.php?id=61593835047770";
export const FOLLOW_LINE = "Follow Contrax on Facebook for new markets and big projects as they land";
export const FOLLOW_LABEL = "Follow us on Facebook";

/**
 * Owner 2026-12-28 ("yes", after a homepage review he passed along): three doors by kind of customer, a short
 * "Why Contrax" block that uses the two lead times measured that morning, and one line that ties the $19 pass
 * to the monthly plans so a first-time reader does not take the two prices for a contradiction.
 */
export const HOME_PATHS_HEAD = "Who is the list for?";
export const HOME_PATHS: readonly { key: string; title: string; text: string; link: string; href: string }[] = [
  { key: "contractors", title: "Contractors and subcontractors", text: "See what is being planned and permitted in your city, with the owner, contractor or architect where the record names one.", link: "See the list by market", href: "/private-projects" },
  { key: "suppliers", title: "Suppliers and rental companies", text: "Know which sites will need materials and equipment, and who is building them, while the job is still on paper.", link: "See how suppliers use it", href: "/for-suppliers" },
  { key: "services", title: "Cleaning and service trades", text: "New offices, clinics, restaurants and shops need a final clean and then regular service. Get to the builder or the owner first.", link: "See how cleaning companies use it", href: "/for/post-construction-cleaning" },
];
/** Measured 2026-12-28 on the list itself: 8,893 permits with both a filed and an issued date (middle 35 days); 1,810 Texas registry projects with a stated start (middle 58 days). */
export const HOME_WHY_HEAD = "Why Contrax";
export const HOME_WHY_MEASURED = "Measured on the list, December 28, 2026";
export const HOME_WHY: readonly { title: string; text: string }[] = [
  { title: "Earlier", text: "A permit is typically on the list about five weeks before it is issued. In Texas, state-registered projects are on it about two months before work is scheduled to start." },
  { title: "From the public record", text: "Every project comes from a permit filing, a site plan, a rezoning case or a state registry. Each one shows its stage, so you can tell early plans from work already under way." },
  { title: "One list, one price", text: "Your city's projects in one email and one spreadsheet. One flat price, with no fee per project and no sales calls from us." },
];
export const HOME_PASS_BRIDGE = "Not ready for a monthly plan? Start with the $19 14-Day Pass: one city, one payment, no renewal.";
