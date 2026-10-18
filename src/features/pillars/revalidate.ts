import { revalidatePath } from "next/cache";

/**
 * Refreshes every pillar workspace page: a change made in one register (a case, a session,
 * a trainee) also shows on that pillar's dashboard and its other pages.
 */
export function revalidatePillarPages() {
  revalidatePath("/pillars/[pillar]", "layout");
}
