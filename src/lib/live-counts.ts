/** The stored project counts for pages that show the size of the list. The database is read inside the server function only. */
import { createServerFn } from "@tanstack/react-start";
import type { LiveCounts } from "./private-samples";

/**
 * Owner 2026-12-23 (sent the pricing page still showing the written totals beside the live homepage):
 * every page that states the size of the list reads this same count, so they cannot disagree.
 * Null if the read fails, and the page falls back to the written counts.
 */
export const getPrivateLiveCounts = createServerFn({ method: "GET" }).handler(async (): Promise<LiveCounts | null> => {
  try {
    const { loadLiveCounts } = await import("~/lib/private-samples.server");
    return await loadLiveCounts();
  } catch {
    return null;
  }
});
