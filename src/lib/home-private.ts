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
export const HOME_PRIVATE_HEAD = "private building projects, found before the work is handed out.";
export const HOME_PRIVATE_HEAD_2 = "Know about the job while there is still time to get on it.";
export const HOME_PRIVATE_SUB =
  "Shops, offices, warehouses, apartments and medical buildings, read every week from state, city and county records across Virginia, Maryland and Washington, DC. Not government work, and not already out for bid.";
export const HOME_PRIVATE_BUTTON = "See the private jobs";

export const HOME_PRIVATE_STEPS: readonly { n: string; title: string; what: string }[] = [
  { n: "1", title: "We read the records", what: "Rezonings, site plans and building permits, as cities and counties publish them." },
  { n: "2", title: "You get the list every Monday", what: "What each project is, where it is, where it stands and the next date that matters." },
  { n: "3", title: "You make the call first", what: "Where the record names who is behind the job or who is running it, the list does too." },
];

export const HOME_PRIVATE_CREDITS = `Video: ${HOME_V3_VIDEO.credit}. Photo: ${HOME_V3_PHOTOS.street.credit} on Unsplash. They show construction work in general, not Contrax customers or projects on the list.`;
