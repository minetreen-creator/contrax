import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolveSourceClass } from "./source-class";
import { bidPrepSource } from "./bid-prep";
import { agencyPostLiveNotice, agencyPostNotice, agencyPostReceipt, AGENCY_DIRECT_SOURCE, cleanAgencyPost, looksGovernmentEmail, AGENCY_POST_POINTS } from "./agency-bid-post";

const good = {
  agency: "Town of Example",
  name: "Pat Buyer",
  role: "Purchasing Agent",
  email: "PBuyer@Example-va.gov",
  title: "IFB 26-04 Town Hall Roof Replacement",
  number: "26-04",
  city: "Example",
  state: "va",
  deadline: "2026-12-30",
  documents: "https://www.example-va.gov/bids/26-04.pdf",
  details: "Remove and replace about 8,000 square feet of shingle roof on Town Hall.",
};

describe("agency posting", () => {
  test("a complete post is cleaned and kept", () => {
    const r = cleanAgencyPost(good, "2026-12-02");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.post.email).toBe("pbuyer@example-va.gov");
      expect(r.post.state).toBe("VA");
    }
  });
  test("a due date is required and cannot be in the past", () => {
    expect(cleanAgencyPost({ ...good, deadline: "" }, "2026-12-02").ok).toBe(false);
    expect(cleanAgencyPost({ ...good, deadline: "2026-11-30" }, "2026-12-02").ok).toBe(false);
  });
  test("a documents link must be a web address, and may be left empty", () => {
    expect(cleanAgencyPost({ ...good, documents: "see our office" }, "2026-12-02").ok).toBe(false);
    expect(cleanAgencyPost({ ...good, documents: "" }, "2026-12-02").ok).toBe(true);
  });
  test("an automated form filler is turned away", () => {
    expect(cleanAgencyPost({ ...good, website: "http://spam.example" }, "2026-12-02").ok).toBe(false);
  });
  test("the owner's notice flags an address that is not a government one", () => {
    expect(looksGovernmentEmail("clerk@town.example.va.us")).toBe(true);
    expect(looksGovernmentEmail("buyer@district.k12.sc.us")).toBe(true);
    expect(looksGovernmentEmail("someone@gmail.com")).toBe(false);
    const r = cleanAgencyPost({ ...good, email: "someone@gmail.com" }, "2026-12-02");
    expect(r.ok && agencyPostNotice(r.post).text).toContain("NOT a .gov/.us/.edu address");
    const g = cleanAgencyPost(good, "2026-12-02");
    expect(g.ok && agencyPostNotice(g.post).text).toContain("It is NOT public yet.");
  });
  test("the agency's confirmation says replies update the listing and that listing is free", () => {
    const r = cleanAgencyPost(good, "2026-12-02");
    const text = r.ok ? agencyPostReceipt(r.post).text : "";
    expect(text).toContain("reply to this email");
    expect(text).toContain("Listing is free for your agency.");
    expect(text).not.toContain("https://");
  });
  test("the page promises nothing Contrax does not do", () => {
    const all = AGENCY_POST_POINTS.join(" ");
    expect(all).toContain("Contrax does not receive or open bids");
    expect(all).not.toMatch(/sealed|e-?bid submission|guarantee/i);
  });
  test("the homepage carries the offer above the lanes", () => {
    const home = readFileSync(new URL("../routes/index.tsx", import.meta.url), "utf8");
    expect(home).toContain("Government agency? Post your bids free");
    expect(home).toContain("href={AGENCY_POST_PATH}");
    // Above the three lanes, under the search (owner: "up higher and bigger").
    expect(home.indexOf("home-agency-title")).toBeLessThan(home.indexOf("<HomeLanePills"));
    expect(home.indexOf("home-agency-title")).toBeGreaterThan(home.indexOf("<HomeContractFinder"));
    expect(home.match(/home-agency-title/g)?.length).toBe(2);
  });
  test("a published post is a local bid like any other, and Bid Prep can be offered on it", () => {
    expect(resolveSourceClass(AGENCY_DIRECT_SOURCE)).toBe("local");
    expect(bidPrepSource(AGENCY_DIRECT_SOURCE)).toBe(true);
  });
  test("the live notice gives the agency its link, bare, and how to send a change", () => {
    const m = agencyPostLiveNotice({ contact_name: "Pat Buyer", title: "Town Hall Roof Replacement", agency: "Town of Example" }, 4242);
    expect(m.text).toContain("www.contrax.company/bid/4242");
    expect(m.text).not.toContain("https://");
    expect(m.text).toContain("reply to this email");
  });
  test("nothing is published without the owner's button", () => {
    const api = readFileSync(new URL("../routes/api/agency-bid-post.ts", import.meta.url), "utf8");
    expect(api).not.toContain("publishAgencyPost");
    const adminApi = readFileSync(new URL("../routes/api/admin/agency-posts.ts", import.meta.url), "utf8");
    expect(adminApi).toContain("if (!user.is_admin)");
  });
});

