/**
 * Sample cards for the homepage from the stored projects, so the six cards are not all Virginia
 * (owner 2026-12-20, with a picture of the homepage: "not all should be in VA"). No freebies still
 * holds: a card is built only from the kind of work, the size, the cost and the place. It never
 * carries an address, an owner, a contractor or the free-text description, which can name a business.
 * Pure and client-safe.
 */
export type LiveSampleRow = { source: string; kind?: string | null; locality: string; title: string; value: string | null; sqft: string | null; status: string | null; applied: string | null; issued: string | null; has_contractor?: boolean | null; has_owner?: boolean | null; has_designer?: boolean | null };
export type SampleCard = { region: string; what: string; where: string; stage: string; named?: string; /** True when the stored record is a plan or rezoning, not a permit. */ plan?: boolean };

/**
 * The badge on a homepage sample card (owner 2026-12-26, a review he passed along): a contractor
 * should see at a glance whether a card is a job still on paper or a permit already in motion.
 */
export function sampleStage(stage: string, plan?: boolean): { label: string; early: boolean } {
  if (plan) return { label: "Early stage · still on paper", early: true };
  if (/permit issued|issued/i.test(stage)) return { label: "Permit issued", early: false };
  if (/permit|filed [A-Z][a-z]+ \d|^filed\b/i.test(stage) && !/site plan|rezon|zoning|plan filed|preliminary/i.test(stage)) return { label: "Permit filed", early: false };
  return { label: "Early stage · still on paper", early: true };
}

/**
 * Owner 2026-12-21 (a review he passed along: the New York card read "Alteration CO, 2 Family" under a
 * headline promising shops, offices, warehouses, apartments and medical buildings): a one-, two- or
 * three-family house, a townhouse or a duplex is never a sample card. One pattern, used by the stored
 * query and by the card itself, any letter case.
 */
export const SAMPLE_HOUSE_PATTERN = "(^|[^a-z0-9])(1|2|3|one|two|three)[ -]*famil|single[ -]*famil|dwelling|townho|duplex";
export const sampleIsHouse = (title: string): boolean => new RegExp(SAMPLE_HOUSE_PATTERN, "i").test(title);

/**
 * Same review: no card said whether the row names who is running the job. A card says which kind of
 * company the paid row names, and never the name itself (no freebies).
 */
export function sampleNamed(r: LiveSampleRow): string | undefined {
  const who = [r.has_contractor ? "Contractor" : "", r.has_owner ? "Owner" : "", r.has_designer ? "Architect" : ""].filter(Boolean);
  if (who.length === 0) return undefined;
  const list = who.length === 1 ? who[0] : `${who.slice(0, -1).join(", ")} and ${who[who.length - 1].toLowerCase()}`;
  return `${list} named on the list`;
}

/** The sources a card may come from, in the order the homepage prefers them, with how many leading parts of the stored title are a category (not free text). */
export const SAMPLE_SOURCES: readonly { source: string; market: string; parts: number }[] = [
  { source: "nyc_dob_filings", market: "New York City", parts: 2 },
  // Owner 2026-12-21 (a review he passed along: every card was East Coast): one each from Texas, the
  // West Coast and the Midwest comes right after New York, so the first four cards span the country.
  { source: "austin_tx_permits", market: "Austin", parts: 1 },
  { source: "seattle_wa_permits", market: "Seattle", parts: 1 },
  { source: "chicago_il_permits", market: "Chicago", parts: 1 },
  // Owner 2026-12-26 (a review he passed along): the fifth card is the Southeast, in place of a second Virginia card.
  { source: "miami_permits", market: "Miami", parts: 1 },
  { source: "columbus_oh_permits", market: "Columbus, OH", parts: 1 },
  { source: "philly_permits", market: "Philadelphia", parts: 1 },
  { source: "nj_dca_permits", market: "New Jersey", parts: 2 },
  { source: "moco_permits", market: "Maryland", parts: 1 },
  { source: "dc_permits", market: "Washington, DC", parts: 1 },
  { source: "orlando_permits", market: "Orlando", parts: 1 },
  { source: "raleigh_permits", market: "Raleigh", parts: 1 },
];

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const day = (iso: string | null): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}` : "";
};
/** "about $2.4 million", or "about $420,000" under a million, rounded so the figure does not pin down one permit. */
export function aboutCost(value: string | null): string {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n >= 1_000_000) return `about $${(Math.round(n / 100_000) / 10).toFixed(1).replace(/\.0$/, "")} million`;
  return `about $${(Math.round(n / 10_000) * 10_000).toLocaleString("en-US")}`;
}

export function sampleCard(r: LiveSampleRow): SampleCard | null {
  const src = SAMPLE_SOURCES.find((s) => s.source === r.source);
  if (!src || sampleIsHouse(r.title)) return null;
  const kind = r.title.split(" · ").slice(0, src.parts).map((p) => p.trim()).filter((p) => p && p.length <= 40 && !/\d{3,}|\bllc\b|\binc\b|#/i.test(p))
    // A raw catch-all category ("Other") reads like a database dump on the homepage (2026-12-20).
    .filter((p) => !/^(others?|misc(ellaneous)?|n\/?a|unknown|general)$/i.test(p)).join(", ") || "Commercial alteration";
  const sqft = Number(r.sqft) > 0 ? `${Math.round(Number(r.sqft)).toLocaleString("en-US")} sq ft` : "";
  const when = r.applied ? `filed ${day(r.applied)}` : r.issued ? `permit issued ${day(r.issued)}` : "";
  const status = (r.status ?? "").trim();
  const stage = [status && status.length <= 30 ? status : "", when].filter(Boolean).join(", ");
  return {
    region: src.market,
    what: [kind, aboutCost(r.value), sqft].filter(Boolean).join(", "),
    where: r.locality,
    stage: stage ? stage.charAt(0).toUpperCase() + stage.slice(1) : "On this week's list",
    ...(sampleNamed(r) ? { named: sampleNamed(r) } : {}),
    ...(r.kind === "plan" ? { plan: true } : {}),
  };
}

/** Up to `count` cards, one per market, in the preferred order. */
export function sampleCards(rows: LiveSampleRow[], count: number): SampleCard[] {
  const out: SampleCard[] = [];
  for (const s of SAMPLE_SOURCES) {
    const row = rows.find((r) => r.source === s.source && !sampleIsHouse(r.title));
    const card = row ? sampleCard(row) : null;
    if (card && out.length < count) out.push(card);
  }
  return out;
}

/**
 * Owner 2026-12-23 ("why the difference?", "yes"): the homepage showed a sum written into the code
 * on the day each source was added, so it fell behind the console's live count as the daily reads
 * added projects. The homepage now shows the same stored count the console does.
 */
export type LiveCounts = { total: number; early: number; starting: number; named: number };
/** The counts to show: the live ones when the read worked and looks whole, else the written ones. A live total under 90% of the written one means a partial read, not a real drop. */
export function shownCounts(live: LiveCounts | null | undefined, written: LiveCounts): LiveCounts & { live: boolean } {
  const ok = live != null && [live.total, live.early, live.starting, live.named].every((n) => Number.isFinite(n) && n >= 0) && live.total >= written.total * 0.9 && live.early + live.starting === live.total;
  return ok ? { ...live, live: true } : { ...written, live: false };
}

/** Owner 2026-12-23 ("yes"): the third homepage stat counts every project whose record names a contractor, an owner or an architect or engineer, and the label says exactly that. */
export const HOME_NAMED_LABEL = "name the contractor, owner or architect";
