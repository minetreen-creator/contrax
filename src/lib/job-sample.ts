/**
 * The three-job sample (owner 2026-12-26: "3 job sample"). A visitor gives an email, a city and a
 * trade and gets three current projects from that city's list by email, with the address, owner
 * and contractor shown where the record names them. One time per email address. No card and
 * nothing to cancel. It changes "nothing for free" for these three projects only: the masked cards
 * cannot prove the names are real and current, and this can. The full list still costs $19.
 */
import { marketLabel, privateTradeName } from "./private-list";
import { marketPath } from "./market-pages";
import { MARKET_WATCH_ADDRESS, marketWatchUnsubscribeUrl } from "./market-watch";

/** Owner 2026-12-26: the three-job sample is off; the box that held its form now sells the $19 pass. */
export const JOB_SAMPLE_OFF = true;
export const JOB_SAMPLE_CLOSED = "The 3-job sample has ended. The full list for your city is $19 for 14 days.";
export const PASS_PUSH_BUTTON = "Get the 14-Day Pass: $19 (comes off your first month if you stay)";
export const PASS_PUSH_SMALL = "One city, 14 days, $19 one time. Stay on after that and the $19 comes off your first month.";
export const passPushHead = (label: string): string => (label ? `Every ${label} project, open for 14 days: $19` : "Your city's full list, open for 14 days: $19");
export const passPushLine = "The address, size and stage of every project, plus the owner and contractor wherever the record names them. New projects are added every day. One job pays for it many times over.";
export const JOB_SAMPLE_COUNT = 3;
/** Projects older than this are not sent as a sample: the point is to show the list is current. */
export const JOB_SAMPLE_DAYS = 45;
export const JOB_SAMPLE_BUTTON = "Send me 3 real jobs";
export const JOB_SAMPLE_SMALL = "One time per email address. No card. We also send one follow-up and Monday's top 3 new projects for your city; every email has a one-click unsubscribe.";
export const JOB_SAMPLE_USED = "This email address already got its 3 jobs. The full list for your city is $19 for 14 days.";
export const JOB_SAMPLE_NONE = "Nothing new enough in that city to send as a sample today. Try another city, or see the full list for $19.";
/** With no city chosen yet (homepage, pricing page) the wording says "your city" and the form shows a city picker. */
const place = (market: string): string => (market ? marketLabel(market) : "your city");
export const jobSampleHead = (market: string): string => `See 3 real jobs in ${place(market)} before you pay`;
export const JOB_SAMPLE_PICK_CITY = "Pick your city first.";
export const jobSampleLine = (market: string): string =>
  `Tell us your trade and we will email you 3 current ${market ? `${marketLabel(market)} ` : ""}projects from ${market ? "the list" : "your city's list"}, with the street address and the owner and contractor where the public record names them.`;
export const jobSampleDone = (market: string): string => `Sent. Check your inbox for 3 ${marketLabel(market)} jobs from Contrax.`;

export type JobSampleRow = { locality: string; title: string; address: string | null; value: string | null; status: string | null; applied: string | null; issued: string | null; owner: string | null; contractor: string | null; phone: string | null; designer: string | null };

const money = (v: string | null): string => {
  const n = Math.round(Number(v) || 0);
  return n > 0 ? `$${n.toLocaleString("en-US")}` : "";
};
function rowText(r: JobSampleRow, i: number): string {
  const who = [r.contractor ? `Contractor: ${r.contractor}${r.phone ? `, ${r.phone}` : ""}` : "", r.owner ? `Owner: ${r.owner}` : "", r.designer ? `Architect or engineer: ${r.designer}` : ""].filter(Boolean).join(" · ");
  const when = r.applied ? `filed ${r.applied}` : r.issued ? `permit issued ${r.issued}` : "";
  return [`${i + 1}. ${r.title}`, [r.address ?? r.locality, money(r.value), r.status, when].filter(Boolean).join(" · "), who || "The public record names no company on this one."].join("\n");
}

