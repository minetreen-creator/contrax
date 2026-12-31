import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { BID_PRIVATE_BODY, BID_PRIVATE_GOV_NOTE, bidPrivateHead, bidPrivateMarkets } from "./bid-private";

test("a bid's state maps to the private markets sold there", () => {
  expect(bidPrivateMarkets("FL")).toEqual(["Miami", "Orlando"]);
  expect(bidPrivateMarkets("va")).toEqual(["Virginia"]);
  expect(bidPrivateMarkets("WY")).toEqual([]);
  expect(bidPrivateMarkets(null)).toEqual([]);
  expect(bidPrivateHead("Florida", ["Miami", "Orlando"])).toBe("Contrax now lists private building projects in Florida");
  expect(bidPrivateHead("Wyoming", [])).toMatch(/in \d+ markets$/);
});

test("the words never say free, and the bid page shows the old offers to signed-in members only", () => {
  expect(`${BID_PRIVATE_BODY} ${BID_PRIVATE_GOV_NOTE}`).not.toMatch(/\bfree\b|risk/i);
  const page = readFileSync("src/routes/bid.$bidId.tsx", "utf8");
  expect(page).toContain('<PassQuick where="bid"');
  for (const gated of ["{lockShown && signedIn && (() => {", "{signedIn && <BidPrepTopLine", "{signedIn && <RedFlagScanner", "{signedIn && <BidPrepOffer", "{signedIn && (\n            <a\n              href={`${BID_PACK_PATH}?source=bid`}"]) expect(page).toContain(gated);
});
