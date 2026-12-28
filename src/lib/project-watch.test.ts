import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { projectHistory, watchChanges, WATCH_NOTE, WATCH_NOT_SUBSCRIBER } from "./project-watch";

test("the public history gives dates and stages in order and never a name (owner 2026-12-28)", () => {
  const h = projectHistory({ applied: "2026-11-02", issued: null, firstSeen: "2026-11-05T10:00:00Z", statusChangedAt: "2026-12-20T10:00:00Z", contractorNamedAt: "2026-12-22T10:00:00Z", status: "In review" });
  expect(h.map((x) => x.what)).toEqual(["Filed with the city or county", "Added to the Contrax list", 'Status changed to "In review"', "A builder was named on the record (the name is on the paid list)"]);
  expect(h[0].when).toBe("November 2, 2026");
  expect(projectHistory({})).toEqual([]);
});
test("an alert says only what changed since the watcher last heard", () => {
  const p = { status: "Issued", statusChangedAt: "2026-12-20T10:00:00Z", contractor: "ABC Builders Inc", contractorNamedAt: "2026-12-10T10:00:00Z" };
  expect(watchChanges(p, "2026-12-15T00:00:00Z")).toEqual(['Its status changed to "Issued".']);
  expect(watchChanges(p, "2026-12-01T00:00:00Z").length).toBe(2);
  expect(watchChanges(p, "2026-12-25T00:00:00Z")).toEqual([]);
});
test("watching is for subscribers, alerts go only while the plan covers the project, and every alert can be stopped", () => {
  const srv = readFileSync("src/lib/project-watch.server.ts", "utf8");
  expect(srv).toContain('if (!covered.has(found[0].source)) return "not_subscriber";');
  expect(srv).toContain("if (!cover.get(r.email)!.has(r.source)) { out.lapsed++; continue; }");
  expect(srv).toContain("/api/private-list/watch?stop=${r.token}");
  expect(srv).toContain("203 Homestead Dr, Colonial Heights, VA 23834");
  expect(WATCH_NOTE).toContain("For subscribers");
  expect(`${WATCH_NOTE} ${WATCH_NOT_SUBSCRIBER}`).not.toMatch(/\bfree\b/i);
  // The public page's history query selects no name, address or number.
  const data = readFileSync("src/lib/project-pages-data.ts", "utf8");
  expect(data).not.toMatch(/\bowner\b|contractor_phone|\bdesigner\b|\baddress\b/);
});
