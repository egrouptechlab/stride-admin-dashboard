import "server-only";
import { parseLiveRoutes } from "./hybrid-transport";
import { identityMode, identityOwns } from "./identity-routes";
import type { ApiRouteTemplate } from "./transport";

/**
 * Whether a portal API route is answered by the in-process mock rather than the BFF: always in
 * mock mode, never in live mode, and in hybrid mode unless `PORTAL_API_LIVE_ROUTES` names it.
 * Pages use it to tag sample data, so nobody mistakes the mock's figures for real ones.
 */
export function servedByMock(
  route: ApiRouteTemplate,
  env: NodeJS.ProcessEnv = process.env
): boolean {
  if (identityMode(env) && identityOwns(route)) return false;
  const mode = env.PORTAL_API_MODE ?? "mock";
  if (mode === "mock") return true;
  if (mode !== "hybrid") return false;
  try {
    return !parseLiveRoutes(env.PORTAL_API_LIVE_ROUTES ?? "").has(route);
  } catch {
    return true;
  }
}
