import {test} from "bun:test";
import assert from "node:assert/strict";
import {allowedWatchSources,addProjectWatch,removeProjectWatch,visibleProjectWatches,previewWatchedProjects,WATCHLIST_PILOT_LIMIT,type WatchGrant,type ProjectWatch} from "./project-watchlist";
import type {IntelligenceRecord} from "./project-intelligence";
const now="2026-12-31T18:00:00Z";
const principalId="account-a";
const pass:WatchGrant={principalId,product:"private_pass",status:"active",paymentVerified:true,validFrom:"2026-12-20T00:00:00Z",validUntil:"2027-01-03T00:00:00Z",markets:["Dallas"]};
const record:IntelligenceRecord={source:"tx_tabs_dfw",ref:"demo",locality:"Dallas, TX",title:"Construction",kind:"plan",status:"Registered with the state; work starts 1/4/2027",applied:"2026-12-23",observedAt:"2026-12-31T16:00:00Z"};
const watch:ProjectWatch={principalId,source:record.source,ref:record.ref,addedAt:"2026-12-30T12:00:00Z"};
const other={...watch,principalId:"account-b"};
const p=(overrides:Partial<Parameters<typeof previewWatchedProjects>[0]>={})=>previewWatchedProjects({principalId,grant:pass,watches:[watch],records:[record],previous:[],now,...overrides});
test("paid pass accesses one authoritative market and no extras",()=>{
  const sources=allowedWatchSources(pass,principalId,now);
  assert.ok(sources.has("tx_tabs_dfw"));assert.ok(sources.has("fort_worth_tx_permits"));
  assert.ok(!sources.has("tx_tabs_houston"));assert.ok(!sources.has("tx_tabs_other"));
});
test("expired, suspended, unpaid, wrong principal and invalid grants fail closed",()=>{
  for(const grant of [{...pass,validUntil:now},{...pass,status:"suspended" as const},{...pass,paymentVerified:false},{...pass,principalId:"account-b"},{...pass,markets:["Dallas","Houston"]},{...pass,validFrom:"2027-02-01T00:00:00Z"},null])assert.equal(allowedWatchSources(grant,principalId,now).size,0);
});
test("multi-market and all access follow existing plan's source scope",()=>{
  const four:WatchGrant={...pass,product:"private_subscription",planId:"four",markets:["Dallas","Houston"]};
  assert.ok(allowedWatchSources(four,principalId,now).has("tx_tabs_houston"));
  assert.ok(!allowedWatchSources(four,principalId,now).has("tx_tabs_other"));
  const all:WatchGrant={...pass,product:"private_subscription",planId:"all",markets:[]};
  assert.ok(allowedWatchSources(all,principalId,now).has("tx_tabs_other"));
  assert.equal(allowedWatchSources({...four,markets:["Dallas","Houston","Virginia","Maryland","Austin"]},principalId,now).size,0);
});
test("watch addition is idempotent and market-checked",()=>{
  const a=addProjectWatch([other],principalId,pass,record,now);
  assert.ok(a.ok);assert.equal(a.watches.length,1);assert.equal(a.watches[0].principalId,principalId);
  const b=addProjectWatch(a.watches,principalId,pass,record,now);
  assert.ok(b.ok);assert.equal(b.changed,false);
  const denied=addProjectWatch(a.watches,principalId,pass,{source:"tx_tabs_houston",ref:"other"},now);
  assert.equal(denied.ok,false);
  assert.equal(addProjectWatch([],principalId,pass,null,now).ok,false);
});
test("pilot cap is per owner, duplicate addition remains idempotent",()=>{
  const many=Array.from({length:WATCHLIST_PILOT_LIMIT},(_,i)=>({...watch,ref:String(i)}));
  const a=addProjectWatch(many,principalId,pass,record,now);
  assert.ok(!a.ok);assert.equal(a.reason,"limit");
  const b=addProjectWatch(many,principalId,pass,many[0],now);assert.ok(b.ok&&!b.changed);
});
test("expired owners can remove watches but cannot view or preview",()=>{
  const expired={...pass,validUntil:now};
  assert.equal(visibleProjectWatches([other,watch],principalId,expired,now).length,0);
  assert.equal(p({grant:expired}).projects.length,0);
  const a=removeProjectWatch([other,watch],principalId,record);
  assert.ok(a.ok);assert.equal(a.watches.length,0);
});
test("only currently entitled owner watches are previewed regardless of current trade inference",()=>{
  const out=p({watches:[watch,other,{...watch,source:"tx_tabs_houston",ref:"hidden"}],records:[record,{...record,source:"tx_tabs_houston",ref:"hidden"}]});
  assert.equal(out.summary.visibleWatches,1);assert.equal(out.projects[0].signals[0].type,"planned_start");
  assert.ok(!JSON.stringify(out).includes("hidden"));
});
test("duplicate delivery is suppressed",()=>{
  const out=p();const ids=out.projects.flatMap(x=>x.signals.map(y=>y.id));
  assert.equal(p({deliveredIds:ids}).projects.length,0);
  assert.equal(p({deliveredIds:ids}).summary.suppressedDelivered,1);
});
test("different principal or no matching watch yields no private project output",()=>{
  assert.equal(p({principalId:"account-b"}).projects.length,0);
  assert.equal(p({watches:[other]}).projects.length,0);
});
test("planned start changes produce one change notice; old or future observations fail closed",()=>{
  const before={...record,status:"Registered with the state; work starts 1/2/2027",observedAt:"2026-12-30T13:00:00Z"};
  const a=p({previous:[before]});assert.equal(a.summary.selectedSignals,1);assert.equal(a.projects[0].signals[0].type,"planned_start_changed");
  assert.equal(p({records:[{...record,observedAt:"2026-12-01T00:00:00Z"}]}).projects.length,0);
  assert.equal(p({records:[{...record,observedAt:"2027-01-01T00:00:00Z"}]}).projects.length,0);
});
test("newly named contractor and cancellation are watched changes, not opportunities",()=>{
  const before={...record,kind:"permit",status:"Permit Issued",observedAt:"2026-12-30T13:00:00Z"};
  const after={...record,kind:"permit",status:"Withdrawn",contractor:"Example Builder"};
  const a=p({records:[after],previous:[before]});
  assert.equal(a.projects[0].signals.some(s=>s.type==="stage_changed"),true);
  assert.equal(a.projects[0].signals.some(s=>s.type==="contractor_reported"),true);
  assert.equal(a.projects[0].signals.some(s=>s.type==="planned_start"),false);
});
test("no change notify for observations predating watch creation or missing history",()=>{
  const a={...record,kind:"permit",status:"Permit Issued",contractor:"Example Builder",observedAt:"2026-12-30T11:00:00Z"};
  const b={...a,status:"Pending",contractor:null,observedAt:"2026-12-30T10:00:00Z"};
  assert.equal(p({records:[a],previous:[b]}).projects.length,0);
  assert.equal(p({records:[a]}).projects.length,0);
});

test("a delivered changed date cannot reappear as a reminder when history rolls forward",()=>{
  const old={...record,status:"Registered with the state; work starts 1/2/2027",observedAt:"2026-12-30T13:00:00Z"};
  const a=p({previous:[old]});
  const deliveredIds=a.projects.flatMap(x=>x.signals.map(y=>y.id));
  const next={...record,observedAt:"2026-12-31T17:00:00Z"};
  assert.equal(p({records:[next],previous:[record],deliveredIds}).projects.length,0);
  assert.equal(p({previous:[old],deliveredIds}).projects.length,0);
});
test("failed addition does not return inaccessible watch IDs",()=>{
  const a=addProjectWatch([watch,other],principalId,{...pass,validUntil:now},record,now);
  assert.deepEqual(a,{ok:false,reason:"unavailable"});
});
