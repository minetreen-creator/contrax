/** Experimental decision support. No data writes, network calls or customer delivery. */
import { standardStage, type Stage } from "./project-stage";
import { tradeFit, type TradeFit } from "./trade-fit";
import { PRIVATE_TRADES } from "./private-list";

export const INTELLIGENCE_VERSION = "prototype-v2";
export const OPPORTUNITY_WEIGHTS = { trade: 30, timing: 25, freshness: 20, companies: 15, completeness: 10 } as const;
export type BuyerProfile = "early_specification" | "trade_contractor" | "site_services";
export type IntelligenceRecord = {
  source: string;
  ref: string;
  locality: string;
  title: string;
  kind?: string | null;
  status?: string | null;
  address?: string | null;
  applied?: string | null;
  issued?: string | null;
  observedAt?: string | null;
  statusChangedAt?: string | null;
  contractorNamedAt?: string | null;
  owner?: string | null;
  contractor?: string | null;
  designer?: string | null;
  value?: string | number | null;
  sqft?: string | number | null;
};
type KnownStage = Stage | "Unknown";
const DAY = 86_400_000;
const TIMING: Record<BuyerProfile, Record<Stage, number>> = {
  early_specification: { "Early planning": 25, "Approval pending": 25, Approved: 22, "Permit filed": 17, "Permit issued": 9, "Under construction": 3, "Completed or inactive": 0 },
  trade_contractor: { "Early planning": 10, "Approval pending": 15, Approved: 20, "Permit filed": 25, "Permit issued": 23, "Under construction": 12, "Completed or inactive": 0 },
  site_services: { "Early planning": 5, "Approval pending": 10, Approved: 16, "Permit filed": 22, "Permit issued": 25, "Under construction": 24, "Completed or inactive": 0 },
};
const has = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const reported = (v: unknown): v is string => has(v) && !/^(?:n\/?a|none|unknown|not (?:available|provided|reported|listed|named)|null|[-—]+)$/i.test(v.trim());
const positive = (v: unknown): boolean => (typeof v === "number" || has(v)) && Number.isFinite(Number(v)) && Number(v) > 0;
const norm = (v: string): string => v.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Accept explicit date-only or timestamp inputs; never treat ingest time as filing freshness. */
function dateMs(v: unknown): number | null {
  if (!has(v) || !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(v)) return null;
  const day = v.slice(0, 10);
  const midnight = Date.parse(day);
  const t = Date.parse(v);
  return Number.isFinite(midnight) && Number.isFinite(t) && new Date(midnight).toISOString().slice(0, 10) === day ? t : null;
}
function recordStage(r: IntelligenceRecord): KnownStage {
  const s = standardStage(r);
  if (s === "Completed or inactive") return s;
  if (!["plan", "permit"].includes(r.kind ?? "") && !has(r.status) && !has(r.issued)) return "Unknown";
  return s;
}
const key = (r: IntelligenceRecord): string => JSON.stringify([r.source, r.ref]);
/** Pilot-only expansion for suppliers: require explicit new development language and a physical structure.
 * Avoid turning generic mentions of a building, address, or ordinary renovation into a recommendation.
 */
