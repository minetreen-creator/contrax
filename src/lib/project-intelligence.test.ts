import { test } from "bun:test";
import assert from "node:assert/strict";
import { scoreOpportunity, rankOpportunities, suggestProjectLink, suggestProjectLinks, projectChanges, reportedConstructionStart, type IntelligenceRecord } from "./project-intelligence";

const now = "2026-12-31";
const early: IntelligenceRecord = { source: "plans", ref: "1", locality: "Dallas, TX", title: "New commercial building for Oak Point warehouse", address: "123 North Main Street Suite 100", kind: "plan", status: "Pending", applied: "2026-12-28", owner: "Example Development", designer: "Example Design", value: 3000000, sqft: 50000 };
const issued: IntelligenceRecord = { ...early, source: "permits", ref: "2", address: "123 N Main St Ste 100", kind: "permit", status: "Issued", issued: "2026-12-29", contractor: "Example Builders", designer: null };

test("buyer profile changes rank for the same projects", () => {
  const a = rankOpportunities([issued, early], "supplier", "early_specification", now);
  const b = rankOpportunities([early, issued], "supplier", "site_services", now);
  assert.equal(a[0].record.ref, "1");
  assert.equal(b[0].record.ref, "2");
});
test("scores are bounded, explainable and distinguish named from inferred fit", () => {
  const inferred = scoreOpportunity(early, "roofing", "early_specification", now);
  const named = scoreOpportunity({...early, title:"New commercial building with roofing"}, "roofing", "early_specification", now);
  assert.equal(inferred.fit?.level, "likely");
  assert.equal(named.fit?.level, "named");
  assert.equal(named.components.trade, 30);
  assert.equal(inferred.components.trade, 18);
  assert.ok(named.score <= 100);
  assert.equal(named.score, Object.values(named.components).reduce((a,b)=>a+b,0));
  assert.ok(named.reasons.length >= 4);
});
test("completed, inactive and unsupported trades are not recommended", () => {
  const dead = {...issued, status:"Withdrawn"};
  assert.equal(scoreOpportunity(dead, "supplier", "site_services", now).score, 0);
  assert.equal(rankOpportunities([dead, early], "unsupported", "site_services", now).length, 0);
  assert.equal(rankOpportunities([{...early, title:"Install sign"}], "roofing", "site_services", now).length, 0);
});
test("unknown, future and malformed dates do not create freshness points", () => {
  const r = {...early, applied:"2027-01-01", issued:"2026-02-30", statusChangedAt:"invalid", observedAt:"2026-12-31T08:00:00Z"};
  assert.equal(scoreOpportunity(r, "roofing", "early_specification", now).components.freshness, 0);
  assert.throws(()=>scoreOpportunity(r, "roofing", "early_specification", "bad"));
});
test("exact locality, address, nearby dates and title evidence suggest a candidate link", () => {
  const match = suggestProjectLink(early, issued);
  assert.equal(match?.confidence, "high_candidate");
  assert.deepEqual(match, suggestProjectLink(issued, early));
  assert.equal(suggestProjectLinks([early, issued]).length, 1);
});
test("same address is not sufficient; different unit, source, owner, locality or age block links", () => {
  for (const other of [
    {...issued, title:"Sign replacement"},
    {...issued, address:"123 N Main St Ste 200"},
    {...issued, source:early.source},
    {...issued, owner:"Different Owner"},
    {...issued, locality:"Houston, TX"},
    {...issued, applied:"2023-01-01"},
    {...issued, applied:null},
    {...issued, address:null}
  ]) assert.equal(suggestProjectLink(early, other), null);
});
test("records are preserved and repeat candidates deduplicated", () => {
  const frozen = Object.freeze({...early});
  const matches = suggestProjectLinks([frozen, issued, issued]);
  assert.equal(matches.length, 1);
  assert.equal(frozen.ref, "1");
});
test("event detection retains old and new values, detects contractor assignment and stage changes", () => {
  const before = {...early, observedAt:"2026-12-29T08:00:00Z"};
  const after = {...before, observedAt:"2026-12-30T08:00:00Z", contractor:"Example Builders", status:"Approved", value:3500000};
  const changes = projectChanges(before, after);
  assert.equal(changes.find(x=>x.field==="contractor")?.kind,"newly_reported");
  assert.equal(changes.find(x=>x.field==="stage")?.current,"Approved");
  assert.equal(changes.find(x=>x.field==="value")?.previous,"3000000");
  assert.equal(changes.find(x=>x.field==="value")?.current,"3500000");
  assert.equal(changes[0].observedAt,after.observedAt);
});
test("missing data, capitalization and numeric representation do not create false changes", () => {
  const before = {...issued, observedAt:"2026-12-29T08:00:00Z"};
  const after = {...before, observedAt:"2026-12-30T08:00:00Z", owner:null, contractor:" EXAMPLE BUILDERS ", value:"3000000.00"};
  assert.deepEqual(projectChanges(before, after), []);
  assert.throws(()=>projectChanges(after,before));
  assert.throws(()=>projectChanges(before,{...after,ref:"other"}));
});

