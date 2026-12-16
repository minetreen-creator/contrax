/**
 * Homepage v3 — a PREVIEW (owner 2026-12-15: "we need video like theirs and pictures like theirs";
 * "Show me the design first"). Real footage behind the headline, real photographs in two bands, one
 * headline and one button, and a "what kind of work do you do?" picker. Only /?preview=v3 shows it;
 * the live homepage is untouched until the owner says go.
 *
 * The media are free for business use, each checked on its own page (2026-12-15): two Pexels clips
 * ("Free to use" under the Pexels licence) and one photograph marked "Free to use under the Unsplash
 * License". The owner's first two video picks were Mixkit clips that turned out to carry Mixkit's
 * Restricted licence (personal projects only), so they were replaced with these. They show public
 * work in general, so nothing on the page calls them Contrax customers or Contrax projects. They are
 * loaded from the libraries' own addresses for the preview; before this goes live the files move
 * onto the site. PURE.
 */
export function homeV3Preview(search: string): boolean {
  return new URLSearchParams(search).get("preview") === "v3";
}

export const HOME_V3_VIDEO = {
  /** An aerial view of a construction site with a crane (pexels.com/video/16227945). */
  src: "https://videos.pexels.com/video-files/16227945/16227945-hd_1280_720_25fps.mp4",
  /** The same clip, small, for phones. */
  srcSmall: "https://videos.pexels.com/video-files/16227945/16227945-sd_640_360_25fps.mp4",
  credit: "Pexels",
} as const;

/** The clip beside "How it works" (owner 2026-12-15: a video in place of the road-closed photo). */
export const HOME_V3_WORK_VIDEO = {
  /** Excavator loading rocks at a construction site (pexels.com/video/38889069). */
  src: "https://videos.pexels.com/video-files/38889069/16535515_960_540_30fps.mp4",
  srcSmall: "https://videos.pexels.com/video-files/38889069/16535514_640_360_30fps.mp4",
  label: "An excavator loading a truck at a construction site",
} as const;

export const HOME_V3_PHOTOS = {
  street: {
    src: "https://images.unsplash.com/photo-1776886802335-43cfdd051da0?auto=format&fit=crop&w=1400&q=70",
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