function opportunityFit(trade: string, title: string): TradeFit | null {
  // Scope exclusions are deliberately conservative: an explicit exclusion is not a lead.
  const words = PRIVATE_TRADES.find(t => t.id === trade)?.words;
  if (words && trade !== "supplier" && trade !== "cleaning") {
    const exclusion = new RegExp(String.raw`\b(?:no|excluding|exclude[ds]?|not including)\s+(?:new\s+)?(?:${words.source})|(?:${words.source})\s+(?:work\s+)?(?:not included|excluded|not in scope|by others)\b`, "i");
    if (exclusion.test(title)) return null;
  }
  const existing = tradeFit(trade, title);
  if (existing || trade !== "supplier" || !has(title)) return existing;
  const scope = /\b(?:new|proposed|planned|construct(?:ion of|ing)?)\b[^.;]{0,80}\b(?:buildings?|warehouses?|distribution cent(?:er|re)s?|retail cent(?:er|re)s?|shopping cent(?:er|re)s?|industrial facilit(?:y|ies)|commercial facilit(?:y|ies)|offices?|factories|factory|hotels?|medical facilit(?:y|ies))\b/i;
  if (scope.test(title) && !/\b(?:sign|signage|painting|roof replacement|interior renovation)\b/i.test(title)) {
    return { level: "likely", why: "filing describes a new or proposed physical development; possible materials or equipment needs" };
  }
  return null;
}
/** Dates are reported intentions from the Texas registry, not proof that work starts. */
export function reportedConstructionStart(r: IntelligenceRecord): string | null {
  if (r.kind !== "plan" || !/^tx_tabs_/.test(r.source) || !has(r.status)) return null;
  const matches = [...r.status.matchAll(/\bwork starts\s+(\d{1,2})\/(\d{1,2})\/(\d{4})\b/gi)];
  if (matches.length !== 1) return null;
  const [, month, day, year] = matches[0];
  const iso = `${year}-${month.padStart(2,"0")}-${day.padStart(2,"0")}`;
  return dateMs(iso) === null ? null : iso;
}
export type ContactEvidence = "reported_party" | "research_required";
export type OpportunityScore = {
  version: string; score: number; eligible: boolean; stage: KnownStage;
  fit: TradeFit | null; contactEvidence: ContactEvidence; reportedStart: string | null; components: Record<keyof typeof OPPORTUNITY_WEIGHTS, number>;
  reasons: string[];
};

/** Weighted relevance, not a probability of an open bid, award or conversion. */
export function scoreOpportunity(r: IntelligenceRecord, trade: string, profile: BuyerProfile, asOf: string): OpportunityScore {
  const now = dateMs(asOf);
  if (now === null) throw new Error("A valid as-of date is required");
  const fit = opportunityFit(trade, r.title);
  const stage = recordStage(r);
  const roles = (["owner", "designer", "contractor"] as const).filter(role => reported(r[role]));
  const contactEvidence: ContactEvidence = roles.length ? "reported_party" : "research_required";
  const reportedStart = reportedConstructionStart(r);
  const components = { trade: 0, timing: 0, freshness: 0, companies: 0, completeness: 0 };
  const reasons: string[] = [];
  if (stage === "Completed or inactive") return { version: INTELLIGENCE_VERSION, score: 0, eligible: false, stage, fit, contactEvidence, reportedStart, components, reasons: ["Source indicates completed or inactive; excluded from recommended opportunities."] };
  components.trade = fit?.level === "named" ? 30 : fit?.level === "likely" ? 18 : 0;
  reasons.push(fit ? `${fit.level === "named" ? "Named in filing" : "Inferred trade fit"}: ${fit.why}.` : "This filing provides no matching trade evidence.");
  components.timing = stage === "Unknown" ? 0 : TIMING[profile][stage];
  reasons.push(stage === "Unknown" ? "Project stage unknown." : `Stage: ${stage}; weighted for ${profile.replace(/_/g, " ")}.`);
  if (reportedStart) {
    const until = Math.ceil((dateMs(reportedStart)! - now) / DAY);
    if (until >= 0 && until <= 30 && (stage === "Early planning" || stage === "Approval pending" || stage === "Approved")) {
      // Keep the existing 25-point limit and make nearby planned work useful for later-stage trades.
      components.timing = Math.max(components.timing, profile === "trade_contractor" ? 23 : profile === "site_services" ? 18 : 25);
    }
    reasons.push(`Registry reports a planned work start of ${reportedStart}; ${until < 0 ? "date has passed" : until === 0 ? "scheduled today" : `in ${until} days`}. Actual start and award status unverified.`);
  }
  const dates = [r.applied, r.issued, r.statusChangedAt, r.contractorNamedAt].map(dateMs).filter((v): v is number => v !== null && v <= now);
  const latest = dates.length ? Math.max(...dates) : null;
  const days = latest === null ? null : Math.floor((now - latest) / DAY);
  components.freshness = days === null ? 0 : days <= 7 ? 20 : days <= 30 ? 16 : days <= 90 ? 8 : days <= 180 ? 3 : 0;
  reasons.push(days === null ? "No valid dated filing or change reported." : `Most recent recorded filing or change: ${days} days ago.`);
  const companyWeights = profile === "early_specification" ? { owner: 7, designer: 7, contractor: 1 } : profile === "site_services" ? { owner: 4, designer: 2, contractor: 9 } : { owner: 4, designer: 3, contractor: 8 };
  components.companies = roles.reduce((sum, role) => sum + companyWeights[role], 0);
  reasons.push(roles.length ? `Source reports: ${roles.join(", ")}; actual buying authority unverified.` : "No named parties reported; research required before outreach.");
  // Completeness is separate from role relevance; no bonus for missing or fabricated values.
  components.completeness = (has(r.address) ? 3 : 0) + (has(r.locality) ? 1 : 0) + (has(r.title) ? 1 : 0) + (positive(r.value) ? 2 : 0) + (positive(r.sqft) ? 2 : 0) + (stage !== "Unknown" ? 1 : 0);
  const score = Object.values(components).reduce((sum, v) => sum + v, 0);
  return { version: INTELLIGENCE_VERSION, score, eligible: fit !== null, stage, fit, contactEvidence, reportedStart, components, reasons };
}

