import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { HOME_V3_CREDITS, HOME_V3_HEAD, HOME_V3_PHOTOS, HOME_V3_TRADES, HOME_V3_VIDEO, HOME_V3_WORK_VIDEO, homeV3Preview, homeV3TradeHref, homeV3VideoSrc } from "./home-v3";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("homepage v3 preview (owner 2026-12-15)", () => {
  test("only /?preview=v3 shows it", () => {
    expect(homeV3Preview("?preview=v3")).toBe(true);
    expect(homeV3Preview("")).toBe(false);
    expect(homeV3Preview("?preview=v2")).toBe(false);
    const index = read("../routes/index.tsx");
    expect(index).toContain("{previewV3 ? (");
    expect(index).toContain(") : HOME_V2_LIVE || previewV2 ? (");
  });
  test("every clip and photo is free for business use: Pexels and Unsplash, no Mixkit", () => {
    for (const u of [HOME_V3_VIDEO.src, HOME_V3_VIDEO.srcSmall, HOME_V3_WORK_VIDEO.src, HOME_V3_WORK_VIDEO.srcSmall]) expect(u).toMatch(/^https:\/\/videos\.pexels\.com\/video-files\//);
    expect(HOME_V3_PHOTOS.street.src).toMatch(/^https:\/\/images\.unsplash\.com\/photo-/);
    expect(read("./home-v3.ts").match(/https:\/\/[a-z.]*mixkit[^"]*/g)).toBeNull();
    expect(read("../components/HomeV3.tsx")).not.toContain("mixkit");
    expect(HOME_V3_CREDITS).toContain("not Contrax customers");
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
