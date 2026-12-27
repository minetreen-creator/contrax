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
export const SUPPLIER_PLAN_STEER = "Most suppliers sell in more than one city. Multi-Market covers up to four for $129 a month, and All-Access covers every market for $249 with a spreadsheet your sales team can sort.";

/** Owner 2026-12-23 ("yes"): a follow link where it costs no sale: after a payment, after a Monday email signup, and in the footer. Never above the buy box. */
export const FACEBOOK_PAGE = "https://www.facebook.com/profile.php?id=61593835047770";
export const FOLLOW_LINE = "Follow Contrax on Facebook for new markets and big projects as they land";
export const FOLLOW_LABEL = "Follow us on Facebook";
