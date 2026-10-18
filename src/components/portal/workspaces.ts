import type { EffectiveGrant } from "@/lib/auth/grants";
import { navigationFor } from "./navigation";
import { isPillarShown, pillarLook, type PillarLook } from "./pillars";

/** The pillars in the order the picker and the sidebar show them. */
const PILLAR_ORDER: readonly number[] = [1, 2, 3, 6, 5, 4];

export interface PillarWorkspace {
  look: PillarLook;
  /** Whether the user's grants open this pillar; the picker shows the rest disabled. */
  enabled: boolean;
  href: string;
}

/**
 * Every pillar the portal shows, each marked open or locked for these grants. A pillar opens
 * when its menu has a page the user may use, and its card leads to the first of them: the
 * dashboard for most roles, the session register for a volunteer who only logs sessions.
 */
export function pillarWorkspaces(grants: readonly EffectiveGrant[]): PillarWorkspace[] {
  return PILLAR_ORDER.filter(isPillarShown)
    .map((id) => pillarLook(id)!)
    .map((look) => {
      const first = navigationFor({ kind: "pillar", pillar: look }, grants)[0]?.items[0];
      return { look, enabled: Boolean(first), href: first?.href ?? `/pillars/${look.slug}` };
    });
}

/**
 * The cross-pillar overview is worth a card once it shows more than one pillar: a
 * platform-wide grant, or grants in two pillars or more.
 */
export function canOpenOverview(grants: readonly EffectiveGrant[]): boolean {
  return pillarWorkspaces(grants).filter((pillar) => pillar.enabled).length > 1;
}

/** Whether the user can open any page of the Administration workspace. */
export function canOpenAdministration(grants: readonly EffectiveGrant[]): boolean {
  return navigationFor({ kind: "admin" }, grants).length > 0;
}

/**
 * Where a signed-in user starts: straight into their only workspace, otherwise the
 * picker, which also explains why a user with no workspace sees nothing to open.
 */
export function landingPath(grants: readonly EffectiveGrant[]): string {
  const open = pillarWorkspaces(grants).filter((pillar) => pillar.enabled);
  const admin = canOpenAdministration(grants);
  if (open.length === 1 && !admin) return open[0].href;
  if (open.length === 0 && admin) return "/admin";
  return "/pillars";
}
