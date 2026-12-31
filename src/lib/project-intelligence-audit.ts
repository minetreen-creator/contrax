/** Aggregate-only shadow evaluation. Does not send mail, write to a database or expose rows. */
import { bestMatches, type ListRow } from "./private-delivery";
import { privateTrade, tradeFirst } from "./private-list";
import { tradeFitOrder } from "./trade-fit";
import { projectChanges, rankOpportunities, scoreOpportunity, suggestProjectLinks, type BuyerProfile, type IntelligenceRecord } from "./project-intelligence";

export type AuditRecord = IntelligenceRecord & { phone?: string | null; firstSeen?: string | null };
export type AuditInput = {
  records: AuditRecord[];
  snapshots?: { before: IntelligenceRecord; after: IntelligenceRecord }[];
};
export type AuditOptions = { trade: string; profile: BuyerProfile; asOf: string; top?: number };
const present = (v: unknown): v is string => typeof v === "string" && !!v.trim();
const id = (r: IntelligenceRecord) => JSON.stringify([r.source, r.ref]);
const str = (x: string | number | null | undefined) => x === null || x === undefined ? null : String(x);
const known = (r: unknown): r is AuditRecord => {
  if (!r || typeof r !== "object") return false;
  const row = r as AuditRecord;
  if (![row.source, row.ref, row.locality, row.title].every(present)) return false;
  for (const k of ["kind","status","address","applied","issued","observedAt","statusChangedAt","contractorNamedAt","owner","contractor","designer","phone","firstSeen"] as const) {
    if (row[k] != null && typeof row[k] !== "string") return false;
  }
  return [row.value,row.sqft].every(v => v == null || typeof v === "string" || (typeof v === "number" && Number.isFinite(v)));
};
export function auditIntelligence(input: AuditInput, options: AuditOptions) {
  const { records, snapshots = [] } = input;
  if (!Array.isArray(records) || !records.every(known)) throw new Error("Input requires an array of valid source/ref/locality/title records");
  if (!Array.isArray(snapshots) || !snapshots.every(s => s && known(s.before) && known(s.after))) throw new Error("Invalid snapshot pairs");
  if (new Set(records.map(id)).size !== records.length) throw new Error("Current record identities must be unique");
  if (!privateTrade(options.trade)) throw new Error("Unknown trade");
  if (!["early_specification","trade_contractor","site_services"].includes(options.profile)) throw new Error("Unknown buyer profile");
  const top = options.top ?? 5;
  if (!Number.isInteger(top) || top < 1 || top > 100) throw new Error("Top must be 1–100");
  // Validate date even with empty input.
  scoreOpportunity({ source: "validation", ref: "validation", locality: "validation", title: "validation" },options.trade,options.profile,options.asOf);
  // Match existing delivery's sorting by date and descending value. Export should already be scoped to a market.
  const sorted = [...records].sort((a,b) => (b.applied ?? b.issued ?? b.firstSeen ?? "").localeCompare(a.applied ?? a.issued ?? a.firstSeen ?? "") || (Number(b.value) || 0) - (Number(a.value) || 0));
  const mapped = sorted.map(record => ({ record, row: { locality:record.locality, title:record.title, address:record.address ?? null, value:str(record.value), sqft:str(record.sqft), status:record.status ?? null, applied:record.applied ?? null, issued:record.issued ?? null, owner:record.owner ?? null, contractor:record.contractor ?? null, phone:record.phone ?? null, designer:record.designer ?? null, kind:record.kind ?? null } satisfies ListRow }));
  const lookup = new Map<ListRow, AuditRecord>(mapped.map(item=>[item.row,item.record]));
  const fitted = tradeFitOrder(mapped.map(item=>item.row), options.trade);
  const ordered = fitted.named + fitted.likely > 0 ? { rows:fitted.rows, matched:fitted.named } : tradeFirst(mapped.map(item=>item.row), options.trade);
  const legacy = bestMatches(ordered.rows, ordered.matched, top).map(row=>lookup.get(row)!);
  const ranked = rankOpportunities(sorted,options.trade,options.profile,options.asOf);
  const proposed = ranked.slice(0,top).map(item=>item.record);
  const summary = (rows: readonly AuditRecord[]) => {
    const assessments = rows.map(r=>scoreOpportunity(r,options.trade,options.profile,options.asOf));
    return {
      picks:rows.length,
      namedFit:assessments.filter(s=>s.fit?.level==="named").length,
      inferredFit:assessments.filter(s=>s.fit?.level==="likely").length,
      noFit:assessments.filter(s=>!s.fit).length,
      inactive:assessments.filter(s=>s.stage==="Completed or inactive").length,
      earlyStage:assessments.filter(s=>["Early planning","Approval pending","Approved"].includes(s.stage)).length,
      withReportedParty:assessments.filter(s=>s.contactEvidence==="reported_party").length,
      researchRequired:assessments.filter(s=>s.contactEvidence==="research_required").length,
      withReportedStart:assessments.filter(s=>s.reportedStart!==null).length,
      withOwner:rows.filter(r=>present(r.owner)).length,
      withDesigner:rows.filter(r=>present(r.designer)).length,
      withContractor:rows.filter(r=>present(r.contractor)).length,
    };
  };
  const proposedIds = new Set(proposed.map(id));
  const allMatches = suggestProjectLinks(records);
  const events = snapshots.flatMap(s=>projectChanges(s.before,s.after));
  const byField: Record<string,number> = {};
  for (const e of events) byField[e.field] = (byField[e.field] ?? 0) + 1;
  return {
    asOf:options.asOf, trade:options.trade, profile:options.profile, records:records.length,
    legacy:summary(legacy), proposed:summary(proposed), overlap:legacy.filter(r=>proposedIds.has(id(r))).length,
    eligible:ranked.length,
    reportedStart:records.filter(r=>scoreOpportunity(r,options.trade,options.profile,options.asOf).reportedStart!==null).length,
    sameSiteCandidates:{ total:allMatches.length, highCandidate:allMatches.filter(m=>m.confidence==="high_candidate").length, manualReview:allMatches.filter(m=>m.confidence==="review").length },
    snapshotPairs:snapshots.length, observedFieldChanges:byField,
    missing:{ address:records.filter(r=>!present(r.address)).length, appliedAndIssued:records.filter(r=>!present(r.applied)&&!present(r.issued)).length, companyRoles:records.filter(r=>!present(r.owner)&&!present(r.contractor)&&!present(r.designer)).length },
    notes:["Aggregate-only shadow comparison; not accuracy or conversion validation.","Legacy ranking uses actual repository bestMatches and trade ordering; ordering assumes export contains the same market and lookback window.","Candidate links require human review; snapshot events require ordered real observations.","No records are modified or included in this output."],
  };
}
