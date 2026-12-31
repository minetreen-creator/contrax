/** Server-side pure adapter for the existing paid-link purchase rows. Never trust a browser-supplied
 * payment object or email. Stripe evidence must be retrieved by the server from the stored IDs. */
import { PRIVATE_LIST_PRODUCT, PRIVATE_PASS_DAYS, PRIVATE_PLANS, PRIVATE_MARKETS, passActive } from "./private-list";
import { allowedWatchSources, previewWatchedProjects, type ProjectWatch, type WatchGrant } from "./project-watchlist";
import { standardStage } from "./project-stage";
import { reportedConstructionStart, type IntelligenceRecord } from "./project-intelligence";

export type WatchPurchase = { stripe_ref:string; subscription_id:string|null; plan:string; markets:string; billing:string; status:string; started_at:string };
export type StripePreviewEvidence =
  | { kind:"pass"; id:string; metadata?:Record<string,string|null>|null; payment_status?:string; payment_intent?:unknown }
  | { kind:"subscription"; id:string; metadata?:Record<string,string|null>|null; status?:string; current_period_end?:number; items?:{data?:{current_period_end?:number}[]}; latest_invoice?:unknown };

function object(v:unknown):Record<string,unknown>|null {return v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:null;}
const validTime=(v:string)=>Number.isFinite(Date.parse(v));
const marketList=(value:string)=>value===""?[]:value.split(";").map(x=>x.trim());
function exactMarkets(meta:string|null|undefined,markets:string[]):boolean {
  const m=marketList(meta??"");return m.length===markets.length&&new Set(m).size===m.length&&m.every(x=>markets.includes(x));
}

/** Scope is ONE purchased link, not every purchase sharing an unverified email. Reports never grant
 * ongoing watch access. Require Stripe's retrieved paid evidence in addition to webhook-persisted active row. */
export function grantFromPurchase(row:WatchPurchase,evidence:StripePreviewEvidence,now:Date):WatchGrant|null {
  const t=now.getTime(), started=Date.parse(row.started_at);
  if(!Number.isFinite(t)||!validTime(row.started_at)||started>t||row.status!=="active"||row.billing==="report"||!row.stripe_ref.startsWith("cs_"))return null;
  const plan=PRIVATE_PLANS.find(p=>p.id===row.plan);
  const markets=marketList(row.markets);
  if(!plan||new Set(markets).size!==markets.length||markets.some(m=>!(PRIVATE_MARKETS as readonly string[]).includes(m)))return null;
  const meta=evidence.metadata;
  if(!meta||meta.product!==PRIVATE_LIST_PRODUCT||meta.plan!==plan.id||meta.billing!==row.billing||!exactMarkets(meta.markets,markets))return null;
  const base={principalId:row.stripe_ref,paymentVerified:true,status:"active" as const,validFrom:new Date(started).toISOString(),markets};
  if(row.billing==="pass"){
    if(evidence.kind!=="pass"||evidence.id!==row.stripe_ref||evidence.payment_status!=="paid"||row.subscription_id!==null||plan.id!=="one"||markets.length!==1||!passActive(row.started_at,now))return null;
    const pi=object(evidence.payment_intent),charge=object(pi?.latest_charge);
    if(pi?.status!=="succeeded"||charge?.paid!==true||charge?.refunded!==false||charge?.disputed!==false||charge?.amount_refunded!==0)return null;
    return {...base,product:"private_pass",validUntil:new Date(started+PRIVATE_PASS_DAYS*86400000).toISOString()};
  }
  if(row.billing!=="month"&&row.billing!=="year")return null;
  if(evidence.kind!=="subscription"||!row.subscription_id||evidence.id!==row.subscription_id||evidence.status!=="active"||object(evidence.latest_invoice)?.status!=="paid")return null;
  if(plan.id==="all"?markets.length!==0:markets.length<1||markets.length>plan.markets)return null;
  const ends=evidence.items?.data?.map(x=>x.current_period_end)??[];
  const seconds=typeof evidence.current_period_end==="number"?evidence.current_period_end:ends.length&&ends.every(x=>typeof x==="number"&&Number.isFinite(x))?Math.min(...ends as number[]):NaN;
  const until=Number(seconds)*1000;
  if(!Number.isFinite(until)||until<=t||!Number.isFinite(new Date(until).getTime()))return null;
  return {...base,product:"private_subscription",planId:plan.id,validUntil:new Date(until).toISOString()};
}

