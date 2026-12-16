/**
 * Homepage v3 — a PREVIEW (owner 2026-12-15: "we need video like theirs and pictures like theirs";
 * "Show me the design first"). Real footage behind the headline, real photographs in two bands, one
 * headline and one button, and a "what kind of work do you do?" picker.
 *
 * The media are free for business use, each checked on its own page (2026-12-15): two Pexels clips
 * ("Free to use" under the Pexels licence) and one photograph marked "Free to use under the Unsplash
 * License". The owner's first two video picks were Mixkit clips that turned out to carry Mixkit's
 * Restricted licence (personal projects only), so they were replaced with these. They show public
 * work in general, so nothing on the page calls them Contrax customers or Contrax projects. The
 * owner downloaded the three files himself; they sit in public/media, trimmed to a short loop and
 * compressed (a 720p and a 360p copy of each clip). PURE.
 */
/**
 * Live since 2026-12-15 (owner: "that and switch the video clips", after "lighten the video tint and
 * then make this the live homepage"). Set to false to put the earlier homepage back; /?preview=v2
 * always shows the earlier one and /?preview=v3 always shows this one.
 */
export const HOME_V3_LIVE = true;

/** Which homepage a visitor gets: this one when it is live, unless they asked for the earlier one. */
export function showHomeV3(live: boolean, previewV2: boolean, previewV3: boolean): boolean {
  return previewV3 || (live && !previewV2);
}

export function homeV3Preview(search: string): boolean {
  return new URLSearchParams(search).get("preview") === "v3";
}

export const HOME_V3_VIDEO = {
  /** An excavator moving rock, from Pexels (owner 2026-12-15: "switch the video clips"). */
  src: "/media/hero-rock-720.mp4",
  /** The same clip, small, for phones. */
  srcSmall: "/media/hero-rock-360.mp4",
  poster: "/media/hero-rock-poster.jpg",
  credit: "Pexels",
} as const;

/** The clip beside "How it works" (owner 2026-12-15: a video in place of the road-closed photo). */
export const HOME_V3_WORK_VIDEO = {
  /** A construction site with an excavator and a truck, from Pexels. */
  src: "/media/work-site-540.mp4",
  srcSmall: "/media/work-site-360.mp4",
  poster: "/media/work-site-poster.jpg",
  label: "An excavator and a truck at work on a construction site",
} as const;

export const HOME_V3_PHOTOS = {
  street: {
    src: "/media/street-crew.jpg",
    alt: "Construction workers and equipment on a city street",
    credit: "Chloë Forbes-Kindlen",
  },
} as const;

export const HOME_V3_KICKER = "Contrax Government Bids";
/** The headline leads with the live count (owner 2026-12-15, second look); these words follow it. */
export const HOME_V3_HEAD = "government contracts are open for bids today.";
/** Used alone only when the count is not loaded yet. */
export const HOME_V3_HEAD_NO_COUNT = "Government contracts are open for bids today.";
export const HOME_V3_HEAD_2 = "Never miss one you could have won.";
export const HOME_V3_SUB = "Every open government bid from about 1,400 public sources, in one list. Pick your trade and state, and new ones reach your inbox at 6 every morning.";
export const HOME_V3_BUTTON = "Find bids in my trade";
export const HOME_V3_PICK = "What kind of work do you do?";
export const HOME_V3_PICK_SUB = "Tap your trade to see what is open for bids today.";

/** The picker's trades, in the order contractors look for them. Each opens that trade's open bids. */
export const HOME_V3_TRADES = ["Construction", "Electrical", "HVAC", "Plumbing", "Roofing", "Janitorial", "Landscaping", "Welding"] as const;
export type HomeV3Trade = (typeof HOME_V3_TRADES)[number];

/** Screens narrower than this get the small clip. */
export const HOME_V3_SMALL_SCREEN = 640;
export function homeV3VideoSrc(width: number, clip: { src: string; srcSmall: string } = HOME_V3_VIDEO): string {
  return width < HOME_V3_SMALL_SCREEN ? clip.srcSmall : clip.src;
}

export function homeV3TradeHref(trade: string): string {
  return `/radar?${new URLSearchParams({ trade })}&source=home_v3`;
}

export const HOME_V3_STEPS: readonly { n: string; title: string; what: string }[] = [
  { n: "1", title: "Pick your trade and state", what: "Tell us the work you do and where you do it." },
  { n: "2", title: "Get new bids at 6 every morning", what: "Each one with the due date, the place and the official notice." },
  { n: "3", title: "Open the notice and bid", what: "Or have us prepare the paperwork, and you set the price." },
];

/** Shown small at the foot of the page. */
export const HOME_V3_CREDITS = `Video: ${HOME_V3_VIDEO.credit}. Photo: ${HOME_V3_PHOTOS.street.credit} on Unsplash. They show public work in general, not Contrax customers.`;
