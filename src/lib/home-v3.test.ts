import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, statSync } from "node:fs";
import { HOME_V3_CREDITS, HOME_V3_HEAD, HOME_V3_PHOTOS, HOME_V3_LIVE, HOME_V3_TRADES, HOME_V3_VIDEO, HOME_V3_WORK_VIDEO, homeV3Preview, showHomeV3, homeV3TradeHref, homeV3VideoSrc } from "./home-v3";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("homepage v3 preview (owner 2026-12-15)", () => {
  test("it is the live homepage, and /?preview=v2 still shows the earlier one", () => {
    expect(HOME_V3_LIVE).toBe(true);
    expect(showHomeV3(true, false, false)).toBe(true);
    expect(showHomeV3(true, true, false)).toBe(false);
    expect(showHomeV3(false, false, false)).toBe(false);
    expect(showHomeV3(false, false, true)).toBe(true);
    expect(homeV3Preview("?preview=v3")).toBe(true);
    expect(homeV3Preview("?preview=v2")).toBe(false);
    const index = read("../routes/index.tsx");
    expect(index).toContain(") : showHomeV3(HOME_V3_LIVE, previewV2, previewV3) ? (");
    expect(index).toContain(") : HOME_V2_LIVE || previewV2 ? (");
  });
  test("the footage shows through: the tint is dark on the headline side and clear on the other", () => {
    expect(read("../components/HomeV3.tsx")).toContain("from-[#061230]/90 via-[#0a1f44]/55 to-[#0a1f44]/10");
  });
  test("a phone shows the whole frame above the headline; wider screens put it behind", () => {
    const page = read("../components/HomeV3.tsx");
    expect(page).toContain("block aspect-video w-full object-cover sm:absolute sm:inset-0 sm:-z-20 sm:aspect-auto sm:h-full");
    expect(page).toContain("hidden bg-gradient-to-r");
  });
  test("polish (owner 2026-12-15): the button stays on one line, the bid card lifts off the video, the hero is tighter", () => {
    const page = read("../components/HomeV3.tsx");
    expect(page).toContain("whitespace-nowrap rounded-full bg-amber-400");
    expect(page).toContain("border border-white/40 bg-[#061230]/85");
    expect(page).toContain("backdrop-blur-md");
    expect(page).toContain("sm:pb-12 sm:pt-12");
  });
  test("short laptop screens (owner 2026-12-15): the top section tightens so the three figures show without scrolling", () => {
    const page = read("../components/HomeV3.tsx");
    const short = "[@media(min-width:1024px)_and_(max-height:860px)]";
    for (const c of ["pt-6", "pb-6", "text-8xl", "py-3", "text-4xl"]) expect(page).toContain(`${short}:${c}`);
  });
  test("the second clip waits until the visitor scrolls near it (2026-12-16)", () => {
    const page = read("../components/HomeV3.tsx");
    expect(page).toContain("new IntersectionObserver(");
    expect(page).toContain("ref={workRef}");
    expect(page).toContain('rootMargin: "400px 0px"');
  });
  test("the rock clip is behind the headline and the site clip beside How it works", () => {
    expect(HOME_V3_VIDEO.src).toBe("/media/hero-rock-720.mp4");
    expect(HOME_V3_WORK_VIDEO.src).toBe("/media/work-site-540.mp4");
  });
  test("every clip and photo is served from the site itself, and the files are there", () => {
    const files = [HOME_V3_VIDEO.src, HOME_V3_VIDEO.srcSmall, HOME_V3_VIDEO.poster, HOME_V3_WORK_VIDEO.src, HOME_V3_WORK_VIDEO.srcSmall, HOME_V3_WORK_VIDEO.poster, HOME_V3_PHOTOS.street.src];
    for (const f of files) {
      expect(f).toMatch(/^\/media\/[a-z0-9-]+\.(mp4|jpg)$/);
      expect(existsSync(new URL(`../../public${f}`, import.meta.url))).toBe(true);
    }
    expect(read("./home-v3.ts")).not.toMatch(/https:\/\/[a-z.]*(mixkit|pexels|unsplash)/);
    expect(HOME_V3_CREDITS).toContain("not Contrax customers");
  });
  test("no clip is heavy: the phone copies are under 1 MB and the largest under 4 MB", () => {
    const size = (f: string) => statSync(new URL(`../../public${f}`, import.meta.url)).size;
    expect(size(HOME_V3_VIDEO.srcSmall)).toBeLessThan(1_000_000);
    expect(size(HOME_V3_WORK_VIDEO.srcSmall)).toBeLessThan(1_000_000);
    expect(size(HOME_V3_VIDEO.src)).toBeLessThan(4_000_000);
    expect(size(HOME_V3_WORK_VIDEO.src)).toBeLessThan(4_000_000);
  });
  test("the how-it-works band shows the second clip, sized for the screen", () => {
    expect(homeV3VideoSrc(390, HOME_V3_WORK_VIDEO)).toBe(HOME_V3_WORK_VIDEO.srcSmall);
    expect(homeV3VideoSrc(1400, HOME_V3_WORK_VIDEO)).toBe(HOME_V3_WORK_VIDEO.src);
    expect(read("../components/HomeV3.tsx")).toContain("aria-label={HOME_V3_WORK_VIDEO.label}");
  });
  test("the video is silent, loops and never blocks the page", () => {
    const page = read("../components/HomeV3.tsx");
    for (const attr of ["autoPlay", "muted", "loop", "playsInline", 'aria-hidden="true"']) expect(page).toContain(attr);
  });
  test("each trade opens that trade's bids, and every other trade is one tap away", () => {
    expect(HOME_V3_TRADES.length).toBe(8);
    expect(homeV3TradeHref("HVAC")).toBe("/radar?trade=HVAC&source=home_v3");
    expect(read("../components/HomeV3.tsx")).toContain('href="#find-bids"');
  });
  test("the headline leads with the live count and a real open bid sits beside it", () => {
    expect(HOME_V3_HEAD).toBe("government contracts are open for bids today.");
    const page = read("../components/HomeV3.tsx");
    expect(page).toContain("{count ? <span");
    expect(page).toContain("homeV2Featured(sample)");
    expect(page).toContain("href={`/bid/${featured.id}?source=home_v3`}");
  });
  test("a phone gets the small clip, and the big sale banner is one thin strip", () => {
    expect(homeV3VideoSrc(390)).toBe(HOME_V3_VIDEO.srcSmall);
    expect(homeV3VideoSrc(1400)).toBe(HOME_V3_VIDEO.src);
    const page = read("../components/HomeV3.tsx");
    expect(page).not.toContain("HolidaySaleBanner");
    expect(page).toContain("{HOLIDAY_SHORT}");
  });
  test("every trade has its own icon from the site's icon set", () => {
    const page = read("../components/HomeV3.tsx");
    for (const t of HOME_V3_TRADES) expect(page).toMatch(new RegExp(`\\b${t}: [A-Z][A-Za-z]+,`));
    expect(page).toContain('from "lucide-react"');
  });
  test("no invented reviews, ratings or pressure", () => {
    const all = read("../components/HomeV3.tsx") + read("./home-v3.ts");
    for (const w of [/\d(\.\d)? stars?/i, /reviews/i, /cancel anytime/i, /limited time/i, /trusted by/i]) expect(all).not.toMatch(w);
  });
});