test("a disappeared source status cannot reactivate a withdrawn project", () => {
  const before = {...issued, status:"Withdrawn", observedAt:"2026-12-29T08:00:00Z"};
  const after = {...before, status:null, observedAt:"2026-12-30T08:00:00Z"};
  assert.deepEqual(projectChanges(before, after), []);
});
test("prototype improves on contractor-biased ranking for an early buyer", () => {
  // Same fields as existing bestMatches, which rewards contractor presence by 3 points.
  const legacy = (r: IntelligenceRecord) => (r.contractor ? 3 : 0) + (r.owner ? 1 : 0) + Math.min(2, Math.log10(Math.max(1, Number(r.value) || 0)) / 4);
  assert.ok(legacy(issued) > legacy(early));
  assert.equal(rankOpportunities([early, issued], "supplier", "early_specification", now)[0].record.ref, early.ref);
});

test("supplier pilot recognizes qualified development wording without treating generic references as scope", () => {
  const fixed = {...early, title:"New 23,200 sq ft retail building, tenants not yet named"};
  assert.equal(scoreOpportunity(fixed,"supplier","early_specification",now).fit?.level,"likely");
  assert.equal(scoreOpportunity({...fixed,title:"Install new sign at retail building"},"supplier","early_specification",now).fit,null);
  assert.equal(scoreOpportunity({...fixed,title:"Existing warehouse"},"supplier","early_specification",now).fit,null);
});

test("prioritize a named party over a timing-only inferred opportunity", () => {
  const known = {...early, title:"New commercial building", applied:"2026-12-01"};
  const unknown = {...issued, title:"New commercial building", owner:"N/A", contractor:"Unknown", designer:"—"};
  assert.equal(scoreOpportunity(unknown,"roofing","trade_contractor",now).contactEvidence,"research_required");
  assert.equal(scoreOpportunity(unknown,"roofing","trade_contractor",now).components.companies,0);
  assert.equal(rankOpportunities([unknown,known],"roofing","trade_contractor",now)[0].record.ref,known.ref);
});
test("named fits precede inferred fits within the same contact-evidence tier", () => {
  const named = {...early, title:"Roof replacement", applied:"2026-06-01"};
  assert.equal(rankOpportunities([issued,named],"roofing","trade_contractor",now)[0].record.ref,named.ref);
});
test("explicit trade scope exclusions override inference and keyword matching", () => {
  for (const title of ["New commercial building; no electrical work","New commercial building; electrical work excluded","New commercial building; excluding electrical"]) {
    assert.equal(scoreOpportunity({...early,title},"electrical","trade_contractor",now).eligible,false);
  }
  assert.equal(scoreOpportunity({...early,title:"New commercial building; no plumbing work; electrical work included"},"electrical","trade_contractor",now).fit?.level,"named");
});
test("Texas registry start date is valid, source-restricted and distinct from freshness", () => {
  const r = {...early,source:"tx_tabs_dfw",status:"Registered with the state; work starts 1/4/2027"};
  assert.equal(reportedConstructionStart(r),"2027-01-04");
  const s = scoreOpportunity(r,"roofing","trade_contractor",now);
  assert.equal(s.reportedStart,"2027-01-04");
  assert.equal(s.stage,"Early planning");
  assert.equal(s.components.timing,23);
  assert.equal(s.components.freshness,scoreOpportunity({...r,status:"Registered with the state"},"roofing","trade_contractor",now).components.freshness);
  assert.equal(reportedConstructionStart({...r,status:"work starts 2/30/2027"}),null);
  assert.equal(reportedConstructionStart({...r,status:"work starts 1/4/2027; work starts 2/4/2027"}),null);
  assert.equal(reportedConstructionStart({...r,source:"city-permits"}),null);
  assert.equal(reportedConstructionStart({...r,kind:"permit"}),null);
  assert.equal(scoreOpportunity({...r,status:"work starts 12/20/2026"},"roofing","trade_contractor",now).components.timing,10);
});
test("a changed reported start produces an observed change, not a stage promotion", () => {
  const before = {...early,source:"tx_tabs_dfw",status:"Registered with the state; work starts 1/4/2027",observedAt:"2026-12-30T00:00:00Z"};
  const after = {...before,status:"Registered with the state; work starts 2/1/2027",observedAt:"2026-12-31T00:00:00Z"};
  const events=projectChanges(before,after);
  assert.equal(events.find(e=>e.field==="reportedStart")?.current,"2027-02-01");
  assert.equal(events.some(e=>e.field==="stage"),false);
});
