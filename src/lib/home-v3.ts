/**
 * Homepage v3 — a PREVIEW (owner 2026-12-15: "we need video like theirs and pictures like theirs";
 * "Show me the design first"). Real footage behind the headline, real photographs in two bands, one
 * headline and one button, and a "what kind of work do you do?" picker. Only /?preview=v3 shows it;
 * the live homepage is untouched until the owner says go.
 *
 * The media are the three the owner picked, each from a free library and checked on its own page:
 * the Mixkit clip is under Mixkit's Stock Video Free License (commercial and non-commercial projects,
 * free), and both photographs are marked "Free to use under the Unsplash License". They show public
 * work in general, so nothing on the page calls them Contrax customers or Contrax projects. They are
 * loaded from the libraries' own addresses for the preview; before this goes live the files move
 * onto the site. PURE.
 */
export function homeV3Preview(search: string): boolean {
  return new URLSearchParams(search).get("preview") === "v3";
}

export const HOME_V3_VIDEO = {
  src: "https://assets.mixkit.co/videos/31450/31450-720.mp4",
  /** The same clip at about a fifth of the size (1.2 MB against 6.1 MB), for phones. */
  srcSmall: "https://assets.mixkit.co/videos/31450/31450-360.mp4",
  poster: "https://assets.mixkit.co/videos/31450/31450-thumb-720-0.jpg",
  credit: "Mixkit",
} as const;

export const HOME_V3_PHOTOS = {
  crew: {
    src: "https://images.unsplash.com/photo-1762247019055-f0170f1c7245?auto=format&fit=crop&w=1400&q=70",
    alt: "A road crew at work behind road closed signs on a city street",
    credit: "Erik Esly",
  },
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
export function homeV3VideoSrc(width: number): string {
  return width < HOME_V3_SMALL_SCREEN ? HOME_V3_VIDEO.srcSmall : HOME_V3_VIDEO.src;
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
export const HOME_V3_CREDITS = `Video: ${HOME_V3_VIDEO.credit}. Photos: ${HOME_V3_PHOTOS.crew.credit} and ${HOME_V3_PHOTOS.street.credit} on Unsplash. They show public work in general, not Contrax customers.`;
