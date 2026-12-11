/**
 * Municipal / City-level Procurement Source
 *
 * Uses SAM.gov API filtered by "City of", "County of", and "Metropolitan"
 * keywords to capture municipal-level bids most relevant to small businesses.
 *
 * API: GET https://sam.gov/api/prod/sgs/v1/search/?q=City+of&...
 *      GET https://sam.gov/api/prod/sgs/v1/search/?q=County+of&...
 *      GET https://sam.gov/api/prod/sgs/v1/search/?q=Metropolitan&...
 *
 * NATIONWIDE CORRECTNESS FIX ⑤ STEP A (owner-locked scope, PR B1): these rows are
 * part of the SAME federal SAM.gov pool as `sam_gov` and the 51 state doors (the
 * census shows `cities` inside the door duplicate groups), so they now carry the
 * provenance the v1 SUMMARY already gives us — the notice TYPE and SAM's own
 * solicitation number (both are in the search item; they were simply discarded) —
 * plus the canonical `sam-<parentNoticeId || _id>` external_id and the
 * `notice_key` the run-level identity guard consumes
 * (src/jobs/notice-identity.ts).
 *
 * Deliberately NOT added here: a PSC. The PSC lives only in the v2 detail
 * payload, and this source makes NO detail request today — inventing a second
 * network call just to fill a column would be new load on SAM.gov, so the PSC
 * stays NULL ("the source did not supply it"). Same for NAICS (never invented;
 * the row keeps the inference-derived code with `naics_code_source='inferred'`)
 * and set_aside (owner-gated cert-matching decision, option E).
 */

import {
  canonicalNoticeId,
  extractNoticeType,
  fetchOpportunityDetailFull,
  isVagueLocation,
  placeLocation,
  type RawBid,
} from "./sam-gov";
import { titlePlace } from "~/lib/title-place";
import {
  failureDetail,
  FetchFailures,
  FetchRequestError,
  httpFailureDetail,
} from "../fetch-failure";
import { mapCategory as classifyCategory } from "~/lib/trade-classification";

const SAM_API = "https://sam.gov/api/prod/sgs/v1/search/";
const PAGE_SIZE = 25;
const DELAY_MS = 500;

const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
};

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function extractLocation(orgHierarchy: any[], description: string): string {
  const deepest = orgHierarchy?.[orgHierarchy.length - 1];
  if (deepest?.name) {
    const stateMatch = deepest.name.match(/\(([A-Z]{2})\)/);
    if (stateMatch) return stateMatch[1];
  }
  const stateAbbrevs =
    "AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC|PR";
  const locMatch = description.match(
    new RegExp(`\\b([A-Z][a-z]+,\\s*(?:${stateAbbrevs}))\\b`)
  );
  if (locMatch) return locMatch[1];
  return "United States";
}

function mapCategory(noticeType: string | null, title: string, description: string): string {
  // OWNER PRIORITY 09-21 (R4): the single shared classifier — see
  // src/lib/trade-classification.ts.
  // S5 CLASSIFIER ORDER (owner-approved 2026-09-23, D4): the notice type IS now
  // fed to the classifier (it used to pass ""), because the v1 summary carries
  // it and an Award/Justification notice must never be stamped "Construction".
  return classifyCategory(noticeType ?? "", title, description);
}

/** Deterministic test seam (saved fixtures) — production callers pass nothing. */
export interface CitiesDeps {
  /** v1 search page fetcher; injected in tests (zero network). */
  fetchJson?: (url: string) => Promise<any>;
  /** Override the inter-keyword politeness delay (tests use 0). */
  delayMs?: number;
  /**
   * Where the work is, for a notice whose summary names no state (owner 2026-12-11: a Richmond
   * restroom renovation was stored as "United States", so no Virginia search showed it). Returns
   * the notice's own place of performance. Injected in tests; with a test page fetcher and no
   * detail fetcher, no detail request is made.
   */
  placeFetcher?: (noticeId: string) => Promise<string | null>;
}

/** The notice's own place of performance, from its detail page; null when it names no US state. */
async function defaultPlaceFetcher(noticeId: string): Promise<string | null> {
  const detail = await fetchOpportunityDetailFull(noticeId);
  return placeLocation(detail.placeOfPerformance);
}

/**
 * A location that names a state, for a summary that named none: the notice's place of performance
 * (one request), then the place the title names. Unchanged when neither names a state. PURE apart
 * from the injected fetcher.
 */
export async function resolveVagueLocation(
  location: string,
  title: string,
  noticeId: string | null,
  placeFetcher: ((noticeId: string) => Promise<string | null>) | null,
): Promise<string> {
  if (!isVagueLocation(location)) return location;
  // The notice's own place of performance first; the title is the fallback (the federal reader's order).
  if (noticeId && placeFetcher) {
    try {
      const place = await placeFetcher(noticeId);
      if (place) return place;
    } catch {
      // fall through to the title
    }
  }
  return titlePlace(title) ?? location;
}

/** The real v1 page fetch. A failed request THROWS (see fetch-failure.ts):
 *  returning `null` made "the request failed" indistinguishable from "the page
 *  had no items", which is how a dead endpoint used to report an honest EMPTY. */
