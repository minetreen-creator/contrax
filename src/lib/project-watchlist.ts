/** Server-only prototype. Pure state transitions and preview, no DB writes, sessions, Stripe calls, or email.
 * Never accept a grant, principal, persisted watches, record source, or delivered IDs from the client.
 * The future adapter must derive all of these from verified billing, trusted account/session and stored records,
 * and recheck access both when reading a watch and immediately before delivery.
 */
import { createHash } from "node:crypto";
import { PRIVATE_MARKETS, PRIVATE_PLANS } from "./private-list";
import { sourcesFor } from "./private-delivery";
import { projectChanges, reportedConstructionStart, type IntelligenceRecord } from "./project-intelligence";

type BaseGrant = {
  principalId: string; // internal, authenticated account (not an email)
  paymentVerified: boolean;
  status: "active" | "revoked" | "suspended" | "expired";
  validFrom: string;
  validUntil: string; // exclusive, verified paid entitlement end
  markets: readonly string[];
};
export type WatchGrant = BaseGrant & ({ product:"private_pass" } | { product:"private_subscription"; planId:"one"|"four"|"all" });
export type WatchId = { source:string; ref:string };
export type ProjectWatch = WatchId & { principalId:string; addedAt:string };
export type WatchSignal = { id:string; type:"planned_start"|"planned_start_changed"|"contractor_reported"|"contractor_changed"|"stage_changed"; explanation:string };
export type WatchedProjectPreview = WatchId & { signals:WatchSignal[] };
export const WATCHLIST_PILOT_LIMIT = 50; // technical pilot cap, not a pricing/entitlement change
const DAY=86400000;
const has=(x:unknown): x is string=>typeof x==="string"&&!!x.trim();
const norm=(x:string)=>x.normalize("NFKC").trim().toLowerCase().replace(/\s+/g," ");
const party=(x:unknown): x is string=>has(x)&&!/^(?:n\/?a|none|unknown|not (?:available|provided|reported|listed|named)|null|[-—]+)$/i.test(x.trim());
const identity=(x:WatchId)=>JSON.stringify([x.source,x.ref]);
const same=(a:WatchId,b:WatchId)=>a.source===b.source&&a.ref===b.ref;
const validId=(x:WatchId)=>!!x&&has(x.source)&&has(x.ref);
function instant(x:unknown):number|null{
  if(typeof x!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(x))return null;
  const day=Date.parse(x.slice(0,10)),t=Date.parse(x);
  return Number.isFinite(t)&&Number.isFinite(day)&&new Date(day).toISOString().slice(0,10)===x.slice(0,10)?t:null;
}
function dateOnly(x:string|null):number|null{
  if(!x||!/^\d{4}-\d{2}-\d{2}$/.test(x))return null;
  const t=Date.parse(x);
  return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===x?t:null;
}

/** Mirrors existing paid plan/source boundaries; fails closed on unknown plans or invalid markets.
 * This is not a substitute for an authenticated entitlement lookup.
 */
export function allowedWatchSources(grant:WatchGrant|null, principalId:string, now:string):Set<string>{
  const t=instant(now), start=instant(grant?.validFrom), end=instant(grant?.validUntil);
  if(!grant||!has(principalId)||grant.principalId!==principalId||grant.paymentVerified!==true||grant.status!=="active"||t===null||start===null||end===null||start>=end||t<start||t>=end||!Array.isArray(grant.markets))return new Set();
  const markets=grant.markets;
  if(new Set(markets).size!==markets.length||markets.some(m=>!(PRIVATE_MARKETS as readonly string[]).includes(m)))return new Set();
  if(grant.product==="private_pass"){
    if(markets.length!==1)return new Set();
    return new Set(sourcesFor(markets,false));
  }
  if(grant.product!=="private_subscription")return new Set();
  const plan=PRIVATE_PLANS.find(p=>p.id===grant.planId);
  if(!plan)return new Set();
  if(plan.id==="all")return new Set(markets.length===0?sourcesFor([],true):[]);
  if(markets.length<1||markets.length>plan.markets)return new Set();
  return new Set(sourcesFor(markets,false));
}

/** Mutation state is for server persistence only; render via visibleProjectWatches. Failed mutations return no watch identities. */
export type WatchMutation={ok:true; watches:ProjectWatch[];changed:boolean}|{ok:false;reason:"unavailable"|"limit"};
/** Add using a record retrieved by trusted server-side lookup, not a client-asserted source/market. */
export function addProjectWatch(watches:readonly ProjectWatch[],principalId:string,grant:WatchGrant|null,record:WatchId|null,now:string):WatchMutation{
  const owned=watches.filter(w=>w.principalId===principalId);
  if(!record||!validId(record)||!allowedWatchSources(grant,principalId,now).has(record.source))return {ok:false,reason:"unavailable"};
  if(owned.some(w=>same(w,record)))return {ok:true,watches:owned,changed:false};
  if(owned.length>=WATCHLIST_PILOT_LIMIT)return {ok:false,reason:"limit"};
  return {ok:true,watches:[...owned,{principalId,source:record.source,ref:record.ref,addedAt:now}],changed:true};
}
/** Users can unwatch their own records even after entitlement ends; no other user's state is returned. */
export function removeProjectWatch(watches:readonly ProjectWatch[],principalId:string,record:WatchId):WatchMutation{
  const owned=watches.filter(w=>w.principalId===principalId);
  const next=owned.filter(w=>!same(w,record));
  return {ok:true,watches:next,changed:next.length!==owned.length};
}
/** Active visible watches only. Revoked/expired and out-of-plan records are not disclosed. */
export function visibleProjectWatches(watches:readonly ProjectWatch[],principalId:string,grant:WatchGrant|null,now:string):ProjectWatch[]{
  const sources=allowedWatchSources(grant,principalId,now);
  return watches.filter(w=>w.principalId===principalId&&validId(w)&&sources.has(w.source));
}

