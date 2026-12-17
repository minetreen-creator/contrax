/**
 * State + trade SEO landing pages (/contracts-in/{state}/{trade}).
 *
 * Small contractors search "janitorial contracts in Virginia", not "government
 * contracts". Each trade here maps to the SAME Radar query term the homepage
 * search sends (?trade=), so a page's live list and its "search this in Radar"
 * CTA agree. Matching reuses Radar's trade registry (expandTrade +
 * tradeKeywordPred) — no separate keyword list to drift.
 *
 * PURE module (no DB, no builtins): imported by the route, the server fn and
 * scripts/generate-sitemap.mjs.
 */
export interface SeoTrade {
  /** URL segment: /contracts-in/virginia/{slug} */
  slug: string;
  /** Display label, used in "{label} contracts in {State}". */
  label: string;
  /** Radar query term (fed to expandTrade and to /radar?trade=). */
  radarTerm: string;
}

export const SEO_TRADES: readonly SeoTrade[] = [
  { slug: "janitorial", label: "Janitorial", radarTerm: "janitorial" },
  { slug: "security-guard", label: "Security guard", radarTerm: "security guard" },
  { slug: "trucking", label: "Trucking and hauling", radarTerm: "trucking" },
  { slug: "landscaping", label: "Landscaping", radarTerm: "landscaping" },
  { slug: "construction", label: "Construction", radarTerm: "construction" },
  { slug: "hvac", label: "HVAC and plumbing", radarTerm: "hvac" },
  { slug: "electrical", label: "Electrical", radarTerm: "electrical" },
  { slug: "it-services", label: "IT services", radarTerm: "IT services" },
  // Owner 2026-10-23 (Virginia Executive Directive 6): cyber work gets its own pages.
  { slug: "cybersecurity", label: "Cybersecurity", radarTerm: "cybersecurity" },
  // Owner 2026-10-01: trucking companies also do waste and trash hauling, but
  // the trucking trade stays freight-only (waste collection is its own NAICS
  // 562111 trade in the registry). This gives that existing trade its own
  // pages, cross-linked from trucking via RELATED_SEO_TRADES.
  { slug: "waste-hauling", label: "Waste and trash hauling", radarTerm: "waste hauling" },
  // Owner 2026-12-06 ("all"): recurring service work that had no page. The trade registry already
  // understood facilities and camera searches; elevator and pest control were added that day.
  { slug: "facilities-maintenance", label: "Facilities maintenance", radarTerm: "facilities maintenance" },
  { slug: "elevator", label: "Elevator maintenance", radarTerm: "elevator maintenance" },
  { slug: "pest-control", label: "Pest control", radarTerm: "pest control" },
  { slug: "security-cameras", label: "Security cameras and access control", radarTerm: "security cameras" },
  // Owner 2026-12-17 ("go find it", on traffic): ChatGPT is the largest source of visitors and most of
  // them land on these state + trade pages, but the building trades had none. Each of these is its own
  // trade in the search registry with its own NAICS code, so no page repeats another page's list.
  // (Paving, mowing, tree work and snow removal are left out: the registry searches them as
  // construction or landscaping, so their pages would only repeat those. Plumbing is left out too:
  // it shares NAICS 238220 with HVAC, and its pages showed the same list as "HVAC and plumbing".)
  { slug: "roofing", label: "Roofing", radarTerm: "roofing" },
  { slug: "painting", label: "Painting", radarTerm: "painting" },
  { slug: "concrete", label: "Concrete", radarTerm: "concrete" },
  { slug: "flooring", label: "Flooring and tile", radarTerm: "flooring" },
  { slug: "excavation", label: "Excavation and demolition", radarTerm: "excavation" },
  { slug: "carpentry", label: "Carpentry", radarTerm: "carpentry" },
  { slug: "welding", label: "Welding and fabrication", radarTerm: "welding" },
  { slug: "drywall", label: "Drywall", radarTerm: "drywall" },
];

/** Trades whose pages link to each other ("Also see …"). */
export const RELATED_SEO_TRADES: Readonly<Record<string, string>> = {
  trucking: "waste-hauling",
  "waste-hauling": "trucking",
  cybersecurity: "it-services",
  "it-services": "cybersecurity",
  "security-guard": "security-cameras",
  "security-cameras": "security-guard",
  drywall: "painting",
  painting: "drywall",
  concrete: "excavation",
  excavation: "concrete",
};

export const SEO_TRADE_BY_SLUG: Readonly<Record<string, SeoTrade>> = Object.fromEntries(
  SEO_TRADES.map((t) => [t.slug, t]),
);

/** /radar deep link for a state + trade, matching the homepage search params. */
export function radarHrefFor(trade: SeoTrade, stateCode: string | null): string {
  const p = new URLSearchParams({ cert: "sdvosb", size: "any", trade: trade.radarTerm });
  if (stateCode) p.set("state", stateCode);
  return `/radar?${p.toString()}`;
}
