/**
 * Planned contracts for visitors without a paid plan (owner 2026-12-16: "yes" to
 * locking the details behind the $19 plan, the same way bid pages work).
 *
 * Free: the title, the state, and when the purchase is expected to go out for bid.
 * Paid only: the agency, planned scope, NAICS, city, value range, set-aside,
 * competition strategy, the source's own record number and its link.
 *
 * The lock is applied on the server before the list is sent, so the held-back
 * fields never reach an unpaid visitor's browser. PURE.
 */
export type ForecastCard = {
  id: string; title: string; description: string; fiscalYear: number; fiscalQuarter: string;
  agency: string; naics: string; city: string; state: string; country: string;
  valueRange: string; setAside: string; strategy: string; dateFlags: string[];
  kind?: "dot-letting"; letLabel?: string; workType?: string; letBy?: string; projectId?: string; sourceUrl?: string; processedOn?: string;
  locked?: boolean;
};

export function lockForecast(card: ForecastCard, index: number): ForecastCard {
  return {
    // The real id carries the source's record number; an unpaid visitor gets a position instead.
    id: `planned-${index + 1}`,
    title: card.title,
    description: "",
    fiscalYear: card.fiscalYear,
    fiscalQuarter: card.fiscalQuarter,
    agency: "", naics: "", city: "", state: card.state, country: "",
    valueRange: "", setAside: "", strategy: "", dateFlags: [],
    ...(card.kind ? { kind: card.kind, letLabel: card.letLabel ?? "" } : {}),
    locked: true,
  };
}

export function lockForecasts(cards: ForecastCard[], paid: boolean): ForecastCard[] {
  return paid ? cards : cards.map(lockForecast);
}
