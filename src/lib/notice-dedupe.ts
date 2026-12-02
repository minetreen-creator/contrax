/**
 * Cross-source notice dedupe, READ TIME ONLY (owner PRIORITY 09-21, R5).
 *
 * THE PROBLEM (audit §2.5): `UNIQUE (source, external_id)` is PER SOURCE, and
 * every state-door collector re-ingests the SAME federal notice under its own
 * prefix (`oh-<noticeId>`, `va-<noticeId>`, …). Measured in production: 3,652
 * title groups (12,546 rows — 36.9% of the corpus) share one title across ≥2
 * sources; `F108--Mobile Firing Range Cleaning` alone is counted 11×. Any
 * "we now have N janitorial opportunities" number is therefore inflated ~3×
 * unless the same notice is collapsed.
 *
 * THE RULE HERE: collapse at READ time, NEVER delete a row. The database keeps
 * every row (provenance), and a caller that displays or counts a result set
 * collapses it through this module first, so it can report honest "distinct
 * notices" alongside rows.
 *
 * THE KEY: SAM's own solicitation number (`bids.solicitation_number`, stored by
 * migration 047 / R2) is the authority — it is the same string on every
 * re-ingestion of one notice. Rows whose source supplied no solicitation number
 * fall back to the natural key the ingest path already dedupes on:
 * `lower(btrim(title)) + lower(btrim(agency))`.
 *
 * FIX ① (owner-locked nationwide correctness fix, 2026-09-23): the key also
 * carries `notice_type`, because a solicitation number identifies a
 * SOLICITATION, not every notice DOCUMENT filed under it. SAM publishes an
 * Award Notice and a Justification (or a Presolicitation and the Solicitation
 * that follows it) under the SAME number, and collapsing them loses a public
 * notice from Radar. Measured in production (read-only, 2026-09-23):
 *   - 139010 (Award Notice) / 139012 (Justification) — same solicitation
 *     `140FS126P0240`, same title, same agency, same psc: today ONE match;
 *   - three OPEN pairs likewise (N0010425QNE53, N0010426QBF90, N0010426RUC01 —
 *     each a Presolicitation + its Solicitation), so the live product-surface
 *     bug is not limited to the expired pair the audit cited;
 *   - among all open rows, ZERO (title, agency) groups carry more than one
 *     notice_type, so widening the key splits nothing that should stay merged
 *     (no re-inflation: 3,290 → 3,293 distinct open notices, i.e. exactly the
 *     three pairs this fixes).
 *
 * This mirrors the stored 5-dim natural key of migration 048
 * (`lower(btrim(title)), lower(btrim(agency)), COALESCE(notice_type,''),
 * due_date, COALESCE(psc,'')`) in the one dimension that separates the
 * live amendment pairs. A missing / NULL notice_type normalizes to the empty
 * string — ONE key value, never a wildcard (same rule as the ingest key: two
 * rows that both lack it stay collapsible).
 *
 * Honesty notes: the FIRST occurrence in input order is kept (deterministic, so
 * a caller's ordering (due-date/score) decides which representative wins rather
 * than this module guessing); the input array is never mutated.
 */
import { resolveBidState } from "~/lib/location-state";


/** The fields the dedupe key reads. Extra fields are ignored and preserved. */
export interface NoticeKeyRow {
  solicitation_number?: string | null;
  /** The 5-dim natural key's amendment dimension (migration 047 / 048). */
  notice_type?: string | null;
  title?: string | null;
  agency?: string | null;
}