/** Explicitly watched projects do not need to match a trade again. Preview only; no delivery.
 * Ended projects can produce a stage-change notice, but never an upcoming-work notice.
 * Repeated signal IDs are scoped to the principal and content, not to a mutable list position.
 */
export function previewWatchedProjects(input:{
  principalId:string; grant:WatchGrant|null; watches:readonly ProjectWatch[];
  records:readonly IntelligenceRecord[]; previous:readonly IntelligenceRecord[];
  now:string; deliveredIds?:readonly string[];
}):{projects:WatchedProjectPreview[];summary:{visibleWatches:number;selectedProjects:number;selectedSignals:number;suppressedDelivered:number;missingOrStale:number}}{
  const {principalId,grant,watches,records,previous,now}=input;
  const active=visibleProjectWatches(watches,principalId,grant,now);
  const result:WatchedProjectPreview[]=[];
  let suppressedDelivered=0, missingOrStale=0;
  if(!active.length)return {projects:[],summary:{visibleWatches:0,selectedProjects:0,selectedSignals:0,suppressedDelivered:0,missingOrStale:0}};
  const t=instant(now)!;
  const today=Date.parse(new Date(t).toISOString().slice(0,10));
  const ids=new Set(input.deliveredIds??[]);
  // Only build lookup maps for the authenticated, currently entitled watch identities.
  const keys=new Set(active.map(identity));
  const index=(rows:readonly IntelligenceRecord[])=>{
    const out=new Map<string,IntelligenceRecord>();
    for(const r of rows){const k=identity(r);if(!keys.has(k))continue;if(out.has(k))throw new Error("Duplicate watched record observation");out.set(k,r);}
    return out;
  };
  const latest=index(records), prior=index(previous);
  const seen=new Set<string>();
  for(const watch of active){
    const k=identity(watch);
    if(seen.has(k))continue;
    seen.add(k);
    const r=latest.get(k), old=prior.get(k);
    const observed=instant(r?.observedAt), oldObserved=instant(old?.observedAt), added=instant(watch.addedAt);
    if(!r||observed===null||added===null||added>t||observed>t||observed<t-7*DAY){missingOrStale++;continue;}
    const signals:WatchSignal[]=[];
    const add=(type:WatchSignal["type"],detail:string,explanation:string)=>{
      // Both planned-start notice forms use the same date-scoped identity, even after the prior snapshot rolls forward.
      const dedupeType=type==="planned_start_changed"?"planned_start":type;
      const id=createHash("sha256").update(JSON.stringify([principalId,r.source,r.ref,dedupeType,detail])).digest("hex");
      if(ids.has(id)){suppressedDelivered++;return;}
      if(!signals.some(x=>x.id===id))signals.push({id,type,explanation});
    };
    const planned=reportedConstructionStart(r), start=dateOnly(planned);
    const inactive=/\b(withdrawn|cancel+ed|void(?:ed)?|denied|expired|revoked|abandoned|completed?|closed|finaled|finalled)\b/i.test(r.status??"");
    const compare=!!old&&oldObserved!==null&&oldObserved<observed&&observed>added;
    const priorPlanned=compare?reportedConstructionStart(old!):null;
    const startChanged=!!priorPlanned&&!!planned&&priorPlanned!==planned;
    if(!inactive&&startChanged){
      add("planned_start_changed",planned!,`Registry revised its reported work start from ${priorPlanned} to ${planned}; actual start is unverified.`);
    } else if(!inactive&&start!==null&&start>=today&&start<=today+30*DAY){
      add("planned_start",planned!,`Registry reports planned work starts ${planned}; actual start is unverified.`);
    }
    if(compare){
      for(const event of projectChanges(old!,r)){
        if(event.field==="contractor"&&party(r.contractor)){
          const type=party(old!.contractor)?"contractor_changed":"contractor_reported";
          add(type,JSON.stringify([party(old!.contractor)?norm(old!.contractor!):null,norm(r.contractor)]),type==="contractor_reported"?"A contractor is newly named in this source observation; hiring authority is unverified.":"The source-reported contractor name changed; hiring authority is unverified.");
        }
        if(event.field==="stage"&&party(old!.status)&&event.previous&&event.previous!==event.current){
          add("stage_changed",JSON.stringify([event.previous,event.current]),`Source reported a stage change from ${event.previous} to ${event.current}; timing in the field is unverified.`);
        }

      }
    }
    if(signals.length)result.push({source:r.source,ref:r.ref,signals});
  }
  return {projects:result,summary:{visibleWatches:seen.size,selectedProjects:result.length,selectedSignals:result.reduce((n,p)=>n+p.signals.length,0),suppressedDelivered,missingOrStale}};
}