export type WatchViewRecord=IntelligenceRecord & { watchedAt:string; lastAlertAt?:string|null };
export type WatchlistCard={title:string;locality:string;stage:string;plannedStart:string|null;statusChangedAt:string|null;contractorNamedAt:string|null;watchedAt:string;pendingStartNotice:boolean};
export type WatchlistView={ok:true;projects:WatchlistCard[]}|{ok:false};
/** Deliberately no email, purchase reference, raw project reference, address, watch stop token,
 * company identity, or billing credential returned to the browser. */
export function watchlistCard(r:WatchViewRecord,pendingStartNotice:boolean):WatchlistCard {
  const date=(x:string|null|undefined)=>x&&validTime(x)?new Date(x).toISOString():null;
  return {title:r.title,locality:r.locality,stage:standardStage(r),plannedStart:reportedConstructionStart(r),statusChangedAt:date(r.statusChangedAt),contractorNamedAt:date(r.contractorNamedAt),watchedAt:date(r.watchedAt)??"",pendingStartNotice};
}

/** Injected, read-only boundary; production adapter must implement each operation with server-owned data.
 * Test adapters do not access Stripe, SQL, sessions, or real customer data. */
export type WatchlistPreviewReader = {
  loadPurchase: (token:string)=>Promise<WatchPurchase|null>;
  readEvidence: (purchase:WatchPurchase)=>Promise<StripePreviewEvidence|null>;
  loadWatches: (token:string,purchase:WatchPurchase,sources:readonly string[])=>Promise<WatchViewRecord[]>;
};
export async function runWatchlistPreview(token:unknown,now:Date,reader:WatchlistPreviewReader):Promise<WatchlistView>{
  if(typeof token!=="string"||!/^[a-f0-9]{48}$/.test(token)||!Number.isFinite(now.getTime()))return {ok:false};
  const purchase=await reader.loadPurchase(token);
  if(!purchase||purchase.status!=="active"||!["month","year","pass"].includes(purchase.billing))return {ok:false};
  // Do not make a Stripe request for an already expired pass.
  if(purchase.billing==="pass"&&!passActive(purchase.started_at,now))return {ok:false};
  const evidence=await reader.readEvidence(purchase);
  if(!evidence)return {ok:false};
  const grant=grantFromPurchase(purchase,evidence,now);
  if(!grant)return {ok:false};
  const nowISO=now.toISOString(), allowed=allowedWatchSources(grant,grant.principalId,nowISO);
  if(!allowed.size)return {ok:false};
  const input=await reader.loadWatches(token,purchase,[...allowed]);
  // Defence in depth: never pass unexpected source or malformed identity to the response.
  const seen=new Set<string>(),records:WatchViewRecord[]=[];
  for(const r of input){
    const k=JSON.stringify([r.source,r.ref]);
    if(!allowed.has(r.source)||!r.ref||!r.title||!r.locality||!validTime(r.watchedAt)||Date.parse(r.watchedAt)>now.getTime()||seen.has(k))continue;
    seen.add(k);records.push(r);
    if(records.length===50)break;
  }
  const watches:ProjectWatch[]=records.map(r=>({principalId:grant.principalId,source:r.source,ref:r.ref,addedAt:r.watchedAt}));
  // No actual historic snapshots or sent-signal ledger in the existing tables. Show upcoming starts
  // and stored date facts only, never fabricate a transition or mark a signal sent.
  const previews=previewWatchedProjects({principalId:grant.principalId,grant,watches,records,previous:[],now:nowISO});
  const pending=new Set(previews.projects.map(p=>JSON.stringify([p.source,p.ref])));
  return {ok:true,projects:records.map(r=>watchlistCard(r,pending.has(JSON.stringify([r.source,r.ref]))))};
}
