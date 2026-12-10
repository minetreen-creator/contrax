import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { cookieHeader } from "./post-checkout.server";
import { issuesSession } from "./anon-hint";

// Owner 2026-12-09: ten of the last twelve buyers landed on the login or signup page seconds after
// paying. The after-payment step is now a plain API request, so the session cookie is set on an
// ordinary response and the launcher clears the "known signed out" marker with it.

test("the session cookie is written as an ordinary Set-Cookie header the launcher recognises", () => {
  const c = cookieHeader("contrax_session", "0b1c2d3e-aaaa-bbbb-cccc-1234567890ab", { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 30 * 24 * 60 * 60 });
  expect(c).toBe("contrax_session=0b1c2d3e-aaaa-bbbb-cccc-1234567890ab; Max-Age=2592000; Path=/; HttpOnly; Secure; SameSite=Lax");
  expect(issuesSession([c])).toBe(true);
  expect(cookieHeader("x", "a b;c", { path: "/" })).toBe("x=a%20b%3Bc; Path=/");
});

test("the page asks the API route, and no longer calls a server function from the browser", () => {
  const page = readFileSync("src/routes/post-checkout.tsx", "utf8");
  expect(page).toContain('fetch("/api/post-checkout"');
  expect(page).not.toContain("createServerFn");
  expect(page).not.toContain("@tanstack/react-start/server");
  const route = readFileSync("src/routes/api/post-checkout.ts", "utf8");
  expect(route).toContain("resolvePaidCheckout(sessionId,");
  expect(route).toContain('headers.append("Set-Cookie", c)');
  expect(route).toContain("handlers: { POST: handler }");
  // Only a Stripe checkout session id is accepted.
  expect(route).toContain("/^cs_[A-Za-z0-9_]{8,200}$/");
});

test("the work is the same: only a finished checkout signs anyone in, and an older account must sign in itself", () => {
  const work = readFileSync("src/lib/post-checkout.server.ts", "utf8");
  expect(work).toContain('if (session.status !== "complete") throw new Error("This checkout is not complete yet.");');
  expect(work).toContain("postCheckoutAccess({");
  expect(work).toContain('if (access.kind === "sign_in_required")');
  expect(work).toContain("INSERT INTO sessions (user_id, token, expires_at)");
  expect(work).toContain("setCookie(SESSION_COOKIE, token, {");
  expect(work).not.toContain("@tanstack/react-start/server");
});

test("a buyer who is not signed in after paying is told the payment went through and how to get in", () => {
  const page = readFileSync("src/routes/post-checkout.tsx", "utf8");
  expect(page).toContain('{session_id ? "Your payment went through" : "Something went wrong"}');
  expect(page).toContain("You do not need to pay again.");
  expect(page).toContain('href={session_id ? "/forgot-password" : "/login"}');
  expect(page).toContain('trackEvent("post_checkout_status", "success")');
  expect(page).toContain('trackEvent("post_checkout_status", `error:');
});
