/** Preview-only intelligence selection. No email, DB, subscription, or scheduling side effects. */
import { rankOpportunities, projectChanges, type BuyerProfile, type IntelligenceRecord, type OpportunityScore } from "./project-intelligence";
import { privateTrade } from "./private-list";
import { createHash } from "node:crypto";

export type AlertRecord = IntelligenceRecord & { firstSeen?: string | null };
export type AlertSignal = { id: string; type: "planned_start" | "contractor_reported" | "stage_advanced" | "newly_observed"; explanation: string };
export type AlertPreview = { source: string; ref: string; locality: string; assessment: OpportunityScore; signals: AlertSignal[] };
export type AlertOptions = {
  /** Opaque internal subscription/watch ID, never an email address. Used only to scope deduplication. */
  scopeId: string;
  localities: readonly string[];
  trade: string;
  profile: BuyerProfile;
  asOf: string; // UTC calendar date (YYYY-MM-DD)
  /** IDs of successfully delivered signals, never previewed or queued signals. */
  deliveredSignalIds?: readonly string[];
  maxProjects?: number;
};
const DAY = 86400000;
const normalize = (v: string) => v.normalize("NFKC").trim().toLowerCase().replace(/\s+/g," ");
const key = (r: IntelligenceRecord) => JSON.stringify([r.source,r.ref]);
const realParty = (v: unknown): v is string => typeof v === "string" && !!v.trim() && !/^(?:n\/?a|none|unknown|not (?:available|provided|reported|listed|named)|null|[-—]+)$/i.test(v.trim());
function utcDay(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(value)) return null;
  const base = Date.parse(value.slice(0,10)), parsed = Date.parse(value);
  if (!Number.isFinite(base) || !Number.isFinite(parsed) || new Date(base).toISOString().slice(0,10)!==value.slice(0,10)) return null;
  return parsed;
}
const stageOrder = ["Early planning","Approval pending","Approved","Permit filed","Permit issued","Under construction"];
const profiles: BuyerProfile[] = ["early_specification","trade_contractor","site_services"];
const priority = { contractor_reported: 0, stage_advanced: 1, planned_start: 2, newly_observed: 3 } as const;

/** Only a recently observed, matching, non-inactive record can produce an alert.
 * A prior observation is not assumed from absence in an export: firstSeen must be explicit.
 * Missing history cannot produce change alerts. A named party is not proof of contactability.
 */
export function previewOpportunityAlerts(
  records: readonly AlertRecord[],
  previous: readonly AlertRecord[],
  options: AlertOptions,
): { projects: AlertPreview[]; summary: { eligibleProjects: number; selectedProjects: number; withheldProjects: number; signals: Record<AlertSignal["type"],number>; suppressedDelivered: number; staleOrUnverified: number } } {
  const day = utcDay(options.asOf), maxProjects = options.maxProjects ?? 10;
  if (day === null || !/^\d{4}-\d{2}-\d{2}$/.test(options.asOf) || !options.scopeId.trim() || !options.localities.length || options.localities.some(x=>!x.trim()) || !privateTrade(options.trade) || !profiles.includes(options.profile) || !Number.isInteger(maxProjects) || maxProjects < 1 || maxProjects > 50) throw new Error("Invalid preview scope, trade, date, profile, or limit");
  const end = day + DAY;
  const inWindow = (v: unknown) => {const t = utcDay(v);return t !== null && t >= day-6*DAY && t < end};
  const localities = new Set(options.localities.map(normalize));
  const delivered = new Set(options.deliveredSignalIds ?? []);
  const currentKeys = new Set<string>(), past = new Map<string,AlertRecord>();
  const valid = (r: AlertRecord) => [r.source,r.ref,r.title,r.locality].every(v=>typeof v==="string"&&v.trim());
  for (const r of records) {
    if (!valid(r) || currentKeys.has(key(r))) throw new Error("Invalid or duplicate current record");
    currentKeys.add(key(r));
  }
  for (const r of previous) {
    if (!valid(r) || past.has(key(r))) throw new Error("Invalid or duplicate prior record");
    past.set(key(r),r);
  }
  let suppressedDelivered=0, staleOrUnverified=0;
  const current = records.filter(r=>{
    if (!localities.has(normalize(r.locality))) return false;
    if (!inWindow(r.observedAt)) {staleOrUnverified++;return false;}
    return true;
  });
  const assessed = rankOpportunities(current,options.trade,options.profile,new Date(end-1).toISOString());
  const candidates: (AlertPreview & {rank:number})[]=[];
  assessed.forEach(({record:r,assessment},rank)=>{
    const signals: AlertSignal[]=[];
    const add=(type: AlertSignal["type"], detail: string, explanation: string)=>{
      const id=createHash("sha256").update(JSON.stringify([options.scopeId,r.source,r.ref,type,detail])).digest("hex");
      if(delivered.has(id)){suppressedDelivered++;return;}
      if(!signals.some(s=>s.id===id)) signals.push({id,type,explanation});
    };
    const planned=utcDay(assessment.reportedStart);
    if(planned!==null && planned>=day && planned<=day+30*DAY && ["Early planning","Approval pending","Approved","Permit filed","Permit issued"].includes(assessment.stage)){
      add("planned_start",assessment.reportedStart!,`Registry reports planned work starts ${assessment.reportedStart}. Actual start and award status unverified.`);
    }
    const prior=past.get(key(r)), seen=utcDay(r.observedAt), before=utcDay(prior?.observedAt);
    if(prior && seen!==null && before!==null && before<seen && before>=0){
      const events=projectChanges(prior,r);
      const contractor=events.find(e=>e.field==="contractor");
      if(contractor && !realParty(prior.contractor) && realParty(r.contractor)){
        add("contractor_reported",normalize(r.contractor),"A contractor is newly named in this source observation; hiring authority and contact details are unverified.");
      }
      const stage=events.find(e=>e.field==="stage");
      // A missing prior status can imply a default, not a known historic stage.
      if(stage && realParty(prior.status) && stage.previous && stageOrder.includes(stage.previous) && stageOrder.indexOf(stage.current)>stageOrder.indexOf(stage.previous)){
        add("stage_advanced",JSON.stringify([stage.previous,stage.current]),`Source-reported stage advanced from ${stage.previous} to ${stage.current}. This does not establish an open bid.`);
      }
    }
    const first=utcDay(r.firstSeen);
    if(!prior && first!==null && seen!==null && first<=seen && inWindow(r.firstSeen)){
      add("newly_observed","first_observation","Contrax first recorded this matching filing recently; it is not necessarily a newly started project.");
    }
    if(signals.length){signals.sort((a,b)=>priority[a.type]-priority[b.type] || a.id.localeCompare(b.id));candidates.push({source:r.source,ref:r.ref,locality:r.locality,assessment,signals,rank});}
  });
  // Sort actionable parties and named evidence first (rank), then by signal within each quality tier.
  const tier=(a:AlertPreview)=>(a.assessment.contactEvidence==="reported_party"?0:2)+(a.assessment.fit?.level==="named"?0:1);
  candidates.sort((a,b)=>tier(a)-tier(b)||priority[a.signals[0].type]-priority[b.signals[0].type]||a.rank-b.rank);
  const projects=candidates.slice(0,maxProjects).map(({rank,...p})=>p);
  const signals={planned_start:0,contractor_reported:0,stage_advanced:0,newly_observed:0};
  for(const p of projects) for(const s of p.signals) signals[s.type]++;
  return {projects,summary:{eligibleProjects:candidates.length,selectedProjects:projects.length,withheldProjects:candidates.length-projects.length,signals,suppressedDelivered,staleOrUnverified}};
}
