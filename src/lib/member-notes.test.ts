import { describe, expect, test } from "bun:test";
import { MEMBER_NOTES, isEmailMd5, isMemberNoteKey } from "./member-notes";

describe("member notes (owner 2026-12-04)", () => {
  test("the federal note offers help, names no price, and never says what the member was seen doing", () => {
    const n = MEMBER_NOTES["federal-help"];
    expect(n.subject).toBe("Going after a federal job?");
    expect(n.text).toContain("reply to this email and tell me which one");
    expect(n.text).not.toMatch(/\$\d/);
    expect(n.text).not.toMatch(/saw|noticed|opened|viewed|looked at/i);
    expect(n.text).toContain('Reply "stop"');
    expect(n.text).not.toContain("https://");
  });
  test("only a known note and a real md5 are accepted", () => {
    expect(isMemberNoteKey("federal-help")).toBe(true);
    expect(isMemberNoteKey("toString")).toBe(false);
    expect(isEmailMd5("0123456789abcdef0123456789abcdef")).toBe(true);
    expect(isEmailMd5("someone@example.com")).toBe(false);
    expect(isEmailMd5("0123")).toBe(false);
  });
});
