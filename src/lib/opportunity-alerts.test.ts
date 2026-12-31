import { test } from "bun:test";
import assert from "node:assert/strict";
import { previewOpportunityAlerts, type AlertRecord, type AlertOptions } from "./opportunity-alerts";
const options: AlertOptions={scopeId:"test-subscription",localities:["Dallas, TX"],trade:"roofing",profile:"trade_contractor",asOf:"2026-12-31"};
const r:AlertRecord={source:"tx_tabs_dfw",ref:"demo",locality:"Dallas, TX",title:"New commercial building for warehouse",kind:"plan",status:"Registered with the state; work starts 1/4/2027",owner:"Example Owner",applied:"2026-12-20",observedAt:"2026-12-31T10:00:00Z"};
test("preview reports upcoming start but does not claim actual start",()=>{
  const out=previewOpportunityAlerts([r],[],options);
  assert.equal(out.summary.signals.planned_start,1);
  assert.match(out.projects[0].signals[0].explanation,/unverified/);
});
test("alert is scoped by exact locality, trade, and fresh observation",()=>{
  const rows=[r,{...r,ref:"other-city",locality:"Houston, TX"},{...r,ref:"wrong-fit",title:"Install sign"},{...r,ref:"stale",observedAt:"2026-12-10"},{...r,ref:"future-observation",observedAt:"2027-01-01"},{...r,ref:"no-observation",observedAt:null}];
  const out=previewOpportunityAlerts(rows,[],options);
  assert.equal(out.projects.length,1);assert.equal(out.summary.staleOrUnverified,3);
});
test("no alert for past, distant, invalid, or inactive start",()=>{
  const rows=["12/30/2026","2/1/2027","2/30/2027"].map((d,i)=>({...r,ref:String(i),status:"Registered with the state; work starts "+d}));
  rows.push({...r,ref:"closed",status:"Withdrawn; work starts 1/4/2027"});
  assert.equal(previewOpportunityAlerts(rows,[],options).projects.length,0);
});
test("newly named contractor and advancing stage are grouped in a single project",()=>{
  const before={...r,status:"Pending",contractor:null,observedAt:"2026-12-30T10:00:00Z"};
  const after={...r,kind:"permit",status:"Permit Issued",contractor:"Example Builders"};
  const out=previewOpportunityAlerts([after],[before],options);
  assert.equal(out.projects.length,1);assert.equal(out.summary.signals.contractor_reported,1);assert.equal(out.summary.signals.stage_advanced,1);
});
test("unchanged facts, older snapshot and stage reversal do not alert",()=>{
  const a={...r,status:"Pending",contractor:"Example Builders",observedAt:"2026-12-30T10:00:00Z"};
  const b={...a,observedAt:"2026-12-31T10:00:00Z"};
  assert.equal(previewOpportunityAlerts([b],[a],options).projects.length,0);
  assert.equal(previewOpportunityAlerts([a],[b],options).projects.length,0);
  assert.equal(previewOpportunityAlerts([b],[{...a,status:"Approved"}],options).projects.length,0);
});
test("absent historical status cannot create a stage advancement alert",()=>{
  const before={...r,status:null,observedAt:"2026-12-30T10:00:00Z"};
  const after={...r,kind:"permit",status:"Permit Issued"};
  assert.equal(previewOpportunityAlerts([after],[before],options).projects.length,0);
});
test("new discovery requires explicit recent firstSeen, not an absent prior export",()=>{
  const base={...r,status:"Pending"};
  assert.equal(previewOpportunityAlerts([base],[],options).projects.length,0);
  assert.equal(previewOpportunityAlerts([{...base,firstSeen:"2026-12-30"}],[],options).summary.signals.newly_observed,1);
  assert.equal(previewOpportunityAlerts([{...base,firstSeen:"2026-12-30"}],[{...base,observedAt:"2026-12-30"}],options).projects.length,0);
  assert.equal(previewOpportunityAlerts([{...base,firstSeen:"2026-01-01"}],[],options).projects.length,0);
});
test("delivered IDs suppress retries, scoped to buyer, changed date generates distinct ID",()=>{
  const a=previewOpportunityAlerts([r],[],options);
  const deliveredSignalIds=a.projects[0].signals.map(s=>s.id);
  assert.equal(previewOpportunityAlerts([r],[],{...options,deliveredSignalIds}).summary.suppressedDelivered,1);
  assert.equal(previewOpportunityAlerts([r],[],{...options,deliveredSignalIds}).projects.length,0);
  assert.equal(previewOpportunityAlerts([r],[],{...options,scopeId:"another-subscriber",deliveredSignalIds}).projects.length,1);
  assert.equal(previewOpportunityAlerts([{...r,status:"Registered with the state; work starts 1/5/2027"}],[],{...options,deliveredSignalIds}).projects.length,1);
});
test("cap and actionable party ordering are deterministic",()=>{
  const unknown={...r,ref:"unknown",owner:null};
  const out=previewOpportunityAlerts([unknown,r],[],{...options,maxProjects:1});
  assert.equal(out.projects[0].ref,r.ref);assert.equal(out.summary.withheldProjects,1);
});
test("invalid scope and duplicate source identities fail closed",()=>{
  assert.throws(()=>previewOpportunityAlerts([r,r],[],options));
  assert.throws(()=>previewOpportunityAlerts([r],[],{...options,localities:[]}));
  assert.throws(()=>previewOpportunityAlerts([r],[],{...options,asOf:"2026-02-30"}));
});
