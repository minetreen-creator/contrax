/**
 * One fixed set of stage names for every project, whatever words its city uses (owner 2026-12-28, "yes",
 * after a review asked for a standard status system). The city's own wording stays beside it as "status".
 * The stage is read from what the record shows: plan or permit, an issue date, and the status text.
 * It never promises what happens next.
 */
export const STAGES = ["Early planning", "Approval pending", "Approved", "Permit filed", "Permit issued", "Under construction", "Completed or inactive"] as const;
export type Stage = (typeof STAGES)[number];

const DEAD = /\b(withdrawn|cancel+ed|void(ed)?|denied|expired|revoked|abandoned)\b/;
const DONE = /\b(finaled|finalled|completed?|closed|certificate of occupancy|c\.? ?of ?o\.?)\b|\bfinal\b(?! (review|plan|plat|site|design|approval))/;

export function standardStage(r: { kind?: string | null; status?: string | null; issued?: string | null }): Stage {
  const s = (r.status ?? "").toLowerCase();
  if (DEAD.test(s)) return "Completed or inactive";
  if (r.kind === "plan") {
    if (/\b(approved|granted)\b/.test(s) && !/\b(not approved|pending|awaiting|under review|in review)\b/.test(s)) return "Approved";
    if (/\b(pending|review|hearing|submitted|scheduled|filed|application|in process|received|awaiting)\b/.test(s)) return "Approval pending";
    return "Early planning";
  }
  if (DONE.test(s)) return "Completed or inactive";
  if (/\b(under construction|in progress|inspections?)\b/.test(s)) return "Under construction";
  if (r.issued || /\b(issued|permit approved)\b/.test(s)) return "Permit issued";
  return "Permit filed";
}

/**
 * Who the names on a record are. A filing names whoever signed it; that is not always the company
 * that hires subcontractors, and saying so up front is fairer to the buyer than a refund request later.
 */
export const ROLES_NOTE = "Who is who: the owner, the contractor and the architect or engineer are shown as the public record names them. The name on a filing is not always the company that hires subcontractors, so confirm who is awarding the work when you call.";