function norm(value: string | null | undefined): string {
  return String(value ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

/**
 * The dedupe key for one row: the source's own solicitation number when present,
 * else the (title, agency) natural key — each carrying notice_type, so an Award
 * Notice and a Justification filed under one solicitation number stay SEPARATE
 * (FIX ①). Exported so a surface can group rows, and so the key itself is
 * testable in isolation.
 */
export function noticeDedupeKey(row: NoticeKeyRow): string {
  const noticeType = norm(row?.notice_type);
  const sol = norm(row?.solicitation_number);
  if (sol) return `sol:${sol}|nt:${noticeType}`;
  return `nat:${norm(row?.title)}|${norm(row?.agency)}|nt:${noticeType}`;
}

/**
 * Collapse rows that represent the SAME notice. Keeps the first row per key in
 * input order; returns a NEW array plus how many duplicate rows were collapsed
 * (so a caller can report "N rows / M distinct notices" honestly).
 */
export function collapseDuplicateNotices<T extends NoticeKeyRow>(
  rows: readonly T[],
): { rows: T[]; collapsed: number } {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const row of rows) {
    const key = noticeDedupeKey(row);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }
  return { rows: out, collapsed: rows.length - out.length };
}

/**
 * S2 NOTICE IDENTITY — the SQL twin of `noticeDedupeKey`, for the surfaces that
 * collapse rows in SQL (`DISTINCT ON`) instead of in JS.
 *
 * Before this, the SQL surfaces collapsed on a 2-dim key, `(title, agency)`,
 * while Radar collapsed on `sol + notice_type` / `title + agency + notice_type`
 * (D11). The same notice could therefore be ONE match in Radar and TWICE on a
 * listing surface, and an amendment pair (Award Notice + Justification under one
 * solicitation number) was collapsed on one surface and split on another.
 *
 * This returns the canonical key's TWO dimensions as a comma-joined SQL
 * expression list, so a caller writes BOTH clauses from ONE source of truth:
 *
 *   SELECT DISTINCT ON (${sql().unsafe(noticeKeySql("bids"))}) …
 *   FROM bids
 *   ORDER BY ${sql().unsafe(noticeKeySql("bids"))}, created_at DESC NULLS LAST
 *
 * Dimension 1 is the source's own solicitation number when present, else
 * `title|agency`; dimension 2 is the notice type (NULL normalizes to the empty
 * string — ONE key value, never a wildcard, exactly like the JS key). Postgres
 * requires the ORDER BY prefix to be the same expressions, which is why both
 * halves come from this one helper.
 *
 * `solicitation_number` is NULL on 98 % of the corpus, in which case this
 * degenerates to the historical `(title, agency, notice_type)` key; it differs
 * from today's SQL surfaces exactly where a solicitation number exists and the
 * titles differ, which is precisely the amendment case Radar already splits.
 *
 * NOTE: the ingest-side keys (`batchInsertNaturalKey`, migration 048's partial
 * UNIQUE index, the cross-source `WHERE NOT EXISTS` guard) are deliberately NOT
 * touched — they answer a different question (is this row already stored?).
 */
export function noticeKeySql(alias: string = "bids"): string {
  return (
    `COALESCE(NULLIF(btrim(${alias}.solicitation_number), ''), ` +
    `lower(btrim(${alias}.title)) || '|' || lower(btrim(${alias}.agency))), ` +
    `COALESCE(lower(btrim(${alias}.notice_type)), '')`
  );
}

/**
 * Aggregator mirrors (owner 2026-10-31: Virginia landscaping listed bids twice,
 * once from the agency and once from BidNet Direct). A BidNet row whose title
 * matches an agency row in the same result set, due within two days of it, is
 * the same notice; the agency's own listing is kept.
 */
export interface MirrorRow {
  title?: string | null;
  agency?: string | null;
  source?: string | null;
  due_date?: string | Date | null;
  location?: string | null;
}

/** True for a row listed by a third-party aggregator rather than the agency. PURE. */
export function isAggregatorMirror(row: MirrorRow): boolean {
  return /\bbidnet\b/i.test(String(row.agency ?? "")) || /bidnet/i.test(String(row.source ?? ""));
}

/**
 * An agency often leads its own title with the kind of notice ("ITB - Re-Bid Athletic Field
 * Improvements…") while the aggregator lists the bare title (2026-11-19: a Fort Worth bid showed
 * twice on the Texas construction page). The leading label is not part of the job's name.
 */
const NOTICE_LABEL_PREFIX = /^(itb|ifb|rfp|rfq|rfb|rfi|rfqu|invitation to bid|invitation for bids?|request for proposals?|request for quotes?)\s+/;

/**
 * Owner 2026-12-02 (Virginia and South Carolina construction): an agency leads its title with its
 * own bid number ("160293 Annex/Highway Breezeway Demo", "IFB#161249 …", "27-0011 Courthouse
 * Renovations") and the aggregator lists the bare title, so the job showed twice. Leading tokens
 * that carry a digit are the number, not the name; a plain year ("2026 Street Resurfacing") stays.
 */
function splitLeadingNumber(title: string | null | undefined): { key: string; num: string } {
  const full = String(title ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(NOTICE_LABEL_PREFIX, "");
  const words = full.split(" ");
  const num: string[] = [];
  while (num.length < 3 && words.length > 2 && /\d/.test(words[0]) && !/^(19|20)\d\d$/.test(words[0])) num.push(words.shift() as string);
  if (num.length === 0) return { key: full, num: "" };
  return { key: words.join(" ").replace(NOTICE_LABEL_PREFIX, ""), num: num.join("") };
}

function mirrorTitleKey(title: string | null | undefined): string {
  return splitLeadingNumber(title).key;
}

/** The bid number an agency put in front of its title, "" when there is none. PURE. */
export function leadingBidNumber(title: string | null | undefined): string {
  return splitLeadingNumber(title).num;
}

function sameTitle(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 15 && long.startsWith(short);
}

const MIRROR_DUE_WINDOW_MS = 2 * 24 * 60 * 60 * 1000;

/** Drop aggregator rows that mirror an agency row in the same set. PURE; keeps order. */
export function collapseAggregatorMirrors<T extends MirrorRow>(rows: readonly T[]): { rows: T[]; collapsed: number } {
  // Owner 2026-11-28 ("we need more security guard jobs nationwide"): a state search also reads a
  // nationwide slice, so BidNet's "Security Guard Services" in Massachusetts was dropped as a copy of
  // another state's agency row with the same plain title. A copy is in the same state as its original;
  // two rows whose states are both known and differ are two jobs.
  const stateOf = (r: MirrorRow) => resolveBidState(r.location ?? null, r.agency ?? null);
  const agencyRows = rows
    .filter((r) => !isAggregatorMirror(r))
    .map((r) => ({ key: mirrorTitleKey(r.title), num: leadingBidNumber(r.title), due: r.due_date ? new Date(r.due_date).getTime() : NaN, state: stateOf(r) }));
  const out = rows.filter((r) => {
    if (!isAggregatorMirror(r)) return true;
    const key = mirrorTitleKey(r.title);
    const due = r.due_date ? new Date(r.due_date).getTime() : NaN;
    const state = stateOf(r);
    const num = leadingBidNumber(r.title);
    return !agencyRows.some(
      (a) =>
        sameTitle(a.key, key) &&
        // Two different bid numbers are two jobs, however alike the names.
        !(a.num && num && a.num !== num) &&
        !(a.state && state && a.state !== state) &&
        (!Number.isFinite(a.due) || !Number.isFinite(due) || Math.abs(a.due - due) <= MIRROR_DUE_WINDOW_MS),
    );
  });
  return { rows: out, collapsed: rows.length - out.length };
}
