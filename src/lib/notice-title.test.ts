import { expect, test } from "bun:test";
import { tidyNoticeTitle } from "./bid-title";
import { publicTitle as publicTitleForNotice } from "./public-bid";

test("notice boilerplate and a mis-encoded dash are taken out of a title (owner 2026-12-08)", () => {
  const raw = "Invitation for Bids (IFB) Number 26C860002 entitled, CHP Cajon Platform Scales (PS), Northbound and Southbound ¿ Parking Lot Steam Cleaning Services";
  const clean = "CHP Cajon Platform Scales (PS), Northbound and Southbound - Parking Lot Steam Cleaning Services";
  expect(tidyNoticeTitle(raw)).toBe(clean);
  expect(publicTitleForNotice(raw, "California Highway Patrol", "26C860002", "California")).toBe(clean);
  expect(tidyNoticeTitle("Request for Proposals: Janitorial Services for City Hall")).toBe("Janitorial Services for City Hall");
  expect(tidyNoticeTitle("RFP No. 27-014 - Street Sweeping Services")).toBe("RFP No. 27-014 - Street Sweeping Services");
  // Nothing useful would be left, so the title stays as it was.
  expect(tidyNoticeTitle("Request for Proposals")).toBe("Request for Proposals");
  expect(tidyNoticeTitle("Invitation to Bid 2027-04")).toBe("Invitation to Bid 2027-04");
});

import { bidTopClosing } from "./bid-top-offer";
test("the closing countdown beside the unlock button", () => {
  expect(bidTopClosing("15 days left")).toBe("Closes in 15 days");
  expect(bidTopClosing("1 day left")).toBe("Closes in 1 day");
  expect(bidTopClosing("Due today")).toBe("Due today");
  expect(bidTopClosing(null)).toBe("");
});