export function rankOpportunities<T extends IntelligenceRecord>(records: readonly T[], trade: string, profile: BuyerProfile, asOf: string) {
  // A source-named party is a research starting point, not verified contactability.
  // Inferred opportunities without a named party come after all opportunities with a party.
  // Within each group, named trade evidence precedes inferred work, then relevance score.
  const priority = (s: OpportunityScore) => (s.contactEvidence === "reported_party" ? 0 : 2) + (s.fit?.level === "named" ? 0 : 1);
  return records.map((record) => ({ record, assessment: scoreOpportunity(record, trade, profile, asOf) }))
    .filter((item) => item.assessment.eligible)
    .sort((a, b) => priority(a.assessment) - priority(b.assessment) || b.assessment.score - a.assessment.score || key(a.record).localeCompare(key(b.record)));
}

/** Conservative normalization. Keep unit, direction and house number; never merge by site alone. */
function addressKey(v: string): string {
  return norm(v).split(" ").map((token) => ({ street:"st", avenue:"ave", road:"rd", drive:"dr", boulevard:"blvd", lane:"ln", court:"ct", suite:"ste", apartment:"apt", north:"n", south:"s", east:"e", west:"w" } as Record<string,string>)[token] ?? token).join(" ");
}
const STOP = new Set(["new", "commercial", "building", "construction", "permit", "project", "plan", "site", "the", "for", "and", "of", "a", "at"]);
function titleTokens(s: string): Set<string> { return new Set(norm(s).split(" ").filter((x) => x.length >= 3 && !STOP.has(x))); }
export type ProjectMatch = { left: string; right: string; confidence: "high_candidate" | "review"; evidence: string[] };

