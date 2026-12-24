/** Server functions for /builders (builder-pages.ts). The database is read inside the server function only. */
import { createServerFn } from "@tanstack/react-start";
import type { BuilderPage } from "./builder-pages";

export const getBuilderPage = createServerFn({ method: "GET" })
  .validator((d: unknown) => String((d as { slug?: unknown })?.slug ?? "").toLowerCase().slice(0, 80))
  .handler(async ({ data }): Promise<BuilderPage> => {
    try {
      const { builderPage } = await import("./builder-pages.server");
      return await builderPage(data);
    } catch (e) {
      console.error("[builder-page] unavailable:", (e as Error).message);
      return null;
    }
  });

/** The index: names and addresses of the pages only, in alphabetical order. No counts, so it is not a ranking. */
export const getBuilderIndex = createServerFn({ method: "GET" }).handler(async (): Promise<{ slug: string; name: string }[]> => {
  try {
    const { loadBuilders } = await import("./builder-pages.server");
    return (await loadBuilders()).map((b) => ({ slug: b.slug, name: b.name }));
  } catch (e) {
    console.error("[builder-index] unavailable:", (e as Error).message);
    return [];
  }
});
