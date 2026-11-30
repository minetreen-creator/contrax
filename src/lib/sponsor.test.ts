import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { CURRENT_SPONSOR, SPONSOR_HONEST_NOTE, SPONSOR_INCLUDES, SPONSOR_PRICE, SPONSOR_PRICE_CENTS, cleanSponsorOrder, cleanSponsorSite, sponsorFromMetadata, sponsorMetadata, sponsorNotice } from "./sponsor";

// Owner 2026-11-30 ("do these: Sponsor spot"); the price was set earlier ("$99 is fine").
test("the spot is $99 a month, open until a sponsor is set, and promises placement only", () => {
  expect(SPONSOR_PRICE).toBe("$99");
  expect(SPONSOR_PRICE_CENTS).toBe(9900);
  expect(CURRENT_SPONSOR).toBeNull();
  const said = [...SPONSOR_INCLUDES, SPONSOR_HONEST_NOTE].join(" ");
  expect(said).not.toMatch(/\d[\d,]* (?:visitors|contractors|views|clicks)/i);
  expect(SPONSOR_HONEST_NOTE).toContain("not a number of visitors or clicks");
});

test("an order needs a business name, a real web address and an email", () => {
  expect(cleanSponsorSite("acmerentals.com")).toBe("https://acmerentals.com/");
  expect(cleanSponsorSite("javascript:alert(1)")).toBe("");
  expect(cleanSponsorSite("localhost")).toBe("");
  const o = cleanSponsorOrder({ email: " Sales@Acme.com ", business: "Acme  Rentals", site: "acmerentals.com" });
  expect(o).toEqual({ email: "sales@acme.com", business: "Acme Rentals", site: "https://acmerentals.com/" });
  expect(cleanSponsorOrder({ email: "nope", business: "Acme", site: "acme.com" })).toBeNull();
  expect(cleanSponsorOrder({ email: "a@b.co", business: "Acme", site: "" })).toBeNull();
  expect(sponsorFromMetadata(sponsorMetadata(o!))).toEqual(o);
  expect(sponsorFromMetadata({ product: "contrax_managed" })).toBeNull();
});

test("the owner is told what to do at each moment, and the page and the payment flow are wired in", () => {
  const o = { email: "sales@acme.com", business: "Acme Rentals", site: "https://acmerentals.com/" };
  expect(sponsorNotice(o, "started", "cs_1").text).toContain("set CURRENT_SPONSOR");
  expect(sponsorNotice(o, "cancelled", "sub_1").subject).toBe("Sponsor spot cancelled: Acme Rentals");
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
  expect(read("./stripe.ts")).toContain("if (await handleSponsorEvent(event)) return { success: true };");
  expect(read("../routes/__root.tsx")).toContain("<SponsorSpot pathname={pathname} />");
  expect(read("../components/SponsorSpot.tsx")).toContain('rel="sponsored noopener noreferrer"');
  expect(read("../routes/api/sponsor/checkout.ts")).toContain("if (CURRENT_SPONSOR) return Response.json({ error: SPONSOR_TAKEN_NOTE }, { status: 409 });");
  expect(read("./sponsor.server.ts")).toContain('mode: "subscription"');
});
