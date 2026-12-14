/**
 * Federal planned contracts (owner 2026-12-14, "1,2", then "the coming soon card should be right
 * underneath the hero"). Federal agencies publish contracts they PLAN to put out, months ahead,
 * in the government's own Forecast of Contracting Opportunities (acquisitiongateway.gov, a GSA
 * site whose robots file allows all readers). These are plans, not open bids: they go in
 * `planned_bids`, never in `bids`, and are never counted in an open-bid number.
 *
 * What is kept: a plan with a US state, a title and an agency, whose award year has not passed,
 * and which the agency has not already posted, awarded or cancelled. PURE and client-safe; the
 * fetch is src/jobs/planned-bids.ts.
 */
import { US_PLACES } from "~/lib/states";
import type { PlannedBid } from "~/lib/planned-bids";

export const FORECAST_SOURCE = "fed_ag_forecast";
export const FORECAST_ENDPOINT = "https://ag-dashboard.acquisitiongateway.gov/api/v3.0/resources/forecast-search";
export const FORECAST_TOOL_URL = "https://acquisitiongateway.gov/forecast-search";
/** The largest page the tool itself offers. Bigger pages work some days and time out on others. */
export const FORECAST_PAGE_SIZE = 100;
/** A read that returns fewer plans than this is a bad read: the stored list is left alone. */
export const FORECAST_MIN_ROWS = 1000;

export interface ForecastRow {
  nid?: unknown;
  title?: unknown;
  body?: unknown;
  field_result_id?: unknown;
  field_funding_organization?: unknown;
  field_place_of_performance?: unknown;
  field_award_status?: unknown;
  field_estimated_award_fy?: unknown;
  field_estimated_contract_v_max?: unknown;
  field_naics_code?: unknown;
  field_acquisition_strategy?: unknown;
  field_period_of_performance?: unknown;
  created?: unknown;
}

const ENTITIES: Record<string, string> = { "&amp;": "&", "&quot;": '"', "&#039;": "'", "&#39;": "'", "&lt;": "<", "&gt;": ">", "&nbsp;": " ", "&ndash;": "-", "&mdash;": "-" };
/** Plain text from the feed's HTML fragments. */
export function forecastText(v: unknown, max = 600): string {
  return String(v ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(amp|quot|#0?39|lt|gt|nbsp|ndash|mdash);/g, (m) => ENTITIES[m] ?? " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/** The federal fiscal year a moment falls in: FY2027 runs October 1, 2026 to September 30, 2027. */
export function fiscalYearOf(now: number): number {
  const d = new Date(now);
  return d.getUTCMonth() >= 9 ? d.getUTCFullYear() + 1 : d.getUTCFullYear();
}

const usDate = (v: unknown): number => {
  const m = forecastText(v, 40).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? Date.UTC(+m[3], +m[1] - 1, +m[2]) : NaN;
};
const TBD = /^(to be determined|tbd|unknown|n\/a|none)?$/i;
/** Already posted, in evaluation, awarded or cancelled: no longer something that is coming. */
const PAST_PLANNING = /solicitation issued|evaluation|award|cancel|closed|complete/i;

const ALABAMA_WORDS = /alabama|huntsville|redstone|birmingham|montgomery|maxwell|mobile bay|mobile,|tuskegee|anniston|dothan|decatur|tuscaloosa|auburn|gadsden|selma|fort novosel|fort rucker|wheeler|bankhead|talladega|conecuh|guntersville/i;

/**
 * One forecast record as a planned bid, or null when it is not one we show. `listedDate` is the
 * last day the plan can still be current (the end of its award fiscal year, or its listed
 * performance date when the agency gave no year); the words a reader sees are in `timing`.
 */
export function mapForecast(row: ForecastRow, now: number): PlannedBid | null {
  const nid = forecastText(row.nid, 40);
  const title = forecastText(row.title, 200);
  const dept = forecastText(row.field_result_id, 120);
  const bureau = forecastText(row.field_funding_organization, 120);
  if (!/^\d+$/.test(nid) || !title || !dept) return null;
  if (PAST_PLANNING.test(forecastText(row.field_award_status, 80))) return null;

  const rawPlace = String(row.field_place_of_performance ?? "");
  const code = (rawPlace.match(/administrative-area"?>\s*([A-Z]{2})\s*</) ?? forecastText(rawPlace, 120).match(/\b([A-Z]{2})\s+United States$/))?.[1] ?? "";
  if (!(US_PLACES as readonly string[]).includes(code)) return null;

  // Owner 2026-12-14: 1,180 food-commodity purchases were all filed under Alabama, the first state
  // in the tool's list. They are national purchases, not Alabama work, and not contractor work.
  if (/agricultural marketing service/i.test(bureau) && /procurement of commodities/i.test(title)) return null;
  // The same default shows on other records, so an Alabama plan is kept only when its own words
  // place it in Alabama. A real Alabama plan that never names the state is lost; a wrong one is worse.
  if (code === "AL" && !ALABAMA_WORDS.test(`${title} ${forecastText(row.body, 2000)}`) && !/\bAL\b/.test(`${title} ${forecastText(row.body, 2000)}`)) return null;

  const fy = Number(forecastText(row.field_estimated_award_fy, 10));
  const hasFy = Number.isInteger(fy) && fy > 2000 && fy < 2100;
  const performance = usDate(row.field_period_of_performance);
  let until: number;
  if (hasFy) {
    if (fy < fiscalYearOf(now)) return null;
    until = Date.UTC(fy, 9, 1); // the fiscal year ends as October 1 begins
  } else if (Number.isFinite(performance) && performance > now) {
    until = performance;
  } else {
    return null;
  }
  const day = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  const timing = [hasFy ? `Award expected in federal fiscal year ${fy}` : "", Number.isFinite(performance) ? `listed performance date ${day(performance)}` : ""].filter(Boolean).join(" · ");

  const value = forecastText(row.field_estimated_contract_v_max, 40);
  const setAside = forecastText(row.field_acquisition_strategy, 80);
  const description = forecastText(row.body, 600);
  const posted = usDate(row.created);
  return {
    externalId: `AG${nid}`,
    state: code,
    title,
    agency: bureau && bureau !== dept ? `${dept} · ${bureau}` : dept,
    category: forecastText(row.field_naics_code, 80) || null,
    place: null,
    listedDate: new Date(until).toISOString(),
    description: description && description.toLowerCase() !== title.toLowerCase() ? description : null,
    postedAt: Number.isFinite(posted) ? new Date(posted).toISOString() : null,
    sourceUrl: FORECAST_TOOL_URL,
    value: TBD.test(value) ? null : value,
    timing: timing || null,
    setAside: TBD.test(setAside) ? null : setAside,
  };
}

/** How many pages to ask for: every page the feed says it has, plus a little slack, never unbounded. */
export function forecastPageLimit(total: number): number {
  const pages = Number.isFinite(total) && total > 0 ? Math.ceil(total / FORECAST_PAGE_SIZE) : 0;
  return Math.min(220, pages + 3);
}
