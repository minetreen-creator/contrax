import { PRIVATE_LIVE_REGIONS, PRIVATE_MARKETS } from "~/lib/private-list";

/**
 * The "coast to coast" market line with each region's name in heavier type and on its own line, so a
 * visitor can find their city at a glance (owner 2026-12-21, from a review he passed along: "bolding
 * the region headers ... will help visitors spot their city"). Same words as PRIVATE_SEABOARD_LINE.
 */
export function SeaboardLine() {
  return (
    <>
      <span className="font-extrabold">Coast to coast, {PRIVATE_MARKETS.length} markets. Live today:</span>
      {PRIVATE_LIVE_REGIONS.map((g) => (
        <span key={g.region} className="mt-1 block font-medium">
          <strong className="font-extrabold">{g.region}:</strong> {g.places}
        </span>
      ))}
    </>
  );
}
