import {test} from "bun:test";
import assert from "node:assert/strict";
import {grantFromPurchase,watchlistCard,runWatchlistPreview,type WatchlistPreviewReader,type WatchPurchase,type StripePreviewEvidence} from "./watchlist-purchase-preview";
import {allowedWatchSources} from "./project-watchlist";
const now=new Date("2026-12-31T18:00:00Z");
const pass:WatchPurchase={stripe_ref:"cs_test_demo",subscription_id:null,plan:"one",markets:"Dallas",billing:"pass",status:"active",started_at:"2026-12-28T10:00:00Z"};
const proof:StripePreviewEvidence={kind:"pass",id:pass.stripe_ref,metadata:{product:"private_projects_list",plan:"one",billing:"pass",markets:"Dallas"},payment_status:"paid",payment_intent:{status:"succeeded",latest_charge:{paid:true,refunded:false,disputed:false,amount_refunded:0}}};
const sub:WatchPurchase={...pass,billing:"month",subscription_id:"sub_demo",plan:"four",markets:"Dallas; Houston"};
const subProof:StripePreviewEvidence={kind:"subscription",id:"sub_demo",metadata:{product:"private_projects_list",plan:"four",billing:"month",markets:"Dallas; Houston"},status:"active",latest_invoice:{status:"paid"},current_period_end:Date.parse("2027-01-28T10:00:00Z")/1000};
test("purchase-backed pass preserves market and exact 14-day term",()=>{
  const g=grantFromPurchase(pass,proof,now);assert.ok(g);assert.equal(g.validUntil,"2027-01-11T10:00:00.000Z");
  assert.ok(allowedWatchSources(g,g.principalId,now.toISOString()).has("tx_tabs_dfw"));
  assert.ok(!allowedWatchSources(g,g.principalId,now.toISOString()).has("tx_tabs_houston"));
});
test("expired and non-active rows, one-time report and wrong payment reference deny",()=>{
  assert.equal(grantFromPurchase({...pass,started_at:"2026-12-01"},proof,now),null);
  assert.equal(grantFromPurchase({...pass,status:"suspended"},proof,now),null);
  assert.equal(grantFromPurchase({...pass,billing:"report"},proof,now),null);
  assert.equal(grantFromPurchase(pass,{...proof,id:"cs_test_another"},now),null);
});
test("unsettled, refunded or disputed pass denies",()=>{
  for(const change of [{paid:false},{refunded:true},{amount_refunded:1},{disputed:true}]){
    assert.equal(grantFromPurchase(pass,{...proof,payment_intent:{status:"succeeded",latest_charge:{paid:true,refunded:false,disputed:false,amount_refunded:0,...change}}},now),null);
  }
  assert.equal(grantFromPurchase(pass,{...proof,payment_status:"unpaid"},now),null);
  assert.equal(grantFromPurchase(pass,{...proof,payment_intent:"pi_not_expanded"},now),null);
});
test("recurring purchase requires matching active subscription and paid latest invoice",()=>{
  const g=grantFromPurchase(sub,subProof,now);assert.ok(g);
  assert.ok(allowedWatchSources(g,g.principalId,now.toISOString()).has("tx_tabs_houston"));
  assert.equal(grantFromPurchase(sub,{...subProof,status:"past_due"},now),null);
  assert.equal(grantFromPurchase(sub,{...subProof,latest_invoice:{status:"open"}},now),null);
  assert.equal(grantFromPurchase(sub,{...subProof,id:"sub_wrong"},now),null);
  assert.equal(grantFromPurchase(sub,{...subProof,current_period_end:Math.floor(now.getTime()/1000)},now),null);
});
test("item-level period boundary is supported only if every item is dated",()=>{
  const valid={...subProof,current_period_end:undefined,items:{data:[{current_period_end:Date.parse("2027-01-10")/1000}]}};
  assert.ok(grantFromPurchase(sub,valid,now));
  assert.equal(grantFromPurchase(sub,{...valid,items:{data:[{}]}},now),null);
});
test("unknown plan, duplicate or foreign markets, mismatched checkout metadata fail closed",()=>{
  assert.equal(grantFromPurchase({...pass,plan:"legacy"},proof,now),null);
  assert.equal(grantFromPurchase({...sub,markets:"Dallas; Dallas"},subProof,now),null);
  assert.equal(grantFromPurchase({...pass,markets:"Houston"},proof,now),null);
  assert.equal(grantFromPurchase(pass,{...proof,metadata:{...proof.metadata,product:"other"}},now),null);
});
test("watch card has no email, company, address, source or private reference",()=>{
  const card=watchlistCard({source:"tx_tabs_dfw",ref:"private-ref",locality:"Dallas, TX",title:"Commercial construction",kind:"plan",status:"Registered with the state; work starts 1/4/2027",address:"Secret Address",owner:"Secret Owner",contractor:"Secret Contractor",watchedAt:"2026-12-30T10:00:00Z"},true);
  assert.equal(card.plannedStart,"2027-01-04");assert.equal(card.pendingStartNotice,true);
  assert.ok(!/Secret|private-ref|tx_tabs_dfw/.test(JSON.stringify(card)));
});

test("read-only adapter denies malformed capability before any database or Stripe call",async()=>{
  let calls=0;
  const reader:WatchlistPreviewReader={loadPurchase:async()=>{calls++;return pass},readEvidence:async()=>{calls++;return proof},loadWatches:async()=>{calls++;return []}};
  assert.deepEqual(await runWatchlistPreview("not-a-token",now,reader),{ok:false});
  assert.equal(calls,0);
});
test("read-only adapter never queries watches for invalid purchase or payment",async()=>{
  let watches=0,checks=0;
  const reader:WatchlistPreviewReader={loadPurchase:async()=>({...pass,status:"cancelled"}),readEvidence:async()=>{checks++;return proof},loadWatches:async()=>{watches++;return []}};
  assert.deepEqual(await runWatchlistPreview("a".repeat(48),now,reader),{ok:false});assert.equal(checks,0);
  const unpaid:WatchlistPreviewReader={...reader,loadPurchase:async()=>pass,readEvidence:async()=>({...proof,payment_status:"unpaid"})};
  assert.deepEqual(await runWatchlistPreview("a".repeat(48),now,unpaid),{ok:false});assert.equal(watches,0);
});
test("read-only adapter passes scoped sources to storage and filters any unexpected result before output",async()=>{
  const record={source:"tx_tabs_dfw",ref:"private-ref",locality:"Dallas, TX",title:"A new store",kind:"plan",status:"Registered with the state; work starts 1/4/2027",watchedAt:"2026-12-30T10:00:00Z",observedAt:"2026-12-31T12:00:00Z"};
  const reader:WatchlistPreviewReader={loadPurchase:async()=>pass,readEvidence:async()=>proof,loadWatches:async(t,p,sources)=>{
    assert.equal(t,"a".repeat(48));assert.equal(p.stripe_ref,pass.stripe_ref);
    assert.ok(sources.includes("tx_tabs_dfw"));assert.ok(!sources.includes("tx_tabs_houston"));
    return [record,record,{...record,source:"tx_tabs_houston",title:"Protected project"}];
  }};
  const out=await runWatchlistPreview("a".repeat(48),now,reader);assert.ok(out.ok);
  assert.equal(out.projects.length,1);assert.equal(out.projects[0].pendingStartNotice,true);
  assert.ok(!/Protected project|private-ref|cs_test_demo/.test(JSON.stringify(out)));
});
