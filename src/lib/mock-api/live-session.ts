import "server-only";
import { z } from "zod";
import type { MockSessionBridge } from "../api/hybrid-transport";
import type { ApiTransport } from "../api/transport";
import { getMockStore, issueMockToken, resolveMockToken, revokeMockToken } from "./store";

const liveProfile = z.object({
  success: z.boolean(),
  data: z.object({ user: z.object({ username: z.string() }) }).nullable(),
});

// Live access token -> pending or issued mock token. Shared by every request on this
// server, so concurrent requests on one session ask the backend who the user is only once.
const bridged = new Map<string, Promise<string | undefined>>();

/**
 * Bridges backend sessions into the mock for hybrid mode: the live `/auth/me` names the
 * user, and the mock user with the same username gets a mock token. Users the mock seed
 * doesn't know, and live tokens the backend rejects, get no mock token (so mock routes 401).
 */
export function createMockSessionBridge(live: ApiTransport): MockSessionBridge {
  const issue = async (liveToken: string, correlationId: string) => {
    try {
      const me = await live.request(
        {
          method: "GET",
          path: "/auth/me",
          routeTemplate: "/auth/me",
          token: liveToken,
          correlationId,
        },
        liveProfile
      );
      const username = me.success ? me.data?.user.username.toLowerCase() : undefined;
      const user = getMockStore().user.find((row) => row.username.toLowerCase() === username);
      return user ? issueMockToken(user.id) : undefined;
    } catch {
      return undefined;
    }
  };
  // Drops an entry that bridged nothing or whose mock token has lapsed, unless it was replaced.
  const prune = (key: string, entry: Promise<string | undefined>, token?: string) => {
    if ((!token || resolveMockToken(token) === undefined) && bridged.get(key) === entry)
      bridged.delete(key);
  };
  // Starts a bridge synchronously, so concurrent requests on one session share it.
  const start = (liveToken: string, correlationId: string) => {
    for (const [key, entry] of bridged) void entry.then((token) => prune(key, entry, token));
    const entry = issue(liveToken, correlationId);
    bridged.set(liveToken, entry);
    return entry;
  };
  return {
    async mockToken(liveToken, correlationId) {
      const entry = bridged.get(liveToken) ?? start(liveToken, correlationId);
      const token = await entry;
      if (token && resolveMockToken(token) !== undefined) return token;
      prune(liveToken, entry, token);
      if (!token) return undefined;
      // Mock tokens expire, and a mock restart forgets them, so a lapsed one is reissued.
      const fresh = bridged.get(liveToken) ?? start(liveToken, correlationId);
      const reissued = await fresh;
      prune(liveToken, fresh, reissued);
      return reissued;
    },
    forget(liveToken) {
      const pending = bridged.get(liveToken);
      bridged.delete(liveToken);
      void pending?.then((token) => token && revokeMockToken(token));
    },
  };
}
