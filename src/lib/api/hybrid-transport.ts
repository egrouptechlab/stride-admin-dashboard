import type { z } from "zod";
import {
  API_ROUTE_TEMPLATES,
  type ApiRequest,
  type ApiRouteTemplate,
  type ApiTransport,
} from "./transport";

/** Turns the backend's access token into one the in-process mock accepts for the same user. */
export interface MockSessionBridge {
  /** A mock token for the live token's user, or undefined when there is no such mock user. */
  mockToken(liveToken: string, correlationId: string): Promise<string | undefined>;
  /** Ends the mock session bridged from a live token that has been signed out. */
  forget(liveToken: string): void;
}

/**
 * Sends the routes the backend has built to it and everything else to the in-process mock,
 * so modules can go live one at a time. Sessions are issued by the backend; a mock-bound
 * request carries a bridged mock token for the same user instead of the backend's token.
 */
export class HybridApiTransport implements ApiTransport {
  constructor(
    private readonly live: ApiTransport,
    private readonly mock: ApiTransport,
    private readonly liveRoutes: ReadonlySet<ApiRouteTemplate>,
    private readonly bridge: MockSessionBridge
  ) {}

  async request<T>(request: ApiRequest<unknown>, schema: z.ZodType<T>): Promise<T> {
    if (this.liveRoutes.has(request.routeTemplate)) {
      try {
        return await this.live.request(request, schema);
      } finally {
        if (request.routeTemplate === "/auth/logout" && request.token)
          this.bridge.forget(request.token);
      }
    }
    const token = request.token
      ? await this.bridge.mockToken(request.token, request.correlationId)
      : undefined;
    return this.mock.request({ ...request, token }, schema);
  }
}

/**
 * The route templates named by a comma list of path prefixes, e.g. "/auth,/admin/users".
 * A prefix matches whole segments, and one that matches no route is refused as a typo.
 * A leading "=" names one route exactly, without the routes under it: "=/pillars" sends the
 * pillar list live but not the pillar-scoped "/pillars/:pillar/..." routes.
 */
export function parseLiveRoutes(value: string): Set<ApiRouteTemplate> {
  const entries = value
    .split(",")
    .map((entry) => entry.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  if (!entries.length) throw new Error("PORTAL_API_LIVE_ROUTES names no routes");
  const routes = new Set<ApiRouteTemplate>();
  for (const entry of entries) {
    const exact = entry.startsWith("=");
    const prefix = exact ? entry.slice(1) : entry;
    const matches = API_ROUTE_TEMPLATES.filter(
      (route) => route === prefix || (!exact && route.startsWith(`${prefix}/`))
    );
    if (!matches.length) throw new Error(`PORTAL_API_LIVE_ROUTES: no API route matches ${entry}`);
    matches.forEach((route) => routes.add(route));
  }
  return routes;
}
