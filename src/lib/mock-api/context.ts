import type { ApiRequest } from "../api/transport";
import type { EffectiveGrant } from "../auth/permissions";
import type { MockStore } from "@/types/db";

/** Everything a route handler needs about the incoming request and caller. */
export interface MockContext {
  request: ApiRequest<unknown>;
  store: MockStore;
  url: URL;
  query: URLSearchParams;
  /** Path segments, e.g. `/users/4/roles` -> `["users", "4", "roles"]`. */
  parts: string[];
  /** The signed-in user; 0 on the public auth routes. */
  userId: number;
  grants: EffectiveGrant[];
}