import { agencyLinkNotice, agencyLinkReceipt, cleanAgencyLink, AGENCY_LINK_DONE } from "./agency-bid-post";

describe("the one-link agency post (owner 2026-12-08)", () => {
  test("a pasted link is cleaned; an email is optional", () => {
    expect(cleanAgencyLink({ link: " https://townofashland.bonfirehub.com/opportunities/123 " })).toEqual({ ok: true, link: { url: "https://townofashland.bonfirehub.com/opportunities/123", email: "" } });
    expect(cleanAgencyLink({ link: "www.ashlandva.gov/bids.aspx?bidID=4", email: "Buyer@AshlandVA.gov" })).toEqual({ ok: true, link: { url: "https://www.ashlandva.gov/bids.aspx?bidID=4", email: "buyer@ashlandva.gov" } });
  });
  test("anything that is not a web link, a bad email or a filled hidden field is turned away", () => {
    for (const link of ["", "hello", "javascript:alert(1)", "mailto:a@b.gov", "ftp://x.gov/file", "https://localhost"]) expect(cleanAgencyLink({ link }).ok).toBe(false);
    expect(cleanAgencyLink({ link: "https://x.gov/bid", email: "not-an-email" }).ok).toBe(false);
    expect(cleanAgencyLink({ link: "https://x.gov/bid", website: "spam" }).ok).toBe(false);
    expect(cleanAgencyLink({ link: `https://x.gov/${"a".repeat(600)}` }).ok).toBe(false);
  });
  test("the owner is told, the agency gets a receipt, and nothing promises an instant listing", () => {
    const l = { url: "https://x.gov/bid", email: "buyer@x.gov" };
    expect(agencyLinkNotice(l).subject).toBe("Agency pasted a bid link for review: x.gov");
    expect(agencyLinkNotice(l).text).toContain("It is NOT public yet.");
    expect(agencyLinkReceipt(l).text).toContain("www.contrax.company");
    expect(agencyLinkReceipt(l).text).not.toContain("https://www.contrax.company");
    expect(AGENCY_LINK_DONE).toContain("We check every link before it is listed");
  });
  test("the link is saved for review and never fetched by the server", () => {
    const api = readFileSync(new URL("../routes/api/agency-bid-post.ts", import.meta.url), "utf8");
    expect(api).toContain("INSERT INTO agency_bid_links (url, email)");
    expect(api).not.toContain("fetch(link");
    expect(api.split("raw.quick === true")[1]!.split("const cleaned = cleanAgencyPost")[0]).not.toContain("fetch(");
    const page = readFileSync(new URL("../routes/for-agencies.tsx", import.meta.url), "utf8");
    expect(page.indexOf("<AgencyLinkForm />")).toBeLessThan(page.indexOf("<AgencyPostForm />"));
  });
});
