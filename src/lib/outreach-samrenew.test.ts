import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { SAM_RENEWAL_MAX_DAYS, SAM_RENEWAL_MIN_DAYS, outreachEmail, samRenewalBody, samRenewalSubject } from "./outreach";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const mail = () =>
  outreachEmail({
    kind: "samrenew", business: "Acme Mechanical LLC", bidId: 0, bidTitle: "SAM renewal", buyer: null, due: "2027-01-22", tradeLabel: "SAM renewal",
    place: "November", postalAddress: "1 Main St, Colonial Heights, VA 23834", unsubscribeUrl: "https://www.contrax.company/u/x", contactId: 7,
  });

describe("SAM renewal email (owner 2026-12-15)", () => {
  test("the subject carries the real expiry date", () => {
    expect(samRenewalSubject("2027-01-22")).toBe("Your SAM registration expires January 22");
    expect(mail().subject).toBe("Your SAM registration expires January 22");
  });
  test("it names the business, the date, where the date came from and the $99 price, with one tracked link", () => {
    const { text } = mail();
    expect(text).toContain("The public SAM.gov record from November shows Acme Mechanical LLC's registration expiring on Jan 22, 2027.");
    expect(text).toContain("for $99");
    expect(text.match(/https:\/\/www\.contrax\.company\/services\/sam-renewal\?[^\s]*oc=7/g)?.length).toBe(1);
  });
  test("it says renewing is free, that Contrax is not the government, and to ignore it if already renewed", () => {
    const body = samRenewalBody({ business: "X", expires: "Jan 22, 2027", recordMonth: "November", price: "$99", url: "u" }).join(" ");
    expect(body).toContain("Renewing is free and you can do it yourself at SAM.gov");
    expect(body).toContain("not the government and not affiliated with SAM.gov");
    expect(body).toContain("If you've already renewed, please ignore this.");
  });
  test("no invented pressure and no cancel wording", () => {
    const { text } = mail();
    for (const w of [/cancel anytime/i, /last chance/i, /final notice/i, /act now/i, /official/i, /penalt/i]) expect(text).not.toMatch(w);
  });
  test("it is signed once, by the footer", () => {
    expect(mail().text.match(/Nathaniel Minetree/g)?.length).toBe(1);
  });
  test("the job takes registrations 21 to 60 days out, skips businesses already written to, and prints names only", () => {
    expect([SAM_RENEWAL_MIN_DAYS, SAM_RENEWAL_MAX_DAYS]).toEqual([21, 60]);
    const job = read("../jobs/sam-renewal-outreach.ts");
    expect(job).toContain("NOT EXISTS (SELECT 1 FROM outreach_contacts o WHERE lower(o.business) = lower(r.name))");
    expect(job).toContain("isNewAddress(email)");
    expect(job).not.toMatch(/console\.log\([^)]*email/);
  });
});
