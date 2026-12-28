import { PRIVATE_TRADES } from "./private-list";

/**
 * Why a project may be work for the subscriber's trade (owner 2026-12-28, "build now", after a review
 * of ways to make the list more useful without new data). Two honest levels and nothing else:
 *  - "named": the filing's own words name the trade's work; the line quotes the word it found.
 *  - "likely": the filing names a kind of project that usually includes that trade's work.
 * A project that fits neither gets no line. The wording never promises work.
 */
export type TradeFit = { level: "named" | "likely"; why: string };

const KINDS: readonly { test: RegExp; label: string; needs: Record<string, string> }[] = [
  {
    test: /\b(restaurant|kitchen|caf[eé]|bakery|brewery|food (service|hall)|bar and grill|coffee)\b/i,
    label: "food service space",
    needs: { plumbing: "kitchens usually need gas, grease and drain work", hvac: "kitchens usually need exhaust hoods and make-up air", electrical: "kitchen equipment usually needs new circuits", painting: "dining rooms usually get new floors and finishes", cleaning: "a new restaurant needs a final clean and regular service" },
  },
  {
    test: /\b(medical|clinic|dental|dentist|surgery|urgent care|laborator\w*|veterinar\w*|pharmacy)\b/i,
    label: "medical space",
    needs: { plumbing: "exam and treatment rooms usually each need a sink", hvac: "medical space usually has its own air requirements", electrical: "medical equipment usually needs dedicated power", framing: "medical suites are usually many small rooms", cleaning: "medical space needs a final clean and regular service" },
  },
  {
    test: /\b(hotel|motel|apartment\w*|multi-?family|condo\w*|dormitor\w*|senior living|assisted living)\b/i,
    label: "building with many units",
    needs: { plumbing: "every unit usually has a bathroom, and often a kitchen", hvac: "every unit usually has its own heating and cooling", electrical: "every unit usually has its own panel and wiring", framing: "many units means a lot of framing and drywall", painting: "many units means a lot of paint and flooring", roofing: "a new building of this kind needs a roof" },
  },
  {
    test: /\b(car ?wash|laundromat|laundry|salon|spa|fitness|gym)\b/i,
    label: "water-heavy business",
    needs: { plumbing: "this kind of business usually needs heavy water and drain work", electrical: "the equipment usually needs new circuits", hvac: "these spaces usually need extra ventilation" },
  },
  {
    test: /\b(tenant (improvement|fit|build|finish)\w*|fit-?out|build-?out|up-?fit|interior (renovation|alteration|remodel|fit|build|finish)\w*|remodel\w*|alteration\w*|renovation\w*)\b/i,
    label: "interior build-out",
    needs: { electrical: "build-outs usually need new lighting, outlets and panel work", plumbing: "build-outs often move or add restrooms and sinks", hvac: "new room layouts usually mean ductwork changes", framing: "build-outs are mostly walls, ceilings and drywall", painting: "every build-out ends with paint and flooring", cleaning: "a finished build-out needs a final clean" },
  },
  {
    test: /\b(new (construction|building|commercial)|ground-?up|shell (building|only)?|erect\w*|addition)\b/i,
    label: "new building or addition",
    needs: { electrical: "a new building needs full electrical service", plumbing: "a new building needs underground and rough-in plumbing", hvac: "a new building needs full heating and cooling", roofing: "a new building needs a roof", concrete: "a new building starts with footings and a slab", framing: "a new building needs framing and drywall", painting: "a new building needs paint and flooring throughout", sitework: "a new building usually needs grading, utilities and paving", supplier: "a new building needs materials and equipment from day one", cleaning: "a new building needs a final clean before it opens" },
  },
];

export function tradeFit(trade: string, title: string): TradeFit | null {
  const t = PRIVATE_TRADES.find((x) => x.id === trade);
  if (!t || !title) return null;
  // Supplier and cleaning match on the kind of project, not on a word for their own work, so they are never "named".
  const named = trade === "supplier" || trade === "cleaning" ? null : title.match(t.words);
  if (named) return { level: "named", why: `the filing names "${named[0].toLowerCase()}"` };
  for (const k of KINDS) {
    if (k.test.test(title) && k.needs[trade]) return { level: "likely", why: `${k.label}: ${k.needs[trade]}` };
  }
  return null;
}

/** The line shown under a project, e.g. `Why it may fit Plumbing: the filing names "sewer"`. Empty when there is no fit. */
export function tradeFitLine(trade: string, title: string): string {
  const t = PRIVATE_TRADES.find((x) => x.id === trade);
  const fit = tradeFit(trade, title);
  return t && fit ? `Why it may fit ${t.name}: ${fit.why}` : "";
}

/** Named fits first, then likely fits, then the rest, each group keeping its given order. Returns the counts. */
export function tradeFitOrder<T extends { title: string }>(rows: T[], trade: string): { rows: T[]; named: number; likely: number } {
  if (!PRIVATE_TRADES.some((x) => x.id === trade)) return { rows, named: 0, likely: 0 };
  const a: T[] = [], b: T[] = [], c: T[] = [];
  for (const r of rows) {
    const f = tradeFit(trade, r.title);
    (f?.level === "named" ? a : f ? b : c).push(r);
  }
  return { rows: [...a, ...b, ...c], named: a.length, likely: b.length };
}
