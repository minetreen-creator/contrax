import { describe, expect, test } from "bun:test";
import { safeWebsiteUrl, siteText, stateFromSiteText, tradeFromSiteText, websiteFit, websiteFitMessage } from "./website-fit";

describe("paste your website: which addresses our server will read", () => {
  test("an ordinary company site, typed the ways people type it", () => {
    expect(safeWebsiteUrl("acmeroofing.com")).toBe("https://acmeroofing.com/");
    expect(safeWebsiteUrl(" www.AcmeRoofing.com/about ")).toBe("https://www.acmeroofing.com/about");
    expect(safeWebsiteUrl("http://acme-hvac.net")).toBe("http://acme-hvac.net/");
  });
  test("nothing internal, raw, or odd is ever fetched", () => {
    for (const bad of [
      "", "not a site", "localhost", "http://localhost:3000", "127.0.0.1", "http://10.0.0.5/", "http://169.254.169.254/latest/meta-data",
      "http://[::1]/", "http://0x7f000001/", "http://2130706433/", "ftp://acme.com", "file:///etc/passwd", "javascript:alert(1)",
      "https://user:pass@acme.com", "https://acme.com:8443", "http://printer.local", "http://db.internal", "intranet", "https://www.contrax.company/",
      "x".repeat(250) + ".com",
    ]) expect(safeWebsiteUrl(bad)).toBeNull();
  });
});

const page = (body: string, meta = "") => `<html><head><title>x</title>${meta}<style>.roof{}</style><script>var hvac="hvac hvac hvac hvac";</script></head><body>${body}</body></html>`;

describe("paste your website: reading a trade and a state", () => {
  test("a roofer in Virginia", () => {
    const html = page("<h1>Chester Roofing Co</h1><p>Residential and commercial roofing. Roof repair, re-roof, shingles and gutters.</p><footer>4100 Old Stage Rd, Chester, VA 23831</footer>");
    expect(websiteFit(html)).toEqual({ trade: "Roofing", state: "VA" });
  });
  test("words inside scripts and styles do not count", () => {
    expect(tradeFromSiteText(siteText(page("<p>We sell flowers.</p>")))).toBe("");
  });
  test("a passing mention is not a trade", () => {
    expect(tradeFromSiteText("We are a law firm. One client was a plumbing company.")).toBe("");
  });
  test("a specific trade beats the general word construction", () => {
    const t = "Commercial HVAC contractor. Heating and cooling, air conditioning, boilers and chillers for new construction and renovation.";
    expect(tradeFromSiteText(t)).toBe("HVAC");
    expect(tradeFromSiteText("General contractor. Commercial construction, renovations, design-build and site work.")).toBe("Construction");
  });
  test("the description tag is read too", () => {
    const html = page("<p>Welcome.</p>", '<meta name="description" content="Janitorial and commercial cleaning, office cleaning and floor care in Richmond.">');
    expect(websiteFit(html).trade).toBe("Janitorial");
  });
  test("the state is the address shown most, and only a real state", () => {
    expect(stateFromSiteText("Offices: Richmond, VA 23219 and Chester, VA 23831. Also Raleigh, NC 27601.")).toBe("VA");
    expect(stateFromSiteText("Call us, OK 12345 times")).toBe("OK");
    expect(stateFromSiteText("Part no, ZZ 12345")).toBe("");
    expect(stateFromSiteText("No address here")).toBe("");
  });
  test("the message says what was found and what was not", () => {
    expect(websiteFitMessage({ trade: "Roofing", state: "VA" }, "Virginia")).toBe("Your site reads as Roofing in Virginia. Change either box if that is wrong.");
    expect(websiteFitMessage({ trade: "Roofing", state: "" }, null)).toContain("could not find your state");
    expect(websiteFitMessage({ trade: "", state: "VA" }, "Virginia")).toContain("not your trade");
    expect(websiteFitMessage({ trade: "", state: "" }, null)).toBe("");
  });
});