/** Suggest candidate links only. No canonical merge or deletion. Require cross-source, exact locality/address, and independent evidence. */
export function suggestProjectLink(a: IntelligenceRecord, b: IntelligenceRecord): ProjectMatch | null {
  if (!has(a.source) || !has(b.source) || !has(a.ref) || !has(b.ref) || a.source === b.source || !has(a.address) || !has(b.address) || !has(a.locality) || !has(b.locality)) return null;
  if (norm(a.locality) !== norm(b.locality) || addressKey(a.address) !== addressKey(b.address) || !/^\d+\b/.test(addressKey(a.address))) return null;
  const ad = dateMs(a.applied), bd = dateMs(b.applied);
  if (ad === null || bd === null || Math.abs(ad - bd) > 548 * DAY) return null;
  if (!has(a.title) || !has(b.title)) return null;
  const x = titleTokens(a.title), y = titleTokens(b.title);
  const common = [...x].filter((t) => y.has(t)).length;
  const union = new Set([...x, ...y]).size;
  const similarity = union ? common / union : 0;
  const owner = has(a.owner) && has(b.owner) && norm(a.owner) === norm(b.owner);
  const ownerConflict = has(a.owner) && has(b.owner) && norm(a.owner) !== norm(b.owner);
  // Even same-owner projects at same site need substantive title evidence.
  if (ownerConflict || common === 0 || (similarity < 0.5 && !owner)) return null;
  const evidence = ["Same normalized locality and full street address", "Filing dates within 18 months", `Shared project title terms: ${common}`];
  if (owner) evidence.push("Same reported owner");
  const [left, right] = [key(a), key(b)].sort();
  return { left, right, confidence: owner && common >= 2 && similarity >= 0.6 ? "high_candidate" : "review", evidence };
}

/** Efficient blocking by exact locality and full address; pairwise checks only within those blocks. */
export function suggestProjectLinks(records: readonly IntelligenceRecord[]): ProjectMatch[] {
  const groups = new Map<string, IntelligenceRecord[]>();
  for (const r of records) {
    if (!has(r.address) || !has(r.locality)) continue;
    const block = JSON.stringify([norm(r.locality), addressKey(r.address)]);
    const group = groups.get(block) ?? [];
    group.push(r); groups.set(block, group);
  }
  const matches = new Map<string, ProjectMatch>();
  for (const group of groups.values()) for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) {
    const m = suggestProjectLink(group[i], group[j]);
    if (m) matches.set(JSON.stringify([m.left, m.right]), m);
  }
  return [...matches.values()].sort((a,b) => a.left.localeCompare(b.left) || a.right.localeCompare(b.right));
}

const CHANGE_FIELDS = ["status", "owner", "contractor", "designer", "value", "sqft", "title", "address", "applied", "issued"] as const;
export type ProjectChange = { recordKey: string; observedAt: string; field: typeof CHANGE_FIELDS[number] | "stage" | "reportedStart"; previous: string | null; current: string; kind: "newly_reported" | "changed" };

/** Return observed field events, not claimed real-world event dates. Caller persists append-only history after validation. */
export function projectChanges(before: IntelligenceRecord, after: IntelligenceRecord): ProjectChange[] {
  if (key(before) !== key(after)) throw new Error("Compare snapshots of the same source record only");
  const a = dateMs(before.observedAt), b = dateMs(after.observedAt);
  if (a === null || b === null || b <= a) throw new Error("Snapshots must have increasing valid observation times");
  const events: ProjectChange[] = [];
  const add = (field: ProjectChange["field"], old: unknown, current: unknown) => {
    const display = (v: unknown): string | null => has(v) ? v.trim() : typeof v === "number" && Number.isFinite(v) ? String(v) : null;
    const previous = display(old), next = display(current);
    // No removal event for blank input; a source may simply omit fields in the next read.
    if (next === null || previous === next) return;
    if (field === "value" || field === "sqft") { if (!positive(next) || (positive(previous) && Number(previous) === Number(next))) return; }
    if (["owner", "contractor", "designer", "status", "title", "address"].includes(field) && previous !== null && norm(previous) === norm(next)) return;
    events.push({ recordKey: key(after), observedAt: after.observedAt!, field, previous, current: next, kind: previous === null ? "newly_reported" : "changed" });
  };
  for (const field of CHANGE_FIELDS) add(field, before[field], after[field]);
  add("reportedStart", reportedConstructionStart(before), reportedConstructionStart(after));
  const oldStage = recordStage(before), newStage = recordStage(after);
  // A blank status becoming a default stage is not evidence of a transition.
  if (newStage !== "Unknown" && !(has(before.status) && !has(after.status)) && (has(after.status) || has(after.issued)) && newStage !== oldStage) add("stage", oldStage === "Unknown" ? null : oldStage, newStage);
  return events;
}
