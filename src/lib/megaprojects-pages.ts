/**
 * Server-side data for the megaproject pages (owner 2026-11-08: server-rendered and
 * indexable). The list is read on the server, so each page arrives with its facts in
 * the HTML instead of loading them in the browser.
 */
import { createServerFn } from "@tanstack/react-start";
import { STATE_CODE_TO_NAME } from "~/lib/location-state";
import { lockMegaproject, megaStateFromSlug, megaprojectsIn, sortMegaprojects, type Megaproject } from "~/lib/megaprojects";

async function allMegaprojects(): Promise<Megaproject[]> {
  const mod = await import("../data/megaprojects.json");
  return sortMegaprojects((mod.default ?? mod) as unknown as Megaproject[]);
}

/**
 * Whether this visitor has a paid plan (the same rule as a bid's official notice). Fails closed:
 * on any lookup error the visitor gets the locked copy, never the member one.
 */
async function viewerIsMember(): Promise<boolean> {
  try {
    const { getCurrentUser } = await import("~/lib/auth");
    const { hasPaidBidAccess } = await import("~/lib/head-start.server");
    return await hasPaidBidAccess(await getCurrentUser());
  } catch {
    return false;
  }
}

/** The list as this visitor may see it: whole for a member, locked for everyone else (owner 2026-12-04). */
async function forViewer(list: Megaproject[]): Promise<Megaproject[]> {
  return (await viewerIsMember()) ? list : list.map(lockMegaproject);
}

export const getMegaprojectList = createServerFn({ method: "GET" }).handler(async (): Promise<Megaproject[]> => forViewer(await allMegaprojects()));

export interface MegaprojectPageData {
  project: Megaproject | null;
  /** Other projects in the same state, biggest first. */
  sameState: Megaproject[];
}

export const getMegaprojectPage = createServerFn({ method: "GET" })
  .validator((d: unknown) => String((d as { slug?: unknown })?.slug ?? "").toLowerCase().slice(0, 120))
  .handler(async ({ data: slug }): Promise<MegaprojectPageData> => {
    const all = await allMegaprojects();
    const project = all.find((p) => p.slug === slug) ?? null;
    const sameState = project ? megaprojectsIn(all, project.state).filter((p) => p.slug !== project.slug) : [];
    const [shown, ...others] = await forViewer(project ? [project, ...sameState] : []);
    return { project: shown ?? null, sameState: others };
  });

export interface MegaprojectStateData {
  stateCode: string | null;
  projects: Megaproject[];
}

export const getMegaprojectState = createServerFn({ method: "GET" })
  .validator((d: unknown) => String((d as { state?: unknown })?.state ?? "").toLowerCase().slice(0, 60))
  .handler(async ({ data: slug }): Promise<MegaprojectStateData> => {
    const stateCode = megaStateFromSlug(slug, STATE_CODE_TO_NAME);
    if (!stateCode) return { stateCode: null, projects: [] };
    return { stateCode, projects: await forViewer(megaprojectsIn(await allMegaprojects(), stateCode)) };
  });

/** Every indexable megaproject page, for the sitemap: the list, each state with a project, each project. */
export async function megaprojectSitemapPaths(): Promise<string[]> {
  const { megaStateHref, megaprojectHref } = await import("~/lib/megaprojects");
  const all = await allMegaprojects();
  const states = [...new Set(all.map((p) => p.state))]
    .map((c) => megaStateHref(c, STATE_CODE_TO_NAME))
    .filter((h): h is string => !!h);
  return ["/megaprojects", ...states, ...all.map(megaprojectHref)];
}