/** The email. `more` is how many other projects that city's list holds from the last 30 days. */
export function jobSampleEmail(v: { market: string; trade: string; matched: number; rows: readonly JobSampleRow[]; more: number; total: number }): { subject: string; text: string } {
  const label = marketLabel(v.market);
  const trade = privateTradeName(v.trade);
  const n = v.rows.length;
  const link = `https://www.contrax.company${marketPath(v.market)}?source=job_sample`;
  const text = [
    `Here are your ${n} ${label} job${n === 1 ? "" : "s"} from the Contrax Private Projects List.`,
    trade ? (v.matched ? `You told us your trade is ${trade}, so these are picked from the projects that name it.` : `You told us your trade is ${trade}. No current ${label} project names it in the scope, so these are the strongest current projects of any kind.`) : "",
    "",
    ...v.rows.flatMap((r, i) => [rowText(r, i), ""]),
    v.more > 0 ? `There are ${v.more.toLocaleString("en-US")} more ${label} projects from the last 30 days on the list, and ${v.total.toLocaleString("en-US")} in all.` : `The ${label} list holds ${v.total.toLocaleString("en-US")} projects in all.`,
    `See the full ${label} list for 14 days: $19, one payment. ${link}`,
    "",
    "These come from public permit and planning records. Plans change, get delayed or get cancelled, and the list is not a promise of work.",
    "",
    "Nathaniel",
    "Contrax Private Projects. First to the job.",
    "",
    "You are getting this once because you asked for it on contrax.company.",
    MARKET_WATCH_ADDRESS,
  ].filter((l, i, all) => l !== "" || all[i - 1] !== "").join("\n");
  return { subject: `Your ${n} ${label} job${n === 1 ? "" : "s"} from Contrax`, text };
}

/** Rank candidates: a named contractor first (someone to call), then a phone, an owner, a street address and a larger value; ties keep newest first. */
export function pickJobSample<T extends JobSampleRow>(rows: readonly T[], n = JOB_SAMPLE_COUNT): T[] {
  const score = (r: T): number => (r.contractor ? 3 : 0) + (r.phone ? 1 : 0) + (r.owner ? 1 : 0) + (r.address ? 1 : 0) + Math.min(2, Math.log10(Math.max(1, Number(r.value) || 0)) / 4);
  return rows.map((r, i) => ({ r, i, s: score(r) })).sort((x, y) => y.s - x.s || x.i - y.i).slice(0, n).map((x) => x.r);
}

/** Days after the sample before the one follow-up goes out (owner 2026-12-26: "yes"). */
export const JOB_FOLLOWUP_AFTER_DAYS = 2;
/** A sample older than this never gets a follow-up: it would read as out of nowhere. */
export const JOB_FOLLOWUP_MAX_DAYS = 14;

/**
 * The one follow-up, two days after the sample. Counts only: it names no project, owner, contractor
 * or address, so nothing more is given away than the three jobs already sent. One buy link, the
 * one-click unsubscribe the Monday email uses, and the postal address.
 */
export function jobFollowupEmail(v: { market: string; trade: string; fresh: number; freshTrade: number; month: number; total: number; token: string }): { subject: string; text: string; unsubscribe: string } {
  const label = marketLabel(v.market);
  const trade = privateTradeName(v.trade);
  const link = `https://www.contrax.company${marketPath(v.market)}?source=job_sample_followup`;
  const unsubscribe = marketWatchUnsubscribeUrl(v.token);
  const n = (x: number) => x.toLocaleString("en-US");
  const news = v.fresh > 0
    ? `Since we sent your 3 ${label} jobs, ${n(v.fresh)} more project${v.fresh === 1 ? " has" : "s have"} been added to the ${label} list${trade && v.freshTrade > 0 ? `, and ${n(v.freshTrade)} of them name${v.freshTrade === 1 ? "s" : ""} ${trade} in the scope` : ""}.`
    : `The ${label} list holds ${n(v.total)} projects right now, ${n(v.month)} of them from the last 30 days.`;
  const text = [
    "A quick follow-up on the 3 jobs we sent you.",
    "",
    news,
    "",
    "The three you got are a small slice. The full list has the street address on every project, and the owner and the contractor wherever the public record names them, so you know who to call before the job is common knowledge.",
    "",
    `See the full ${label} list for 14 days: $19, one payment. If you move to a monthly plan, the $19 comes off your first month.`,
    link,
    "",
    "Reply to this email if you have a question. I read every one.",
    "",
    "Nathaniel",
    "Contrax Private Projects. First to the job.",
    "",
    "This is the only follow-up to your sample. These come from public permit and planning records; plans change, and the list is not a promise of work.",
    `Stop these emails: ${unsubscribe}`,
    MARKET_WATCH_ADDRESS,
  ].join("\n");
  const subject = v.fresh > 0 ? `${n(v.fresh)} new ${label} project${v.fresh === 1 ? "" : "s"} since your 3 jobs` : `The rest of the ${label} list`;
  return { subject, text, unsubscribe };
}
