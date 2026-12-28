/**
 * Watch this project (owner 2026-12-28: "add those too"). A subscriber gives the email their list goes to
 * on a project's page; when that project's stage changes or a builder is named on it, they get one email
 * with the full record. Watching is part of the paid list: an email that is not an active subscriber for
 * that project's market is told so and shown the pass. No account and no password.
 */
export const WATCH_MAX = 50;
export const WATCH_HEAD = "Watch this project";
export const WATCH_NOTE = "For subscribers. Enter the email your list goes to and we will email you when this project changes stage or names a builder.";
export const WATCH_BUTTON = "Watch this project";
export const WATCH_OK = "You are watching this project. We will email you when it changes.";
export const WATCH_NOT_SUBSCRIBER = "Watching is part of the list. That email is not on an active plan for this market.";
export const WATCH_FULL = `You are already watching ${WATCH_MAX} projects, which is the most one email can watch.`;
export const WATCH_BAD_EMAIL = "Enter the email address your list goes to.";

/** What changed on a project since the watcher last heard, in plain words. Empty when nothing did. */
export function watchChanges(p: { status: string | null; statusChangedAt: string | null; contractor: string | null; contractorNamedAt: string | null }, since: string): string[] {
  const after = (iso: string | null) => iso != null && Date.parse(iso) > Date.parse(since);
  const out: string[] = [];
  if (after(p.statusChangedAt)) out.push(`Its status changed${p.status ? ` to "${p.status}"` : ""}.`);
  if (after(p.contractorNamedAt) && p.contractor) out.push(`A contractor is now named: ${p.contractor}.`);
  return out;
}

/** The change history shown on a project's public page: dates and stages only, never a name. */
export type ProjectHistory = { what: string; when: string }[];
const day = (iso: string | null | undefined): string => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? "" : new Date(t).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
};
export function projectHistory(r: { applied?: string | null; issued?: string | null; firstSeen?: string | null; statusChangedAt?: string | null; contractorNamedAt?: string | null; status?: string | null }): ProjectHistory {
  const rows: { what: string; at: string | null | undefined }[] = [
    { what: "Filed with the city or county", at: r.applied },
    { what: "Permit issued", at: r.issued },
    { what: "Added to the Contrax list", at: r.firstSeen },
    { what: r.status ? `Status changed to "${r.status}"` : "Status changed", at: r.statusChangedAt },
    { what: "A builder was named on the record (the name is on the paid list)", at: r.contractorNamedAt },
  ];
  return rows.filter((x) => day(x.at)).sort((a, b) => Date.parse(String(a.at)) - Date.parse(String(b.at))).map((x) => ({ what: x.what, when: day(x.at) }));
}
export const HISTORY_HEAD = "What has changed on this project";