async function defaultFetchJson(keyword: string, url: string): Promise<any> {
  const resp = await fetch(url, { headers: HEADERS });
  if (!resp.ok) {
    console.error(`  Cities "${keyword}" returned ${resp.status}`);
    throw new FetchRequestError(httpFailureDetail(resp.status, url), {
      status: resp.status,
      url,
    });
  }
  return resp.json();
}

async function fetchKeyword(
  keyword: string,
  prefix: string,
  deps: CitiesDeps = {},
  failures: FetchFailures = new FetchFailures(),
): Promise<RawBid[]> {
  const results: RawBid[] = [];

  try {
    const q = encodeURIComponent(keyword);
    const url = `${SAM_API}?page=0&size=${PAGE_SIZE}&sort=-modifiedDate&mode=opportunities&q=${q}&is_active=true`;
    console.log(`  Cities: fetching "${keyword}"...`);

    const data = deps.fetchJson
      ? await deps.fetchJson(url)
      : await defaultFetchJson(keyword, url);
    // The keyword pass ANSWERED: reachable even when the page holds no items.
    if (data && typeof data === "object") failures.markReadable();
    const items = data?._embedded?.results;
    if (!items || items.length === 0) return results;

    for (const item of items) {
      try {
        const descContent = item.descriptions?.[0]?.content || "";
        const description = stripHtml(descContent).substring(0, 2000);

        const orgs = item.organizationHierarchy || [];
        const deepestOrg = orgs[orgs.length - 1];
        const agency =
          deepestOrg?.name || orgs[0]?.name || "Municipal Agency";

        let location = extractLocation(orgs, description);
        const category = mapCategory(extractNoticeType(item), item.title || "", description);

        const dueDate = item.responseDate || item.responseDateActual || null;

        let estimatedValue = "Not specified";
        if (item.award?.amount) {
          estimatedValue = `${Number(item.award.amount).toLocaleString()}`;
        }

        // Canonical notice identity (FIX ⑤) — the same expression the state
        // doors and the shared mapper use, so cross-source identity is stable.
        const noticeId = canonicalNoticeId(item);
        const solicitationNumber =
          item.solicitationNumber == null ||
          String(item.solicitationNumber).trim() === ""
            ? null
            : String(item.solicitationNumber).trim();

        // The detail page is keyed by the notice's own id. A test page fetcher with no place
        // fetcher means no network at all.
        const placeFetcher = deps.placeFetcher ?? (deps.fetchJson ? null : defaultPlaceFetcher);
        const detailId = item._id ? String(item._id) : null;
        const wasVague = isVagueLocation(location);
        location = await resolveVagueLocation(location, String(item.title ?? ""), detailId, placeFetcher);
        if (wasVague && placeFetcher && !deps.fetchJson) await new Promise((r) => setTimeout(r, 120));

        const sourceUrl = noticeId
          ? `https://sam.gov/opp/${noticeId}/view`
          : "https://sam.gov/search/";

        results.push({
          external_id: `sam-${noticeId || solicitationNumber || `${prefix}-${results.length}`}`,
          title: item.title || "Untitled Opportunity",
          agency,
          description,
          location,
          category,
          due_date: dueDate,
          estimated_value: estimatedValue,
          source_url: sourceUrl,
          // FIX ⑤ step A: both fields are already in the v1 summary.
          // psc / naics_code / set_aside stay NULL here (see the header).
          notice_type: extractNoticeType(item),
          solicitation_number: solicitationNumber,
          notice_key: noticeId,
        });
      } catch (e) {
        console.error(`  Cities: error parsing item:`, (e as Error).message);
      }
    }

    console.log(`  Cities "${keyword}": got ${items.length} items`);
  } catch (e) {
    // Record the failure and keep going: the OTHER keyword passes still run, and
    // the source is only declared unreachable when the whole pass set produced
    // nothing (see fetchBids).
    const detail = failureDetail(e);
    console.error(`  Cities "${keyword}" error:`, detail);
    failures.record(detail);
  }

  return results;
}

export async function fetchBids(deps: CitiesDeps = {}): Promise<RawBid[]> {
  const delayMs = deps.delayMs ?? DELAY_MS;
  const failures = new FetchFailures();
  const cityBids = await fetchKeyword("City of", "city", deps, failures);
  await new Promise((r) => setTimeout(r, delayMs));
  const countyBids = await fetchKeyword("County of", "county", deps, failures);
  await new Promise((r) => setTimeout(r, delayMs));
  const metroBids = await fetchKeyword("Metropolitan", "metro", deps, failures);

  const rows = [...cityBids, ...countyBids, ...metroBids];
  // DEAD-COLLECTOR CLASSIFICATION (owner 09-23, item ③): every keyword request
  // failed and nothing was read ⇒ this source is unreachable, so the run records
  // an error and the tier reads DEAD instead of "ran clean, found nothing". A
  // keyword set that answered 200 with zero items records NO failure and is
  // returned as the honest empty it is.
  failures.assertReached("cities", rows.length);
  return rows;
}
